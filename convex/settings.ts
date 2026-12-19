import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import { requireAdmin, requireStaff } from "./lib/auth";

export async function readSettings(ctx: QueryCtx) {
  const row = await ctx.db.query("settings").first();
  return (
    row ?? {
      businessName: "Risho's Paw Lounge",
      phone: undefined,
      address: undefined,
      capacity: undefined,
      checkInTime: "11:00",
      checkOutTime: "10:00",
    }
  );
}

export const get = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    return await readSettings(ctx);
  },
});

export const setCapacity = mutation({
  args: { capacity: v.optional(v.number()) },
  handler: async (ctx, { capacity }) => {
    await requireAdmin(ctx);
    if (
      capacity !== undefined &&
      (!Number.isInteger(capacity) || capacity < 1 || capacity > 500)
    ) {
      throw new ConvexError("Capacity should be a whole number from 1 to 500.");
    }
    const row = await ctx.db.query("settings").first();
    if (row) await ctx.db.patch("settings", row._id, { capacity });
    else
      await ctx.db.insert("settings", {
        ...(await readSettings(ctx)),
        capacity,
      });
  },
});
