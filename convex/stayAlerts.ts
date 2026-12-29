import { v } from "convex/values";
import { internalQuery, mutation, query } from "./_generated/server";
import { requireStaff } from "./lib/auth";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { istNow } from "./lib/schedule";

// Messages around a pet arriving and going home: the team hears about every
// check-in and check-out, gets the day's list each morning, and the parent
// gets a welcome soon after drop-off.

async function teamSubs(ctx: QueryCtx) {
  return (await ctx.db.query("pushSubs").take(1000))
    .filter((s) => s.staffId !== undefined)
    .map((s) => ({
      _id: s._id,
      endpoint: s.endpoint,
      p256dh: s.p256dh,
      auth: s.auth,
    }));
}

async function petsOf(ctx: QueryCtx, b: Doc<"bookings">) {
  const pets = await Promise.all(b.petIds.map((id) => ctx.db.get("pets", id)));
  const names = pets.flatMap((p) => (p ? [p.name] : []));
  return names.length <= 1
    ? (names[0] ?? "A pet")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const first = (name: string) => name.split(" ")[0];

/** "Bruno checked in by Asha", for every team phone. */
export const moveJob = internalQuery({
  args: {
    bookingId: v.id("bookings"),
    kind: v.union(v.literal("in"), v.literal("out")),
    by: v.string(),
  },
  handler: async (ctx, { bookingId, kind, by }) => {
    const b = await ctx.db.get("bookings", bookingId);
    if (!b) return null;
    const subs = await teamSubs(ctx);
    if (subs.length === 0) return null;
    const pets = await petsOf(ctx, b);
    const owner = (await ctx.db.get("customers", b.customerId))?.name;
    return {
      subs,
      title: kind === "in" ? `${pets} checked in` : `${pets} went home`,
      body: `${kind === "in" ? "Checked in" : "Checked out"} by ${first(by)}${owner ? `. Parent: ${owner}` : ""}.`,
      tag: `stay-${kind}-${bookingId}`,
    };
  },
});

/** The morning list: who's arriving and who's going home today. */
export const dayJob = internalQuery({
  args: {},
  handler: async (ctx) => {
    const { date } = istNow();
    const subs = await teamSubs(ctx);
    // Everyone on the People page with a phone gets it on WhatsApp too.
    const phones = [
      ...new Set(
        (await ctx.db.query("teamMembers").take(200))
          .filter((m) => m.active && m.phone?.length === 10)
          .map((m) => m.phone!),
      ),
    ];
    if (subs.length === 0 && phones.length === 0) return null;
    const arriving = await ctx.db
      .query("bookings")
      .withIndex("by_status_checkIn", (q) =>
        q.eq("status", "booked").eq("checkIn", date),
      )
      .take(100);
    const here = await ctx.db
      .query("bookings")
      .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
      .take(300);
    const leaving = here.filter((b) => b.checkOut === date);
    const list = async (bs: Doc<"bookings">[]) =>
      (await Promise.all(bs.map((b) => petsOf(ctx, b)))).join(", ");
    const parts = [
      arriving.length ? `Coming in: ${await list(arriving)}` : "",
      leaving.length ? `Going home: ${await list(leaving)}` : "",
    ].filter(Boolean);
    const [y, m, d] = date.split("-").map(Number);
    return {
      subs,
      phones,
      quiet: arriving.length === 0 && leaving.length === 0,
      day: new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
      comingIn: arriving.length
        ? `${arriving.length}: ${await list(arriving)}`
        : "Nobody",
      goingHome: leaving.length
        ? `${leaving.length}: ${await list(leaving)}`
        : "Nobody",
      title: `Today: ${arriving.length} in, ${leaving.length} out`,
      body: parts.join(". "),
      tag: `stay-day-${date}`,
    };
  },
});

/** The parent's welcome, a few minutes after drop-off. */
export const welcomeJob = internalQuery({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const b = await ctx.db.get("bookings", bookingId);
    // Checked in by mistake and undone: say nothing.
    if (!b || b.status !== "checked_in") return null;
    const customer = await ctx.db.get("customers", b.customerId);
    if (!customer) return null;
    const pets = await petsOf(ctx, b);
    const subs = (
      await ctx.db
        .query("pushSubs")
        .withIndex("by_customer", (q) => q.eq("customerId", customer._id))
        .take(20)
    ).map((s) => ({
      _id: s._id,
      endpoint: s.endpoint,
      p256dh: s.p256dh,
      auth: s.auth,
    }));
    return {
      subs,
      phone: customer.phone,
      parent: customer.name.split(" ")[0],
      pets,
      title: `${pets} is settling in`,
      body: `Hi ${customer.name.split(" ")[0]}, ${pets} is with us at Risho's Paw Lounge. We'll send photos and updates through the day.`,
      tag: `welcome-${bookingId}`,
    };
  },
});

const SETTLE_AFTER = 45 * 60_000;
const SETTLE_UNTIL = 4 * 60 * 60_000;

/** True once the parent has had a photo or update since drop-off. */
async function updatedSince(ctx: QueryCtx, b: Doc<"bookings">) {
  const ups = await ctx.db
    .query("petUpdates")
    .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
    .take(200);
  return ups.some((u) => u._creationTime >= (b.checkedInAt ?? 0));
}

async function settleOpen(
  ctx: QueryCtx,
  b: Doc<"bookings"> | null,
  now: number,
) {
  if (!b || b.status !== "checked_in" || b.settleDone || !b.checkedInAt)
    return false;
  const age = now - b.checkedInAt;
  if (age < SETTLE_AFTER || age > SETTLE_UNTIL) return false;
  return !(await updatedSince(ctx, b));
}

/**
 * Pets this person checked in 45 minutes ago or more whose parent hasn't had
 * a photo yet. `now` comes from the screen, a minute at a time.
 */
export const settleDue = query({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    const me = await requireStaff(ctx);
    const here = await ctx.db
      .query("bookings")
      .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
      .take(300);
    const out: {
      bookingId: Id<"bookings">;
      petIds: Id<"pets">[];
      petName: string;
      date: string;
    }[] = [];
    for (const b of here) {
      if (b.checkedInBy !== me.id) continue;
      if (!(await settleOpen(ctx, b, now))) continue;
      out.push({
        bookingId: b._id,
        petIds: b.petIds,
        petName: await petsOf(ctx, b),
        date: istNow(now).date,
      });
    }
    return out;
  },
});

/** Not now, or sent: stop asking for this stay's settled-in photo. */
export const settleClose = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    await requireStaff(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (b) await ctx.db.patch("bookings", bookingId, { settleDone: true });
  },
});

/** The 45-minute nudge to the phones of whoever checked the pet in. */
export const settleJob = internalQuery({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const b = await ctx.db.get("bookings", bookingId);
    if (!b?.checkedInBy) return null;
    if (!(await settleOpen(ctx, b, Date.now()))) return null;
    const subs = (
      await ctx.db
        .query("pushSubs")
        .withIndex("by_staff", (q) => q.eq("staffId", b.checkedInBy))
        .take(10)
    ).map((s) => ({
      _id: s._id,
      endpoint: s.endpoint,
      p256dh: s.p256dh,
      auth: s.auth,
    }));
    if (subs.length === 0) return null;
    const pets = await petsOf(ctx, b);
    return {
      subs,
      title: `Send ${pets}'s parent a photo`,
      body: `${pets} came in 45 minutes ago. A settled-in photo now puts the parent at ease.`,
      tag: `settle-${bookingId}`,
    };
  },
});
