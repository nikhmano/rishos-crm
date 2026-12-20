// Dates in the app are "YYYY-MM-DD" in the lounge's own time zone (India).
const ZONE = "Asia/Kolkata";
const DAY_MS = 86_400_000;

export function today(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(now);
}

export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function diffDays(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );
}

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    ...opts,
    timeZone: "UTC",
  });

/** "Sat 19 Dec" */
export const shortDay = (iso: string) =>
  fmt(iso, { weekday: "short", day: "numeric", month: "short" });
/** "Saturday, 19 December" */
export const longDay = (iso: string) =>
  fmt(iso, { weekday: "long", day: "numeric", month: "long" });
/** "19 Dec" */
export const dayMonth = (iso: string) =>
  fmt(iso, { day: "numeric", month: "short" });
/** "Sat" */
export const weekday = (iso: string) => fmt(iso, { weekday: "short" });

/** "Today", "Tomorrow", "Yesterday" or "Sat 19 Dec". */
export function relativeDay(iso: string, base = today()): string {
  const d = diffDays(base, iso);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d === -1) return "Yesterday";
  return shortDay(iso);
}

/** "19 – 23 Dec · 4 nights" style summary. */
export function stayLabel(
  checkIn: string,
  checkOut: string,
  unit: "night" | "day",
): string {
  const n =
    unit === "night"
      ? diffDays(checkIn, checkOut)
      : diffDays(checkIn, checkOut) + 1;
  const what =
    unit === "night"
      ? n === 1
        ? "night"
        : "nights"
      : n === 1
        ? "day"
        : "days";
  const range =
    checkIn === checkOut
      ? dayMonth(checkIn)
      : `${dayMonth(checkIn)} to ${dayMonth(checkOut)}`;
  return `${range}, ${n} ${what}`;
}

export function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: ZONE,
  });
}

export function greeting(now = new Date()): string {
  const h = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hour12: false,
      timeZone: ZONE,
    }).format(now),
  );
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}
