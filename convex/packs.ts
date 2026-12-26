import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin, requireStaff } from "./lib/auth";
import { internal } from "./_generated/api";
import { addDays, addMonths, diffDays, isIsoDate, todayIst } from "./lib/dates";
import { MAX_PAISE } from "./payments";
import { newPaymentRef } from "./lib/paymentRef";

// Prepaid day packs: a catalog of packs on sale, packs sold to one pet, and
// one row per session used. See packs, packSales and packUses in schema.ts.

const speciesArg = v.optional(v.union(v.literal("dog"), v.literal("cat")));
const methodArg = v.union(
  v.literal("upi"),
  v.literal("cash"),
  v.literal("card"),
  v.literal("bank"),
);

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */

type PackInput = {
  name: string;
  species?: "dog" | "cat";
  service: string;
  sessions: number;
  pricePaise: number;
  validDays: number;
};

function cleanPack(p: PackInput): PackInput {
  const name = p.name.trim();
  if (!name) throw new ConvexError("Give the pack a name.");
  if (name.length > 60) throw new ConvexError("Keep the name short.");
  const service = p.service.trim();
  if (!service)
    throw new ConvexError("Say what each session is, like Daycare.");
  if (service.length > 40) throw new ConvexError("Keep the service short.");
  if (!Number.isInteger(p.sessions) || p.sessions < 1 || p.sessions > 365)
    throw new ConvexError("Sessions should be a whole number from 1 to 365.");
  if (!Number.isInteger(p.validDays) || p.validDays < 1 || p.validDays > 730)
    throw new ConvexError("Valid for should be 1 to 730 days.");
  if (p.validDays < p.sessions)
    throw new ConvexError(
      "It has to stay valid for at least as many days as it has sessions.",
    );
  if (!Number.isInteger(p.pricePaise) || p.pricePaise <= 0)
    throw new ConvexError("Enter a price above zero.");
  if (p.pricePaise > MAX_PAISE)
    throw new ConvexError("That price looks too big. Check it again.");
  return { ...p, name, service };
}

/** Packs on sale. Prices only go to admins. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireStaff(ctx);
    const packs = await ctx.db.query("packs").take(100);
    return packs
      .sort(
        (a, b) =>
          Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
      )
      .map((p) => ({
        ...p,
        pricePaise: me.access === "admin" ? p.pricePaise : undefined,
      }));
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    species: speciesArg,
    service: v.string(),
    sessions: v.number(),
    pricePaise: v.number(),
    validDays: v.number(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    return ctx.db.insert("packs", { ...cleanPack(args), active: true });
  },
});

export const update = mutation({
  args: {
    id: v.id("packs"),
    name: v.string(),
    species: speciesArg,
    service: v.string(),
    sessions: v.number(),
    pricePaise: v.number(),
    validDays: v.number(),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, { id, active, ...rest }) => {
    await requireAdmin(ctx);
    const pack = await ctx.db.get("packs", id);
    if (!pack) throw new ConvexError("That pack is gone.");
    // Packs already sold keep their own copy, so editing is safe.
    await ctx.db.replace("packs", id, {
      ...cleanPack(rest),
      active: active ?? pack.active,
    });
  },
});

/** Takes a pack off sale. Packs already sold carry on. */
export const archive = mutation({
  args: { id: v.id("packs"), active: v.optional(v.boolean()) },
  handler: async (ctx, { id, active }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get("packs", id)))
      throw new ConvexError("That pack is gone.");
    await ctx.db.patch("packs", id, { active: active ?? false });
  },
});

/** One tap to add the lounge's usual pack when the catalog is empty. */
export const seedDefault = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const any = await ctx.db.query("packs").first();
    if (any) return any._id;
    return ctx.db.insert("packs", {
      name: "10 Day Pack",
      species: "dog",
      service: "Daycare",
      sessions: 10,
      pricePaise: 6000 * 100,
      validDays: 45,
      active: true,
    });
  },
});

/* ------------------------------------------------------------------ */
/* Sales                                                               */
/* ------------------------------------------------------------------ */

type Status = "active" | "upcoming" | "used_up" | "expired" | "cancelled";

async function usesOf(ctx: QueryCtx, saleId: Id<"packSales">) {
  return ctx.db
    .query("packUses")
    .withIndex("by_sale", (q) => q.eq("saleId", saleId))
    .take(400);
}

