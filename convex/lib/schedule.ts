/**
 * The lounge's day, in order. Each one is a column on Lounge > Manage,
 * ticked off per pet. `at` is minutes after midnight (IST), so the sheet
 * can light up the slot that's on now.
 */
export const SCHEDULE = [
  {
    key: "headcount",
    time: "6:30 AM",
    at: 390,
    title: "Morning potty walk",
    detail: "Morning potty walk",
  },
  {
    key: "health",
    time: "7:00 AM",
    at: 420,
    title: "Health check",
    detail: "Eyes, nose, stool, appetite, energy",
  },
  {
    key: "clean_am",
    time: "7:30 AM",
    at: 450,
    title: "Clean, water, baths",
    detail: "Spot clean, fresh water, departure baths",
  },
  {
    key: "breakfast",
    time: "8:00 AM",
    at: 480,
    title: "Breakfast + meds",
    detail: "Breakfast and morning meds",
    media: "video",
  },
  {
    key: "play_am",
    time: "9 AM – 12 PM",
    at: 540,
    title: "Group play",
    detail: "Group play",
  },
  {
    key: "midday",
    time: "12:30 PM",
    at: 750,
    title: "Potty, water",
    detail: "Potty, water refill, rest begins",
  },
  {
    key: "quiet",
    time: "1 – 3:30 PM",
    at: 780,
    title: "Quiet time",
    detail: "Lights dim, no group play",
  },
  {
    key: "play_pm",
    time: "4:00 PM",
    at: 960,
    title: "Play or walk",
    detail: "Play session or walk",
    media: "video",
  },
  {
    key: "dinner",
    time: "6:00 PM",
    at: 1080,
    title: "Dinner + meds",
    detail: "Dinner and evening meds (log it)",
    media: "video",
  },
  {
    key: "clean_pm",
    time: "7:30 PM",
    at: 1170,
    title: "Potty, clean",
    detail: "Potty walk, spot clean",
    media: "photo",
  },
  {
    key: "lights_out",
    time: "9:30 PM",
    at: 1290,
    title: "Night checks",
    detail: "Checks every 2 hours",
  },
] as const satisfies readonly {
  key: string;
  time: string;
  at: number;
  title: string;
  detail: string;
  /** Ticking it asks the person for a photo or video for the parent. */
  media?: "photo" | "video";
}[];

/** Slots taken off the day, kept so old ticks still read well in history. */
export const OLD_TASK_TITLES: Record<string, string> = {
  desk: "Check-outs & ins",
  extras: "Swim, groom, train",
  update: "Parent update",
};

/** The photo or video a slot asks for, if any. */
export function mediaOf(key: string): "photo" | "video" | undefined {
  const slot = SCHEDULE.find((t) => t.key === key) as
    { media?: "photo" | "video" } | undefined;
  return slot?.media;
}

export type TaskKey = (typeof SCHEDULE)[number]["key"];
export const TASK_KEYS: readonly string[] = SCHEDULE.map((t) => t.key);

/**
 * What the parent's phone says when a slot is ticked for their pet.
 */
export const PARENT_LINE: Record<TaskKey, ((pet: string) => string) | null> = {
  headcount: (p) => `${p} is up and out for the morning potty walk`,
  health: (p) => `${p} had the morning health check`,
  clean_am: (p) => `${p}'s kennel is clean, with fresh water`,
  breakfast: (p) => `${p} has eaten the breakfast`,
  play_am: (p) => `${p} had group play time`,
  midday: (p) => `${p} had a potty break and fresh water`,
  quiet: (p) => `${p} is resting for quiet time`,
  play_pm: (p) => `${p} had an evening play session`,
  dinner: (p) => `${p} has eaten the dinner`,
  clean_pm: (p) => `${p} had the evening potty walk`,
  lights_out: (p) => `${p} is tucked in for the night`,
};

/**
 * When a slot has to be ticked by, in minutes after midnight (IST): the start
 * of the next slot, or an hour after the last one starts.
 */
export function deadlineOf(key: string): number {
  const i = SCHEDULE.findIndex((t) => t.key === key);
  if (i < 0) return 24 * 60;
  const next = SCHEDULE[i + 1];
  return next ? next.at : SCHEDULE[i].at + 60;
}

/** "9:00 AM" from minutes after midnight. */
export function clockOf(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** The lounge's date and minutes after midnight right now (IST). */
export function istNow(now = Date.now()): { date: string; min: number } {
  const d = new Date(now + 330 * 60_000);
  return {
    date: d.toISOString().slice(0, 10),
    min: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}
