import type { MutationCtx } from "../_generated/server";

/** The next pet number: one more than the highest given so far. */
export async function nextPetNum(ctx: MutationCtx): Promise<number> {
  const last = await ctx.db
    .query("pets")
    .withIndex("by_num", (q) => q.gt("num", 0))
    .order("desc")
    .first();
  return (last?.num ?? 0) + 1;
}

/** RPL001 to RPL999, then RPL1000 and on. */
export const petCode = (num: number) => `RPL${String(num).padStart(3, "0")}`;
