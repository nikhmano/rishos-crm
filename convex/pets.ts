import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireStaff } from "./lib/auth";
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
  medication: v.optional(v.string()),
  medicalNotes: v.optional(v.string()),
  behaviourNotes: v.optional(v.string()),
  vetName: v.optional(v.string()),
  vetPhone: v.optional(v.string()),
};

function prepare<T extends { name: string; birthDate?: string; weightKg?: number }>(args: T): T {
  const fields = tidy(args);
  if (fields.birthDate && !isIsoDate(fields.birthDate)) {
    throw new ConvexError("Birthday isn't a real date.");
  }
  if (fields.weightKg !== undefined && (fields.weightKg <= 0 || fields.weightKg > 150)) {
    throw new ConvexError("Weight should be between 0 and 150 kg.");
  }
  return { ...fields, name: requireName(args.name, "The pet") };
}

export const create = mutation({
  args: { customerId: v.id("customers"), ...petFields },
  handler: async (ctx, { customerId, ...args }) => {
    await requireStaff(ctx);
    if (!(await ctx.db.get("customers", customerId))) {
      throw new ConvexError("Owner not found.");
    }
    return await ctx.db.insert("pets", { ...prepare(args), customerId, archived: false });
  },
});

export const update = mutation({
  args: { petId: v.id("pets"), ...petFields },
  handler: async (ctx, { petId, ...args }) => {
    await requireStaff(ctx);
    if (!(await ctx.db.get("pets", petId))) throw new ConvexError("Pet not found.");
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
    if (active.some((b) => b.petIds.includes(petId) && (b.status === "booked" || b.status === "checked_in"))) {
      throw new ConvexError(`${pet.name} has an open booking. Finish or cancel it first.`);
    }
    await ctx.db.patch("pets", petId, { archived: true });
  },
});
