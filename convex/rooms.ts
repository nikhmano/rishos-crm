import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { addDays, diffDays, isIsoDate, stayDates } from "./lib/dates";
import { makeEnricher, touching } from "./bookings";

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
      owner: b.customer.name,
      phone: b.customer.phone,
      service: b.service.name,
      unit: b.service.unit,
      checkIn: b.checkIn,
      checkOut: b.checkOut,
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
    const stays = staysOf(await Promise.all(rows.map(enrich)));
    return { rooms, stays };
  },
});

/** Puts a pet in a kennel or room, or takes it out (roomId null). */
export const assign = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    roomId: v.union(v.id("rooms"), v.null()),
  },
  handler: async (ctx, { bookingId, petId, roomId }) => {
    await requireStaff(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (!b || b.status === "cancelled")
      throw new ConvexError("That booking is gone.");
    if (!b.petIds.includes(petId))
      throw new ConvexError("That pet isn't on this booking.");
    const others = (b.rooms ?? []).filter((r) => r.petId !== petId);

    if (roomId === null) {
      await ctx.db.patch("bookings", bookingId, { rooms: others });
      return;
    }

    await checkRoom(ctx, b, petId, roomId);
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
  const mine = stayDates(b.checkIn, b.checkOut, await unitOf(b.serviceId));
  const used = new Map<string, number>();
  const overlapping: Doc<"bookings">[] = await touching(
    ctx,
    b.checkIn,
    b.checkOut === b.checkIn ? b.checkOut : addDays(b.checkOut, -1),
  );
  for (const o of overlapping) {
    // Pets from the same family can share a kennel, so only other
    // families' pets fill it up.
    if (o.customerId === b.customerId) continue;
    const inRoom = (o.rooms ?? []).filter(
      (r) => r.roomId === roomId && !(o._id === bookingId && r.petId === petId),
    ).length;
    if (inRoom === 0) continue;
    for (const d of stayDates(
      o.checkIn,
      o.checkOut,
      await unitOf(o.serviceId),
    )) {
      used.set(d, (used.get(d) ?? 0) + inRoom);
    }
  }
  const full = mine.find((d) => (used.get(d) ?? 0) >= room.capacity);
  if (full) {
    const day = new Date(`${full}T00:00:00Z`).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    throw new ConvexError(`${room.name} is already taken on ${day}.`);
  }
}
