import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import { requireRole } from "./lib/auth";

export const DEFAULT_SETTINGS = {
  businessName: "Pet Boarding",
  capacity: 20,
  checkInTime: "11:00",
  checkOutTime: "10:00",
};

export async function readSettings(ctx: QueryCtx) {
  const row = await ctx.db.query("settings").first();
  return row ?? { ...DEFAULT_SETTINGS, phone: undefined, address: undefined };
}

/** Public: business name and hours are shown on the landing page. */
export const get = query({
  args: {},
  handler: async (ctx) => {
    return await readSettings(ctx);
  },
});

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const update = mutation({
  args: {
    businessName: v.string(),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    capacity: v.number(),
    checkInTime: v.string(),
    checkOutTime: v.string(),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, ["owner"]);
    const businessName = args.businessName.trim();
    if (!businessName) throw new ConvexError("Business name can't be empty.");
    if (!Number.isInteger(args.capacity) || args.capacity < 1 || args.capacity > 1000) {
      throw new ConvexError("Capacity must be a whole number between 1 and 1000.");
    }
    if (!TIME.test(args.checkInTime) || !TIME.test(args.checkOutTime)) {
      throw new ConvexError("Times must be in HH:MM format.");
    }
    const value = {
      businessName,
      phone: args.phone?.trim() || undefined,
      address: args.address?.trim() || undefined,
      capacity: args.capacity,
      checkInTime: args.checkInTime,
      checkOutTime: args.checkOutTime,
    };
    const row = await ctx.db.query("settings").first();
    if (row) await ctx.db.replace("settings", row._id, value);
    else await ctx.db.insert("settings", value);
  },
});
