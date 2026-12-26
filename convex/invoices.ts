import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./lib/auth";
import { todayIst } from "./lib/dates";
import { OFFERS, PRICE_LIST, priceLines, type Line } from "./lib/prices";
import { offerLine } from "./lib/offers";
import { discountLine, discountValidator } from "./lib/discount";
import { refundedForBooking, refundedForInvoice } from "./refunds";

const MAX_PAISE = 10_00_000 * 100;

/** Lines picked from the price list, as on a payment's bill, without a stay. */
const invoiceBill = v.object({
  items: v.array(
    v.object({
      id: v.string(),
      qty: v.number(),
      size: v.optional(
        v.union(v.literal("small"), v.literal("medium"), v.literal("large")),
      ),
      pet: v.optional(v.string()),
    }),
  ),
  size: v.optional(
    v.union(v.literal("small"), v.literal("medium"), v.literal("large")),
  ),
  offer: v.optional(v.union(...OFFERS.map((o) => v.literal(o.id)))),
  offerId: v.optional(v.id("offers")),
  customPaise: v.optional(v.number()),
  discount: v.optional(discountValidator),
});
type InvoiceBill = typeof invoiceBill.type;

export type InvoiceState = "draft" | "unpaid" | "part paid" | "paid" | "void";

const sum = (rows: { amountPaise: number }[]) =>
  rows.reduce((s, r) => s + r.amountPaise, 0);

/**
 * What has come in against an invoice. A booking's invoice counts every
 * payment for the booking; a stand-alone one counts payments taken on it.
 * Refunds paid back come off; credit notes don't.
 */
export async function invoicePaid(ctx: QueryCtx, inv: Doc<"invoices">) {
  if (inv.bookingId) {
    const bookingId = inv.bookingId;
    const booking = await ctx.db.get("bookings", bookingId);
    const paid = await ctx.db
      .query("payments")
      .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
      .take(200);
    const back = booking ? await refundedForBooking(ctx, booking) : 0;
    return sum(paid) - back;
  }
  const paid = await ctx.db
    .query("payments")
    .withIndex("by_invoice", (q) => q.eq("invoiceId", inv._id))
    .take(200);
  return sum(paid) - (await refundedForInvoice(ctx, inv));
}

function stateOf(inv: Doc<"invoices">, paidPaise: number): InvoiceState {
  if (inv.status === "void") return "void";
  if (inv.status === "draft") return "draft";
  if (paidPaise >= inv.totalPaise) return "paid";
  if (paidPaise > 0) return "part paid";
  return "unpaid";
}

async function petNames(ctx: QueryCtx, ids: Id<"pets">[]) {
  const pets = await Promise.all(ids.map((id) => ctx.db.get("pets", id)));
  return pets.filter((p) => p !== null).map((p) => p.name);
}

async function nextNumber(ctx: MutationCtx) {
  const last = await ctx.db
    .query("invoices")
    .withIndex("by_number")
    .order("desc")
    .first();
  return (last?.number ?? 0) + 1;
}

const SPECIES_OF = new Map(
  PRICE_LIST.flatMap((g) => g.items.map((i) => [i.id, i.species])),
);

