import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireRole } from "./lib/auth";
import { speciesValidator } from "./schema";

/** Public: active services and prices, for the booking form and landing page. */
export const listActive = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query("services")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(50);
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["owner"]);
    const rows = await ctx.db.query("services").take(100);
    return rows.sort((a, b) => a.sortOrder - b.sortOrder);
  },
});

const serviceFields = {
  name: v.string(),
  description: v.optional(v.string()),
  pricePaise: v.number(),
  unit: v.union(v.literal("night"), v.literal("day")),
  species: v.array(speciesValidator),
  active: v.boolean(),
};

function validate(args: { name: string; pricePaise: number; species: unknown[] }) {
  if (!args.name.trim()) throw new ConvexError("Give the service a name.");
  if (!Number.isInteger(args.pricePaise) || args.pricePaise < 100) {
    throw new ConvexError("Price must be at least ₹1.");
  }
  if (args.species.length === 0) throw new ConvexError("Pick at least one species.");
}

export const create = mutation({
  args: serviceFields,
  handler: async (ctx, args) => {
    await requireRole(ctx, ["owner"]);
    validate(args);
    const last = await ctx.db.query("services").order("desc").first();
    return await ctx.db.insert("services", {
      ...args,
      name: args.name.trim(),
      description: args.description?.trim() || undefined,
      sortOrder: (last?.sortOrder ?? 0) + 1,
    });
  },
});

export const update = mutation({
  args: { serviceId: v.id("services"), ...serviceFields },
  handler: async (ctx, { serviceId, ...args }) => {
    await requireRole(ctx, ["owner"]);
    validate(args);
    const existing = await ctx.db.get("services", serviceId);
    if (!existing) throw new ConvexError("Service not found.");
    await ctx.db.patch("services", serviceId, {
      ...args,
      name: args.name.trim(),
      description: args.description?.trim() || undefined,
    });
  },
});
