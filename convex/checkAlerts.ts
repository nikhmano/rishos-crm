import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import { SCHEDULE, clockOf, deadlineOf, istNow } from "./lib/schedule";
import { staff } from "../src/lib/staff";

// Owners and the developer hear when the daily schedule slips: a box ticked
// after its deadline, or a slot nobody ticked at all.

const ADMINS = staff.filter((s) => s.access === "admin").map((s) => s.id);
const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;

async function adminSubs(ctx: QueryCtx) {
  const subs = await ctx.db.query("pushSubs").take(1000);
  return subs
    .filter((s) => s.staffId !== undefined && ADMINS.includes(s.staffId))
    .map((s) => ({
      _id: s._id,
      endpoint: s.endpoint,
      p256dh: s.p256dh,
      auth: s.auth,
    }));
}

/** Who was clocked in at a given minute of a day. */
async function onDuty(ctx: QueryCtx, date: string, min: number) {
  const at = Date.parse(`${date}T00:00:00+05:30`) + min * 60_000;
  const rows = await ctx.db
    .query("attendance")
    .withIndex("by_date", (q) => q.eq("date", date))
    .take(100);
  return rows
    .filter(
      (r) => r.clockIn <= at && (r.clockOut === undefined || r.clockOut >= at),
    )
    .map((r) => first(r.staffName));
}

/** A late tick, for push.lateTick. Null if it was undone since. */
export const lateJob = internalQuery({
  args: { checkId: v.id("dailyChecks") },
  handler: async (ctx, { checkId }) => {
    const check = await ctx.db.get("dailyChecks", checkId);
    if (!check) return null;
    const subs = await adminSubs(ctx);
    if (subs.length === 0) return null;
    const pet = await ctx.db.get("pets", check.petId);
    const slot = SCHEDULE.find((t) => t.key === check.task);
    const { date, min } = istNow(check._creationTime);
    const when =
      date === check.date ? clockOf(min) : `${clockOf(min)} on ${date}`;
    return {
      subs,
      title: `Ticked late: ${slot?.title ?? check.task}`,
      body: `${pet?.name ?? "A pet"}: ticked by ${first(check.staffName)} at ${when}. Due by ${clockOf(deadlineOf(check.task))}.`,
      tag: `late-${check._id}`,
    };
  },
});

export const subsForAdmins = internalQuery({
  args: {},
  handler: (ctx) => adminSubs(ctx),
});

/**
 * Runs every few minutes. For each slot whose deadline just passed, lists the
 * pets nobody ticked and who was on duty, and tells the owners. Each slot is
 * looked at once a day; only deadlines in the last 30 minutes count, so a
 * restart never sends a morning's worth at once.
 */
export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    const { date, min } = istNow();
    const due = SCHEDULE.filter((t) => {
      const d = deadlineOf(t.key);
      return d <= min && d > min - 30;
    });
    if (due.length === 0) return 0;

    // Everyone checked in, overdue pets too: they still need feeding.
    const stays = await ctx.db
      .query("bookings")
      .withIndex("by_status_checkIn", (q) =>
        q.eq("status", "checked_in").lte("checkIn", date),
      )
      .take(500);
    const petIds = stays.flatMap((b) => b.petIds) as Id<"pets">[];
    const ticks = await ctx.db
      .query("dailyChecks")
      .withIndex("by_date", (q) => q.eq("date", date))
      .take(5000);

    let sent = 0;
    for (const t of due) {
      const seen = await ctx.db
        .query("checkAlerts")
        .withIndex("by_date_task", (q) => q.eq("date", date).eq("task", t.key))
        .first();
      if (seen) continue;
      await ctx.db.insert("checkAlerts", { date, task: t.key });

      const done = new Set(
        ticks.filter((c) => c.task === t.key).map((c) => c.petId),
      );
      const missed: string[] = [];
      for (const id of petIds) {
        if (done.has(id)) continue;
        const pet = await ctx.db.get("pets", id);
        if (pet) missed.push(pet.name);
      }
      if (missed.length === 0) continue;

      const duty = await onDuty(ctx, date, t.at);
      const names =
        missed.length <= 4
          ? missed.join(", ")
          : `${missed.slice(0, 3).join(", ")} and ${missed.length - 3} more`;
      await ctx.scheduler.runAfter(0, internal.push.toAdmins, {
        title: `Not ticked: ${t.title}`,
        body: `${names}. Due by ${clockOf(deadlineOf(t.key))}. ${
          duty.length
            ? `On duty: ${duty.join(", ")}.`
            : "No one was clocked in."
        }`,
        tag: `missed-${date}-${t.key}`,
        url: "/bookings",
      });
      sent++;
    }
    return sent;
  },
});
