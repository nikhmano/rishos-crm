import { firstName } from "../src/lib/staff";
import { v } from "convex/values";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { requireParent } from "./lib/parentAuth";

// How long "typing" stays up after the last key press.
const HOLD_MS = 5000;
type Who = "team" | "parent";

async function set(
  ctx: MutationCtx,
  customerId: Id<"customers">,
  who: Who,
  name: string,
  on: boolean,
) {
  const row = await ctx.db
    .query("typing")
    .withIndex("by_customer_who", (q) =>
      q.eq("customerId", customerId).eq("who", who),
    )
    .unique();
  const until = on ? Date.now() + HOLD_MS : 0;
  if (row) await ctx.db.patch("typing", row._id, { until, name });
  else if (on) await ctx.db.insert("typing", { customerId, who, name, until });
}

async function get(ctx: QueryCtx, customerId: Id<"customers">, who: Who) {
  const row = await ctx.db
    .query("typing")
    .withIndex("by_customer_who", (q) =>
      q.eq("customerId", customerId).eq("who", who),
    )
    .unique();
  // The screen compares "until" with its own clock, so this never goes stale.
  return row && row.until > 0 ? { name: row.name, until: row.until } : null;
}

/** Someone on the team is writing to this family (or stopped). */
export const team = mutation({
  args: { customerId: v.id("customers"), on: v.boolean() },
  handler: async (ctx, { customerId, on }) => {
    const me = await requireStaff(ctx);
    await set(ctx, customerId, "team", firstName(me.name), on);
  },
});

/** The parent is writing to the team (or stopped). */
export const parent = mutation({
  args: { on: v.boolean() },
  handler: async (ctx, { on }) => {
    const { customer } = await requireParent(ctx);
    await set(ctx, customer._id, "parent", customer.name.split(" ")[0], on);
  },
});

/** For the team's chat screen: is the parent typing? */
export const parentState = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    await requireStaff(ctx);
    return get(ctx, customerId, "parent");
  },
});

/** For the parent app: is someone on the team typing? */
export const teamState = query({
  args: {},
  handler: async (ctx) => {
    const { customer } = await requireParent(ctx);
    return get(ctx, customer._id, "team");
  },
});
