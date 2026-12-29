import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { addDays, diffDays, isIsoDate, stayDates } from "./lib/dates";
import { isOverdue, leavesOn, makeEnricher, touching } from "./bookings";

/** The lounge's rooms: 28 dog kennels and 4 cat spaces, one pet each. */
export const ensureDefaults = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db.query("rooms").take(1);
    if (existing.length > 0) return "already set up";
    for (let i = 1; i <= 28; i++) {
      await ctx.db.insert("rooms", {
        name: `Kennel ${i}`,
        group: "Dog kennels",
        species: "dog",
        capacity: 1,
        sortOrder: i,
        active: true,
      });
    }
    for (let i = 1; i <= 4; i++) {
      await ctx.db.insert("rooms", {
        name: `Cat ${i}`,
        group: "Cat room",
        species: "cat",
        capacity: 1,
        sortOrder: 100 + i,
        active: true,
      });
    }
    return "added 32 rooms";
  },
});

type Enriched = Awaited<ReturnType<ReturnType<typeof makeEnricher>>>;

/** One row per pet: a booking for two dogs is two stays, maybe in two kennels. */
function staysOf(bookings: Enriched[]) {
  return bookings.flatMap((b) =>
    b.pets.map((p) => ({
      key: `${b._id}:${p._id}`,
      bookingId: b._id,
      petId: p._id,
      petName: p.name,
      species: p.species,
      breed: p.breed ?? null,
      diet: p.diet ?? null,
      medication: p.medication ?? null,
      feeding: p.feeding ?? null,
      allergies: p.allergies ?? null,
      belongings: (b.belongings ?? []).filter(
        (x) => !x.petId || x.petId === p._id,
      ).length,
      owner: b.customer.name,
      phone: b.customer.phone,
      service: b.service.name,
      unit: b.service.unit,
      checkIn: b.checkIn,
      checkOut: b.checkOut,
      // Overdue pets keep their kennel and their place on the day's sheet.
      until: leavesOn(b, b.service.unit),
      overdue: isOverdue(b),
      status: b.status,
      roomId: b.rooms?.find((r) => r.petId === p._id)?.roomId ?? null,
      bookedAt: b._creationTime,
      checkedInAt: b.checkedInAt ?? null,
    })),
  );
}

/** Everything the board needs for a date range: the rooms and every pet's stay. */
export const board = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || to < from) {
      throw new ConvexError("Bad dates.");
    }
    if (diffDays(from, to) > 62)
      throw new ConvexError("Pick two months or less.");

    const rooms = await ctx.db
      .query("rooms")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(200);
    const enrich = makeEnricher(ctx, me);
    const bookings = await Promise.all(
      (await touching(ctx, from, to)).map(enrich),
    );
    const stays = staysOf(bookings);
    return { rooms, stays };
  },
});

/** The newest bookings, cancelled ones too, for the table view. Latest check-in first. */
export const table = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireStaff(ctx);
    const rooms = await ctx.db
      .query("rooms")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(200);
    const rows = await ctx.db
      .query("bookings")
      .withIndex("by_checkIn")
      .order("desc")
      .take(500);
    const enrich = makeEnricher(ctx, me);
    const stays = staysOf(
      await Promise.all(rows.filter((b) => !b.unpaid).map(enrich)),
    );
    return { rooms, stays };
  },
});

/** Most pets in one kennel at once: siblings, or friends put together. */
/**
 * The kennels for a stay that isn't booked yet, with the ones already
 * taken on any of its nights marked. Used when a request is accepted.
 */
export const freeFor = query({
  args: { from: v.string(), to: v.string(), phone: v.optional(v.string()) },
  handler: async (ctx, { from, to, phone }) => {
    await requireStaff(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || to < from)
      throw new ConvexError("Bad dates.");
    // The family asking, if we know them: only their own pets may be joined.
    const family = phone
      ? (
          await ctx.db
            .query("customers")
            .withIndex("by_phone", (q) => q.eq("phone", phone))
            .first()
        )?._id
      : undefined;
    const strangers = new Set<Id<"rooms">>();
    const rooms = await ctx.db
      .query("rooms")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(200);
    const mine = new Set(stayDates(from, to, "night"));
    // Who is already in each kennel on those nights.
    const inside = new Map<Id<"rooms">, string[]>();
    const others = await touching(
      ctx,
      from,
      to === from ? to : addDays(to, -1),
      {
        unpaid: true,
      },
    );
    for (const o of others) {
      if (!o.rooms?.length) continue;
      const unit = (await ctx.db.get("services", o.serviceId))?.unit ?? "night";
      const nights = stayDates(o.checkIn, leavesOn(o, unit), unit);
      if (!nights.some((d) => mine.has(d))) continue;
      for (const r of o.rooms) {
        const pet = await ctx.db.get("pets", r.petId);
        const names = inside.get(r.roomId) ?? [];
        inside.set(r.roomId, names);
        if (!family || o.customerId !== family) strangers.add(r.roomId);
        if (pet && !names.includes(pet.name)) names.push(pet.name);
      }
    }
    // A kennel with another family's pet in it is not offered at all.
    return rooms
      .filter((r) => !strangers.has(r._id))
      .map((r) => ({
        _id: r._id,
        name: r.name,
        species: r.species,
        taken: inside.has(r._id),
        who: inside.get(r._id) ?? [],
      }));
  },
});

export const TOGETHER = 5;

