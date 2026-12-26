import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireAdmin, requireStaff, type Staff } from "./lib/auth";
import { employees, findStaff } from "../src/lib/staff";
import { addDays, isIsoDate, todayIst } from "./lib/dates";

const HOUR = 3_600_000;
const MAX_SHIFT = 20 * HOUR; // longer than this is surely a mistake

// A shift left open longer than this wasn't a night shift: they forgot to
// clock out. It stays on yesterday, marked "Didn't clock out", for an admin.
const FORGOT = 16 * HOUR;
const forgotten = (r: Pick<Doc<"attendance">, "clockIn" | "clockOut">) =>
  r.clockOut === undefined && Date.now() - r.clockIn > FORGOT;

/**
 * Someone's row that still counts as "now": today's, or yesterday's while a
 * night shift is running past midnight.
 */
async function current(ctx: QueryCtx, staffId: string, today: string) {
  const [last] = await ctx.db
    .query("attendance")
    .withIndex("by_staff_date", (q) =>
      q
        .eq("staffId", staffId)
        .gte("date", addDays(today, -1))
        .lte("date", today),
    )
    .order("desc")
    .take(1);
  if (!last) return null;
  if (last.date === today) return last;
  if (last.clockOut === undefined && !forgotten(last)) return last;
  return null;
}

/** The signed-in person's clock for today. `today` is the IST date on their screen. */
export const mine = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    return current(ctx, me.id, today);
  },
});

export const clockIn = mutation({
  args: {},
  handler: async (ctx) => {
    const me = await requireStaff(ctx);
    const today = todayIst();
    const row = await current(ctx, me.id, today);
    if (row && row.clockOut === undefined)
      throw new ConvexError("You're already clocked in.");
    // Back after clocking out today: carry on with the same day.
    if (row && row.date === today) {
      await ctx.db.patch("attendance", row._id, { clockOut: undefined });
      return row._id;
    }
    return ctx.db.insert("attendance", {
      staffId: me.id,
      staffName: me.name,
      date: today,
      clockIn: Date.now(),
    });
  },
});

export const clockOut = mutation({
  args: {},
  handler: async (ctx) => {
    const me = await requireStaff(ctx);
    const row = await current(ctx, me.id, todayIst());
    if (!row || row.clockOut !== undefined)
      throw new ConvexError("You're not clocked in.");
    const at = Date.now();
    if (at - row.clockIn > MAX_SHIFT)
      throw new ConvexError("That shift is too long. Ask an admin to fix it.");
    await ctx.db.patch("attendance", row._id, { clockOut: at });
  },
});

/** Everyone's days between two dates, newest first. */
export const team = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireStaff(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new ConvexError("Bad dates.");
    return ctx.db
      .query("attendance")
      .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
      .order("desc")
      .take(3000);
  },
});

/** Who is clocked in right now. */
export const inNow = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    const rows = await ctx.db
      .query("attendance")
      .withIndex("by_date", (q) =>
        q.gte("date", addDays(today, -1)).lte("date", today),
      )
      .take(200);
    return rows
      .filter(
        (r) => r.clockOut === undefined && (r.date === today || !forgotten(r)),
      )
      .sort((a, b) => a.clockIn - b.clockIn);
  },
});

/**
 * Puts right a wrong clock-in or clock-out time. Anyone on the team can fix
 * someone else's day; only an admin can fix their own.
 */
export const fix = mutation({
  args: {
    id: v.id("attendance"),
    clockIn: v.number(),
    clockOut: v.optional(v.number()),
  },
  handler: async (ctx, { id, clockIn, clockOut }) => {
    const me = await requireStaff(ctx);
    const row = await ctx.db.get("attendance", id);
    if (!row) throw new ConvexError("That day is gone.");
    notOwn(me, row.staffId);
    const now = Date.now();
    if (!Number.isFinite(clockIn) || clockIn > now)
      throw new ConvexError("Clock in can't be in the future.");
    // Clock in has to fall on the row's own day, in India.
    const dayStart = Date.parse(`${row.date}T00:00:00+05:30`);
    if (clockIn < dayStart || clockIn >= dayStart + 24 * HOUR)
      throw new ConvexError("Clock in has to be on the same day.");
    if (clockOut !== undefined) {
      if (!Number.isFinite(clockOut) || clockOut > now)
        throw new ConvexError("Clock out can't be in the future.");
      if (clockOut <= clockIn)
        throw new ConvexError("Clock out has to be after clock in.");
      if (clockOut - clockIn > MAX_SHIFT)
        throw new ConvexError("That shift is too long. Check the times.");
    }
    await ctx.db.patch("attendance", id, { clockIn, clockOut });
  },
});

