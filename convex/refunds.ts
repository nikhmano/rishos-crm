import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin, requireStaff } from "./lib/auth";
import { isIsoDate, todayIst } from "./lib/dates";
import { formatInr } from "./lib/money";
import { refundMethodValidator } from "./schema";

const MAX_PAISE = 10_00_000 * 100;

async function refundsOf(ctx: QueryCtx, customerId: Id<"customers">) {
  return ctx.db
    .query("refunds")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .take(1000);
}

async function paymentsOf(ctx: QueryCtx, customerId: Id<"customers">) {
  return ctx.db
    .query("payments")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .take(2000);
}

const sum = (rows: { amountPaise: number }[]) =>
  rows.reduce((s, r) => s + r.amountPaise, 0);

/** Credit notes given to a customer, less what they've already spent. */
export async function creditOf(ctx: QueryCtx, customerId: Id<"customers">) {
  const notes = (await refundsOf(ctx, customerId)).filter(
    (r) => r.kind === "credit",
  );
  const spent = (await paymentsOf(ctx, customerId)).filter(
    (p) => p.method === "credit",
  );
  return Math.max(0, sum(notes) - sum(spent));
}

/** Money paid back (refunds only, not credit notes) for a booking. */
export async function refundedForBooking(
  ctx: QueryCtx,
  booking: Doc<"bookings">,
) {
  const rows = await refundsOf(ctx, booking.customerId);
  return sum(
    rows.filter((r) => r.kind === "refund" && r.bookingId === booking._id),
  );
}

/** Money paid back (refunds only) against a stand-alone invoice. */
export async function refundedForInvoice(
  ctx: QueryCtx,
  invoice: Doc<"invoices">,
) {
  const rows = await refundsOf(ctx, invoice.customerId);
  return sum(
    rows.filter((r) => r.kind === "refund" && r.invoiceId === invoice._id),
  );
}

type Refund = Doc<"refunds">;
type Payment = Doc<"payments">;

/**
 * Money already given back: refunds, and credit notes made from money that
 * came in. A goodwill credit note, tied to nothing, isn't money back.
 */
const givenBack = (r: Refund) =>
  r.kind === "refund" || !!(r.paymentId || r.bookingId || r.invoiceId);

/**
 * How much can still go back, so the same money never goes back twice. Every
 * limit that applies has to hold: the payment itself, its stay or invoice,
 * and everything this customer has paid.
 */
function leftToGiveBack(
  payments: Payment[],
  refunds: Refund[],
  on: {
    payment?: Payment | null;
    bookingId?: Id<"bookings">;
    invoiceId?: Id<"invoices">;
  },
) {
  const back = refunds.filter(givenBack);
  const pool = payments.filter((p) => p.method !== "credit");
  const { payment, bookingId, invoiceId } = on;
  // An enquiry's advance isn't filed under the customer: count it too.
  if (payment && !pool.some((p) => p._id === payment._id)) pool.push(payment);
  const limits = [sum(pool) - sum(back)];
  if (payment)
    limits.push(
      payment.amountPaise -
        sum(back.filter((r) => r.paymentId === payment._id)),
    );
  if (bookingId)
    limits.push(
      sum(pool.filter((p) => p.bookingId === bookingId)) -
        sum(back.filter((r) => r.bookingId === bookingId)),
    );
  if (invoiceId)
    limits.push(
      sum(pool.filter((p) => p.invoiceId === invoiceId)) -
        sum(back.filter((r) => r.invoiceId === invoiceId)),
    );
  return Math.max(0, Math.min(...limits));
}

export const creditBalance = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    await requireStaff(ctx);
    return creditOf(ctx, customerId);
  },
});

/** Refunds and credit notes between two days, newest first. */
export const list = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new ConvexError("Bad dates.");
    const rows = await ctx.db
      .query("refunds")
      .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
      .order("desc")
      .take(2000);
    const names = new Map<string, Promise<Doc<"customers"> | null>>();
    const customer = (id: Id<"customers">) => {
      if (!names.has(id)) names.set(id, ctx.db.get("customers", id));
      return names.get(id)!;
    };
    return Promise.all(
      rows.map(async (r) => {
        const c = await customer(r.customerId);
        const invoice = r.invoiceId
          ? await ctx.db.get("invoices", r.invoiceId)
          : null;
        let stay: { pets: string[]; checkIn: string; checkOut: string } | null =
          null;
        if (r.bookingId) {
          const b = await ctx.db.get("bookings", r.bookingId);
          if (b) {
            const pets = await Promise.all(
              b.petIds.map((id) => ctx.db.get("pets", id)),
            );
            stay = {
              pets: pets.filter((p) => p !== null).map((p) => p.name),
              checkIn: b.checkIn,
              checkOut: b.checkOut,
            };
          }
        }
        return {
          ...r,
          owner: c?.name ?? "Removed",
          phone: c?.phone ?? "",
          invoiceNumber: invoice?.number ?? null,
          stay,
        };
      }),
    );
  },
});

/**
 * A customer's payments, newest first, with what's left to refund on each,
 * and their credit. Feeds the refund panel.
 */
