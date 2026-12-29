import { addDays, addMonths, diffDays, toUtc } from "./dates";

// How often a subscription's visit comes round, in the spirit of a calendar's
// "repeat" menu. Shared by the booking form and the server.

export type Repeat = {
  every: number;
  unit: "day" | "week" | "month";
  /** For weeks: which days, 0 = Sunday. Left out means the first visit's day. */
  weekdays?: number[];
};
export type Ends =
  | { kind: "never" }
  | { kind: "count"; count: number }
  | { kind: "on"; date: string };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const nth = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

export const weekdayOf = (iso: string) => new Date(toUtc(iso)).getUTCDay();

/** The days a weekly repeat lands on, Monday first. */
export function daysOf(r: Repeat, start: string): number[] {
  const list = r.weekdays?.length ? r.weekdays : [weekdayOf(start)];
  return [...new Set(list)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

/** "Every 2 weeks on Mon and Thu". */
export function repeatText(r: Repeat, start: string): string {
  const n = r.every;
  if (r.unit === "day") return n === 1 ? "Every day" : `Every ${n} days`;
  if (r.unit === "month")
    return `${n === 1 ? "Every month" : `Every ${n} months`} on the ${nth(Number(start.slice(8)))}`;
  const days = daysOf(r, start);
  if (n === 1 && days.join() === "1,2,3,4,5")
    return "Every weekday, Mon to Fri";
  return `${n === 1 ? "Every week" : `Every ${n} weeks`} on ${days.map((d) => DAYS[d]).join(", ")}`;
}

/**
 * Visit dates from `from` to `to` (both counted), the first visit included.
 * `ends` stops the run after a number of visits or on a date.
 */
export function visits(
  start: string,
  r: Repeat,
  ends: Ends,
  from: string,
  to: string,
): string[] {
  const out: string[] = [];
  const every = Math.max(1, Math.floor(r.every));
  const last = ends.kind === "on" && ends.date < to ? ends.date : to;
  const cap = ends.kind === "count" ? ends.count : Infinity;
  let seen = 0;
  const take = (d: string) => {
    if (d < start || d > last || seen >= cap) return;
    seen++;
    if (d >= from) out.push(d);
  };
  if (r.unit === "day") {
    for (let d = start; d <= last && seen < cap; d = addDays(d, every)) take(d);
  } else if (r.unit === "month") {
    for (let i = 0; seen < cap; i++) {
      const d = addMonths(start, i * every);
      if (d > last) break;
      take(d);
    }
  } else {
    const days = daysOf(r, start);
    // The Monday of the first visit's week.
    const monday = addDays(start, -((weekdayOf(start) + 6) % 7));
    for (let w = monday; w <= last && seen < cap; w = addDays(w, 7 * every))
      for (const day of days) take(addDays(w, (day + 6) % 7));
  }
  return out;
}

/**
 * How Razorpay is asked to charge: weekly or monthly, and how many visits
 * one charge pays for. A repeat in days is charged by the week.
 */
export function cycleOf(r: Repeat, start: string) {
  const every = Math.max(1, Math.floor(r.every));
  if (r.unit === "month")
    return { period: "monthly" as const, interval: every, visits: 1 };
  if (r.unit === "week")
    return {
      period: "weekly" as const,
      interval: every,
      visits: daysOf(r, start).length,
    };
  // Razorpay takes a daily plan only from every 7 days up.
  if (every >= 7)
    return { period: "daily" as const, interval: every, visits: 1 };
  return {
    period: "weekly" as const,
    interval: 1,
    visits: Math.max(1, Math.round(7 / every)),
  };
}

/** How many charges cover the run. "Never" is kept to five years. */
export function chargesFor(r: Repeat, ends: Ends, start: string): number {
  const c = cycleOf(r, start);
  if (ends.kind === "count")
    return Math.max(1, Math.ceil(ends.count / c.visits));
  const days =
    ends.kind === "on" ? Math.max(1, diffDays(start, ends.date) + 1) : 365 * 5;
  const span =
    c.period === "monthly"
      ? 30.4 * c.interval
      : c.period === "weekly"
        ? 7 * c.interval
        : c.interval;
  return Math.max(1, Math.min(520, Math.ceil(days / span)));
}

/** "every week", "every 2 months": how often the money is taken. */
export function chargeText(r: Repeat, start: string): string {
  const c = cycleOf(r, start);
  const unit =
    c.period === "monthly" ? "month" : c.period === "weekly" ? "week" : "day";
  return c.interval === 1 ? `every ${unit}` : `every ${c.interval} ${unit}s`;
}
