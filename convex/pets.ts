import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { isStaffRole, requireRole, requireUser } from "./lib/auth";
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
  vaccinationsUpToDate: v.boolean(),
  vaccinationNotes: v.optional(v.string()),
  feedingNotes: v.optional(v.string()),
  medicalNotes: v.optional(v.string()),
  behaviourNotes: v.optional(v.string()),
  vetName: v.optional(v.string()),
  vetPhone: v.optional(v.string()),
};

type PetInput = {
  name: string;
  birthDate?: string;
  weightKg?: number;
  [k: string]: unknown;
};

function clean<T extends PetInput>(args: T): T {
  const name = args.name.trim();
  if (!name) throw new ConvexError("Your pet needs a name.");
  if (args.birthDate && !isIsoDate(args.birthDate)) {
    throw new ConvexError("Birth date isn't a valid date.");
  }
  if (args.weightKg !== undefined && (args.weightKg <= 0 || args.weightKg > 200)) {
    throw new ConvexError("Weight looks wrong.");
  }
  const out: Record<string, unknown> = { ...args, name };
  for (const [k, val] of Object.entries(out)) {
    if (typeof val === "string") out[k] = val.trim() || undefined;
  }
  out.name = name;
  return out as T;
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query("pets")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id).eq("archived", false))
      .take(100);
  },
});

export const get = query({
  args: { petId: v.id("pets") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const pet = await ctx.db.get("pets", args.petId);
    if (!pet) return null;
    if (pet.ownerId !== user._id && !isStaffRole(user.role)) return null;
    return pet;
  },
});

export const forCustomer = query({
  args: { customerId: v.id("users") },
  handler: async (ctx, args) => {
    await requireRole(ctx, ["owner", "staff"]);
    return await ctx.db
      .query("pets")
      .withIndex("by_owner", (q) => q.eq("ownerId", args.customerId).eq("archived", false))
      .take(100);
  },
});

export const create = mutation({
  args: petFields,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await ctx.db.insert("pets", {
      ...clean(args),
      ownerId: user._id,
      archived: false,
    });
  },
});

export const update = mutation({
  args: { petId: v.id("pets"), ...petFields },
  handler: async (ctx, { petId, ...args }) => {
    const user = await requireUser(ctx);
    const pet = await ctx.db.get("pets", petId);
    if (!pet || (pet.ownerId !== user._id && !isStaffRole(user.role))) {
      throw new ConvexError("Pet not found.");
    }
    await ctx.db.patch("pets", petId, clean(args));
  },
});

export const archive = mutation({
  args: { petId: v.id("pets") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const pet = await ctx.db.get("pets", args.petId);
    if (!pet || pet.ownerId !== user._id) throw new ConvexError("Pet not found.");
    await ctx.db.patch("pets", pet._id, { archived: true });
  },
});