export const forCustomer = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    await requireAdmin(ctx);
    const refunds = await refundsOf(ctx, customerId);
    const everything = await paymentsOf(ctx, customerId);
    const payments = everything
      .filter((p) => p.method !== "credit")
      .sort((a, b) => b.paidOn.localeCompare(a.paidOn))
      .slice(0, 30);
    const rows = await Promise.all(
      payments.map(async (p) => {
        const invoice = p.invoiceId
          ? await ctx.db.get("invoices", p.invoiceId)
          : null;
        const b = p.bookingId
          ? await ctx.db.get("bookings", p.bookingId)
          : null;
        const pets = b
          ? (
              await Promise.all(b.petIds.map((id) => ctx.db.get("pets", id)))
            ).filter((x) => x !== null)
          : [];
        return {
          _id: p._id,
          paidOn: p.paidOn,
          method: p.method,
          amountPaise: p.amountPaise,
          leftPaise: leftToGiveBack(everything, refunds, {
            payment: p,
            bookingId: p.bookingId,
            invoiceId: p.invoiceId,
          }),
          bookingId: p.bookingId ?? null,
          invoiceId: p.invoiceId ?? null,
          invoiceNumber: invoice?.number ?? null,
          stay: b
            ? {
                pets: pets.map((x) => x.name),
                checkIn: b.checkIn,
                checkOut: b.checkOut,
              }
            : null,
        };
      }),
    );
    return { payments: rows, creditPaise: await creditOf(ctx, customerId) };
  },
});

/** Pays money back, or keeps it as the customer's credit. */
export const create = mutation({
  args: {
    kind: v.union(v.literal("refund"), v.literal("credit")),
    customerId: v.id("customers"),
    bookingId: v.optional(v.id("bookings")),
    invoiceId: v.optional(v.id("invoices")),
    paymentId: v.optional(v.id("payments")),
    amountPaise: v.number(),
    method: v.optional(refundMethodValidator),
    reason: v.string(),
    date: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    const customer = await ctx.db.get("customers", args.customerId);
    if (!customer) throw new ConvexError("That customer is gone.");

    let { bookingId, invoiceId } = args;
    let payment: Doc<"payments"> | null = null;
    if (args.paymentId) {
      payment = await ctx.db.get("payments", args.paymentId);
      if (!payment) throw new ConvexError("That payment is gone.");
      if (payment.customerId && payment.customerId !== args.customerId)
        throw new ConvexError("That payment is from someone else.");
      if (payment.method === "credit")
        throw new ConvexError("That payment was made from credit.");
      bookingId = payment.bookingId ?? bookingId;
      invoiceId = payment.invoiceId ?? invoiceId;
    }
    const booking = bookingId ? await ctx.db.get("bookings", bookingId) : null;
    if (bookingId && !booking) throw new ConvexError("That booking is gone.");
    if (booking && booking.customerId !== args.customerId)
      throw new ConvexError("That booking is someone else's.");
    const invoice = invoiceId ? await ctx.db.get("invoices", invoiceId) : null;
    if (invoiceId && !invoice) throw new ConvexError("That invoice is gone.");
    if (invoice && invoice.customerId !== args.customerId)
      throw new ConvexError("That invoice is someone else's.");

    const amount = args.amountPaise;
    if (!Number.isInteger(amount) || amount <= 0)
      throw new ConvexError("Enter an amount above zero.");
    if (amount > MAX_PAISE)
      throw new ConvexError("That amount looks too big. Check it again.");
    if (!isIsoDate(args.date)) throw new ConvexError("Pick the day.");
    if (args.date > todayIst())
      throw new ConvexError("The day can't be in the future.");
    const reason = args.reason.trim();
    if (!reason) throw new ConvexError("Say why, in a few words.");
    if (reason.length > 300) throw new ConvexError("Keep the reason short.");

    if (args.kind === "refund" && !args.method)
      throw new ConvexError("Pick how the money went back.");
    if (args.kind === "credit" && args.method)
      throw new ConvexError(
        "A credit note stays with us, so it has no method.",
      );
    // A goodwill credit note, tied to nothing, has no limit but the typo one.
    if (args.kind === "refund" || payment || booking || invoice) {
      const left = leftToGiveBack(
        await paymentsOf(ctx, args.customerId),
        await refundsOf(ctx, args.customerId),
        { payment, bookingId, invoiceId },
      );
      const what = payment
        ? "that payment"
        : booking
          ? "this stay"
          : invoice
            ? "this invoice"
            : customer.name;
      if (amount > left)
        throw new ConvexError(
          left === 0
            ? `Nothing is left to give back on ${what}.`
            : `Only ${formatInr(left)} is left to give back on ${what}.`,
        );
    }

    const last = await ctx.db
      .query("refunds")
      .withIndex("by_kind_number", (q) => q.eq("kind", args.kind))
      .order("desc")
      .first();
    return ctx.db.insert("refunds", {
      kind: args.kind,
      number: (last?.number ?? 0) + 1,
      customerId: args.customerId,
      bookingId: bookingId,
      invoiceId: invoiceId,
      paymentId: args.paymentId,
      amountPaise: amount,
      method: args.kind === "refund" ? args.method : undefined,
      reason,
      date: args.date,
      createdBy: me.id,
      createdByName: me.name,
    });
  },
});

/** Takes back a refund or credit note noted by mistake. */
export const remove = mutation({
  args: { id: v.id("refunds") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const r = await ctx.db.get("refunds", id);
    if (!r) throw new ConvexError("That's already gone.");
    if (r.kind === "credit") {
      const left = await creditOf(ctx, r.customerId);
      if (left < r.amountPaise)
        throw new ConvexError(
          "Some of this credit has been spent. Remove those payments first.",
        );
    }
    await ctx.db.delete("refunds", id);
  },
});
