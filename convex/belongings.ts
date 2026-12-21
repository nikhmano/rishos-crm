import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireStaff } from "./lib/auth";

/** What a pet came with on this stay, with a link to each photo. */
export const list = query({
  args: { bookingId: v.id("bookings"), petId: v.id("pets") },
  handler: async (ctx, { bookingId, petId }) => {
    await requireStaff(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (!b) return [];
    return Promise.all(
      (b.belongings ?? [])
        .filter((x) => !x.petId || x.petId === petId)
        .map(async (x) => ({
          ...x,
          photoUrl: x.photoId ? await ctx.storage.getUrl(x.photoId) : null,
        })),
    );
  },
});

/** Notes down one thing the pet came with, with its photo. */
export const add = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    name: v.string(),
    photoId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    const b = await ctx.db.get("bookings", args.bookingId);
    if (!b || !b.petIds.includes(args.petId))
      throw new ConvexError("That pet isn't on this stay.");
    const name = args.name.trim();
    if (!name && !args.photoId)
      throw new ConvexError("Name the item or take a photo.");
    if (name.length > 80) throw new ConvexError("Keep the name short.");
    const list = b.belongings ?? [];
    if (list.length >= 40) throw new ConvexError("That's a lot of items.");
    await ctx.db.patch("bookings", b._id, {
      belongings: [
        ...list,
        {
          id: crypto.randomUUID(),
          petId: args.petId,
          name: name || "Item",
          photoId: args.photoId,
          addedBy: me.name,
        },
      ],
    });
  },
});

/** Takes an item off the list, and its photo with it. */
export const remove = mutation({
  args: { bookingId: v.id("bookings"), id: v.string() },
  handler: async (ctx, { bookingId, id }) => {
    await requireStaff(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (!b) throw new ConvexError("That stay is gone.");
    const item = (b.belongings ?? []).find((x) => x.id === id);
    if (!item) return;
    await ctx.db.patch("bookings", bookingId, {
      belongings: (b.belongings ?? []).filter((x) => x.id !== id),
    });
    if (item.photoId) await ctx.storage.delete(item.photoId);
  },
});
