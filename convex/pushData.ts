import { ConvexError, v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  type QueryCtx,
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { PARENT_LINE, type TaskKey } from "./lib/schedule";

// What the push sender (convex/push.ts, Node) needs from the database.

const names = (list: string[]) =>
  list.length <= 1
    ? (list[0] ?? "")
    : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;

async function subsFor(ctx: QueryCtx, customerId: Id<"customers">) {
  const subs = await ctx.db
    .query("pushSubs")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .take(20);
  return subs.map((s) => ({
    _id: s._id,
    endpoint: s.endpoint,
    p256dh: s.p256dh,
    auth: s.auth,
  }));
}

/** Who to tell about an update, and what to say. Null if nobody needs telling. */
export const forUpdate = internalQuery({
  args: { updateId: v.id("petUpdates") },
  handler: async (ctx, { updateId }) => {
    const u = await ctx.db.get("petUpdates", updateId);
    if (!u) return null;
    const booking = await ctx.db.get("bookings", u.bookingId);
    if (!booking) return null;
    const subs = await subsFor(ctx, booking.customerId);
    if (subs.length === 0) return null;
    const pets = (
      await Promise.all(u.petIds.map((id) => ctx.db.get("pets", id)))
    )
      .filter((p) => p !== null && p.customerId === booking.customerId)
      .map((p) => p!.name);
    const who = names(pets) || "your pet";
    const media = u.media ?? [];
    const photos = media.filter((m) => m.kind === "photo").length;
    const videos = media.length - photos;
    const title =
      videos > 0 && photos === 0
        ? videos === 1
          ? `New video of ${who}`
          : `New videos of ${who}`
        : photos > 0 && videos === 0
          ? photos === 1
            ? `New photo of ${who}`
            : `New photos of ${who}`
          : media.length > 0
            ? `New photos and videos of ${who}`
            : `News about ${who}`;
    const body =
      u.message.length > 160
        ? `${u.message.slice(0, 157).trimEnd()}...`
        : u.message;
    return { subs, title, body, tag: `update-${u._id}` };
  },
});

/** Who to tell about a ticked round. Null if the tick was undone or the stay ended. */
export const forCare = internalQuery({
  args: { careLogId: v.id("careLogs") },
  handler: async (ctx, { careLogId }) => {
    const log = await ctx.db.get("careLogs", careLogId);
    if (!log) return null;
    const booking = await ctx.db.get("bookings", log.bookingId);
    if (!booking || booking.status !== "checked_in") return null;
    const pet = await ctx.db.get("pets", log.petId);
    if (!pet) return null;
    const subs = await subsFor(ctx, booking.customerId);
    if (subs.length === 0) return null;
    const part = log.slot === "pm" ? "evening" : "morning";
    const title =
      log.kind === "meal"
        ? `${pet.name} just had ${log.slot === "pm" ? "dinner" : "breakfast"}`
        : log.kind === "walk"
          ? `${pet.name} is back from the ${part} walk`
          : log.kind === "medication"
            ? `${pet.name} had the ${part} meds`
            : null;
    if (!title) return null;
    return {
      subs,
      title,
      staffName: log.staffName.trim().split(/\s+/)[0] ?? log.staffName,
      at: log._creationTime,
      tag: `care-${pet._id}`,
    };
  },
});

/** Forgets phones the push service says are gone. */
export const drop = internalMutation({
  args: { ids: v.array(v.id("pushSubs")) },
  handler: async (ctx, { ids }) => {
    const now = Date.now();
    for (const id of ids) {
      const sub = await ctx.db.get("pushSubs", id);
      if (!sub) continue;
      await ctx.db.delete("pushSubs", id);
      if (!sub.customerId) continue;
      // The phone said the app is gone. If no other phone of theirs still
      // gets pings, the parent deleted the app.
      const left = await ctx.db
        .query("pushSubs")
        .withIndex("by_customer", (q) => q.eq("customerId", sub.customerId))
        .first();
      if (left) continue;
      const links = await ctx.db
        .query("parentLinks")
        .withIndex("by_customer", (q) => q.eq("customerId", sub.customerId!))
        .take(50);
      for (const l of links)
        if (l.appAt && !l.revoked)
          await ctx.db.patch("parentLinks", l._id, { appGoneAt: now });
    }
  },
});

/** A team member's phone, saved so the team can get pings later. */
export const saveStaff = mutation({
  args: { endpoint: v.string(), p256dh: v.string(), auth: v.string() },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    if (!args.endpoint.startsWith("https://") || args.endpoint.length > 2000) {
      throw new ConvexError("That doesn't look like a push address.");
    }
    const have = await ctx.db
      .query("pushSubs")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint))
      .unique();
    if (have)
      await ctx.db.patch("pushSubs", have._id, {
        staffId: me.id,
        p256dh: args.p256dh,
        auth: args.auth,
      });
    else await ctx.db.insert("pushSubs", { ...args, staffId: me.id });
  },
});

/** A tick on the daily schedule. Null if it was undone, or says nothing to parents. */
export const forCheck = internalQuery({
  args: { checkId: v.id("dailyChecks") },
  handler: async (ctx, { checkId }) => {
    const check = await ctx.db.get("dailyChecks", checkId);
    if (!check) return null;
    const line = PARENT_LINE[check.task as TaskKey];
    if (!line) return null;
    const booking = await ctx.db.get("bookings", check.bookingId);
    if (!booking || booking.status !== "checked_in") return null;
    const pet = await ctx.db.get("pets", check.petId);
    if (!pet) return null;
    const subs = await subsFor(ctx, booking.customerId);
    if (subs.length === 0) return null;
    return {
      subs,
      title: line(pet.name),
      staffName: check.staffName.trim().split(/\s+/)[0] ?? check.staffName,
      at: check._creationTime,
      tag: `check-${pet._id}`,
    };
  },
});
