import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { nextPetNum } from "./lib/petId";
import { placeAdvances } from "./lib/advances";
import { linkLeadHistory } from "./lib/leadLink";
import type { Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { normalizePhone, requireName, requirePhone, tidy } from "./lib/clean";
import { insertBooking } from "./bookings";
import { diffDays } from "./lib/dates";
import { checkRoom } from "./rooms";
import { begin, endsValidator, repeatValidator } from "./subscriptions";
import { speciesValidator } from "./schema";
import type { BoardSize } from "./lib/prices";

/**
 * The New booking screen in one step: a new or saved owner, saved pets and
 * new ones, the stay, and a kennel for each pet. All saved, or none of it.
 */
export const save = mutation({
  args: {
    owner: v.union(
      v.object({ customerId: v.id("customers") }),
      v.object({ name: v.string(), phone: v.string() }),
    ),
    pets: v.array(
      v.object({
        petId: v.optional(v.id("pets")),
        // For a pet that isn't saved yet.
        name: v.optional(v.string()),
        species: v.optional(speciesValidator),
        breed: v.optional(v.string()),
        vaccinated: v.optional(v.boolean()),
        roomId: v.optional(v.id("rooms")),
        // Boarding size, for dogs. Remembered on the pet.
        size: v.optional(
          v.union(
            v.literal("small"),
            v.literal("medium"),
            v.literal("large"),
            v.literal("giant"),
          ),
        ),
      }),
    ),
    // Boarding and day care can be booked together on different dates. With
    // neither, it's one visit for the add-ons. Extras and kennels go on the
    // first one.
    stays: v.array(
      v.object({
        serviceId: v.id("services"),
        checkIn: v.string(),
        checkOut: v.string(),
      }),
    ),
    // Add-ons from the price list. pet is an index into pets; left out means
    // the whole booking (a party).
    extras: v.optional(
      v.array(
        v.object({
          itemId: v.string(),
          qty: v.number(),
          pet: v.optional(v.number()),
          date: v.string(),
        }),
      ),
    ),
    notes: v.optional(v.string()),
    unitPricePaise: v.optional(v.number()),
    // Money off the whole booking, agreed by an admin. Goes on the first stay.
    discountPaise: v.optional(v.number()),
    // Nothing paid now: the whole bill is taken when they pick the pet up.
    payAtPickup: v.optional(v.boolean()),
    // This booking repeats, and Razorpay autopay collects for each round.
    subscription: v.optional(
      v.object({ repeat: repeatValidator, ends: endsValidator }),
    ),
  },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    if (args.pets.length === 0) throw new ConvexError("Add at least one pet.");
    if (args.pets.length > 8)
      throw new ConvexError(
        "That's a lot of pets. Split it into two bookings.",
      );
    if ((args.notes ?? "").length > 1000)
      throw new ConvexError("Keep the note under 1000 letters.");

    let customerId: Id<"customers">;
    if ("customerId" in args.owner) {
      if (!(await ctx.db.get("customers", args.owner.customerId))) {
        throw new ConvexError("That owner is gone.");
      }
      customerId = args.owner.customerId;
    } else {
      const phone = requirePhone(args.owner.phone);
      const name = requireName(args.owner.name, "The owner");
      const existing = await ctx.db
        .query("customers")
        .withIndex("by_phone", (i) => i.eq("phone", normalizePhone(phone)))
        .first();
      if (existing) {
        throw new ConvexError(
          `That number is already saved for ${existing.name}. Pick them instead.`,
        );
      }
      customerId = await ctx.db.insert("customers", {
        name,
        phone,
        createdBy: me.id,
      });
    }

    const madeOwner = "customerId" in args.owner ? undefined : customerId;
    const madePets: Id<"pets">[] = [];
    const petIds: Id<"pets">[] = [];
    const sizes: Partial<Record<Id<"pets">, BoardSize>> = {};
    for (const p of args.pets) {
      if (p.petId) {
        petIds.push(p.petId);
        if (p.size) sizes[p.petId] = p.size;
        continue;
      }
      if (!p.species)
        throw new ConvexError("Say if each new pet is a dog or a cat.");
      const fields = tidy({ breed: p.breed });
      const newId = await ctx.db.insert("pets", {
        customerId,
        name: requireName(p.name ?? "", "Each pet"),
        species: p.species,
        breed: fields.breed,
        vaccinated: p.vaccinated ?? false,
        boardSize: p.species === "dog" ? p.size : undefined,
        archived: false,
        num: await nextPetNum(ctx),
      });
      petIds.push(newId);
      madePets.push(newId);
      await linkLeadHistory(ctx, newId, me.id);
    }

    if (args.stays.length === 0 || args.stays.length > 2) {
      throw new ConvexError("Pick what they're coming for.");
    }
    if (
      new Set(args.stays.map((s) => s.serviceId)).size !== args.stays.length
    ) {
      throw new ConvexError("A service is on the booking twice.");
    }
    for (const x of args.extras ?? []) {
      if (x.pet !== undefined && (x.pet < 0 || x.pet >= petIds.length)) {
        throw new ConvexError("An extra is for a pet not on this booking.");
      }
    }
    let boardingNights = 0;
    for (const s of args.stays) {
      const service = await ctx.db.get("services", s.serviceId);
      if (service?.unit === "night") {
        boardingNights = diffDays(s.checkIn, s.checkOut);
      }
    }

    // One booking per stay. The second checks the first for overlaps.
    let bookingId: Id<"bookings"> | undefined;
    const made: Id<"bookings">[] = [];
    for (const [i, s] of args.stays.entries()) {
      const id = await insertBooking(ctx, me, {
        customerId,
        serviceId: s.serviceId,
        petIds,
        checkIn: s.checkIn,
        checkOut: s.checkOut,
        notes: args.notes,
        unitPricePaise: i === 0 ? args.unitPricePaise : undefined,
        discountPaise: i === 0 ? args.discountPaise : undefined,
        sizes,
        extras:
          i === 0
            ? (args.extras ?? []).map((x) => ({
                itemId: x.itemId,
                qty: x.qty,
                petId: x.pet !== undefined ? petIds[x.pet] : undefined,
                date: x.date,
              }))
            : undefined,
        boardingNights,
      });
      bookingId ??= id;
      made.push(id);
    }
    if (!bookingId) throw new ConvexError("Pick what they're coming for.");

    // Off the Lounge until it's paid. The first stay carries the payment.
    // Pay at pickup goes straight on, owing the whole bill, and isn't swept.
    if (!args.payAtPickup && !args.subscription) {
      for (const id of made)
        await ctx.db.patch("bookings", id, {
          unpaid: true,
          ...(id === bookingId
            ? { madeWith: { customerId: madeOwner, petIds: madePets } }
            : { payWith: bookingId }),
        });
      await ctx.scheduler.runAfter(
        2 * 3_600_000 + 10 * 60_000,
        internal.removals.sweepUnpaid,
        { bookingId },
      );
    }

    // Remember a saved dog's size for next time.
    for (const [id, size] of Object.entries(sizes)) {
      const pet = await ctx.db.get("pets", id as Id<"pets">);
      if (pet && pet.species === "dog" && pet.boardSize !== size) {
        await ctx.db.patch("pets", pet._id, { boardSize: size });
      }
    }

    // Kennels last, so the stay's nights are known. A full kennel undoes everything.
    const rooms: { petId: Id<"pets">; roomId: Id<"rooms"> }[] = [];
    for (const [i, p] of args.pets.entries()) {
      // No pet is booked in without a kennel.
      if (!p.roomId) throw new ConvexError("Pick a kennel for every pet.");
      // Patched one by one, so two pets in the cat room count against each other.
      const b = (await ctx.db.get("bookings", bookingId))!;
      await checkRoom(ctx, b, petIds[i], p.roomId);
      rooms.push({ petId: petIds[i], roomId: p.roomId });
      await ctx.db.patch("bookings", bookingId, { rooms });
    }

    // An advance paid while they were still an enquiry comes off this stay.
    await placeAdvances(ctx, customerId);
    if (args.subscription)
      await begin(ctx, me, {
        customerId,
        bookingIds: made,
        repeat: args.subscription.repeat,
        ends: args.subscription.ends,
      });
    return bookingId;
  },
});