function statusOf(sale: Doc<"packSales">, used: number, today: string): Status {
  if (sale.cancelled) return "cancelled";
  if (used >= sale.sessions) return "used_up";
  if (sale.expiresOn < today) return "expired";
  if (sale.startsOn > today) return "upcoming";
  return "active";
}

/** A sold pack with its pet, owner and how far along it is. */
async function describe(
  ctx: QueryCtx,
  sale: Doc<"packSales">,
  today: string,
  owners: Map<string, Doc<"customers"> | null>,
) {
  const [uses, pet, payment] = await Promise.all([
    usesOf(ctx, sale._id),
    ctx.db.get("pets", sale.petId),
    // The payment may have been removed since: then it isn't paid.
    sale.paymentId ? ctx.db.get("payments", sale.paymentId) : null,
  ]);
  if (!owners.has(sale.customerId))
    owners.set(sale.customerId, await ctx.db.get("customers", sale.customerId));
  const owner = owners.get(sale.customerId) ?? null;
  const used = uses.length;
  return {
    _id: sale._id,
    _creationTime: sale._creationTime,
    packId: sale.packId,
    name: sale.name,
    service: sale.service,
    sessions: sale.sessions,
    pricePaise: sale.pricePaise,
    startsOn: sale.startsOn,
    expiresOn: sale.expiresOn,
    paid: payment !== null,
    customerId: sale.customerId,
    petId: sale.petId,
    pet: pet?.name ?? "Removed pet",
    species: pet?.species ?? "other",
    owner: owner?.name ?? "Removed owner",
    phone: owner?.phone ?? "",
    used,
    planId: sale.planId ?? null,
    left: Math.max(sale.sessions - used, 0),
    daysLeft: diffDays(today, sale.expiresOn),
    lastUse: uses.at(-1)?.date,
    usedToday: uses.some((u) => u.date === today),
    status: statusOf(sale, used, today),
    soldBy: sale.createdByName,
  };
}

const filterArg = v.union(
  v.literal("active"),
  v.literal("used_up"),
  v.literal("expired"),
  v.literal("all"),
);

/**
 * Sold packs. Active: can still be used (or starts later). Used up: every
 * session gone. Expired: ran out of days with sessions left. All: everything,
 * cancelled ones too. `today` comes from the screen so the query stays cached.
 */
export const sales = query({
  args: {
    filter: filterArg,
    search: v.optional(v.string()),
    today: v.string(),
  },
  handler: async (ctx, { filter, search, today }) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    const base = ctx.db
      .query("packSales")
      .withIndex("by_expiresOn", (q) =>
        filter === "active" ? q.gte("expiresOn", today) : q,
      );
    const rows =
      filter === "active"
        ? await base.order("asc").take(500)
        : await base.order("desc").take(500);

    const owners = new Map<string, Doc<"customers"> | null>();
    const out = [];
    for (const sale of rows) {
      const d = await describe(ctx, sale, today, owners);
      const keep =
        filter === "all" ||
        (filter === "active" &&
          (d.status === "active" || d.status === "upcoming")) ||
        d.status === filter;
      if (keep) out.push(d);
    }

    const t = (search ?? "").trim().toLowerCase();
    const digits = t.replace(/\D/g, "");
    const found = t
      ? out.filter(
          (d) =>
            d.pet.toLowerCase().includes(t) ||
            d.owner.toLowerCase().includes(t) ||
            (digits.length >= 3 && d.phone.includes(digits)),
        )
      : out;
    return found.map((d) => ({
      ...d,
      pricePaise: me.access === "admin" ? d.pricePaise : undefined,
    }));
  },
});

/** One sold pack with every session used, for the side panel. */
export const sale = query({
  args: { id: v.id("packSales"), today: v.string() },
  handler: async (ctx, { id, today }) => {
    const me = await requireStaff(ctx);
    const sale = await ctx.db.get("packSales", id);
    if (!sale) return null;
    const d = await describe(ctx, sale, today, new Map());
    const uses = await usesOf(ctx, id);
    const payment =
      sale.paymentId && me.access === "admin"
        ? await ctx.db.get("payments", sale.paymentId)
        : null;
    return {
      ...d,
      pricePaise: me.access === "admin" ? d.pricePaise : undefined,
      uses: uses
        .map((u) => ({ _id: u._id, date: u.date, byName: u.byName }))
        .reverse(),
      plan: sale.planId
        ? await ctx.db
            .get("monthlyPlans", sale.planId)
            .then((p) =>
              p ? { id: p._id, nextOn: p.nextOn, stopped: !!p.stopped } : null,
            )
        : null,
      payment: payment
        ? {
            amountPaise: payment.amountPaise,
            method: payment.method,
            paidOn: payment.paidOn,
          }
        : null,
    };
  },
});

