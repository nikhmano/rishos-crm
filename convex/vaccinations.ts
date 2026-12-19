import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireStaff } from "./lib/auth";
import { isIsoDate } from "./lib/dates";

/** A pet's shots, newest first. */
export const forPet = query({
  args: { petId: v.id("pets") },
  handler: async (ctx, { petId }) => {
    await requireStaff(ctx);
    const rows = await ctx.db
      .query("vaccinations")
      .withIndex("by_pet", (q) => q.eq("petId", petId))
      .take(100);
    return rows.sort((a, b) =>
      (b.givenOn ?? b.dueOn ?? "").localeCompare(a.givenOn ?? a.dueOn ?? ""),
    );
  },
});

const shotFields = {
  vaccine: v.string(),
  givenOn: v.optional(v.string()),
  dueOn: v.optional(v.string()),
  note: v.optional(v.string()),
};

function prepare(args: {
  vaccine: string;
  givenOn?: string;
  dueOn?: string;
  note?: string;
}) {
  const vaccine = args.vaccine.trim();
  if (!vaccine) throw new ConvexError("Which vaccine was it?");
  if (vaccine.length > 60)
    throw new ConvexError("That vaccine name is too long.");
  const givenOn = args.givenOn?.trim() || undefined;
  const dueOn = args.dueOn?.trim() || undefined;
  if (givenOn && !isIsoDate(givenOn))
    throw new ConvexError("Given on isn't a real date.");
  if (dueOn && !isIsoDate(dueOn))
    throw new ConvexError("Due on isn't a real date.");
  if (!givenOn && !dueOn)
    throw new ConvexError("Add when it was given or when it's due.");
  if (givenOn && dueOn && dueOn <= givenOn) {
    throw new ConvexError("The next shot should be due after it was given.");
  }
  const note = args.note?.trim() || undefined;
  if (note && note.length > 300)
    throw new ConvexError("That note is too long.");
  return { vaccine, givenOn, dueOn, note };
}

export const add = mutation({
  args: { petId: v.id("pets"), ...shotFields },
  handler: async (ctx, { petId, ...args }) => {
    const me = await requireStaff(ctx);
    const pet = await ctx.db.get("pets", petId);
    if (!pet) throw new ConvexError("Pet not found.");
    const id = await ctx.db.insert("vaccinations", {
      petId,
      ...prepare(args),
      createdBy: me.id,
    });
    if (!pet.vaccinated)
      await ctx.db.patch("pets", petId, { vaccinated: true });
    return id;
  },
});

export const update = mutation({
  args: { id: v.id("vaccinations"), ...shotFields },
  handler: async (ctx, { id, ...args }) => {
    await requireStaff(ctx);
    if (!(await ctx.db.get("vaccinations", id)))
      throw new ConvexError("That vaccine is gone.");
    await ctx.db.patch("vaccinations", id, prepare(args));
  },
});

export const remove = mutation({
  args: { id: v.id("vaccinations") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    if (!(await ctx.db.get("vaccinations", id))) return;
    await ctx.db.delete("vaccinations", id);
  },
});
