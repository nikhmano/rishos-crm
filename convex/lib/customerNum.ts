import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** "RPLC001", "RPLC042", and past 999 simply "RPLC1000". */
export const customerCode = (num: number | undefined) =>
  num ? `RPLC${String(num).padStart(3, "0")}` : undefined;

/** The next free customer number: one past the highest ever given. */
export async function nextCustomerNum(ctx: MutationCtx) {
  const top = await ctx.db
    .query("customers")
    .withIndex("by_num")
    .order("desc")
    .first();
  return (top?.num ?? 0) + 1;
}

/**
 * A customer gets their ID when they convert: at their first booking. Those
 * who only asked or visited have none. Once given it never changes.
 */
export async function giveCustomerNum(
  ctx: MutationCtx,
  customerId: Id<"customers">,
) {
  const c = await ctx.db.get("customers", customerId);
  if (!c || c.num) return;
  await ctx.db.patch("customers", customerId, {
    num: await nextCustomerNum(ctx),
  });
}
