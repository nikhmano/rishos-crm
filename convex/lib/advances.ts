import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { markPaid } from "../bookings";
import { normalizePhone } from "./clean";
import { settledOnStay } from "./stayMoney";

type Payment = Doc<"payments">;
type Booking = Doc<"bookings">;

// Day care from the price list: the stay itself, when that's what they booked.
const DAY_CARE = new Set(["half_day", "full_day"]);

/** The advance's list with what it pays of this stay marked as stay money. */
async function asStayMoney(ctx: MutationCtx, p: Payment, b: Booking) {
  const service = await ctx.db.get("services", b.serviceId);
  const booked = new Set((b.extras ?? []).map((x) => x.itemId));
  return p.items?.map((l) => {
    if (l.amountPaise <= 0) return l;
    if (l.itemId === "other" || l.itemId === "custom")
      return { ...l, itemId: "stay", name: "Advance" };
    // Something already on the stay's bill, so it isn't charged again.
    if (
      booked.has(l.itemId) ||
      (service?.unit === "day" && DAY_CARE.has(l.itemId))
    )
      return { ...l, itemId: "stay" };
    return l;
  });
}

/**
 * Moves an advance paid on an enquiry onto the stay it was for: the first one
 * booked after the money came in, or, when the money came later, the latest
 * one still open. Only bookings made after the enquiry count, and only while
 * money is left on them. With no such stay it waits on the enquiry.
 */
async function place(
  ctx: MutationCtx,
  p: Payment,
  lead: Doc<"enquiries">,
  customerId: Id<"customers">,
) {
  // Money already given back, or kept as credit, isn't an advance any more.
  const back = await ctx.db
    .query("refunds")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .take(1000);
  if (back.some((r) => r.paymentId === p._id)) return null;

  const stays = (
    await ctx.db
      .query("bookings")
      .withIndex("by_customer", (q) =>
        q.eq("customerId", customerId).gt("_creationTime", lead._creationTime),
      )
      .take(200)
  ).filter((b) => b.status !== "cancelled");
  const after = stays.filter((b) => b._creationTime > p._creationTime);
  const open = stays
    .filter(
      (b) =>
        b._creationTime <= p._creationTime &&
        (b.status === "booked" || b.status === "checked_in"),
    )
    .reverse();
  for (const b of [...after, ...open]) {
    const left =
      b.totalPaise === undefined
        ? null
        : b.totalPaise - (await settledOnStay(ctx, b));
    if (left !== null && left <= 0) continue;
    const items = await asStayMoney(ctx, p, b);
    // Only things bought on the side: nothing of it pays for this stay.
    if (items?.length && !items.some((l) => l.itemId === "stay")) continue;
    await ctx.db.patch("payments", p._id, {
      bookingId: b._id,
      customerId,
      enquiryId: undefined,
      fromEnquiryId: lead._id,
      items,
    });
    await markPaid(ctx, b._id);
    return b._id;
  }
  return null;
}

/** After a booking is saved: brings over what they paid as an enquiry. */
export async function placeAdvances(
  ctx: MutationCtx,
  customerId: Id<"customers">,
) {
  const customer = await ctx.db.get("customers", customerId);
  if (!customer) return;
  const phones = new Set(
    [customer.phone, customer.altPhone ?? ""]
      .map(normalizePhone)
      .filter((n) => n.length >= 10),
  );
  for (const phone of phones) {
    const leads = await ctx.db
      .query("enquiries")
      .withIndex("by_phone", (q) => q.eq("phone", phone))
      .take(50);
    for (const lead of leads) {
      const paid = await ctx.db
        .query("payments")
        .withIndex("by_enquiry", (q) => q.eq("enquiryId", lead._id))
        .take(50);
      for (const p of paid) await place(ctx, p, lead, customerId);
    }
  }
}

/** After money comes in on an enquiry: they may have booked already. */
export async function placeAdvance(
  ctx: MutationCtx,
  paymentId: Id<"payments">,
) {
  const p = await ctx.db.get("payments", paymentId);
  const lead = p?.enquiryId ? await ctx.db.get("enquiries", p.enquiryId) : null;
  if (!p || !lead) return null;
  const customer = await ctx.db
    .query("customers")
    .withIndex("by_phone", (q) => q.eq("phone", normalizePhone(lead.phone)))
    .first();
  return customer ? place(ctx, p, lead, customer._id) : null;
}