/** Packs a pet can use now or soon. */
export const forPet = query({
  args: { petId: v.id("pets"), today: v.string() },
  handler: async (ctx, { petId, today }) => {
    await requireStaff(ctx);
    const sales = await ctx.db
      .query("packSales")
      .withIndex("by_pet", (q) => q.eq("petId", petId))
      .take(100);
    const owners = new Map<string, Doc<"customers"> | null>();
    const out = [];
    for (const s of sales) {
      if (s.cancelled || s.expiresOn < today) continue;
      const d = await describe(ctx, s, today, owners);
      if (d.status === "active" || d.status === "upcoming")
        out.push({ ...d, pricePaise: undefined });
    }
    return out.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
  },
});

/** Sells a pack to one pet. Can take the money in the same step. */
export const sell = mutation({
  args: {
    packId: v.id("packs"),
    customerId: v.id("customers"),
    petId: v.id("pets"),
    startsOn: v.optional(v.string()),
    pay: v.optional(v.object({ method: methodArg })),
    /** Renew it every month, as a monthly day care plan. */
    monthly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    const pack = await ctx.db.get("packs", args.packId);
    if (!pack) throw new ConvexError("That pack is gone.");
    if (!pack.active)
      throw new ConvexError("That pack isn't on sale any more.");
    const customer = await ctx.db.get("customers", args.customerId);
    if (!customer) throw new ConvexError("Owner not found.");
    const pet = await ctx.db.get("pets", args.petId);
    if (!pet || pet.archived) throw new ConvexError("Pet not found.");
    if (pet.customerId !== customer._id)
      throw new ConvexError(`${pet.name} isn't ${customer.name}'s pet.`);
    if (pack.species && pet.species !== pack.species)
      throw new ConvexError(`${pack.name} is only for ${pack.species}s.`);

    const today = todayIst();
    const startsOn = args.startsOn ?? today;
    if (!isIsoDate(startsOn)) throw new ConvexError("Pick a start day.");
    if (Math.abs(diffDays(today, startsOn)) > 365)
      throw new ConvexError("The start day is too far off.");
    const nextOn = addMonths(startsOn, 1);
    const expiresOn = args.monthly
      ? addDays(nextOn, -1)
      : addDays(startsOn, pack.validDays - 1);
    const planId = args.monthly
      ? await ctx.db.insert("monthlyPlans", {
          packId: pack._id,
          customerId: customer._id,
          petId: pet._id,
          startsOn,
          nextOn,
          createdBy: me.id,
          createdByName: me.name,
        })
      : undefined;

    let paymentId: Id<"payments"> | undefined;
    if (args.pay) {
      paymentId = await ctx.db.insert("payments", {
        ref: await newPaymentRef(ctx),
        customerId: customer._id,
        amountPaise: pack.pricePaise,
        method: args.pay.method,
        paidOn: today,
        note: `${pack.name} for ${pet.name}`,
        items: [
          {
            itemId: `pack:${pack._id}`,
            name: pack.name,
            qty: 1,
            amountPaise: pack.pricePaise,
          },
        ],
        createdBy: me.id,
        createdByName: me.name,
      });
    }

    return ctx.db.insert("packSales", {
      packId: pack._id,
      name: pack.name,
      service: pack.service,
      customerId: customer._id,
      petId: pet._id,
      sessions: pack.sessions,
      pricePaise: pack.pricePaise,
      startsOn,
      expiresOn,
      paymentId,
      planId,
      createdBy: me.id,
      createdByName: me.name,
    });
  },
});

/* ------------------------------------------------------------------ */
/* Monthly plans                                                       */
/* ------------------------------------------------------------------ */

/** Stops a monthly plan renewing (or starts it again). This month stays. */
export const stopPlan = mutation({
  args: { planId: v.id("monthlyPlans"), stopped: v.boolean() },
  handler: async (ctx, { planId, stopped }) => {
    const me = await requireAdmin(ctx);
    const plan = await ctx.db.get("monthlyPlans", planId);
    if (!plan) throw new ConvexError("That plan is gone.");
    if (!stopped && (await latestSale(ctx, planId))?.cancelled)
      throw new ConvexError("Bring the cancelled pack back first.");
    const today = todayIst();
    // Started again after a gap: the next month begins today.
    const nextOn = !stopped && plan.nextOn < today ? today : plan.nextOn;
    await ctx.db.patch("monthlyPlans", planId, {
      stopped: stopped || undefined,
      stoppedByName: stopped ? me.name : undefined,
      nextOn,
      stoppedFor: undefined,
    });
  },
});

