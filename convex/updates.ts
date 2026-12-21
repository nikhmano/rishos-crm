import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { appStatus } from "./lib/appStatus";
import { internal } from "./_generated/api";
import { makeEnricher } from "./bookings";
import { requireStaff } from "./lib/auth";
import { isIsoDate, todayIst } from "./lib/dates";
import { checkMedia, deleteMedia, mediaLine, withUrls } from "./media";
import { mediaValidator } from "./schema";
import { unreadFor } from "./chat";

export const TAGS = [
  "Walk",
  "Meal",
  "Playtime",
  "Bath",
  "Nap",
  "Meds given",
] as const;

/** Pets in the lounge right now, each with the updates their parents got on `date`. */
export const lounge = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(date)) throw new ConvexError("Bad date.");
    const enrich = makeEnricher(ctx, me);

    const [here, sent] = await Promise.all([
      ctx.db
        .query("bookings")
        .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
        .take(300),
      ctx.db
        .query("petUpdates")
        .withIndex("by_date", (q) => q.eq("date", date))
        .order("desc")
        .take(1000),
    ]);

    const stays = await Promise.all(here.map(enrich));
    const updates = await Promise.all(
      sent.map(async (u) => ({ ...u, media: await withUrls(ctx, u.media) })),
    );
    const withPets = stays.filter((s) => s.pets.length > 0);
    const unread = await Promise.all(
      withPets.map((s) => unreadFor(ctx, s.customer._id)),
    );
    const apps = await Promise.all(
      withPets.map((s) => appStatus(ctx, s.customer._id)),
    );
    return withPets
      .map((s, i) => {
        const mine = updates.filter((u) => u.bookingId === s._id);
        return {
          ...s,
          updates: mine,
          unread: unread[i],
          app: apps[i],
        };
      })
      .sort((a, b) => a.pets[0].name.localeCompare(b.pets[0].name));
  },
});

/**
 * Saves an update and lets the pet parent's app know. Photos and videos are
 * uploaded first (media.uploadUrl); the message can be empty when there are some.
 */
export const send = mutation({
  args: {
    bookingId: v.id("bookings"),
    petIds: v.array(v.id("pets")),
    date: v.string(),
    tags: v.array(v.string()),
    message: v.string(),
    media: v.optional(v.array(mediaValidator)),
  },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(args.date)) throw new ConvexError("Bad date.");
    const booking = await ctx.db.get("bookings", args.bookingId);
    if (!booking || booking.status === "cancelled")
      throw new ConvexError("That stay is gone.");
    if (args.petIds.length === 0)
      throw new ConvexError("Pick at least one pet.");
    if (args.petIds.some((id) => !booking.petIds.includes(id))) {
      throw new ConvexError("That pet isn't on this stay.");
    }
    const tags = [...new Set(args.tags)];
    if (tags.some((t) => !(TAGS as readonly string[]).includes(t)))
      throw new ConvexError("Unknown tag.");
    const media = await checkMedia(ctx, args.media ?? []);
    const petIds = [...new Set(args.petIds)];
    let message = args.message.trim();
    if (!message && media.length > 0) {
      const pets = await Promise.all(
        petIds.map((id) => ctx.db.get("pets", id)),
      );
      const list = pets.flatMap((p) => (p ? [p.name] : []));
      const joined =
        list.length <= 1
          ? (list[0] ?? "your pet")
          : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
      message = mediaLine(media, joined);
    }
    if (!message) throw new ConvexError("Write something first.");
    if (message.length > 1500)
      throw new ConvexError("That's too long. Keep it under 1500 letters.");

    const id = await ctx.db.insert("petUpdates", {
      bookingId: args.bookingId,
      petIds,
      date: args.date,
      tags,
      message,
      media: media.length > 0 ? media : undefined,
      sentBy: me.id,
      sentByName: me.name,
    });
    await ctx.scheduler.runAfter(0, internal.push.updateSent, { updateId: id });
    return id;
  },
});

/**
 * Takes back an update sent by mistake, with its photos and videos. The
 * person who sent it can, the same day; admins any time.
 */
export const remove = mutation({
  args: { id: v.id("petUpdates") },
  handler: async (ctx, { id }) => {
    const me = await requireStaff(ctx);
    const u = await ctx.db.get("petUpdates", id);
    if (!u) return;
    if (me.access !== "admin" && (u.sentBy !== me.id || u.date !== todayIst()))
      throw new ConvexError(
        "Only the person who sent it can take it back, and only the same day.",
      );
    await deleteMedia(ctx, u.media);
    await ctx.db.delete("petUpdates", id);
  },
});

/**
 * Every pet parent who isn't staying right now, for the "Not in house" list
 * on Updates: their pets, app status, unread messages and last stay.
 */
export const others = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const here = new Set(
      (
        await ctx.db
          .query("bookings")
          .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
          .take(300)
      ).map((b) => b.customerId as string),
    );
    const customers = await ctx.db.query("customers").take(2000);
    const out = [];
    for (const c of customers) {
      if (here.has(c._id)) continue;
      const pets = (
        await ctx.db
          .query("pets")
          .withIndex("by_customer", (q) => q.eq("customerId", c._id))
          .take(20)
      )
        .filter((p) => !p.archived)
        .map((p) => ({
          _id: p._id,
          name: p.name,
          species: p.species,
          breed: p.breed,
        }));
      if (pets.length === 0) continue;
      const last = (
        await ctx.db
          .query("bookings")
          .withIndex("by_customer", (q) => q.eq("customerId", c._id))
          .order("desc")
          .take(10)
      ).find((b) => b.status === "checked_out");
      out.push({
        customer: { _id: c._id, name: c.name, phone: c.phone },
        pets,
        unread: await unreadFor(ctx, c._id),
        app: await appStatus(ctx, c._id),
        lastOut: last?.checkOut,
      });
    }
    // Unread first, then the most recent visitors.
    return out.sort(
      (a, b) =>
        Number(b.unread > 0) - Number(a.unread > 0) ||
        (b.lastOut ?? "").localeCompare(a.lastOut ?? "") ||
        a.customer.name.localeCompare(b.customer.name),
    );
  },
});
