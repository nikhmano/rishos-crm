import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { nextPetNum } from "./lib/petId";
import { linkLeadHistory } from "./lib/leadLink";
import type { Doc } from "./_generated/dataModel";
import { requireStaff, requireAdmin } from "./lib/auth";
import { withoutMoney } from "./lib/money";
import { requireName, tidy } from "./lib/clean";
import { isIsoDate } from "./lib/dates";
import { speciesValidator } from "./schema";

const petFields = {
  name: v.string(),
  species: speciesValidator,
  breed: v.optional(v.string()),
  sex: v.optional(v.union(v.literal("male"), v.literal("female"))),
  birthDate: v.optional(v.string()),
  weightKg: v.optional(v.number()),
  neutered: v.optional(v.boolean()),
  vaccinated: v.boolean(),
  vaccinationNotes: v.optional(v.string()),
  feeding: v.optional(v.string()),
  diet: v.optional(v.union(v.literal("veg"), v.literal("nonveg"))),
  medication: v.optional(v.string()),
  medicalNotes: v.optional(v.string()),
  allergies: v.optional(v.string()),
  dewormedOn: v.optional(v.string()),
  tickTreatedOn: v.optional(v.string()),
  behaviourNotes: v.optional(v.string()),
  vetName: v.optional(v.string()),
  vetPhone: v.optional(v.string()),
};

function prepare<
  T extends {
    name: string;
    birthDate?: string;
    weightKg?: number;
    dewormedOn?: string;
    tickTreatedOn?: string;
  },
>(args: T): T {
  const fields = tidy(args);
  if (fields.birthDate && !isIsoDate(fields.birthDate)) {
    throw new ConvexError("Birthday isn't a real date.");
  }
  if (fields.dewormedOn && !isIsoDate(fields.dewormedOn)) {
    throw new ConvexError("Deworming date isn't a real date.");
  }
  if (fields.tickTreatedOn && !isIsoDate(fields.tickTreatedOn)) {
    throw new ConvexError("Tick treatment date isn't a real date.");
  }
  if (
    fields.weightKg !== undefined &&
    (fields.weightKg <= 0 || fields.weightKg > 150)
  ) {
    throw new ConvexError("Weight should be between 0 and 150 kg.");
  }
  return { ...fields, name: requireName(args.name, "The pet") };
}

export const create = mutation({
  args: { customerId: v.id("customers"), ...petFields },
  handler: async (ctx, { customerId, ...args }) => {
    const me = await requireStaff(ctx);
    if (!(await ctx.db.get("customers", customerId))) {
      throw new ConvexError("Owner not found.");
    }
    const id = await ctx.db.insert("pets", {
      ...prepare(args),
      customerId,
      archived: false,
      num: await nextPetNum(ctx),
    });
    await linkLeadHistory(ctx, id, me.id);
    return id;
  },
});

export const update = mutation({
  args: { petId: v.id("pets"), ...petFields },
  handler: async (ctx, { petId, ...args }) => {
    await requireStaff(ctx);
    if (!(await ctx.db.get("pets", petId)))
      throw new ConvexError("Pet not found.");
    await ctx.db.patch("pets", petId, prepare(args));
  },
});

/** Hides a pet (passed away, rehomed). Old bookings keep pointing at it. */
export const archive = mutation({
  args: { petId: v.id("pets") },
  handler: async (ctx, { petId }) => {
    await requireStaff(ctx);
    const pet = await ctx.db.get("pets", petId);
    if (!pet) throw new ConvexError("Pet not found.");
    const active = await ctx.db
      .query("bookings")
      .withIndex("by_customer", (q) => q.eq("customerId", pet.customerId))
      .take(200);
    if (
      active.some(
        (b) =>
          b.petIds.includes(petId) &&
          (b.status === "booked" || b.status === "checked_in"),
      )
    ) {
      throw new ConvexError(
        `${pet.name} has an open booking. Finish or cancel it first.`,
      );
    }
    await ctx.db.patch("pets", petId, { archived: true });
  },
});