/** The newest month sold on a plan. */
const latestSale = (ctx: QueryCtx, planId: Id<"monthlyPlans">) =>
  ctx.db
    .query("packSales")
    .withIndex("by_plan", (q) => q.eq("planId", planId))
    .order("desc")
    .first();

/**
 * Every morning: each running plan whose next month starts today (or was
 * missed) gets that month's days, marked to be paid. Owners hear the total.
 */
export const renewPlans = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = todayIst();
    const due = await ctx.db
      .query("monthlyPlans")
      .withIndex("by_next", (q) =>
        q.eq("stopped", undefined).lte("nextOn", today),
      )
      .take(200);
    let count = 0;
    let paise = 0;
    for (const plan of due) {
      const [pack, pet, latest] = await Promise.all([
        ctx.db.get("packs", plan.packId),
        ctx.db.get("pets", plan.petId),
        latestSale(ctx, plan._id),
      ]);
      // The pack left the catalog, the pet is gone, or its last month was
      // removed or cancelled: stop quietly.
      if (
        !pack ||
        !pack.active ||
        !pet ||
        pet.archived ||
        !latest ||
        latest.cancelled
      ) {
        await ctx.db.patch("monthlyPlans", plan._id, {
          stopped: true,
          stoppedByName: "PawStay",
        });
        continue;
      }
      const startsOn = plan.nextOn < today ? today : plan.nextOn;
      const nextOn = addMonths(startsOn, 1);
      await ctx.db.insert("packSales", {
        packId: pack._id,
        name: pack.name,
        service: pack.service,
        customerId: plan.customerId,
        petId: plan.petId,
        sessions: pack.sessions,
        pricePaise: pack.pricePaise,
        startsOn,
        expiresOn: addDays(nextOn, -1),
        planId: plan._id,
        createdBy: plan.createdBy,
        createdByName: "Monthly plan",
      });
      await ctx.db.patch("monthlyPlans", plan._id, { nextOn });
      count++;
      paise += pack.pricePaise;
    }
    if (count > 0)
      await ctx.scheduler.runAfter(0, internal.push.toAdmins, {
        title: `${count} monthly ${count === 1 ? "plan" : "plans"} renewed`,
        body: `₹${Math.round(paise / 100).toLocaleString("en-IN")} to collect. See Packs.`,
        tag: `plans-${today}`,
        url: "/packs",
      });
  },
});

async function saleOrThrow(ctx: MutationCtx, id: Id<"packSales">) {
  const sale = await ctx.db.get("packSales", id);
  if (!sale) throw new ConvexError("That pack is gone.");
  return sale;
}

/** Counts one session for today. */
export const use = mutation({
  args: { saleId: v.id("packSales") },
  handler: async (ctx, { saleId }) => {
    const me = await requireStaff(ctx);
    const sale = await saleOrThrow(ctx, saleId);
    const today = todayIst();
    if (sale.cancelled) throw new ConvexError("This pack was cancelled.");
    if (today < sale.startsOn)
      throw new ConvexError("This pack hasn't started yet.");
    if (today > sale.expiresOn) throw new ConvexError("This pack has expired.");
    const uses = await usesOf(ctx, saleId);
    if (uses.length >= sale.sessions)
      throw new ConvexError("Every session is used up.");
    if (uses.some((u) => u.date === today))
      throw new ConvexError("Already counted for today.");
    await ctx.db.insert("packUses", {
      saleId,
      date: today,
      by: me.id,
      byName: me.name,
    });
    return { used: uses.length + 1, left: sale.sessions - uses.length - 1 };
  },
});

/** Takes back the latest session. Same day for staff, any time for admins. */
export const undoUse = mutation({
  args: { saleId: v.id("packSales") },
  handler: async (ctx, { saleId }) => {
    const me = await requireStaff(ctx);
    await saleOrThrow(ctx, saleId);
    const last = await ctx.db
      .query("packUses")
      .withIndex("by_sale", (q) => q.eq("saleId", saleId))
      .order("desc")
      .first();
    if (!last) throw new ConvexError("No sessions to take back.");
    if (last.date !== todayIst() && me.access !== "admin")
      throw new ConvexError(
        "Only today's session can be taken back. Ask an admin.",
      );
    await ctx.db.delete("packUses", last._id);
  },
});

