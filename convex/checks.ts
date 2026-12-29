import { ConvexError, v, type Infer } from "convex/values";
import { mediaValidator } from "./schema";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { checkMedia, mediaLine } from "./media";
import { requireStaff } from "./lib/auth";
import { isIsoDate } from "./lib/dates";
import {
  SCHEDULE,
  TASK_KEYS,
  deadlineOf,
  istNow,
  mediaOf,
} from "./lib/schedule";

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

type Tick = {
  bookingId: Id<"bookings">;
  petId: Id<"pets">;
  date: string;
  task: string;
};
type Who = { id: string; name: string };

async function checked(ctx: MutationCtx, args: Tick) {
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
    args.task === "breakfast"
      ? ("am" as const)
      : args.task === "dinner"
        ? ("pm" as const)
        : null;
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
  return { done, meal, mealLog };
}

/** Saves the tick. `quiet` skips the parent's ping: a photo says it better. */
async function tickOn(
  ctx: MutationCtx,
  me: Who,
  args: Tick,
  state: Awaited<ReturnType<typeof checked>>,
  quiet: boolean,
) {
  const id = await ctx.db.insert("dailyChecks", {
    ...args,
    staffId: me.id,
    staffName: me.name,
  });
  if (state.meal && !state.mealLog)
    await ctx.db.insert("careLogs", {
      bookingId: args.bookingId,
      petId: args.petId,
      date: args.date,
      kind: "meal",
      slot: state.meal,
      staffId: me.id,
      staffName: me.name,
    });
  // A short wait, so a tick undone by mistake never reaches the parent.
  if (!quiet)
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
}

/**
 * A slot that needs a photo or video: it goes to the parent's app as an update
 * and the slot is ticked in the same step, so one never happens without the
 * other. Also used by the phone that scanned the QR code.
 */
export async function tickWithPhoto(
  ctx: MutationCtx,
  me: Who,
  args: Tick,
  file: Infer<typeof mediaValidator>,
) {
  const want = mediaOf(args.task);
  if (!want) throw new ConvexError("That slot doesn't take a photo.");
  if (file.kind !== want)
    throw new ConvexError(`This slot needs a ${want}, not a ${file.kind}.`);
  const state = await checked(ctx, args);
  const media = await checkMedia(ctx, [file]);
  const pet = await ctx.db.get("pets", args.petId);
  const slot = SCHEDULE.find((t) => t.key === args.task);
  const updateId = await ctx.db.insert("petUpdates", {
    bookingId: args.bookingId,
    petIds: [args.petId],
    date: args.date,
    tags: [
      args.task === "breakfast" || args.task === "dinner"
        ? "Meal"
        : args.task === "play_pm"
          ? "Playtime"
          : "Walk",
    ],
    message: `${slot?.title ?? "Update"}: ${mediaLine(media, pet?.name ?? "your pet").toLowerCase()}`,
    media,
    sentBy: me.id,
    sentByName: me.name,
  });
  await ctx.scheduler.runAfter(0, internal.push.updateSent, { updateId });
  if (!state.done) await tickOn(ctx, me, args, state, true);
}

/** Ticks a photo slot from the signed-in person's own phone or computer. */
export const tickPhoto = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    date: v.string(),
    task: v.string(),
    media: mediaValidator,
  },
  handler: async (ctx, { media, ...args }) => {
    const me = await requireStaff(ctx);
    await tickWithPhoto(ctx, me, args, media);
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
    const state = await checked(ctx, args);
    if (state.done) {
      await ctx.db.delete("dailyChecks", state.done._id);
      if (state.mealLog) await ctx.db.delete("careLogs", state.mealLog._id);
      return false;
    }
    if (mediaOf(args.task))
      throw new ConvexError("Add the photo first, then it ticks by itself.");
    await tickOn(ctx, me, args, state, false);
    return true;
  },
});
