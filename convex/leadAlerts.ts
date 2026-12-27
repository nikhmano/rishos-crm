import { v } from "convex/values";
import { internalQuery } from "./_generated/server";

// A new lead, or a visit slot picked by one: every team phone hears it at once.

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

/** What push.newLead says and who hears it. Null if the lead is gone. */
export const job = internalQuery({
  args: {
    id: v.id("enquiries"),
    kind: v.union(v.literal("lead"), v.literal("visit")),
    // The team member who typed it in. They don't need telling.
    by: v.optional(v.string()),
  },
  handler: async (ctx, { id, kind, by }) => {
    const e = await ctx.db.get("enquiries", id);
    if (!e) return null;
    const subs = (await ctx.db.query("pushSubs").take(1000))
      .filter((s) => s.staffId !== undefined && s.staffId !== by)
      .map((s) => ({
        _id: s._id,
        endpoint: s.endpoint,
        p256dh: s.p256dh,
        auth: s.auth,
      }));
    if (subs.length === 0) return null;

    const service = e.serviceId
      ? (await ctx.db.get("services", e.serviceId))?.name
      : undefined;
    const pet =
      e.petName && e.breed
        ? `${e.petName} (${e.breed})`
        : (e.petName ?? e.breed);
    const dates = e.from
      ? e.to && e.to !== e.from
        ? `${day(e.from)} to ${day(e.to)}`
        : day(e.from)
      : undefined;
    const stay = [service, dates].filter(Boolean).join(", ");
    const visit = e.visitDate
      ? `Visit ${day(e.visitDate)}${e.visitTime ? `, ${clock(e.visitTime)}` : ""}`
      : undefined;
    const waiting = e.visitStatus === "pending";
    return {
      subs,
      title:
        kind === "visit"
          ? `Visit request: ${e.name}`
          : e.source === "booking_form"
            ? `Booking form: ${e.name}`
            : `New lead: ${e.name}`,
      body:
        [pet, stay, visit].filter(Boolean).join(". ") || "Tap to see the lead.",
      tag: `lead-${id}`,
      url: waiting ? "/enquiries/approvals" : "/enquiries/leads",
    };
  },
});
