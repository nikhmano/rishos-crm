import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalQuery,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import { requireStaff } from "./lib/auth";
import { requireParent } from "./lib/parentAuth";
import { withUrls } from "./media";

// The two-way chat between the team and a pet parent. The team's messages are
// the updates they send (petUpdates, with photos and videos); the parent's
// replies are chatMessages. Both sides see one thread, oldest first.

const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const MAX = 1000;

/** Everything in a customer's thread, newest `limit` items, oldest first. */
async function threadOf(
  ctx: QueryCtx,
  customerId: Id<"customers">,
  limit: number,
) {
  const bookings = await ctx.db
    .query("bookings")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .order("desc")
    .take(30);
  const [updates, replies] = await Promise.all([
    Promise.all(
      bookings.map((b) =>
        ctx.db
          .query("petUpdates")
          .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
          .order("desc")
          .take(limit),
      ),
    ),
    ctx.db
      .query("chatMessages")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .order("desc")
      .take(limit),
  ]);
  const pets = new Map<string, string>();
  for (const b of bookings)
    for (const id of b.petIds)
      if (!pets.has(id))
        pets.set(id, (await ctx.db.get("pets", id))?.name ?? "");

  const team = await Promise.all(
    updates.flat().map(async (u) => ({
      kind: "team" as const,
      _id: u._id as string,
      at: u._creationTime,
      date: u.date,
      text: u.message,
      from: first(u.sentByName),
      sentBy: u.sentBy,
      pets: u.petIds.map((id) => pets.get(id) ?? "").filter(Boolean),
      media: (await withUrls(ctx, u.media)).filter((m) => m.url),
    })),
  );
  const parent = replies.map((m) => ({
    kind: "parent" as const,
    _id: m._id as string,
    at: m._creationTime,
    text: m.text,
    readAt: m.readAt ?? null,
  }));
  const all = [...team, ...parent].sort((a, b) => b.at - a.at);
  return { items: all.slice(0, limit).reverse(), more: all.length > limit };
}

const clampLimit = (n: number) => Math.min(Math.max(Math.floor(n), 1), 200);

/** The parent's own chat with the team. */
export const mine = query({
  args: { limit: v.number() },
  handler: async (ctx, { limit }) => {
    const { customer } = await requireParent(ctx);
    return threadOf(ctx, customer._id, clampLimit(limit));
  },
});

/** A parent writes to the team. */
export const parentSend = mutation({
  args: { text: v.string() },
  handler: async (ctx, args) => {
    const { customer } = await requireParent(ctx);
    const text = args.text.trim();
    if (!text) throw new ConvexError("Write something first.");
    if (text.length > MAX)
      throw new ConvexError("That's too long. Keep it under 1000 letters.");
    const stay = (
      await ctx.db
        .query("bookings")
        .withIndex("by_customer", (q) => q.eq("customerId", customer._id))
        .order("desc")
        .take(20)
    ).find((b) => b.status === "checked_in");
    const id = await ctx.db.insert("chatMessages", {
      customerId: customer._id,
      bookingId: stay?._id,
      text,
    });
    await ctx.scheduler.runAfter(0, internal.push.parentWrote, {
      messageId: id,
    });
    return id;
  },
});

/** The team's view of one parent's chat. */
export const thread = query({
  args: { customerId: v.id("customers"), limit: v.number() },
  handler: async (ctx, { customerId, limit }) => {
    await requireStaff(ctx);
    return threadOf(ctx, customerId, clampLimit(limit));
  },
});

/** The team opened the chat: the parent's messages count as read. */
export const markRead = mutation({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    await requireStaff(ctx);
    const unread = (
      await ctx.db
        .query("chatMessages")
        .withIndex("by_customer", (q) => q.eq("customerId", customerId))
        .order("desc")
        .take(200)
    ).filter((m) => m.readAt === undefined);
    const now = Date.now();
    for (const m of unread)
      await ctx.db.patch("chatMessages", m._id, { readAt: now });
  },
});

/** Unread parent messages per customer, for the dots on Updates. */
export async function unreadFor(ctx: QueryCtx, customerId: Id<"customers">) {
  const recent = await ctx.db
    .query("chatMessages")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .order("desc")
    .take(50);
  return recent.filter((m) => m.readAt === undefined).length;
}

/** For push.parentWrote: who wrote, what, and every team phone. */
export const wroteJob = internalQuery({
  args: { messageId: v.id("chatMessages") },
  handler: async (ctx, { messageId }) => {
    const m = await ctx.db.get("chatMessages", messageId);
    if (!m) return null;
    const customer = await ctx.db.get("customers", m.customerId);
    const subs = (await ctx.db.query("pushSubs").take(1000))
      .filter((s) => s.staffId !== undefined)
      .map((s) => ({
        _id: s._id,
        endpoint: s.endpoint,
        p256dh: s.p256dh,
        auth: s.auth,
      }));
    if (subs.length === 0) return null;
    const booking = m.bookingId
      ? await ctx.db.get("bookings", m.bookingId)
      : null;
    const pets = booking
      ? (
          await Promise.all(booking.petIds.map((id) => ctx.db.get("pets", id)))
        ).flatMap((p) => (p ? [p.name] : []))
      : [];
    const who = customer ? first(customer.name) : "A parent";
    return {
      subs,
      title: pets.length ? `${who} (${pets.join(", ")})` : who,
      body: m.text.length > 140 ? `${m.text.slice(0, 137)}...` : m.text,
      tag: `chat-${m.customerId}`,
      url: `/updates?chat=${m.customerId}`,
    };
  },
});