/** Money taken for a pack sold or renewed as "not paid yet". */
export const pay = mutation({
  args: {
    saleId: v.id("packSales"),
    method: methodArg,
    transId: v.optional(v.string()),
    // Both only sent by an Undo, to put a payment back as it was.
    paidOn: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    const sale = await saleOrThrow(ctx, args.saleId);
    if (sale.cancelled) throw new ConvexError("This pack was cancelled.");
    if (sale.paymentId && (await ctx.db.get("payments", sale.paymentId)))
      throw new ConvexError("This pack is already paid.");
    const today = todayIst();
    const paidOn = args.paidOn ?? today;
    if (!isIsoDate(paidOn) || paidOn > today)
      throw new ConvexError("Pick the day it was paid.");
    const transId = args.transId?.trim();
    if (transId && transId.length > 60)
      throw new ConvexError("That transaction ID looks too long.");
    const note = args.note?.trim();
    if (note && note.length > 300)
      throw new ConvexError("Keep the note short.");
    const pet = await ctx.db.get("pets", sale.petId);
    const paymentId = await ctx.db.insert("payments", {
      ref: await newPaymentRef(ctx),
      transId: transId || undefined,
      customerId: sale.customerId,
      amountPaise: sale.pricePaise,
      method: args.method,
      paidOn,
      note: note || `${sale.name} for ${pet?.name ?? "a removed pet"}`,
      items: [
        {
          itemId: `pack:${sale.packId}`,
          name: sale.name,
          qty: 1,
          amountPaise: sale.pricePaise,
        },
      ],
      createdBy: me.id,
      createdByName: me.name,
    });
    await ctx.db.patch("packSales", sale._id, { paymentId });
    return paymentId;
  },
});

/**
 * Cancels a sold pack, or brings it back. Any payment stays as it is.
 * Cancelling a monthly plan's newest month stops the plan too, and bringing
 * that month back starts it again. Says whether the plan changed.
 */
export const cancel = mutation({
  args: { saleId: v.id("packSales"), cancelled: v.optional(v.boolean()) },
  handler: async (ctx, { saleId, cancelled = true }) => {
    const me = await requireAdmin(ctx);
    const sale = await saleOrThrow(ctx, saleId);
    await ctx.db.patch("packSales", saleId, { cancelled });
    const plan = sale.planId
      ? await ctx.db.get("monthlyPlans", sale.planId)
      : null;
    if (!plan) return { plan: false };
    if (cancelled) {
      if (plan.stopped || (await latestSale(ctx, plan._id))?._id !== saleId)
        return { plan: false };
      await ctx.db.patch("monthlyPlans", plan._id, {
        stopped: true,
        stoppedByName: me.name,
        stoppedFor: saleId,
      });
      return { plan: true };
    }
    if (plan.stoppedFor !== saleId) return { plan: false };
    const today = todayIst();
    await ctx.db.patch("monthlyPlans", plan._id, {
      stopped: undefined,
      stoppedByName: undefined,
      stoppedFor: undefined,
      nextOn: plan.nextOn < today ? today : plan.nextOn,
    });
    return { plan: true };
  },
});

/**
 * Wipes a pack sold by mistake: the sale, its sessions and the payment taken
 * with it. Only while no session is used, so history isn't lost by accident.
 * A monthly plan ends with it: deleted if that was its only month, else
 * stopped.
 */
export const remove = mutation({
  args: { saleId: v.id("packSales") },
  handler: async (ctx, { saleId }) => {
    const me = await requireAdmin(ctx);
    const sale = await saleOrThrow(ctx, saleId);
    const uses = await usesOf(ctx, saleId);
    if (uses.length > 0)
      throw new ConvexError("Sessions are already used. Cancel it instead.");
    const wasLatest = sale.planId
      ? (await latestSale(ctx, sale.planId))?._id === saleId
      : false;
    if (sale.paymentId && (await ctx.db.get("payments", sale.paymentId)))
      await ctx.db.delete("payments", sale.paymentId);
    await ctx.db.delete("packSales", saleId);
    if (
      !sale.planId ||
      !wasLatest ||
      !(await ctx.db.get("monthlyPlans", sale.planId))
    )
      return;
    if (!(await latestSale(ctx, sale.planId)))
      await ctx.db.delete("monthlyPlans", sale.planId);
    else
      await ctx.db.patch("monthlyPlans", sale.planId, {
        stopped: true,
        stoppedByName: me.name,
        stoppedFor: undefined,
      });
  },
});
