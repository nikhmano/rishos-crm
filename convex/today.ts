import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import { makeEnricher } from "./bookings";
import { requireStaff } from "./lib/auth";
import { addDays, isIsoDate } from "./lib/dates";
import { readSettings } from "./settings";

/**
 * The morning run sheet for one day: who's coming, who's here, who's going
 * home, and every care task already ticked off.
 */
export const board = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(date)) throw new ConvexError("Bad date.");
    const enrich = makeEnricher(ctx, me);

    const [here, expected, gone, logs, settings] = await Promise.all([
      ctx.db
        .query("bookings")
        .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
        .take(300),
      // Includes arrivals from earlier days that never turned up.
      ctx.db
        .query("bookings")
        .withIndex("by_status_checkIn", (q) =>
          q.eq("status", "booked").lte("checkIn", date),
        )
        .take(300),
      ctx.db
        .query("bookings")
        .withIndex("by_status_checkIn", (q) =>
          q
            .eq("status", "checked_out")
            .gte("checkIn", addDays(date, -120))
            .lte("checkIn", date),
        )
        .take(500),
      ctx.db
        .query("careLogs")
        .withIndex("by_date", (q) => q.eq("date", date))
        .take(3000),
      readSettings(ctx),
    ]);

    const wentHome = gone.filter((b) => b.checkOut === date);
    const coming = expected.filter((b) => !b.unpaid);
    return {
      date,
      checkInTime: settings.checkInTime,
      checkOutTime: settings.checkOutTime,
      arriving: await Promise.all(coming.map(enrich)),
      here: await Promise.all(here.map(enrich)),
      wentHome: await Promise.all(wentHome.map(enrich)),
      logs,
    };
  },
});
