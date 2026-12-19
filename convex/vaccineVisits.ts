import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { requireStaff } from "./lib/auth";
import { addDays, isIsoDate } from "./lib/dates";

const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

function nextYear(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${Number(y) + 1}-${m}-${m === "02" && d === "29" ? "28" : d}`;
}

/** Who a vaccination is for, in one shape for pets and leads. */
async function who(ctx: QueryCtx, r: Doc<"vaccineVisits">) {
  if (r.petId) {
    const pet = await ctx.db.get("pets", r.petId);
    const owner = pet ? await ctx.db.get("customers", pet.customerId) : null;
    return {
      kind: "pet" as const,
      petId: pet?._id ?? null,
      pet: pet?.name ?? "Unknown pet",
      species: pet?.species ?? null,
      owner: owner?.name ?? "",
      phone: owner?.phone ?? "",
    };
  }
  const lead = r.enquiryId ? await ctx.db.get("enquiries", r.enquiryId) : null;
  return {
    kind: "lead" as const,
    petId: null,
    pet: lead?.petName || "Their pet",
    species: lead?.species ?? null,
    owner: lead?.name ?? "Unknown lead",
    phone: lead?.phone ?? "",
  };
}

/** Bookings from a month back to two months ahead, soonest first. */
export const list = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    const rows = await ctx.db
      .query("vaccineVisits")
      .withIndex("by_date", (q) =>
        q.gte("date", addDays(today, -30)).lte("date", addDays(today, 60)),
      )
      .take(500);
    return Promise.all(
      rows.map(async (r) => ({
        _id: r._id,
        vaccine: r.vaccine,
        date: r.date,
        time: r.time,
        status: r.status,
        note: r.note ?? null,
        ...(await who(ctx, r)),
      })),
    );
  },
});

/** Pets on file and open leads, for the "who is it for" picker. */
export const choices = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const pets = await ctx.db.query("pets").take(3000);
    const owners = new Map<Id<"customers">, Doc<"customers"> | null>();
    const petRows = [];
    for (const p of pets) {
      if (p.archived) continue;
      if (!owners.has(p.customerId))
        owners.set(p.customerId, await ctx.db.get("customers", p.customerId));
      const o = owners.get(p.customerId);
      petRows.push({
        id: p._id,
        name: p.name,
        species: p.species,
        breed: p.breed ?? null,
        owner: o?.name ?? "",
        phone: o?.phone ?? "",
      });
    }
    const leads = [];
    for (const stage of ["new", "visited"] as const) {
      const rows = await ctx.db
        .query("enquiries")
        .withIndex("by_stage", (q) => q.eq("stage", stage))
        .take(500);
      for (const e of rows)
        leads.push({
          id: e._id,
          name: e.name,
          phone: e.phone,
          pet: e.petName ?? null,
          species: e.species ?? null,
        });
    }
    petRows.sort((a, b) => a.name.localeCompare(b.name));
    leads.sort((a, b) => a.name.localeCompare(b.name));
    return { pets: petRows, leads };
  },
});

export const add = mutation({
  args: {
    petId: v.optional(v.id("pets")),
    enquiryId: v.optional(v.id("enquiries")),
    vaccine: v.string(),
    date: v.string(),
    time: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    if (!args.petId === !args.enquiryId)
      throw new ConvexError("Pick a pet or a lead.");
    if (args.petId && !(await ctx.db.get("pets", args.petId)))
      throw new ConvexError("That pet is gone.");
    if (args.enquiryId && !(await ctx.db.get("enquiries", args.enquiryId)))
      throw new ConvexError("That lead is gone.");
    const vaccine = args.vaccine.trim();
    if (!vaccine || vaccine.length > 60)
      throw new ConvexError("Pick a vaccine.");
    if (!isIsoDate(args.date)) throw new ConvexError("Pick a day.");
    if (!isTime(args.time)) throw new ConvexError("Pick a time.");
    const note = args.note?.trim() || undefined;
    if (note && note.length > 300)
      throw new ConvexError("That note is too long.");
    return ctx.db.insert("vaccineVisits", {
      petId: args.petId,
      enquiryId: args.enquiryId,
      vaccine,
      date: args.date,
      time: args.time,
      note,
      status: "booked",
      createdBy: me.id,
    });
  },
});

/**
 * Mark it given. For a pet on file the shot goes on its record, with the
 * next one due a year later, so Reminders picks it up.
 */
export const given = mutation({
  args: { id: v.id("vaccineVisits") },
  handler: async (ctx, { id }) => {
    const me = await requireStaff(ctx);
    const r = await ctx.db.get("vaccineVisits", id);
    if (!r) throw new ConvexError("That booking is gone.");
    if (r.status === "given") return;
    let shotId: Id<"vaccinations"> | undefined;
    if (r.petId) {
      const pet = await ctx.db.get("pets", r.petId);
      if (pet) {
        shotId = await ctx.db.insert("vaccinations", {
          petId: r.petId,
          vaccine: r.vaccine,
          givenOn: r.date,
          dueOn: nextYear(r.date),
          createdBy: me.id,
        });
        if (!pet.vaccinated)
          await ctx.db.patch("pets", r.petId, { vaccinated: true });
      }
    }
    await ctx.db.patch("vaccineVisits", id, { status: "given", shotId });
  },
});

/** Back to booked (or out of cancelled). Takes the saved shot off the record. */
export const reopen = mutation({
  args: { id: v.id("vaccineVisits") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    const r = await ctx.db.get("vaccineVisits", id);
    if (!r) throw new ConvexError("That booking is gone.");
    if (r.shotId && (await ctx.db.get("vaccinations", r.shotId)))
      await ctx.db.delete("vaccinations", r.shotId);
    await ctx.db.patch("vaccineVisits", id, {
      status: "booked",
      shotId: undefined,
    });
  },
});

export const cancel = mutation({
  args: { id: v.id("vaccineVisits") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    const r = await ctx.db.get("vaccineVisits", id);
    if (!r) return;
    if (r.status === "given")
      throw new ConvexError("It was already given. Undo that first.");
    await ctx.db.patch("vaccineVisits", id, { status: "cancelled" });
  },
});

/** Gone for good. Takes the saved shot off the record too. */
export const remove = mutation({
  args: { id: v.id("vaccineVisits") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    const r = await ctx.db.get("vaccineVisits", id);
    if (!r) return;
    if (r.shotId && (await ctx.db.get("vaccinations", r.shotId)))
      await ctx.db.delete("vaccinations", r.shotId);
    await ctx.db.delete("vaccineVisits", id);
  },
});