/** Lines and total for a stand-alone invoice, checked like a payment's bill. */
async function billLines(
  ctx: MutationCtx,
  customer: Doc<"customers">,
  pets: Doc<"pets">[],
  bill: InvoiceBill,
  isAdmin: boolean,
) {
  if (bill.discount && !isAdmin)
    throw new ConvexError("Only admins can give a discount.");
  const species = new Set(pets.map((p) => p.species));
  for (const i of bill.items) {
    const only = SPECIES_OF.get(i.id);
    if (only && species.size > 0 && !species.has(only))
      throw new ConvexError(
        `Something on the list is only for ${only === "dog" ? "dogs" : "cats"}.`,
      );
  }
  if (
    bill.customPaise !== undefined &&
    (!Number.isInteger(bill.customPaise) || bill.customPaise < 0)
  )
    throw new ConvexError("The extra amount doesn't look right.");
  let result: { lines: Line[]; totalPaise: number };
  try {
    result = priceLines(bill);
  } catch (err) {
    throw new ConvexError(err instanceof Error ? err.message : "Bad bill.");
  }
  if (bill.offerId) {
    const offer = await ctx.db.get("offers", bill.offerId);
    if (!offer) throw new ConvexError("That offer is gone.");
    try {
      const line = offerLine(offer, result.lines, {
        today: todayIst(),
        tags: customer.tags,
      });
      result = {
        lines: [...result.lines, line],
        totalPaise: result.totalPaise + line.amountPaise,
      };
    } catch (err) {
      throw new ConvexError(err instanceof Error ? err.message : "Bad offer.");
    }
  }
  if (bill.discount) {
    try {
      const line = discountLine(bill.discount, result.totalPaise);
      result = {
        lines: [...result.lines, line],
        totalPaise: result.totalPaise + line.amountPaise,
      };
    } catch (err) {
      throw new ConvexError(
        err instanceof Error ? err.message : "Bad discount.",
      );
    }
  }
  if (result.totalPaise <= 0)
    throw new ConvexError("Add something to the invoice.");
  if (result.totalPaise > MAX_PAISE)
    throw new ConvexError("That amount looks too big. Check it again.");
  return result;
}

async function checkPets(
  ctx: MutationCtx,
  customerId: Id<"customers">,
  petIds: Id<"pets">[],
) {
  const pets = await Promise.all(petIds.map((id) => ctx.db.get("pets", id)));
  if (pets.some((p) => !p || p.customerId !== customerId))
    throw new ConvexError("Pick this customer's own pets.");
  return pets as Doc<"pets">[];
}

function cleanNote(note?: string) {
  const n = note?.trim();
  if (n && n.length > 500) throw new ConvexError("Keep the note short.");
  return n || undefined;
}

/** Every invoice, newest first, with what's been paid and where it stands. */
export const list = query({
  args: {
    state: v.optional(
      v.union(
        v.literal("draft"),
        v.literal("unpaid"),
        v.literal("part paid"),
        v.literal("paid"),
        v.literal("void"),
      ),
    ),
    search: v.optional(v.string()),
  },
  handler: async (ctx, { state, search }) => {
    await requireAdmin(ctx);
    const rows = await ctx.db
      .query("invoices")
      .withIndex("by_number")
      .order("desc")
      .take(1000);
    const owners = new Map<string, Promise<Doc<"customers"> | null>>();
    const owner = (id: Id<"customers">) => {
      if (!owners.has(id)) owners.set(id, ctx.db.get("customers", id));
      return owners.get(id)!;
    };
    const all = await Promise.all(
      rows.map(async (inv) => {
        const [c, pets, paidPaise] = await Promise.all([
          owner(inv.customerId),
          petNames(ctx, inv.petIds),
          invoicePaid(ctx, inv),
        ]);
        return {
          _id: inv._id,
          number: inv.number,
          date: inv.issuedOn ?? null,
          createdAt: inv._creationTime,
          bookingId: inv.bookingId ?? null,
          owner: c?.name ?? "Removed",
          phone: c?.phone ?? "",
          pets,
          totalPaise: inv.totalPaise,
          paidPaise,
          state: stateOf(inv, paidPaise),
        };
      }),
    );
    const t = search?.trim().toLowerCase() ?? "";
    const digits = t.replace(/\D/g, "");
    return all.filter(
      (r) =>
        (!state || r.state === state) &&
        (!t ||
          r.owner.toLowerCase().includes(t) ||
          r.pets.some((p) => p.toLowerCase().includes(t)) ||
          (digits.length >= 3 && r.phone.includes(digits)) ||
          (digits.length > 0 && String(r.number) === digits)),
    );
  },
});

