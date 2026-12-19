import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { isIsoDate, todayIst } from "./lib/dates";
import { MAX_PAISE } from "./payments";
import { refundMethodValidator } from "./schema";

export const expenseCategoryValidator = v.union(
  v.literal("food"),
  v.literal("supplies"),
  v.literal("salary"),
  v.literal("rent"),
  v.literal("utilities"),
  v.literal("vet"),
  v.literal("repairs"),
  v.literal("marketing"),
  v.literal("other"),
);

/** Money spent between two days, newest first. Admins only. */
export const list = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new ConvexError("Bad dates.");
    return ctx.db
      .query("expenses")
      .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
      .order("desc")
      .take(2000);
  },
});

/** Notes down money spent. */
export const add = mutation({
  args: {
    title: v.string(),
    category: expenseCategoryValidator,
    amountPaise: v.number(),
    method: refundMethodValidator,
    date: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    const title = args.title.trim();
    if (!title) throw new ConvexError("Say what it was for.");
    if (title.length > 120) throw new ConvexError("Keep the title short.");
    if (!Number.isInteger(args.amountPaise) || args.amountPaise <= 0)
      throw new ConvexError("Enter an amount above zero.");
    if (args.amountPaise > MAX_PAISE)
      throw new ConvexError("That amount looks too big. Check it again.");
    if (!isIsoDate(args.date))
      throw new ConvexError("Pick the day it was paid.");
    if (args.date > todayIst())
      throw new ConvexError("The day can't be in the future.");
    const note = args.note?.trim();
    if (note && note.length > 300)
      throw new ConvexError("Keep the note short.");
    return ctx.db.insert("expenses", {
      date: args.date,
      title,
      category: args.category,
      amountPaise: args.amountPaise,
      method: args.method,
      note: note || undefined,
      createdBy: me.id,
      createdByName: me.name,
    });
  },
});

/** Takes back an expense noted by mistake. */
export const remove = mutation({
  args: { id: v.id("expenses") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const e = await ctx.db.get("expenses", id);
    if (!e) throw new ConvexError("That expense is already gone.");
    await ctx.db.delete("expenses", id);
  },
});
