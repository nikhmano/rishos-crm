import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { isIsoDate, todayIst } from "./lib/dates";
import { formatInr } from "./lib/money";
import { OFFERS, PRICE_LIST, priceLines, type Line } from "./lib/prices";
import { offerLine } from "./lib/offers";
import { discountLine, discountValidator } from "./lib/discount";
import { billLineValidator, paymentMethodValidator } from "./schema";
import { creditOf } from "./refunds";
import { invoicePaid } from "./invoices";
import { markPaid } from "./bookings";
import { newPaymentRef } from "./lib/paymentRef";
import { placeAdvance } from "./lib/advances";
import { settledOnStay } from "./lib/stayMoney";

export const MAX_PAISE = 10_00_000 * 100; // ₹10 lakh in one go is surely a typo

const sizeValidator = v.union(
  v.literal("small"),
  v.literal("medium"),
  v.literal("large"),
);

/** What's being paid for, as picked on the price list. */
export const billArgs = v.object({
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
  size: v.optional(sizeValidator),
  offer: v.optional(v.union(...OFFERS.map((o) => v.literal(o.id)))),
  // One of the offers set up in Offers, on top of any grooming offer.
  offerId: v.optional(v.id("offers")),
  stayPaise: v.optional(v.number()), // part or all of what's left on the stay
  customPaise: v.optional(v.number()), // anything not on the list
  // Money off typed in by an admin: a percent or an amount.
  discount: v.optional(discountValidator),
});
export type BillArgs = typeof billArgs.type;

const SPECIES_OF = new Map(
  PRICE_LIST.flatMap((g) => g.items.map((i) => [i.id, i.species])),
);

/**
 * The booking or enquiry a payment is for, who to ask for the money, and
 * the bill worked out from the price list. Throws a plain message if
 * anything is off, so money is never asked for on a bad bill.
 */
export async function resolveBill(
  ctx: QueryCtx | MutationCtx,
  pick: { bookingId?: Id<"bookings">; enquiryId?: Id<"enquiries"> },
  bill: BillArgs,
) {
  if (!pick.bookingId === !pick.enquiryId)
    throw new ConvexError("Pick a booking or an enquiry.");
  let link: {
    bookingId?: Id<"bookings">;
    enquiryId?: Id<"enquiries">;
    customerId?: Id<"customers">;
  };
  let payer: { name: string; phone: string; email?: string };
  let species = new Set<string>();
  let duePaise: number | null = null;
  if (pick.bookingId) {
    const b = await ctx.db.get("bookings", pick.bookingId);
    if (!b) throw new ConvexError("That booking is gone.");
    if (b.status === "cancelled")
      throw new ConvexError("That booking was cancelled.");
    const c = await ctx.db.get("customers", b.customerId);
    const pets = await Promise.all(
      b.petIds.map((id) => ctx.db.get("pets", id)),
    );
    species = new Set(pets.filter((p) => p !== null).map((p) => p.species));
    link = { bookingId: b._id, customerId: b.customerId };
    payer = { name: c?.name ?? "", phone: c?.phone ?? "", email: c?.email };
    if (b.totalPaise !== undefined)
      duePaise = Math.max(0, b.totalPaise - (await settledOnStay(ctx, b)));
  } else {
    const e = await ctx.db.get("enquiries", pick.enquiryId!);
    if (!e) throw new ConvexError("That enquiry is gone.");
    if (e.species) species = new Set([e.species]);
    link = { enquiryId: e._id };
    payer = { name: e.name, phone: e.phone };
  }

  for (const i of bill.items) {
    const only = SPECIES_OF.get(i.id);
    if (only && species.size > 0 && !species.has(only))
      throw new ConvexError(
        `Something on the list is only for ${only === "dog" ? "dogs" : "cats"}.`,
      );
  }
  if (bill.stayPaise !== undefined) {
    if (!pick.bookingId)
      throw new ConvexError("Only a booking has a stay bill.");
    if (duePaise === null) throw new ConvexError("This stay has no price yet.");
    if (!Number.isInteger(bill.stayPaise) || bill.stayPaise <= 0)
      throw new ConvexError("Enter an amount above zero for the stay.");
    if (bill.stayPaise > duePaise)
      throw new ConvexError(`Only ${formatInr(duePaise)} is left on the stay.`);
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
    const customer = link.customerId
      ? await ctx.db.get("customers", link.customerId)
      : null;
    try {
      const line = offerLine(offer, result.lines, {
        today: todayIst(),
        tags: customer?.tags,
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
    throw new ConvexError("Pick something to pay for.");
  if (result.totalPaise > MAX_PAISE)
    throw new ConvexError("That amount looks too big. Check it again.");
  return { link, payer, ...result };
}

/** Owner, pets and service for a booking, loaded once per id. */
function makeLookup(ctx: QueryCtx) {
  const cache = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, load: () => Promise<T>) => {
    if (!cache.has(key)) cache.set(key, load());
    return cache.get(key) as Promise<T>;
  };
  return async (b: Doc<"bookings">) => {
    const [customer, service, pets] = await Promise.all([
      once(b.customerId, () => ctx.db.get("customers", b.customerId)),
      once(b.serviceId, () => ctx.db.get("services", b.serviceId)),
      Promise.all(b.petIds.map((id) => once(id, () => ctx.db.get("pets", id)))),
    ]);
    const known = pets.filter((p) => p !== null);
    return {
      bookingId: b._id,
      customerId: b.customerId,
      owner: customer?.name ?? "Unknown owner",
      phone: customer?.phone ?? "",
      email: customer?.email ?? null,
      pets: known.map((p) => p.name),
      petInfo: known.map((p) => ({
        species: p.species,
        weightKg: p.weightKg ?? null,
      })),
      service: service?.name ?? "Stay",
      unit: service?.unit ?? ("night" as const),
      checkIn: b.checkIn,
      checkOut: b.checkOut,
      status: b.status,
      totalPaise: b.totalPaise ?? null,
    };
  };
}

function enquiryInfo(e: Doc<"enquiries">) {
  return {
    enquiryId: e._id,
    owner: e.name,
    phone: e.phone,
    pets: e.petName ? [e.petName] : [],
    species: e.species ?? null,
    breed: e.breed ?? null,
    stage: e.stage,
    from: e.from ?? null,
    to: e.to ?? null,
  };
}

/** Every enquiry, newest first, for taking an advance before they book. */
export const enquiries = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const rows = await ctx.db.query("enquiries").order("desc").take(1000);
    return Promise.all(
      rows.map(async (e) => {
        const paid = await ctx.db
          .query("payments")
          .withIndex("by_enquiry", (q) => q.eq("enquiryId", e._id))
          .take(200);
        return {
          ...enquiryInfo(e),
          paidPaise: paid.reduce((sum, p) => sum + p.amountPaise, 0),
        };
      }),
    );
  },
});

