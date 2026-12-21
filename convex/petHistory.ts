import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireAdmin } from "./lib/auth";
import { OLD_TASK_TITLES, SCHEDULE } from "./lib/schedule";
import { withUrls } from "./media";

export type HistoryKind =
  | "stay"
  | "food"
  | "walk"
  | "routine"
  | "meds"
  | "note"
  | "incident"
  | "update"
  | "form"
  | "vaccine"
  | "money";

type Photo = {
  url: string | null;
  posterUrl: string | null;
  kind: "photo" | "video";
};

export type HistoryItem = {
  id: string;
  at: number; // when it happened, for sorting and the day heading
  kind: HistoryKind;
  title: string;
  detail?: string;
  by?: string;
  amountPaise?: number; // money in is positive, money back negative
  photos?: Photo[];
  dayOnly?: boolean; // only the day is known, not the time
  href?: string; // opens the full record
};

// Calendar days have no time of their own: put them at midday IST.
const noonIst = (date: string) => Date.parse(`${date}T12:00:00+05:30`);

const TASK_TITLE = new Map<string, string>([
  ...Object.entries(OLD_TASK_TITLES),
  ...SCHEDULE.map((t): [string, string] => [t.key, t.title]),
]);
const FOOD = new Set(["breakfast", "dinner"]);
const WALKS = new Set(["headcount", "play_am", "play_pm", "midday"]);

const METHOD: Record<Doc<"payments">["method"], string> = {
  upi: "UPI",
  cash: "Cash",
  card: "Card",
  bank: "Bank transfer",
  credit: "From credit",
};

/**
 * Everything that happened with one pet, from every screen: stays, meals and
 * walks ticked off, meds, notes and incidents, photo updates sent home, the
 * check-in form, vaccines, and the money for their stays. Newest first.
 */