/** Puts a pet in a kennel or room, or takes it out (roomId null). */
export const assign = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    roomId: v.union(v.id("rooms"), v.null()),
    // Another family's pet is in there and the team says they're friends.
    friends: v.optional(v.boolean()),
  },
  handler: async (ctx, { bookingId, petId, roomId, friends }) => {
    await requireStaff(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (!b || b.status === "cancelled")
      throw new ConvexError("That booking is gone.");
    if (!b.petIds.includes(petId))
      throw new ConvexError("That pet isn't on this booking.");
    const others = (b.rooms ?? []).filter((r) => r.petId !== petId);

    // No pet is left without a kennel: it can move, never be taken out.
    if (roomId === null) {
      if (others.length !== (b.rooms ?? []).length)
        throw new ConvexError(
          "Every pet stays in a kennel. Move them to another one instead.",
        );
      return;
    }

    await checkRoom(ctx, b, petId, roomId, friends);
    await ctx.db.patch("bookings", bookingId, {
      rooms: [...others, { petId, roomId }],
    });
  },
});

/** Throws if this pet can't go in this room for this booking's nights. */
export async function checkRoom(
  ctx: MutationCtx,
  b: Doc<"bookings">,
  petId: Id<"pets">,
  roomId: Id<"rooms">,
  friends = false,
) {
  const bookingId = b._id;
  const room = await ctx.db.get("rooms", roomId);
  if (!room || !room.active) throw new ConvexError("That room is gone.");
  const pet = await ctx.db.get("pets", petId);
  if (pet && pet.species !== "other" && pet.species !== room.species) {
    throw new ConvexError(
      `${pet.name} is a ${pet.species}. ${room.name} is for ${room.species}s.`,
    );
  }

  // Count who else is in this room on each night of the stay.
  const unitOf = async (serviceId: Id<"services">) =>
    (await ctx.db.get("services", serviceId))?.unit ?? "night";
  const myUnit = await unitOf(b.serviceId);
  const until = leavesOn(b, myUnit);
  const mine = stayDates(b.checkIn, until, myUnit);
  // Pets in the room each night: all of them, and other families' only.
  const used = new Map<string, number>();
  const strangers = new Map<string, number>();
  const overlapping: Doc<"bookings">[] = await touching(
    ctx,
    b.checkIn,
    until === b.checkIn ? until : addDays(until, -1),
    { unpaid: true },
  );
  for (const o of overlapping) {
    const inRoom = (o.rooms ?? []).filter(
      (r) => r.roomId === roomId && !(o._id === bookingId && r.petId === petId),
    ).length;
    if (inRoom === 0) continue;
    const unit = await unitOf(o.serviceId);
    for (const d of stayDates(o.checkIn, leavesOn(o, unit), unit)) {
      used.set(d, (used.get(d) ?? 0) + inRoom);
      if (o.customerId !== b.customerId)
        strangers.set(d, (strangers.get(d) ?? 0) + inRoom);
    }
  }
  const dayOf = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  // Siblings, or friends the team has said can bunk together, share a
  // kennel: up to TOGETHER pets in one at a time.
  // A bigger room (the cat room) keeps its own, larger limit.
  const most = Math.max(TOGETHER, room.capacity);
  const crowded = mine.find((d) => (used.get(d) ?? 0) >= most);
  if (crowded) {
    throw new ConvexError(
      `${room.name} already has ${most} pets on ${dayOf(crowded)}. That's the most together.`,
    );
  }
  // Another family's pet in there: only if they're friends.
  const taken = mine.find(
    (d) =>
      (strangers.get(d) ?? 0) > 0 &&
      (used.get(d) ?? 0) >= room.capacity &&
      !friends,
  );
  if (taken) {
    throw new ConvexError({
      code: "friends",
      message: `${room.name} has another family's pet on ${dayOf(taken)}.`,
    });
  }
}

/**
 * Gives a kennel to every pet on a live stay that has none: the first one
 * free for all its nights, or the one its own family already has. Two at a
 * time: run again with the `skip` it returns while `left` is above zero. Pets it can't place stay
 * as they are and are counted in `stuck`.
 */
export const placeEveryone = internalMutation({
  args: { skip: v.optional(v.number()) },
  handler: async (ctx, { skip = 0 }) => {
    const rooms = (
      await ctx.db
        .query("rooms")
        .withIndex("by_active", (q) => q.eq("active", true))
        .take(200)
    ).sort((a, b) => a.sortOrder - b.sortOrder);
    const live = (await ctx.db.query("bookings").take(4000))
      .filter((b) => b.status === "booked" || b.status === "checked_in")
      .sort((a, b) => a.checkIn.localeCompare(b.checkIn));
    let placed = 0;
    let stuck = 0;
    let left = 0;
    let seen = 0;
    for (const b0 of live) {
      for (const petId of b0.petIds) {
        const b = (await ctx.db.get("bookings", b0._id))!;
        if ((b.rooms ?? []).some((r) => r.petId === petId)) continue;
        // Ones that could not be placed last time are passed over.
        if (seen++ < skip) continue;
        if (placed + stuck >= 2) {
          left++;
          continue;
        }
        let done = false;
        for (const room of rooms) {
          try {
            await checkRoom(ctx, b, petId, room._id);
          } catch {
            continue;
          }
          await ctx.db.patch("bookings", b._id, {
            rooms: [...(b.rooms ?? []), { petId, roomId: room._id }],
          });
          done = true;
          break;
        }
        if (done) placed++;
        else stuck++;
      }
    }
    return { placed, stuck, left, skip: skip + stuck };
  },
});