/** A payment with who paid and what for. */
function withWho(ctx: QueryCtx) {
  const lookup = makeLookup(ctx);
  return async (p: Doc<"payments">) => {
    const b = p.bookingId ? await ctx.db.get("bookings", p.bookingId) : null;
    const e = p.enquiryId ? await ctx.db.get("enquiries", p.enquiryId) : null;
    const inv =
      !b && p.invoiceId ? await ctx.db.get("invoices", p.invoiceId) : null;
    // Not for a stay or an enquiry: an invoice, a pack, or anything else
    // sold to a saved customer.
    const buyerId = !b && !e ? (inv?.customerId ?? p.customerId) : undefined;
    const buyer = buyerId ? await ctx.db.get("customers", buyerId) : null;
    const invPets = inv
      ? await Promise.all(inv.petIds.map((id) => ctx.db.get("pets", id)))
      : [];
    return {
      ...p,
      booking: b ? await lookup(b) : null,
      enquiry: e ? enquiryInfo(e) : null,
      invoice: inv ? { invoiceId: inv._id, number: inv.number } : null,
      other:
        !b && !e && (buyerId || p.items?.length)
          ? {
              owner: buyer?.name ?? "Removed",
              phone: buyer?.phone ?? "",
              pets: invPets.filter((x) => x !== null).map((x) => x.name),
              what: (p.items ?? [])
                .filter((l) => l.amountPaise > 0)
                .map((l) => l.name),
            }
          : null,
    };
  };
}

/** Money received between two days, newest first, with who paid for what. */
export const received = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireStaff(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new ConvexError("Bad dates.");
    const rows = await ctx.db
      .query("payments")
      .withIndex("by_paidOn", (q) => q.gte("paidOn", from).lte("paidOn", to))
      .order("desc")
      .take(2000);
    return Promise.all(rows.map(withWho(ctx)));
  },
});

/** One payment by its transaction ID, from any month. */
export const byRef = query({
  args: { ref: v.string() },
  handler: async (ctx, { ref }) => {
    await requireStaff(ctx);
    const id = ref.trim().toUpperCase();
    if (!/^PAY\d{4,12}$/.test(id)) return null;
    const p = await ctx.db
      .query("payments")
      .withIndex("by_ref", (q) => q.eq("ref", id))
      .first();
    return p ? withWho(ctx)(p) : null;
  },
});

/**
 * Recent bookings with what's been paid, newest first. Feeds the Due list and
 * the booking picker when recording a payment.
 */
