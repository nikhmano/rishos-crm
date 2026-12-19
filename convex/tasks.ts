import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { makeEnricher, touching } from "./bookings";
import { requireStaff } from "./lib/auth";
import { isIsoDate } from "./lib/dates";

const statusValidator = v.union(
  v.literal("todo"),
  v.literal("doing"),
  v.literal("done"),
);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Is this stay's pet on site on `date`, as far as the board is concerned? */
function hereOn(
  b: Doc<"bookings">,
  unit: "night" | "day",
  date: string,
  today: string,
) {
  if (b.checkIn > date) return false;
  // Overnight stays leave in the morning, so the last day has no rounds.
  const lastDay = unit === "night" ? b.checkOut > date : b.checkOut >= date;
  if (b.status === "checked_in") return lastDay || date <= today; // overstaying pets are still here
  if (b.status === "booked")
    return date >= today && (b.checkIn === date || lastDay);
  if (b.status === "checked_out") return lastDay && date < today;
  return false;
}

/**
 * One day's to-do board: the pets here that day with their care rounds, and
 * the jobs the team added. `today` comes from the client so the query stays pure.
 */
export const board = query({
  args: { date: v.string(), today: v.string() },
  handler: async (ctx, { date, today }) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(date) || !isIsoDate(today))
      throw new ConvexError("Bad date.");
    const enrich = makeEnricher(ctx, me);

    const [stays, logs, tasks] = await Promise.all([
      touching(ctx, date, date).then((rows) => Promise.all(rows.map(enrich))),
      ctx.db
        .query("careLogs")
        .withIndex("by_date", (q) => q.eq("date", date))
        .take(3000),
      ctx.db
        .query("tasks")
        .withIndex("by_date", (q) => q.eq("date", date))
        .take(500),
    ]);

    return {
      date,
      stays: stays
        .filter(
          (s) => s.pets.length > 0 && hereOn(s, s.service.unit, date, today),
        )
        .sort(
          (a, b) =>
            a.checkIn.localeCompare(b.checkIn) ||
            a._creationTime - b._creationTime,
        ),
      logs: logs.filter((l) => l.kind !== "note" && l.kind !== "incident"),
      tasks,
    };
  },
});

function clean(text: string | undefined, max: number, what: string) {
  const t = text?.trim();
  if (!t) return undefined;
  if (t.length > max)
    throw new ConvexError(`${what} is too long. Keep it under ${max} letters.`);
  return t;
}

export const create = mutation({
  args: {
    date: v.string(),
    title: v.string(),
    kind: v.union(v.literal("pet"), v.literal("facility")),
    petId: v.optional(v.id("pets")),
    bookingId: v.optional(v.id("bookings")),
    time: v.optional(v.string()),
    assignee: v.optional(v.string()),
    note: v.optional(v.string()),
    // Only used to put a deleted task back where it was.
    status: v.optional(statusValidator),
  },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(args.date)) throw new ConvexError("Bad date.");
    const title = clean(args.title, 120, "The task");
    if (!title) throw new ConvexError("Say what needs doing.");
    if (args.time && !HHMM.test(args.time)) throw new ConvexError("Bad time.");
    const assignee = clean(args.assignee, 40, "The name");

    let petId = args.kind === "pet" ? args.petId : undefined;
    let bookingId = args.kind === "pet" ? args.bookingId : undefined;
    if (petId || bookingId) {
      if (!petId || !bookingId) throw new ConvexError("Pick the pet again.");
      const booking = await ctx.db.get("bookings", bookingId);
      if (!booking || !booking.petIds.includes(petId)) {
        throw new ConvexError("That pet isn't on this booking.");
      }
    } else {
      petId = undefined;
      bookingId = undefined;
    }

    const status = args.status ?? "todo";
    return await ctx.db.insert("tasks", {
      date: args.date,
      title,
      kind: args.kind,
      petId,
      bookingId,
      time: args.time || undefined,
      assignee,
      status,
      note: clean(args.note, 500, "The note"),
      ...(status === "done" ? { doneBy: me.id, doneByName: me.name } : {}),
      createdBy: me.id,
    });
  },
});

export const setStatus = mutation({
  args: { taskId: v.id("tasks"), status: statusValidator },
  handler: async (ctx, { taskId, status }) => {
    const me = await requireStaff(ctx);
    const task = await ctx.db.get("tasks", taskId);
    if (!task) throw new ConvexError("That task was deleted.");
    if (task.status === status) return;
    await ctx.db.patch("tasks", taskId, {
      status,
      doneBy: status === "done" ? me.id : undefined,
      doneByName: status === "done" ? me.name : undefined,
    });
  },
});

export const assign = mutation({
  args: { taskId: v.id("tasks"), assignee: v.union(v.string(), v.null()) },
  handler: async (ctx, { taskId, assignee }) => {
    await requireStaff(ctx);
    const task = await ctx.db.get("tasks", taskId);
    if (!task) throw new ConvexError("That task was deleted.");
    await ctx.db.patch("tasks", taskId, {
      assignee: clean(assignee ?? undefined, 40, "The name"),
    });
  },
});

export const remove = mutation({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    await requireStaff(ctx);
    const task = await ctx.db.get("tasks", taskId);
    if (!task) return;
    await ctx.db.delete("tasks", taskId);
  },
});
