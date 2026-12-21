import type { MutationCtx } from "../_generated/server";

/**
 * A payment's own ID: "PAY" and eight random digits, e.g. PAY48271936.
 * Random so it says nothing about how many payments there are, and
 * checked against the ones already given so no two match.
 */
export async function newPaymentRef(ctx: MutationCtx): Promise<string> {
  for (;;) {
    const ref = `PAY${Math.floor(10_000_000 + Math.random() * 90_000_000)}`;
    const taken = await ctx.db
      .query("payments")
      .withIndex("by_ref", (q) => q.eq("ref", ref))
      .first();
    if (!taken) return ref;
  }
}