/** One invoice with everything the printed copy shows. */
export const get = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const invoiceId = ctx.db.normalizeId("invoices", id);
    const inv = invoiceId ? await ctx.db.get("invoices", invoiceId) : null;
    if (!inv) return null;
    const customer = await ctx.db.get("customers", inv.customerId);
    const pets = await petNames(ctx, inv.petIds);
    let stay: {
      service: string;
      checkIn: string;
      checkOut: string;
      unit: "night" | "day";
    } | null = null;
    if (inv.bookingId) {
      const b = await ctx.db.get("bookings", inv.bookingId);
      if (b) {
        const s = await ctx.db.get("services", b.serviceId);
        stay = {
          service: s?.name ?? "Stay",
          checkIn: b.checkIn,
          checkOut: b.checkOut,
          unit: s?.unit ?? "night",
        };
      }
    }
    const payments = inv.bookingId
      ? await ctx.db
          .query("payments")
          .withIndex("by_booking", (q) => q.eq("bookingId", inv.bookingId))
          .take(200)
      : await ctx.db
          .query("payments")
          .withIndex("by_invoice", (q) => q.eq("invoiceId", inv._id))
          .take(200);
    const refunds = (
      await ctx.db
        .query("refunds")
        .withIndex("by_customer", (q) => q.eq("customerId", inv.customerId))
        .take(1000)
    ).filter((r) =>
      inv.bookingId ? r.bookingId === inv.bookingId : r.invoiceId === inv._id,
    );
    const paidPaise = await invoicePaid(ctx, inv);
    return {
      _id: inv._id,
      number: inv.number,
      status: inv.status,
      state: stateOf(inv, paidPaise),
      issuedOn: inv.issuedOn ?? null,
      createdAt: inv._creationTime,
      note: inv.note ?? null,
      bookingId: inv.bookingId ?? null,
      customerId: inv.customerId,
      customer: customer
        ? {
            name: customer.name,
            phone: customer.phone,
            email: customer.email ?? null,
            address: customer.address ?? null,
          }
        : null,
      pets,
      stay,
      lines: inv.lines,
      totalPaise: inv.totalPaise,
      paidPaise,
      duePaise: Math.max(0, inv.totalPaise - paidPaise),
      payments: payments
        .sort((a, b) => a.paidOn.localeCompare(b.paidOn))
        .map((p) => ({
          _id: p._id,
          paidOn: p.paidOn,
          method: p.method,
          amountPaise: p.amountPaise,
          ref: p.ref,
          transId: p.transId,
        })),
      refunds: refunds.map((r) => ({
        _id: r._id,
        kind: r.kind,
        number: r.number,
        date: r.date,
        amountPaise: r.amountPaise,
      })),
    };
  },
});

/** The stay line, plus anything from the price list already paid for on it. */
async function bookingLines(ctx: QueryCtx, b: Doc<"bookings">) {
  if (b.totalPaise === undefined)
    throw new ConvexError("This stay has no price yet.");
  const service = await ctx.db.get("services", b.serviceId);
  const unit = service?.unit ?? "night";
  const what = `${b.units} ${unit}${b.units === 1 ? "" : "s"}`;
  const pets = b.petIds.length;
  const lines: Line[] = [
    {
      itemId: "stay",
      name: `${service?.name ?? "Stay"}, ${what}${pets > 1 ? `, ${pets} pets` : ""}`,
      qty: b.units * pets,
      amountPaise: b.totalPaise,
    },
  ];
  const paid = await ctx.db
    .query("payments")
    .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
    .take(200);
  for (const p of paid) {
    for (const l of p.items ?? []) {
      // The stay is already on the invoice in full.
      if (l.itemId !== "stay") lines.push(l);
    }
  }
  return { lines, totalPaise: lines.reduce((s, l) => s + l.amountPaise, 0) };
}

/**
 * The invoice for a booking. Reuses the one already made: a draft gets its
 * lines brought up to date, an issued one is left as it is.
 */