export const balances = query({
  // A booking still waiting on its first payment shows only when asked for.
  args: { include: v.optional(v.id("bookings")) },
  handler: async (ctx, { include }) => {
    await requireStaff(ctx);
    const rows = await ctx.db
      .query("bookings")
      .withIndex("by_checkIn")
      .order("desc")
      .take(1000);
    const lookup = makeLookup(ctx);
    return Promise.all(
      rows
        .filter(
          (b) => b.status !== "cancelled" && (!b.unpaid || b._id === include),
        )
        .map(async (b) => {
          const [paidPaise, info, bills] = await Promise.all([
            settledOnStay(ctx, b),
            lookup(b),
            ctx.db
              .query("invoices")
              .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
              .take(20),
          ]);
          // A stay is owed once the pet has arrived, or once its bill is
          // issued. Extras are paid for as they're bought, so only the stay's
          // own price is ever left over.
          const owed =
            b.status !== "booked" || bills.some((i) => i.status === "issued");
          const leftPaise =
            info.totalPaise === null
              ? null
              : Math.max(0, info.totalPaise - paidPaise);
          return {
            ...info,
            paidPaise,
            /** Still to pay on the stay, whether or not it's owed yet. */
            leftPaise,
            duePaise: leftPaise === null ? null : owed ? leftPaise : 0,
          };
        }),
    );
  },
});

/** Issued invoices that aren't for a stay and still have money left on them. */
export const openInvoices = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const rows = await ctx.db.query("invoices").order("desc").take(1000);
    const out = [];
    for (const inv of rows) {
      if (inv.bookingId || inv.status !== "issued") continue;
      const paidPaise = await invoicePaid(ctx, inv);
      if (paidPaise >= inv.totalPaise) continue;
      const customer = await ctx.db.get("customers", inv.customerId);
      out.push({
        invoiceId: inv._id,
        number: inv.number,
        issuedOn: inv.issuedOn ?? null,
        owner: customer?.name ?? "Unknown owner",
        phone: customer?.phone ?? "",
        totalPaise: inv.totalPaise,
        paidPaise,
        duePaise: inv.totalPaise - paidPaise,
      });
    }
    return out;
  },
});

const paymentArgs = {
  // One of the two: the stay it's for, or the enquiry giving an advance.
  bookingId: v.optional(v.id("bookings")),
  enquiryId: v.optional(v.id("enquiries")),
  // Or a stand-alone invoice, paid with a plain amount.
  invoiceId: v.optional(v.id("invoices")),
  // Either a bill from the price list, which sets the amount, or a plain
  // amount (kept for Undo, which puts a payment back as it was).
  bill: v.optional(billArgs),
  items: v.optional(v.array(billLineValidator)),
  amountPaise: v.optional(v.number()),
  method: paymentMethodValidator,
  paidOn: v.string(),
  note: v.optional(v.string()),
  // UPI, card or bank transaction ID from the parent's receipt.
  transId: v.optional(v.string()),
};

