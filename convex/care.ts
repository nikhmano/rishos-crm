import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireStaff } from "./lib/auth";
import { isIsoDate } from "./lib/dates";
import { slotValidator } from "./schema";

/** Ticks a round (meal, walk, meds) on or off for one pet. */
export const toggle = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    date: v.string(),
    kind: v.union(
      v.literal("meal"),
      v.literal("walk"),
      v.literal("medication"),
    ),
    slot: slotValidator,
  },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(args.date)) throw new ConvexError("Bad date.");
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!booking || !booking.petIds.includes(args.petId)) {
      throw new ConvexError("That pet isn't on this booking.");
    }
    if (booking.status !== "checked_in")
      throw new ConvexError("Check the pet in first.");

    const logs = await ctx.db
      .query("careLogs")
      .withIndex("by_booking", (q) => q.eq("bookingId", args.bookingId))
      .take(1000);
    const done = logs.find(
      (l) =>
        l.petId === args.petId &&
        l.date === args.date &&
        l.kind === args.kind &&
        l.slot === args.slot,
    );
    if (done) {
      await ctx.db.delete("careLogs", done._id);
      return false;
    }
    const id = await ctx.db.insert("careLogs", {
      ...args,
      staffId: me.id,
      staffName: me.name,
    });
    // A short wait, so a tick undone by mistake never reaches the parent.
    await ctx.scheduler.runAfter(30_000, internal.push.careDone, {
      careLogId: id,
    });
    return true;
  },
});

/** A free-text update or an incident report about one pet. */
export const note = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    date: v.string(),
    kind: v.union(v.literal("note"), v.literal("incident")),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    const note = args.note.trim();
    if (!note) throw new ConvexError("Write something first.");
    if (note.length > 2000)
      throw new ConvexError("That's too long. Keep it under 2000 letters.");
    if (!isIsoDate(args.date)) throw new ConvexError("Bad date.");
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!booking || !booking.petIds.includes(args.petId)) {
      throw new ConvexError("That pet isn't on this booking.");
    }
    await ctx.db.insert("careLogs", {
      ...args,
      note,
      staffId: me.id,
      staffName: me.name,
    });
  },
});

export const remove = mutation({
  args: { logId: v.id("careLogs") },
  handler: async (ctx, { logId }) => {
    const me = await requireStaff(ctx);
    const log = await ctx.db.get("careLogs", logId);
    if (!log) return;
    if (log.staffId !== me.id && me.access !== "admin") {
      throw new ConvexError(
        "Only the person who wrote it, or an admin, can delete it.",
      );
    }
    await ctx.db.delete("careLogs", logId);
  },
});
