import { v } from "convex/values";
import type { Line } from "./prices";

/** A discount the desk types in: a percent off, or an amount off in paise. */
export const discountValidator = v.object({
  kind: v.union(v.literal("percent"), v.literal("amount")),
  value: v.number(),
});
export type Discount = typeof discountValidator.type;

/**
 * The minus line for a discount on a bill that comes to `beforePaise`.
 * Throws a plain message when it doesn't add up, so the panel and the
 * server agree.
 */
export function discountLine(d: Discount, beforePaise: number): Line {
  if (!Number.isInteger(d.value) || d.value <= 0)
    throw new Error("The discount looks wrong.");
  if (d.kind === "percent" && d.value > 100)
    throw new Error("A discount can't be more than 100%.");
  const off =
    d.kind === "percent" ? Math.round((beforePaise * d.value) / 100) : d.value;
  if (off <= 0) throw new Error("Add something before giving a discount.");
  if (off > beforePaise) throw new Error("The discount is more than the bill.");
  return {
    itemId: "discount",
    name: d.kind === "percent" ? `Discount ${d.value}%` : "Discount",
    qty: 1,
    amountPaise: -off,
  };
}
