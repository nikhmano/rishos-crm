import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Vaccine reminders to pet parents and the team, every morning at 9:30 am IST.
crons.daily(
  "vaccine reminders",
  { hourUTC: 4, minuteUTC: 0 },
  internal.push.vaccineReminders,
  {},
);

// The day's check-ins and check-outs to every team phone, 8 am IST.
crons.daily(
  "team day list",
  { hourUTC: 2, minuteUTC: 30 },
  internal.push.teamDay,
  {},
);

// Monthly day care plans whose new month starts today, 6 am IST.
crons.daily(
  "monthly plans",
  { hourUTC: 0, minuteUTC: 30 },
  internal.packs.renewPlans,
  {},
);

// Schedule slots nobody ticked by their deadline: the owners hear about it.
crons.interval("missed ticks", { minutes: 5 }, internal.checkAlerts.sweep, {});

// Subscriptions: book the coming week's visits and look in on the autopay,
// 5:30 am IST.
crons.daily(
  "subscriptions",
  { hourUTC: 0, minuteUTC: 0 },
  internal.subscriptions.bookAhead,
  {},
);

export default crons;
