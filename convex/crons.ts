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

// Schedule slots nobody ticked by their deadline: the owners hear about it.
crons.interval("missed ticks", { minutes: 5 }, internal.checkAlerts.sweep, {});

export default crons;