export const createFromBooking = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const me = await requireAdmin(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (!b) throw new ConvexError("That booking is gone.");
    if (b.status === "cancelled")
      throw new ConvexError("That booking was cancelled.");
    const existing = (
      await ctx.db
        .query("invoices")
        .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
        .take(50)
    ).find((i) => i.status !== "void");
    if (existing?.status === "issued") return existing._id;
    const { lines, totalPaise } = await bookingLines(ctx, b);
    if (existing) {
      await ctx.db.patch("invoices", existing._id, {
        lines,
        totalPaise,
        petIds: b.petIds,
      });
      return existing._id;
    }
    return ctx.db.insert("invoices", {
      number: await nextNumber(ctx),
      customerId: b.customerId,
      bookingId,
      petIds: b.petIds,
      lines,
      totalPaise,
      status: "draft",
      createdBy: me.id,
      createdByName: me.name,
    });
  },
});

/** A stand-alone invoice: things from the price list, not tied to a stay. */
export const create = mutation({
  args: {
    customerId: v.id("customers"),
    petIds: v.array(v.id("pets")),
    bill: invoiceBill,
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    const customer = await ctx.db.get("customers", args.customerId);
    if (!customer) throw new ConvexError("That customer is gone.");
    const pets = await checkPets(ctx, args.customerId, args.petIds);
    const { lines, totalPaise } = await billLines(
      ctx,
      customer,
      pets,
      args.bill,
      me.access === "admin",
    );
    return ctx.db.insert("invoices", {
      number: await nextNumber(ctx),
      customerId: args.customerId,
      petIds: args.petIds,
      lines,
      totalPaise,
      status: "draft",
      note: cleanNote(args.note),
      createdBy: me.id,
      createdByName: me.name,
    });
  },
});

/** Changes a draft. A booking's lines come from the booking, so only its note changes. */
export const update = mutation({
  args: {
    id: v.id("invoices"),
    petIds: v.optional(v.array(v.id("pets"))),
    bill: v.optional(invoiceBill),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    const inv = await ctx.db.get("invoices", args.id);
    if (!inv) throw new ConvexError("That invoice is gone.");
    if (inv.status !== "draft")
      throw new ConvexError("Only a draft can be changed.");
    if (inv.bookingId && (args.bill || args.petIds))
      throw new ConvexError("This invoice follows its booking.");
    const patch: Partial<Doc<"invoices">> = {};
    if (args.note !== undefined) patch.note = cleanNote(args.note);
    const petIds = args.petIds ?? inv.petIds;
    const pets = args.petIds
      ? await checkPets(ctx, inv.customerId, args.petIds)
      : null;
    if (args.petIds) patch.petIds = petIds;
    if (args.bill) {
      const customer = await ctx.db.get("customers", inv.customerId);
      if (!customer) throw new ConvexError("That customer is gone.");
      const { lines, totalPaise } = await billLines(
        ctx,
        customer,
        pets ?? (await checkPets(ctx, inv.customerId, petIds)),
        args.bill,
        me.access === "admin",
      );
      patch.lines = lines;
      patch.totalPaise = totalPaise;
    }
    await ctx.db.patch("invoices", args.id, patch);
  },
});

/** Makes a draft final, dated today. */
export const issue = mutation({
  args: { id: v.id("invoices") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const inv = await ctx.db.get("invoices", id);
    if (!inv) throw new ConvexError("That invoice is gone.");
    if (inv.status !== "draft")
      throw new ConvexError(
        inv.status === "void" ? "This invoice was voided." : "Already issued.",
      );
    await ctx.db.patch("invoices", id, {
      status: "issued",
      issuedOn: todayIst(),
    });
  },
});

/** Cancels an invoice. Its number stays used, so the series has no gaps. */
export const voidInvoice = mutation({
  args: { id: v.id("invoices") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const inv = await ctx.db.get("invoices", id);
    if (!inv) throw new ConvexError("That invoice is gone.");
    if (inv.status === "void") throw new ConvexError("Already void.");
    await ctx.db.patch("invoices", id, { status: "void" });
  },
});