export const list = query({
  args: { petId: v.id("pets") },
  handler: async (ctx, { petId }): Promise<HistoryItem[]> => {
    await requireAdmin(ctx);
    const pet = await ctx.db.get("pets", petId);
    if (!pet) return [];

    const out: HistoryItem[] = [];
    const bookings = (
      await ctx.db
        .query("bookings")
        .withIndex("by_customer", (q) => q.eq("customerId", pet.customerId))
        .order("desc")
        .take(200)
    ).filter((b) => b.petIds.includes(petId) && !b.unpaid);
    const services = new Map<string, string>();
    for (const b of bookings)
      if (!services.has(b.serviceId))
        services.set(
          b.serviceId,
          (await ctx.db.get("services", b.serviceId))?.name ?? "Stay",
        );

    for (const b of bookings) {
      const service = services.get(b.serviceId) ?? "Stay";
      const others = b.petIds.length - 1;
      const withMore = others > 0 ? `, with ${others} more` : "";

      out.push({
        id: `booked${b._id}`,
        at: b._creationTime,
        kind: "stay",
        title: `${service} booked`,
        detail: `${b.checkIn === b.checkOut ? b.checkIn : `${b.checkIn} to ${b.checkOut}`}${withMore}`,
      });
      if (b.checkedInAt)
        out.push({
          id: `in${b._id}`,
          at: b.checkedInAt,
          kind: "stay",
          title: "Checked in",
          detail: service,
        });
      if (b.checkedOutAt)
        out.push({
          id: `out${b._id}`,
          at: b.checkedOutAt,
          kind: "stay",
          title: "Went home",
          detail: service,
        });
      if (b.cancelledAt)
        out.push({
          id: `x${b._id}`,
          at: b.cancelledAt,
          kind: "stay",
          title: `${service} cancelled`,
        });

      // Grooming, swims and other add-ons for this pet, or the whole booking.
      for (const [i, e] of (b.extras ?? []).entries()) {
        if (e.petId && e.petId !== petId) continue;
        if (e.amountPaise < 0) continue; // offers are a discount line, not an event
        out.push({
          id: `extra${b._id}${i}`,
          at: noonIst(e.date),
          dayOnly: true,
          kind: "routine",
          title: e.qty > 1 ? `${e.name} x${e.qty}` : e.name,
          detail: "Extra",
        });
      }

      const [care, updates, sheets, payments, invoices] = await Promise.all([
        ctx.db
          .query("careLogs")
          .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
          .take(500),
        ctx.db
          .query("petUpdates")
          .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
          .take(300),
        ctx.db
          .query("sheets")
          .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
          .take(20),
        ctx.db
          .query("payments")
          .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
          .take(50),
        ctx.db
          .query("invoices")
          .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
          .take(20),
      ]);

      for (const c of care) {
        if (c.petId !== petId) continue;
        const slot =
          c.slot === "am" ? "Morning " : c.slot === "pm" ? "Evening " : "";
        const kind: HistoryKind =
          c.kind === "meal"
            ? "food"
            : c.kind === "walk"
              ? "walk"
              : c.kind === "medication"
                ? "meds"
                : c.kind === "incident"
                  ? "incident"
                  : "note";
        const title =
          c.kind === "meal"
            ? `${slot}meal`
            : c.kind === "walk"
              ? `${slot}walk`
              : c.kind === "medication"
                ? `${slot}meds given`
                : c.kind === "incident"
                  ? "Incident"
                  : "Note";
        out.push({
          id: c._id,
          at: c._creationTime,
          kind,
          title: title.charAt(0).toUpperCase() + title.slice(1),
          detail: c.note,
          by: c.staffName,
        });
      }

      for (const u of updates) {
        if (!u.petIds.includes(petId)) continue;
        out.push({
          id: u._id,
          at: u._creationTime,
          kind: "update",
          title:
            (u.media?.length ?? 0) > 0
              ? `Sent ${u.media!.length} ${u.media!.length === 1 ? "photo" : "photos"} home`
              : "Sent an update home",
          detail: u.message || undefined,
          by: u.sentByName,
          photos: (await withUrls(ctx, u.media)).slice(0, 4).map((m) => ({
            url: m.url,
            posterUrl: m.posterUrl,
            kind: m.kind,
          })),
        });
      }

      for (const s of sheets) {
        if (s.petId !== petId) continue;
        out.push({
          id: s._id,
          at: s.signedAt ?? s.parentSentAt ?? s._creationTime,
          kind: "form",
          title: s.signedAt
            ? "Admission sheet signed"
            : s.parentSentAt
              ? "Parent filled the admission sheet"
              : "Admission sheet started",
          detail: `Record ${s.recordNo}`,
          href: `/sheets/${s._id}`,
          by: s.signedByName,
        });
      }

      for (const p of payments)
        out.push({
          id: p._id,
          at: p._creationTime,
          kind: "money",
          title: `Paid, ${METHOD[p.method]}`,
          detail: `${service}${withMore}${p.note ? `. ${p.note}` : ""}`,
          by: p.createdByName,
          amountPaise: p.amountPaise,
        });

      for (const inv of invoices) {
        if (inv.status === "draft") continue;
        out.push({
          id: inv._id,
          at: inv.issuedOn ? noonIst(inv.issuedOn) : inv._creationTime,
          dayOnly: Boolean(inv.issuedOn),
          kind: "money",
          title: `Invoice #${String(inv.number).padStart(4, "0")}${inv.status === "void" ? " voided" : ""}`,
          detail: service,
          by: inv.createdByName,
        });
      }
    }

    // Refunds and credit notes for these stays.
    const stayIds = new Set<string>(bookings.map((b) => b._id));
    const refunds = await ctx.db
      .query("refunds")
      .withIndex("by_customer", (q) => q.eq("customerId", pet.customerId))
      .take(200);
    for (const r of refunds) {
      if (!r.bookingId || !stayIds.has(r.bookingId)) continue;
      out.push({
        id: r._id,
        at: r._creationTime,
        kind: "money",
        title: r.kind === "refund" ? "Refunded" : "Credit note",
        detail: r.reason,
        by: r.createdByName,
        amountPaise: -r.amountPaise,
      });
    }

    // The day's routine, ticked off on the Lounge board.
    const checks = await ctx.db
      .query("dailyChecks")
      .withIndex("by_pet_date", (q) => q.eq("petId", petId))
      .order("desc")
      .take(600);
    for (const c of checks) {
      const kind: HistoryKind = FOOD.has(c.task)
        ? "food"
        : WALKS.has(c.task)
          ? "walk"
          : "routine";
      out.push({
        id: c._id,
        at: c._creationTime,
        kind,
        title: TASK_TITLE.get(c.task) ?? c.task,
        by: c.staffName,
      });
    }

    // Vaccines on record.
    const shots = await ctx.db
      .query("vaccinations")
      .withIndex("by_pet", (q) => q.eq("petId", petId))
      .take(100);
    for (const s of shots)
      if (s.givenOn)
        out.push({
          id: s._id,
          at: noonIst(s.givenOn),
          dayOnly: true,
          kind: "vaccine",
          title: `${s.vaccine} vaccine`,
          detail: s.note,
        });

    // Pet added to the books.
    out.push({
      id: `new${pet._id}`,
      at: pet._creationTime,
      kind: "stay",
      title: `${pet.name} added`,
    });

    return out.sort((a, b) => b.at - a.at).slice(0, 800);
  },
});
