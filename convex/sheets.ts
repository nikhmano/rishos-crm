import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { sheetFieldsValidator } from "./schema";
import { EXAM_KEYS } from "./lib/exam";

const patchValidator = v.object(sheetFieldsValidator);
type Patch = typeof patchValidator.type;

// What the pet parent may change through their link. The rest is the team's.
const PARENT_KEYS = [
  "age",
  "sex",
  "neutered",
  "colour",
  "address",
  "reason",
  "diet",
  "concerns",
  "products",
  "instructions",
] as const satisfies readonly (keyof Patch)[];

const SHORT = [
  "time",
  "age",
  "colour",
  "temperature",
  "heartRate",
  "respiration",
  "crt",
  "mmColour",
  "bcs",
] as const;
const LONG = [
  "address",
  "reason",
  "diet",
  "concerns",
  "instructions",
  "overallStatus",
  "action",
] as const;

function check(patch: Patch) {
  for (const k of SHORT) {
    if ((patch[k]?.length ?? 0) > 60) throw new ConvexError("That's too long.");
  }
  for (const k of LONG) {
    if ((patch[k]?.length ?? 0) > 1500)
      throw new ConvexError(
        "That's a lot of text. Keep it under 1500 letters.",
      );
  }
  if (
    patch.time !== undefined &&
    patch.time !== "" &&
    !/^\d{2}:\d{2}$/.test(patch.time)
  ) {
    throw new ConvexError("Pick a time.");
  }
  if (patch.products) {
    if (patch.products.length > 8) throw new ConvexError("Up to 8 products.");
    for (const p of patch.products) {
      if (p.product.length > 80 || p.date.length > 20)
        throw new ConvexError("That's too long.");
    }
  }
}

/** A long random key for the pet parent's link. */
function makeToken() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 28; i++)
    out += abc[Math.floor(Math.random() * abc.length)];
  return out;
}

async function isPaid(ctx: QueryCtx, bookingId: Id<"bookings">) {
  const p = await ctx.db
    .query("payments")
    .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
    .first();
  return p !== null;
}

/** The sheet for one pet on one stay, made the first time anyone opens it. */
async function ensure(
  ctx: MutationCtx,
  booking: Doc<"bookings">,
  petId: Id<"pets">,
) {
  const found = await ctx.db
    .query("sheets")
    .withIndex("by_booking", (q) => q.eq("bookingId", booking._id))
    .take(20);
  const mine = found.find((s) => s.petId === petId);
  if (mine) return mine._id;
  if (!booking.petIds.includes(petId))
    throw new ConvexError("That pet isn't on this stay.");

  const pet = await ctx.db.get("pets", petId);
  if (!pet) throw new ConvexError("That pet is gone.");
  const owner = await ctx.db.get("customers", pet.customerId);
  const last = await ctx.db
    .query("sheets")
    .withIndex("by_recordNo")
    .order("desc")
    .first();

  // Start from what we already know, so nobody types it twice.
  const products = [
    pet.dewormedOn && { date: pet.dewormedOn, product: "Deworming" },
    pet.tickTreatedOn && { date: pet.tickTreatedOn, product: "Tick and flea" },
  ].filter((p): p is { date: string; product: string } => Boolean(p));
  const concerns = [
    pet.behaviourNotes,
    pet.medicalNotes,
    pet.allergies && `Allergies: ${pet.allergies}`,
  ]
    .filter(Boolean)
    .join("\n");

  return await ctx.db.insert("sheets", {
    bookingId: booking._id,
    petId,
    recordNo: (last?.recordNo ?? 1000) + 1,
    token: makeToken(),
    kind: "admission",
    tempUnit: "C",
    sex: pet.sex,
    neutered: pet.neutered,
    address: owner?.address,
    diet: pet.feeding,
    concerns: concerns || undefined,
    products: products.length ? products : undefined,
  });
}

