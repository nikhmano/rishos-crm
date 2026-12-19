import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireAdmin, requireStaff } from "./lib/auth";

/** What can be booked. Prices only go to admins. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireStaff(ctx);
    const rows = await ctx.db
      .query("services")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(20);
    return rows.map(({ pricePaise, ...rest }) =>
      me.access === "admin" ? { ...rest, pricePaise } : rest,
    );
  },
});

export const setPrice = mutation({
  args: { serviceId: v.id("services"), pricePaise: v.number() },
  handler: async (ctx, { serviceId, pricePaise }) => {
    await requireAdmin(ctx);
    if (
      !Number.isInteger(pricePaise) ||
      pricePaise < 100 ||
      pricePaise > 10_000_000
    ) {
      throw new ConvexError("Price should be between ₹1 and ₹1,00,000.");
    }
    if (!(await ctx.db.get("services", serviceId)))
      throw new ConvexError("Service not found.");
    await ctx.db.patch("services", serviceId, { pricePaise });
  },
});

/** First run: the two things the lounge sells. Prices are left for an admin to fill. */
export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (await ctx.db.query("services").first()) return "already set up";
    await ctx.db.insert("services", {
      name: "Boarding",
      description: "Overnight stay, charged per night",
      unit: "night",
      active: true,
      sortOrder: 1,
    });
    await ctx.db.insert("services", {
      name: "Day care",
      description: "Drop off and pick up the same day",
      unit: "day",
      active: true,
      sortOrder: 2,
    });
    return "added Boarding and Day care";
  },
});

/** The add-on services, priced from the price list. Safe to run again. */
export const addAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const want = [
      { name: "Swimming pool", groups: ["swimming"], sortOrder: 3 },
      {
        name: "Grooming",
        groups: ["dog_grooming", "essentials", "cat_grooming", "bundles"],
        sortOrder: 4,
      },
      { name: "Behaviour and training", groups: ["training"], sortOrder: 5 },
      { name: "Pet vaccination", groups: ["vaccination"], sortOrder: 6 },
      { name: "Pet birthday party", groups: ["party"], sortOrder: 7 },
    ];
    const all = await ctx.db.query("services").take(50);
    for (const w of want) {
      const found = all.find((s) => s.name === w.name);
      if (found) {
        await ctx.db.patch("services", found._id, {
          active: true,
          groups: w.groups,
          sortOrder: w.sortOrder,
          unit: "day",
        });
      } else {
        await ctx.db.insert("services", { ...w, unit: "day", active: true });
      }
    }
    return "done";
  },
});