/** Takes away a day clocked by mistake. Same rule as fix. */
export const remove = mutation({
  args: { id: v.id("attendance") },
  handler: async (ctx, { id }) => {
    const me = await requireStaff(ctx);
    const row = await ctx.db.get("attendance", id);
    if (!row) throw new ConvexError("That day is already gone.");
    notOwn(me, row.staffId);
    await ctx.db.delete("attendance", id);
  },
});

function notOwn(me: Staff, staffId: string) {
  if (me.access !== "admin" && me.id === staffId)
    throw new ConvexError("Ask an admin or a teammate to fix your own times.");
}

/* Admin: everyone's pay, and clocking people in or out for them. */

/** Monthly salary per employee, in paise. Admins only. */
export const salaries = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("salaries").take(100);
    return Object.fromEntries(rows.map((r) => [r.staffId, r.monthlyPaise]));
  },
});

export const setSalary = mutation({
  args: { staffId: v.string(), monthlyPaise: v.number() },
  handler: async (ctx, { staffId, monthlyPaise }) => {
    await requireAdmin(ctx);
    if (!employees.some((e) => e.id === staffId))
      throw new ConvexError("Not on the team.");
    if (
      !Number.isInteger(monthlyPaise) ||
      monthlyPaise < 0 ||
      monthlyPaise > 100_000_000
    )
      throw new ConvexError("That salary doesn't look right.");
    const row = await ctx.db
      .query("salaries")
      .withIndex("by_staff", (q) => q.eq("staffId", staffId))
      .unique();
    if (row) await ctx.db.patch("salaries", row._id, { monthlyPaise });
    else await ctx.db.insert("salaries", { staffId, monthlyPaise });
  },
});

/** Each employee's day so far: their row for today (or an open one from yesterday). */
export const today = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    const out: Record<
      string,
      { clockIn: number; clockOut: number | null; date: string } | null
    > = {};
    for (const e of employees) {
      const r = await current(ctx, e.id, today);
      out[e.id] = r
        ? { clockIn: r.clockIn, clockOut: r.clockOut ?? null, date: r.date }
        : null;
    }
    return out;
  },
});

/** An admin clocks someone in or out, for staff without the app to hand. */
export const clockFor = mutation({
  args: {
    staffId: v.string(),
    action: v.union(v.literal("in"), v.literal("out")),
  },
  handler: async (ctx, { staffId, action }) => {
    await requireAdmin(ctx);
    const person = findStaff(staffId);
    if (!person || !employees.some((e) => e.id === staffId))
      throw new ConvexError("Not on the team.");
    const today = todayIst();
    const row = await current(ctx, staffId, today);
    if (action === "in") {
      if (row && row.clockOut === undefined)
        throw new ConvexError(`${person.name} is already in.`);
      if (row && row.date === today) {
        await ctx.db.patch("attendance", row._id, { clockOut: undefined });
        return;
      }
      await ctx.db.insert("attendance", {
        staffId,
        staffName: person.name,
        date: today,
        clockIn: Date.now(),
      });
      return;
    }
    if (!row || row.clockOut !== undefined)
      throw new ConvexError(`${person.name} isn't clocked in.`);
    const at = Date.now();
    if (at - row.clockIn > MAX_SHIFT)
      throw new ConvexError("That shift is too long. Fix the times instead.");
    await ctx.db.patch("attendance", row._id, { clockOut: at });
  },
});

/**
 * Opening the app clocks an employee in for the day. Only the first open of
 * the day counts: after they clock out, opening the app again to check
 * something doesn't start a new shift. Returns the time if it clocked them in.
 */
export const autoClockIn = mutation({
  args: {},
  handler: async (ctx) => {
    const me = await requireStaff(ctx);
    if (!employees.some((e) => e.id === me.id)) return null;
    const today = todayIst();
    if (await current(ctx, me.id, today)) return null;
    const at = Date.now();
    await ctx.db.insert("attendance", {
      staffId: me.id,
      staffName: me.name,
      date: today,
      clockIn: at,
    });
    return at;
  },
});