/** Everything the Customers profile shows for one pet: owner, other pets, shots and stays. */
export const profile = query({
  args: { petId: v.id("pets") },
  handler: async (ctx, { petId }) => {
    const me = await requireAdmin(ctx);
    const pet = await ctx.db.get("pets", petId);
    if (!pet) return null;
    const owner = await ctx.db.get("customers", pet.customerId);
    if (!owner) return null;
    const family = await ctx.db
      .query("pets")
      .withIndex("by_customer", (q) =>
        q.eq("customerId", pet.customerId).eq("archived", false),
      )
      .take(30);
    const vaccinations = await ctx.db
      .query("vaccinations")
      .withIndex("by_pet", (q) => q.eq("petId", petId))
      .take(100);
    const bookings = await ctx.db
      .query("bookings")
      .withIndex("by_customer", (q) => q.eq("customerId", pet.customerId))
      .order("desc")
      .take(200);
    const services = new Map<string, Doc<"services"> | null>();
    const stays = [];
    for (const b of bookings) {
      if (!b.petIds.includes(petId) || b.unpaid) continue;
      if (!services.has(b.serviceId)) {
        services.set(b.serviceId, await ctx.db.get("services", b.serviceId));
      }
      const service = services.get(b.serviceId);
      stays.push(
        withoutMoney(me, {
          _id: b._id,
          checkIn: b.checkIn,
          checkOut: b.checkOut,
          status: b.status,
          service: service?.name ?? "Stay",
          unit: service?.unit ?? ("night" as const),
          pets: b.petIds.length,
          totalPaise: b.totalPaise,
        }),
      );
    }
    stays.sort((a, b) => b.checkIn.localeCompare(a.checkIn));
    vaccinations.sort((a, b) =>
      (b.givenOn ?? b.dueOn ?? "").localeCompare(a.givenOn ?? a.dueOn ?? ""),
    );
    return {
      pet,
      owner,
      others: family
        .filter((p) => p._id !== petId)
        .map((p) => ({
          _id: p._id,
          name: p.name,
          species: p.species,
          breed: p.breed,
        })),
      vaccinations,
      stays,
    };
  },
});

/**
 * For Add booking's vaccine add-ons: when each of these pets is next due
 * for each vaccine on its record (the latest record per vaccine).
 */
export const nextShots = query({
  args: { petIds: v.array(v.id("pets")) },
  handler: async (ctx, { petIds }) => {
    await requireStaff(ctx);
    const out: { petId: string; vaccine: string; dueOn?: string }[] = [];
    for (const petId of petIds.slice(0, 20)) {
      const rows = await ctx.db
        .query("vaccinations")
        .withIndex("by_pet", (q) => q.eq("petId", petId))
        .take(100);
      const latest = new Map<string, (typeof rows)[number]>();
      for (const r of rows) {
        const key = r.vaccine.trim().toLowerCase();
        const was = latest.get(key);
        const at = r.givenOn ?? r.dueOn ?? "";
        if (!was || at > (was.givenOn ?? was.dueOn ?? "")) latest.set(key, r);
      }
      for (const r of latest.values())
        out.push({ petId, vaccine: r.vaccine, dueOn: r.dueOn });
    }
    return out;
  },
});

/**
 * One-off tidy-up: every pet gets a Pet ID (oldest first, after the last
 * one given), and lead vet visits move onto pets already on file.
 */
export const giveMissingIds = internalMutation({
  args: {},
  handler: async (ctx) => {
    const pets = await ctx.db.query("pets").order("asc").take(5000);
    let numbered = 0;
    let linked = 0;
    for (const p of pets) {
      if (!p.num) {
        await ctx.db.patch("pets", p._id, { num: await nextPetNum(ctx) });
        numbered += 1;
      }
      linked += await linkLeadHistory(ctx, p._id, "tidy-up");
    }
    return { numbered, linked, pets: pets.length };
  },
});