/** Notes down money received for a booking. */
export const record = mutation({
  args: paymentArgs,
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    let link: {
      bookingId?: Id<"bookings">;
      enquiryId?: Id<"enquiries">;
      invoiceId?: Id<"invoices">;
      customerId?: Id<"customers">;
    };
    let amountPaise: number;
    let items: Line[] | undefined = args.items;
    // A list sent with a plain amount is an Undo putting a payment back.
    if (items && !args.bill) {
      if (
        items.reduce((s, l) => s + l.amountPaise, 0) !== (args.amountPaise ?? 0)
      )
        throw new ConvexError("That list doesn't add up to the amount.");
      if (me.access !== "admin" && items.some((l) => l.amountPaise < 0))
        throw new ConvexError("Only admins can put back a discounted payment.");
    }
    if (args.invoiceId) {
      if (args.bookingId || args.enquiryId || args.bill)
        throw new ConvexError("Pay the invoice on its own.");
      const inv = await ctx.db.get("invoices", args.invoiceId);
      if (!inv) throw new ConvexError("That invoice is gone.");
      if (inv.status === "void")
        throw new ConvexError("That invoice was voided.");
      // A booking's invoice is paid through the booking, like any stay.
      link = inv.bookingId
        ? { bookingId: inv.bookingId, customerId: inv.customerId }
        : { invoiceId: inv._id, customerId: inv.customerId };
      amountPaise = args.amountPaise ?? 0;
      if (!Number.isInteger(amountPaise) || amountPaise <= 0)
        throw new ConvexError("Enter an amount above zero.");
      const left = Math.max(0, inv.totalPaise - (await invoicePaid(ctx, inv)));
      if (amountPaise > left)
        throw new ConvexError(
          left === 0
            ? "This invoice is already paid."
            : `Only ${formatInr(left)} is left on this invoice.`,
        );
    } else if (args.bill) {
      if (args.bill.discount && me.access !== "admin")
        throw new ConvexError("Only admins can give a discount.");
      const r = await resolveBill(ctx, args, args.bill);
      link = r.link;
      amountPaise = r.totalPaise;
      items = r.lines;
    } else {
      if (!args.bookingId === !args.enquiryId)
        throw new ConvexError("Pick a booking or an enquiry.");
      if (args.bookingId) {
        const b = await ctx.db.get("bookings", args.bookingId);
        if (!b) throw new ConvexError("That booking is gone.");
        if (b.status === "cancelled")
          throw new ConvexError("That booking was cancelled.");
        link = { bookingId: b._id, customerId: b.customerId };
      } else {
        const e = await ctx.db.get("enquiries", args.enquiryId!);
        if (!e) throw new ConvexError("That enquiry is gone.");
        link = { enquiryId: e._id };
      }
      amountPaise = args.amountPaise ?? 0;
      if (!Number.isInteger(amountPaise) || amountPaise <= 0)
        throw new ConvexError("Enter an amount above zero.");
      if (amountPaise > MAX_PAISE)
        throw new ConvexError("That amount looks too big. Check it again.");
    }
    if (!isIsoDate(args.paidOn))
      throw new ConvexError("Pick the day it was paid.");
    if (args.paidOn > todayIst())
      throw new ConvexError("The payment day can't be in the future.");
    if (args.method === "credit") {
      if (!link.customerId)
        throw new ConvexError("Only a saved customer can pay from credit.");
      const credit = await creditOf(ctx, link.customerId);
      if (amountPaise > credit)
        throw new ConvexError(
          credit === 0
            ? "This customer has no credit."
            : `They only have ${formatInr(credit)} in credit.`,
        );
    }
    const note = args.note?.trim();
    if (note && note.length > 300)
      throw new ConvexError("Keep the note short.");
    const transId = args.transId?.trim();
    if (transId && transId.length > 60)
      throw new ConvexError("That transaction ID looks too long.");
    const paymentId = await ctx.db.insert("payments", {
      ...link,
      ref: await newPaymentRef(ctx),
      transId: transId || undefined,
      amountPaise,
      items,
      method: args.method,
      paidOn: args.paidOn,
      note: note || undefined,
      createdBy: me.id,
      createdByName: me.name,
    });
    if (link.bookingId) await markPaid(ctx, link.bookingId);
    // They may have booked since: then it comes off that stay.
    else if (link.enquiryId) await placeAdvance(ctx, paymentId);
    return paymentId;
  },
});

const TAKE_BACK_MS = 15 * 60_000;

/**
 * Takes back a payment noted by mistake. Admins any time; staff only their
 * own, straight after noting it. Returns the pack it had paid for, if any.
 */
export const remove = mutation({
  args: { id: v.id("payments") },
  handler: async (ctx, { id }) => {
    const me = await requireStaff(ctx);
    const p = await ctx.db.get("payments", id);
    if (!p) throw new ConvexError("That payment is already gone.");
    if (
      me.access !== "admin" &&
      (p.createdBy !== me.id || Date.now() - p._creationTime > TAKE_BACK_MS)
    )
      throw new ConvexError("Ask an admin to remove this payment.");
    const customerId = p.customerId;
    if (customerId) {
      const back = await ctx.db
        .query("refunds")
        .withIndex("by_customer", (q) => q.eq("customerId", customerId))
        .take(1000);
      if (back.some((r) => r.paymentId === id))
        throw new ConvexError(
          "This payment was refunded. Remove the refund first.",
        );
    }
    // A pack it paid for goes back to not paid.
    const sale = customerId
      ? (
          await ctx.db
            .query("packSales")
            .withIndex("by_customer", (q) => q.eq("customerId", customerId))
            .take(500)
        ).find((s) => s.paymentId === id)
      : undefined;
    if (sale)
      await ctx.db.patch("packSales", sale._id, { paymentId: undefined });
    await ctx.db.delete("payments", id);
    return { saleId: sale?._id ?? null };
  },
});

/**
 * One-off tidy-up: advances from before they moved by themselves go onto the
 * stays they were for. Safe to run again.
 */
export const placeOldAdvances = internalMutation({
  args: {},
  handler: async (ctx) => {
    const waiting = await ctx.db
      .query("payments")
      .withIndex("by_enquiry", (q) => q.gt("enquiryId", undefined))
      .take(500);
    const moved: string[] = [];
    for (const p of waiting)
      if (await placeAdvance(ctx, p._id)) moved.push(p.ref ?? p._id);
    return { waiting: waiting.length, moved };
  },
});

/** One-off tidy-up: every payment made before Payment IDs gets one. */
export const giveMissingRefs = internalMutation({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("payments").take(8000);
    let given = 0;
    for (const p of all) {
      if (p.ref) continue;
      await ctx.db.patch("payments", p._id, { ref: await newPaymentRef(ctx) });
      given += 1;
    }
    return { given, payments: all.length };
  },
});