/** Everything the sheet shows: the sheet plus the stay, pet and owner. */
async function view(ctx: QueryCtx, sheet: Doc<"sheets">) {
  const booking = await ctx.db.get("bookings", sheet.bookingId);
  const pet = await ctx.db.get("pets", sheet.petId);
  if (!booking || !pet) return null;
  const owner = await ctx.db.get("customers", booking.customerId);
  const service = await ctx.db.get("services", booking.serviceId);
  const roomId = booking.rooms?.find((r) => r.petId === sheet.petId)?.roomId;
  const room = roomId ? await ctx.db.get("rooms", roomId) : null;
  return {
    sheet,
    pet: {
      name: pet.name,
      species: pet.species,
      breed: pet.breed,
      birthDate: pet.birthDate,
    },
    owner: { name: owner?.name ?? "", phone: owner?.phone ?? "" },
    stay: {
      service: service?.name ?? "Stay",
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      status: booking.status,
    },
    kennel: room?.name,
    paid: await isPaid(ctx, booking._id),
    // The pet parent can write until the team signs, while the stay is on.
    parentCanEdit:
      !sheet.signedAt &&
      booking.status !== "cancelled" &&
      booking.status !== "checked_out",
  };
}

// ---------- The team ----------

/** Opens (or makes) a pet's sheet for a stay. */
export const open = mutation({
  args: { bookingId: v.id("bookings"), petId: v.id("pets") },
  handler: async (ctx, { bookingId, petId }) => {
    await requireStaff(ctx);
    const booking = await ctx.db.get("bookings", bookingId);
    if (!booking) throw new ConvexError("That booking is gone.");
    return await ensure(ctx, booking, petId);
  },
});

/** Straight after a booking is paid: a sheet for each pet, first one back. */
export const openForBooking = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    await requireStaff(ctx);
    const booking = await ctx.db.get("bookings", bookingId);
    if (!booking) throw new ConvexError("That booking is gone.");
    const ids = [];
    for (const petId of booking.petIds)
      ids.push(await ensure(ctx, booking, petId));
    return ids[0];
  },
});

export const get = query({
  args: { id: v.id("sheets") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    const sheet = await ctx.db.get("sheets", id);
    return sheet ? await view(ctx, sheet) : null;
  },
});

/** For the stay panel: is there a sheet yet, and how far along is it. */
export const forPet = query({
  args: { bookingId: v.id("bookings"), petId: v.id("pets") },
  handler: async (ctx, { bookingId, petId }) => {
    await requireStaff(ctx);
    const all = await ctx.db
      .query("sheets")
      .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
      .take(20);
    const s = all.find((x) => x.petId === petId);
    return {
      paid: await isPaid(ctx, bookingId),
      sheet: s
        ? {
            id: s._id,
            recordNo: s.recordNo,
            parentSentAt: s.parentSentAt,
            signedAt: s.signedAt,
            signedByName: s.signedByName,
          }
        : null,
    };
  },
});

export const save = mutation({
  args: { id: v.id("sheets"), patch: patchValidator },
  handler: async (ctx, { id, patch }) => {
    const staff = await requireStaff(ctx);
    const sheet = await ctx.db.get("sheets", id);
    if (!sheet) throw new ConvexError("That sheet is gone.");
    if (sheet.signedAt)
      throw new ConvexError(
        "This sheet is signed. Tap Edit again to change it.",
      );
    check(patch);
    await ctx.db.patch("sheets", id, {
      ...patch,
      // One row ticked at a time, so two people on different rows don't undo each other.
      ...(patch.exam && { exam: { ...sheet.exam, ...patch.exam } }),
      editedBy: staff.name,
      editedAt: Date.now(),
    });
  },
});

/**
 * Makes sheets for every pet on a paid stay and hands back their links, for
 * the WhatsApp message to the pet parent.
 */
export const share = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    await requireStaff(ctx);
    const booking = await ctx.db.get("bookings", bookingId);
    if (!booking) throw new ConvexError("That booking is gone.");
    if (!(await isPaid(ctx, bookingId))) {
      throw new ConvexError(
        "The form opens for the pet parent once a payment is in.",
      );
    }
    const owner = await ctx.db.get("customers", booking.customerId);
    const pets = [];
    for (const petId of booking.petIds) {
      const id = await ensure(ctx, booking, petId);
      const sheet = await ctx.db.get("sheets", id);
      const pet = await ctx.db.get("pets", petId);
      if (sheet && pet) pets.push({ name: pet.name, token: sheet.token });
    }
    return { owner: owner?.name ?? "", phone: owner?.phone ?? "", pets };
  },
});

