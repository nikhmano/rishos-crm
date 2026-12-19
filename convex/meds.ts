import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import { requireStaff } from "./lib/auth";
import { isIsoDate } from "./lib/dates";

/**
 * Pets staying now that have medicine on file, with the day's two doses.
 * Ticking a dose uses care.toggle, the same as the Pet care board.
 */
export const today = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    await requireStaff(ctx);
    if (!isIsoDate(date)) throw new ConvexError("Bad date.");
    const [here, logs] = await Promise.all([
      ctx.db
        .query("bookings")
        .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
        .take(300),
      ctx.db
        .query("careLogs")
        .withIndex("by_date", (q) => q.eq("date", date))
        .take(3000),
    ]);
    const rows = [];
    for (const b of here) {
      const customer = await ctx.db.get("customers", b.customerId);
      for (const petId of b.petIds) {
        const pet = await ctx.db.get("pets", petId);
        const medication = pet?.medication?.trim();
        if (!pet || !medication) continue;
        const dose = (slot: "am" | "pm") => {
          const l = logs.find(
            (x) =>
              x.bookingId === b._id &&
              x.petId === petId &&
              x.kind === "medication" &&
              x.slot === slot,
          );
          return l ? { by: l.staffName, at: l._creationTime } : null;
        };
        rows.push({
          bookingId: b._id,
          petId,
          pet: pet.name,
          species: pet.species,
          owner: customer?.name ?? "",
          medication,
          notes: pet.medicalNotes?.trim() || null,
          goesHome: b.checkOut,
          am: dose("am"),
          pm: dose("pm"),
        });
      }
    }
    return rows.sort((a, b) => a.pet.localeCompare(b.pet));
  },
});
