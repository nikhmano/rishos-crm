import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { addDays, isIsoDate } from "./lib/dates";

/**
 * Money earned in a date range: the bill of every stay that went home in it,
 * split into dogs and cats. Admins only.
 */
export const total = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new ConvexError("Bad dates.");
    const rows = await ctx.db
      .query("bookings")
      .withIndex("by_status_checkIn", (q) =>
        q
          .eq("status", "checked_out")
          .gte("checkIn", addDays(from, -120))
          .lte("checkIn", to),
      )
      .take(5000);
    // A bill is shared equally between the pets on it, then counted by species.
    const split = { dog: 0, cat: 0, other: 0 };
    // Each pet counted once, however many stays it had.
    const pets = {
      dog: new Set<string>(),
      cat: new Set<string>(),
      other: new Set<string>(),
    };
    for (const b of rows) {
      if (
        b.checkOut < from ||
        b.checkOut > to ||
        !b.totalPaise ||
        b.petIds.length === 0
      )
        continue;
      const share = b.totalPaise / b.petIds.length;
      for (const id of b.petIds) {
        const pet = await ctx.db.get("pets", id);
        const species = pet?.species ?? "other";
        split[species] += share;
        pets[species].add(id);
      }
    }
    const dogsPaise = Math.round(split.dog);
    const catsPaise = Math.round(split.cat);
    const otherPaise = Math.round(split.other);
    return {
      dogsPaise,
      catsPaise,
      otherPaise,
      totalPaise: dogsPaise + catsPaise + otherPaise,
      dogs: pets.dog.size,
      cats: pets.cat.size,
      otherPets: pets.other.size,
      pets: pets.dog.size + pets.cat.size + pets.other.size,
    };
  },
});
