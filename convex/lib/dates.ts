// Dates are stored as "YYYY-MM-DD" strings in the business's local calendar.
// All arithmetic is done in UTC so DST never shifts a day.

const DAY_MS = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s: string): boolean {
  if (!ISO.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function toUtc(s: string): number {
  return Date.parse(`${s}T00:00:00Z`);
}

export function addDays(s: string, n: number): string {
  return new Date(toUtc(s) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Same day next month; the 31st becomes the month's last day. */
export function addMonths(s: string, n: number): string {
  const [y, m, d] = s.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last)))
    .toISOString()
    .slice(0, 10);
}

export function diffDays(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/**
 * Billable units and the calendar dates a booking occupies.
 * Boarding (per night): occupies checkIn .. checkOut-1, units = nights.
 * Daycare (per day): occupies checkIn .. checkOut inclusive, units = days.
 */
export function stayDates(
  checkIn: string,
  checkOut: string,
  unit: "night" | "day",
): string[] {
  const span = diffDays(checkIn, checkOut) + (unit === "day" ? 1 : 0);
  return Array.from({ length: Math.max(span, 0) }, (_, i) =>
    addDays(checkIn, i),
  );
}

/** Today in India, "YYYY-MM-DD". */
export function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
}
