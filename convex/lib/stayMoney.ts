import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * How much of one payment settles the stay itself.
 *
 * Things bought on the side (ear cleaning, a bath) are paid for by the same
 * payment, so they never bring the stay down. A discount or offer on the bill
 * is money we chose not to take, so the stay line counts in full.
 */
export function towardsStay(
  p: Pick<Doc<"payments">, "amountPaise" | "items" | "_creationTime">,
  b: Pick<Doc<"bookings">, "checkedInAt">,
): number {
  // A plain amount with no list is money for the stay.
  if (!p.items || p.items.length === 0) return p.amountPaise;
  const sum = (id: string) =>
    p
      .items!.filter((l) => l.itemId === id)
      .reduce((s, l) => s + l.amountPaise, 0);
  const stay = sum("stay");
  if (stay > 0) return stay;
  // Before the stay could be paid ahead of arrival, an advance had to be typed
  // in as "Other", saved as "custom". Those count. New ones are saved as
  // "other" and are extras.
  const before = !b.checkedInAt || p._creationTime < b.checkedInAt;
  return before ? Math.min(sum("custom"), p.amountPaise) : 0;
}

/** What's been settled on a stay so far, out of its own price. */
export async function settledOnStay(
  ctx: QueryCtx,
  b: Doc<"bookings">,
): Promise<number> {
  const rows = await ctx.db
    .query("payments")
    .withIndex("by_booking", (q) => q.eq("bookingId", b._id as Id<"bookings">))
    .take(200);
  return rows.reduce((s, p) => s + towardsStay(p, b), 0);
}
