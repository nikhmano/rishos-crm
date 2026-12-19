import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { leaveKindValidator } from "./schema";
import { requireStaff } from "./lib/auth";
import { addDays, diffDays, isIsoDate, todayIst } from "./lib/dates";

/** Hours for someone with no shift saved yet. */
export const DEFAULT_SHIFT = {
  start: "09:00",
  end: "18:00",
  weekOff: [] as number[],
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_DAYS = 60; // one request can't span more than this
const LOOK_BACK = 30; // days in the past you can still ask for (sick days)

/** 0 = Sunday ... 6 = Saturday, for a "YYYY-MM-DD". */
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

function range(from: string, to: string): string[] {
  const n = diffDays(from, to);
  return Array.from({ length: Math.max(n + 1, 0) }, (_, i) => addDays(from, i));
}

async function shiftOf(ctx: QueryCtx, staffId: string) {
  const row = await ctx.db
    .query("shifts")
    .withIndex("by_staff", (q) => q.eq("staffId", staffId))
    .unique();
  return row ?? { staffId, ...DEFAULT_SHIFT };
}

/** Calendar days from..to, less the person's week offs. */
function leaveDays(from: string, to: string, weekOff: number[]) {
  return range(from, to).filter((d) => !weekOff.includes(weekdayOf(d))).length;
}

/** Approved leave that touches any day in from..to. */
async function approvedAround(ctx: QueryCtx, from: string, to: string) {
  const rows = await ctx.db
    .query("leaves")
    .withIndex("by_from", (q) =>
      q.gte("from", addDays(from, -MAX_DAYS)).lte("from", to),
    )
    .take(1000);
  return rows.filter((l) => l.status === "approved" && l.to >= from);
}

type Off = {
  staffId: string;
  name?: string;
  why: "leave" | "week off";
  kind?: Doc<"leaves">["kind"];
};

/** Who is off on each day from..to: approved leave or their week off. */
async function offOn(ctx: QueryCtx, from: string, to: string) {
  const [leaves, shifts] = await Promise.all([
    approvedAround(ctx, from, to),
    ctx.db.query("shifts").take(200),
  ]);
  return range(from, to).map((date) => {
    const off: Off[] = [];
    for (const l of leaves)
      if (l.from <= date && l.to >= date)
        off.push({
          staffId: l.staffId,
          name: l.staffName,
          why: "leave",
          kind: l.kind,
        });
    for (const s of shifts)
      if (
        s.weekOff.includes(weekdayOf(date)) &&
        !off.some((o) => o.staffId === s.staffId)
      )
        off.push({ staffId: s.staffId, why: "week off" });
    return { date, off };
  });
}

/* ------------------------------------------------------------------ */

/** Everyone's saved hours and week off. People with none use 09:00 to 18:00. */
export const shifts = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    return ctx.db.query("shifts").take(200);
  },
});

export const setShift = mutation({
  args: {
    staffId: v.string(),
    start: v.string(),
    end: v.string(),
    weekOff: v.array(v.number()),
  },
  handler: async (ctx, { staffId, start, end, weekOff }) => {
    const me = await requireStaff(ctx);
    if (!staffId.trim()) throw new ConvexError("Pick a person.");
    if (me.access !== "admin" && staffId === me.id)
      throw new ConvexError(
        "Ask an admin or a teammate to change your own hours.",
      );
    if (!HHMM.test(start) || !HHMM.test(end))
      throw new ConvexError("Times look wrong.");
    if (start === end)
      throw new ConvexError("Start and end can't be the same.");
    const days = [...new Set(weekOff)].sort();
    if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6))
      throw new ConvexError("Week off days look wrong.");
    if (days.length > 3)
      throw new ConvexError("That's more than three days off a week.");
    const row = await ctx.db
      .query("shifts")
      .withIndex("by_staff", (q) => q.eq("staffId", staffId))
      .unique();
    if (row)
      await ctx.db.patch("shifts", row._id, { start, end, weekOff: days });
    else await ctx.db.insert("shifts", { staffId, start, end, weekOff: days });
  },
});

