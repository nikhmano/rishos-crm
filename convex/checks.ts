import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { requireStaff } from "./lib/auth";
import { isIsoDate } from "./lib/dates";
import { TASK_KEYS, deadlineOf, istNow } from "./lib/schedule";

/** Every tick on the daily schedule for one day. */
export const day = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    await requireStaff(ctx);
    if (!isIsoDate(date)) throw new ConvexError("Bad date.");
    return await ctx.db
      .query("dailyChecks")
      .withIndex("by_date", (q) => q.eq("date", date))
      .take(3000);
  },
});

/** Ticks one task on or off for one pet. */
export const toggle = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    date: v.string(),
    task: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(args.date)) throw new ConvexError("Bad date.");
    if (!TASK_KEYS.includes(args.task)) throw new ConvexError("Unknown task.");
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!booking || !booking.petIds.includes(args.petId))
      throw new ConvexError("That pet isn't on this booking.");
    if (booking.status !== "checked_in")
      throw new ConvexError("Check the pet in first.");

    const done = await ctx.db
      .query("dailyChecks")
      .withIndex("by_pet_date", (q) =>
        q.eq("petId", args.petId).eq("date", args.date).eq("task", args.task),
      )
      .first();
    // Breakfast and dinner also tick the meal on the parent's home screen.
    const meal =
      args.task === "breakfast" ? "am" : args.task === "dinner" ? "pm" : null;
    const mealLog = meal
      ? (
          await ctx.db
            .query("careLogs")
            .withIndex("by_booking", (q) => q.eq("bookingId", args.bookingId))
            .take(1000)
        ).find(
          (l) =>
            l.petId === args.petId &&
            l.date === args.date &&
            l.kind === "meal" &&
            l.slot === meal,
        )
      : undefined;

    if (done) {
      await ctx.db.delete("dailyChecks", done._id);
      if (mealLog) await ctx.db.delete("careLogs", mealLog._id);
      return false;
    }
    const id = await ctx.db.insert("dailyChecks", {
      ...args,
      staffId: me.id,
      staffName: me.name,
    });
    if (meal && !mealLog)
      await ctx.db.insert("careLogs", {
        bookingId: args.bookingId,
        petId: args.petId,
        date: args.date,
        kind: "meal",
        slot: meal,
        staffId: me.id,
        staffName: me.name,
      });
    // A short wait, so a tick undone by mistake never reaches the parent.
    await ctx.scheduler.runAfter(30_000, internal.push.checkDone, {
      checkId: id,
    });
    // Past the slot's deadline: the owners hear who ticked it and when.
    const now = istNow();
    if (
      args.date < now.date ||
      (args.date === now.date && now.min > deadlineOf(args.task))
    )
      await ctx.scheduler.runAfter(30_000, internal.push.lateTick, {
        checkId: id,
      });
    return true;
  },
});
