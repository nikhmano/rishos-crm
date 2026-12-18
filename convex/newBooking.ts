import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { normalizePhone, requireName, requirePhone, tidy } from "./lib/clean";
import { insertBooking } from "./bookings";
import { checkRoom } from "./rooms";
import { speciesValidator } from "./schema";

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
      }),
    ),
    serviceId: v.id("services"),
    checkIn: v.string(),
    checkOut: v.string(),
    notes: v.optional(v.string()),
    unitPricePaise: v.optional(v.number()),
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

    const petIds: Id<"pets">[] = [];
    for (const p of args.pets) {
      if (p.petId) {
        petIds.push(p.petId);
        continue;
      }
      if (!p.species)
        throw new ConvexError("Say if each new pet is a dog or a cat.");
      const fields = tidy({ breed: p.breed });
      petIds.push(
        await ctx.db.insert("pets", {
          customerId,
          name: requireName(p.name ?? "", "Each pet"),
          species: p.species,
          breed: fields.breed,
          vaccinated: p.vaccinated ?? false,
          archived: false,
        }),
      );
    }

    const bookingId = await insertBooking(ctx, me, {
      customerId,
      serviceId: args.serviceId,
      petIds,
      checkIn: args.checkIn,
      checkOut: args.checkOut,
      notes: args.notes,
      unitPricePaise: args.unitPricePaise,
    });

    // Kennels last, so the stay's nights are known. A full kennel undoes everything.
    const rooms: { petId: Id<"pets">; roomId: Id<"rooms"> }[] = [];
    for (const [i, p] of args.pets.entries()) {
      if (!p.roomId) continue;
      // Patched one by one, so two pets in the cat room count against each other.
      const b = (await ctx.db.get("bookings", bookingId))!;
      await checkRoom(ctx, b, petIds[i], p.roomId);
      rooms.push({ petId: petIds[i], roomId: p.roomId });
      await ctx.db.patch("bookings", bookingId, { rooms });
    }
    return bookingId;
  },
});