/** Ask for leave for yourself. */
export const request = mutation({
  args: {
    from: v.string(),
    to: v.string(),
    kind: leaveKindValidator,
    reason: v.optional(v.string()),
  },
  handler: async (ctx, { from, to, kind, reason }) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(from) || !isIsoDate(to))
      throw new ConvexError("Pick the dates.");
    if (from > to)
      throw new ConvexError("The last day is before the first day.");
    if (diffDays(from, to) + 1 > MAX_DAYS)
      throw new ConvexError(`Ask for ${MAX_DAYS} days or fewer at a time.`);
    if (from < addDays(todayIst(), -LOOK_BACK))
      throw new ConvexError("That's too far back. Ask an admin.");

    const shift = await shiftOf(ctx, me.id);
    const days = leaveDays(from, to, shift.weekOff);
    if (days === 0)
      throw new ConvexError("Those days are already your week off.");

    const mine = await ctx.db
      .query("leaves")
      .withIndex("by_staff", (q) =>
        q
          .eq("staffId", me.id)
          .gte("from", addDays(from, -MAX_DAYS))
          .lte("from", to),
      )
      .take(500);
    if (mine.some((l) => l.status !== "declined" && l.to >= from))
      throw new ConvexError("You already asked for some of these days.");

    const note = reason?.trim().slice(0, 300);
    return ctx.db.insert("leaves", {
      staffId: me.id,
      staffName: me.name,
      from,
      to,
      days,
      kind,
      reason: note || undefined,
      status: "pending",
    });
  },
});

/** Take back your own request while it's still waiting. */
export const cancel = mutation({
  args: { id: v.id("leaves") },
  handler: async (ctx, { id }) => {
    const me = await requireStaff(ctx);
    const row = await ctx.db.get("leaves", id);
    if (!row || row.staffId !== me.id)
      throw new ConvexError("That request is gone.");
    if (row.status !== "pending")
      throw new ConvexError("That request was already decided.");
    await ctx.db.delete("leaves", id);
  },
});

export const decide = mutation({
  args: { id: v.id("leaves"), approve: v.boolean() },
  handler: async (ctx, { id, approve }) => {
    const me = await requireStaff(ctx);
    const row = await ctx.db.get("leaves", id);
    if (!row) throw new ConvexError("That request is gone.");
    if (me.access !== "admin" && row.staffId === me.id)
      throw new ConvexError("Someone else has to decide your own leave.");
    if (row.status !== "pending")
      throw new ConvexError("Someone already decided this one.");
    await ctx.db.patch("leaves", id, {
      status: approve ? "approved" : "declined",
      decidedBy: me.id,
      decidedByName: me.name,
      decidedAt: Date.now(),
    });
  },
});

/**
 * Everyone's leave requests: all pending, plus anything from the last 60
 * days on. Pending first, then by date.
 */
export const list = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    const since = addDays(today, -60);
    const [pending, recent] = await Promise.all([
      ctx.db
        .query("leaves")
        .withIndex("by_status", (q) => q.eq("status", "pending"))
        .take(200),
      ctx.db
        .query("leaves")
        .withIndex("by_from", (q) => q.gte("from", since))
        .take(300),
    ]);
    const seen = new Set(pending.map((l) => l._id));
    const rows = [...pending, ...recent.filter((l) => !seen.has(l._id))];
    const rank = (l: Doc<"leaves">) => (l.status === "pending" ? 0 : 1);
    return rows.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (rank(a) === 0
          ? a.from.localeCompare(b.from)
          : b.from.localeCompare(a.from)),
    );
  },
});

/** Who is off today: approved leave or their week off. Everyone can see this. */
export const offToday = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    const [day] = await offOn(ctx, today, today);
    return day.off;
  },
});

/** Who is off on each of the next seven days, from today. */
export const week = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    return offOn(ctx, today, addDays(today, 6));
  },
});

/**
 * The team list: each person's hours and week off (as saved) and
 * leave days approved and waiting this year. People with no shift saved and
 * no leave this year are left out; the screen fills them in from the team list.
 */
export const team = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    const yearStart = `${today.slice(0, 4)}-01-01`;
    const yearEnd = `${today.slice(0, 4)}-12-31`;
    const [shiftRows, leaves] = await Promise.all([
      ctx.db.query("shifts").take(200),
      ctx.db
        .query("leaves")
        .withIndex("by_from", (q) =>
          q.gte("from", yearStart).lte("from", yearEnd),
        )
        .take(2000),
    ]);
    const out = new Map<
      string,
      {
        staffId: string;
        start: string;
        end: string;
        weekOff: number[];
        saved: boolean;
        taken: number;
        pending: number;
      }
    >();
    const get = (id: string) => {
      let row = out.get(id);
      if (!row) {
        row = {
          staffId: id,
          ...DEFAULT_SHIFT,
          saved: false,
          taken: 0,
          pending: 0,
        };
        out.set(id, row);
      }
      return row;
    };
    for (const s of shiftRows)
      Object.assign(get(s.staffId), {
        start: s.start,
        end: s.end,
        weekOff: s.weekOff,
        saved: true,
      });
    for (const l of leaves) {
      if (l.status === "approved") get(l.staffId).taken += l.days;
      if (l.status === "pending") get(l.staffId).pending += l.days;
    }
    return [...out.values()];
  },
});

/** The signed-in person's own hours and week off. */
export const myShift = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireStaff(ctx);
    const s = await shiftOf(ctx, me.id);
    return { start: s.start, end: s.end, weekOff: s.weekOff };
  },
});
