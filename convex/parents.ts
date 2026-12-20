import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { isIsoDate } from "./lib/dates";

/**
 * Pet parents who stayed with us this month, up to `date`: first time ever
 * (new) or back again (repeat). A stay counts once the pet has arrived, or
 * if it's due in today. Cancelled stays and no-shows don't count.
 */
export const mix = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    // How the business is doing: owners only.
    await requireAdmin(ctx);
    if (!isIsoDate(date)) throw new ConvexError("Bad date.");
    const monthStart = `${date.slice(0, 7)}-01`;

    const stays = await ctx.db
      .query("bookings")
      .withIndex("by_checkIn", (q) =>
        q.gte("checkIn", monthStart).lte("checkIn", date),
      )
      .collect();
    const parents = new Set<Id<"customers">>();
    for (const b of stays) {
      if (b.unpaid) continue;
      const counts =
        b.status === "checked_in" ||
        b.status === "checked_out" ||
        (b.status === "booked" && b.checkIn === date);
      if (counts) parents.add(b.customerId);
    }

    let repeat = 0;
    for (const id of parents) {
      const earlier = await ctx.db
        .query("bookings")
        .withIndex("by_customer", (q) => q.eq("customerId", id))
        .filter((q) =>
          q.and(
            q.lt(q.field("checkIn"), monthStart),
            q.neq(q.field("status"), "cancelled"),
            q.neq(q.field("status"), "booked"),
          ),
        )
        .first();
      if (earlier) repeat++;
    }

    return { newParents: parents.size - repeat, repeatParents: repeat };
  },
});