/** The examiner signs it off. What the parent told us fills gaps on the pet's profile. */
export const sign = mutation({
  args: { id: v.id("sheets") },
  handler: async (ctx, { id }) => {
    const staff = await requireStaff(ctx);
    const sheet = await ctx.db.get("sheets", id);
    if (!sheet) throw new ConvexError("That sheet is gone.");
    if (sheet.signedAt) return;
    const marked = EXAM_KEYS.filter((k) => sheet.exam?.[k]).length;
    if (sheet.kind === "exam" && marked < EXAM_KEYS.length) {
      throw new ConvexError(
        `Mark all 12 checks first. ${EXAM_KEYS.length - marked} left.`,
      );
    }
    const now = Date.now();
    await ctx.db.patch("sheets", id, {
      signedBy: staff.id,
      signedByName: staff.name,
      signedAt: now,
      editedBy: staff.name,
      editedAt: now,
    });

    const pet = await ctx.db.get("pets", sheet.petId);
    if (pet) {
      await ctx.db.patch("pets", pet._id, {
        ...(pet.sex === undefined && sheet.sex && { sex: sheet.sex }),
        ...(pet.neutered === undefined &&
          sheet.neutered !== undefined && { neutered: sheet.neutered }),
        ...(!pet.feeding &&
          sheet.diet?.trim() && { feeding: sheet.diet.trim() }),
      });
      const owner = await ctx.db.get("customers", pet.customerId);
      if (owner && !owner.address && sheet.address?.trim()) {
        await ctx.db.patch("customers", owner._id, {
          address: sheet.address.trim(),
        });
      }
    }
  },
});

export const unsign = mutation({
  args: { id: v.id("sheets") },
  handler: async (ctx, { id }) => {
    const staff = await requireStaff(ctx);
    const sheet = await ctx.db.get("sheets", id);
    if (!sheet) throw new ConvexError("That sheet is gone.");
    await ctx.db.patch("sheets", id, {
      signedBy: undefined,
      signedByName: undefined,
      signedAt: undefined,
      editedBy: staff.name,
      editedAt: Date.now(),
    });
  },
});

// ---------- The pet parent, through their private link ----------

async function byTokenOrNull(ctx: QueryCtx, token: string) {
  if (token.length !== 28) return null;
  return await ctx.db
    .query("sheets")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
}

export const byToken = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const sheet = await byTokenOrNull(ctx, token);
    if (!sheet) return null;
    const out = await view(ctx, sheet);
    if (!out || !out.paid) return null;
    // Leave out the link key and who on the team typed what.
    const { token: key, signedBy, editedBy, ...rest } = out.sheet;
    void key;
    void signedBy;
    return {
      ...out,
      sheet: {
        ...rest,
        ...(editedBy && {
          editedBy: editedBy === "parent" ? "parent" : "team",
        }),
      },
    };
  },
});

export const saveByToken = mutation({
  args: { token: v.string(), patch: patchValidator },
  handler: async (ctx, { token, patch }) => {
    const sheet = await byTokenOrNull(ctx, token);
    if (!sheet)
      throw new ConvexError(
        "This link doesn't work any more. Ask us for a new one.",
      );
    const out = await view(ctx, sheet);
    if (!out?.paid)
      throw new ConvexError(
        "This link doesn't work any more. Ask us for a new one.",
      );
    if (!out.parentCanEdit)
      throw new ConvexError(
        "This form is closed now. Call us to change anything.",
      );
    for (const k of Object.keys(patch)) {
      if (!(PARENT_KEYS as readonly string[]).includes(k)) {
        throw new ConvexError("Our team fills that part.");
      }
    }
    check(patch);
    await ctx.db.patch("sheets", sheet._id, {
      ...patch,
      editedBy: "parent",
      editedAt: Date.now(),
    });
  },
});

export const sendByToken = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const sheet = await byTokenOrNull(ctx, token);
    if (!sheet)
      throw new ConvexError(
        "This link doesn't work any more. Ask us for a new one.",
      );
    const out = await view(ctx, sheet);
    if (!out?.paid || !out.parentCanEdit)
      throw new ConvexError("This form is closed now.");
    if (
      !sheet.reason?.trim() &&
      !sheet.diet?.trim() &&
      !sheet.instructions?.trim()
    ) {
      throw new ConvexError(
        "Fill in at least the reason for boarding or the diet.",
      );
    }
    await ctx.db.patch("sheets", sheet._id, {
      parentSentAt: Date.now(),
      editedBy: "parent",
      editedAt: Date.now(),
    });
  },
});
