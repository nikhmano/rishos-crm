import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin, requireStaff } from "./lib/auth";
import { todayIst } from "./lib/dates";
import { SCHEDULE, mediaOf } from "./lib/schedule";
import { mediaValidator } from "./schema";
import { tickWithPhoto } from "./checks";
import { boardSizeFromKg, extrasQuote, priceItem } from "./lib/prices";
import { settledOnStay } from "./lib/stayMoney";
import { staff } from "../src/lib/staff";

// The front desk: what is asked for when a pet checks in and checks out.

/** A doctor is told apart by their job title on the team list. */
const DOCTOR = /\b(vet|veterinarian|doctor|dr)\b/i;
async function isDoctor(ctx: QueryCtx | MutationCtx) {
  const who = await ctx.auth.getUserIdentity();
  if (!who) return false;
  if (typeof who.role === "string" && DOCTOR.test(who.role)) return true;
  // An older sign-in carries no job title: look the person up instead.
  return (await doctors(ctx)).some((d) => d.id === who.subject);
}

/** Everyone on the team whose job title says doctor. */
async function doctors(ctx: QueryCtx | MutationCtx) {
  const team = await ctx.db.query("teamMembers").take(300);
  return [
    ...staff
      .filter((x) => DOCTOR.test(x.role ?? ""))
      .map((x) => ({ id: x.id as string, name: x.name })),
    ...team
      .filter((x) => x.active && DOCTOR.test(x.role))
      .map((x) => ({
        id: x._id as string,
        name: /^dr\b/i.test(x.name) ? x.name : `Dr ${x.name}`,
      })),
  ];
}

async function stayOf(ctx: QueryCtx | MutationCtx, id: Id<"bookings">) {
  const b = await ctx.db.get("bookings", id);
  if (!b) throw new ConvexError("That stay is gone.");
  return b;
}

/** Everything the desk shows for one stay. */
export const stay = query({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const me = await requireStaff(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (!b) return null;
    const reports = await ctx.db
      .query("medicalReports")
      .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
      .take(20);
    const pets = await Promise.all(
      b.petIds.map(async (id) => {
        const p = await ctx.db.get("pets", id);
        const pic = async (at: "in" | "out") => {
          const x = (b.pics ?? []).findLast(
            (k) => k.petId === id && k.at === at,
          );
          return x ? await ctx.storage.getUrl(x.photoId) : null;
        };
        const r = reports.find((x) => x.petId === id);
        return {
          id,
          name: p?.name ?? "A pet",
          species: p?.species ?? "dog",
          breed: p?.breed,
          size: boardSizeFromKg(p?.weightKg),
          picIn: await pic("in"),
          picOut: await pic("out"),
          report: r
            ? {
                id: r._id,
                weightKg: r.weightKg,
                temperature: r.temperature,
                condition: r.condition,
                findings: r.findings,
                treatment: r.treatment,
                advice: r.advice,
                plain: r.plain,
                parentNote: r.parentNote,
                writtenByName: r.writtenByName,
                signedByName: r.signedByName,
                signedAt: r.signedAt,
              }
            : null,
        };
      }),
    );
    const money = me.access === "admin";
    const paid = money ? await settledOnStay(ctx, b) : 0;
    return {
      status: b.status,
      checkIn: b.checkIn,
      checkOut: b.checkOut,
      pets,
      belongings: (b.belongings ?? []).map((x) => ({
        id: x.id,
        name: x.name,
        back: !!x.back,
      })),
      extras: (b.extras ?? [])
        .map((x, at) => ({
          at,
          name: x.name,
          pet: pets.find((p) => p.id === x.petId)?.name,
          paise: money ? x.amountPaise : null,
        }))
        .filter((x) => x.paise === null || x.paise >= 0),
      leftPaise:
        money && b.totalPaise !== undefined
          ? Math.max(0, b.totalPaise - paid)
          : null,
      doctor: await isDoctor(ctx),
      doctorAsk: b.doctorAsk ?? null,
      doctors: (await doctors(ctx)).map((x) => x.name),
    };
  },
});

/** Saves the photo taken of a pet as it arrives or leaves. */
export const setPic = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    at: v.union(v.literal("in"), v.literal("out")),
    photoId: v.id("_storage"),
  },
  handler: async (ctx, { bookingId, petId, at, photoId }) => {
    const me = await requireStaff(ctx);
    const b = await stayOf(ctx, bookingId);
    if (!b.petIds.includes(petId))
      throw new ConvexError("That pet isn't on this stay.");
    const meta = await ctx.db.system.get("_storage", photoId);
    if (!meta) throw new ConvexError("The photo didn't upload. Try again.");
    if (!meta.contentType?.startsWith("image/") || meta.size > 2_000_000) {
      await ctx.storage.delete(photoId);
      throw new ConvexError("That file isn't a photo we can keep.");
    }
    const old = (b.pics ?? []).filter((k) => k.petId === petId && k.at === at);
    await ctx.db.patch("bookings", bookingId, {
      pics: [
        ...(b.pics ?? []).filter((k) => !(k.petId === petId && k.at === at)),
        { petId, at, photoId, by: me.name },
      ],
    });
    for (const k of old) await ctx.storage.delete(k.photoId);
  },
});

/** The list of what came with the pets: food, bowl, leash and the rest. */
export const setBelongings = mutation({
  args: { bookingId: v.id("bookings"), names: v.array(v.string()) },
  handler: async (ctx, { bookingId, names }) => {
    const me = await requireStaff(ctx);
    const b = await stayOf(ctx, bookingId);
    const want = [
      ...new Map(
        names
          .map((n) => n.trim())
          .filter(Boolean)
          .map((n) => [n.toLowerCase(), n] as const),
      ).values(),
    ];
    if (want.length > 40) throw new ConvexError("That's a lot of items.");
    if (want.some((n) => n.length > 80))
      throw new ConvexError("Keep each name short.");
    const old = b.belongings ?? [];
    const kept = old.filter((x) =>
      want.some((n) => n.toLowerCase() === x.name.toLowerCase()),
    );
    const fresh = want
      .filter((n) => !old.some((x) => x.name.toLowerCase() === n.toLowerCase()))
      .map((name) => ({ id: crypto.randomUUID(), name, addedBy: me.name }));
    await ctx.db.patch("bookings", bookingId, {
      belongings: [...kept, ...fresh],
    });
    for (const x of old)
      if (!kept.includes(x) && x.photoId) await ctx.storage.delete(x.photoId);
  },
});

/** A tick at check-out: this item went home with the pet. */
export const tickBelonging = mutation({
  args: { bookingId: v.id("bookings"), id: v.string(), back: v.boolean() },
  handler: async (ctx, { bookingId, id, back }) => {
    const me = await requireStaff(ctx);
    const b = await stayOf(ctx, bookingId);
    const list = (b.belongings ?? []).map((x) =>
      x.id === id ? { ...x, back: back || undefined } : x,
    );
    await ctx.db.patch("bookings", bookingId, {
      belongings: list,
      // Stamped once the last item is ticked.
      belongingsBack:
        list.length > 0 && list.every((x) => x.back)
          ? (b.belongingsBack ?? { at: Date.now(), by: me.name })
          : undefined,
    });
  },
});

const sizeArg = v.optional(
  v.union(
    v.literal("small"),
    v.literal("medium"),
    v.literal("large"),
    v.literal("giant"),
  ),
);

/** Prices one service for a pet and puts it on the stay's bill. */
async function addLine(
  ctx: MutationCtx,
  b: Doc<"bookings">,
  petId: Id<"pets">,
  itemId: string,
  size?: "small" | "medium" | "large" | "giant",
) {
  if (!b.petIds.includes(petId))
    throw new ConvexError("That pet isn't on this stay.");
  if (!priceItem(itemId))
    throw new ConvexError("That isn't on the price list.");
  const pet = await ctx.db.get("pets", petId);
  let line;
  try {
    line = extrasQuote(
      [
        {
          itemId,
          qty: priceItem(itemId)!.item.minQty ?? 1,
          species: pet?.species,
          size: size ?? boardSizeFromKg(pet?.weightKg),
        },
      ],
      0,
    ).lines[0];
  } catch (err) {
    throw new ConvexError(
      err instanceof Error ? err.message : "Can't add that.",
    );
  }
  if ((b.extras ?? []).length >= 60)
    throw new ConvexError("That's a lot of add-ons on one stay.");
  await ctx.db.patch("bookings", b._id, {
    extras: [
      ...(b.extras ?? []),
      {
        itemId,
        name: line.name,
        petId,
        qty: line.qty,
        date: todayIst(),
        amountPaise: line.amountPaise,
      },
    ],
    totalPaise: (b.totalPaise ?? 0) + line.amountPaise,
  });
  return { name: line.name, rupees: line.amountPaise / 100 };
}

/** Adds one service from the price list to the stay's bill. */
export const addExtra = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    itemId: v.string(),
    size: sizeArg,
  },
  handler: async (ctx, { bookingId, petId, itemId, size }) => {
    await requireStaff(ctx);
    const b = await stayOf(ctx, bookingId);
    if (b.status !== "booked" && b.status !== "checked_in")
      throw new ConvexError("This stay is closed.");
    await addLine(ctx, b, petId, itemId, size);
  },
});

/**
 * From the customer profile: an extra service the customer took, put on one
 * of their stays. Owners can add it even after the pet has gone home.
 */
export const addService = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    itemId: v.string(),
    size: sizeArg,
  },
  handler: async (ctx, { bookingId, petId, itemId, size }) => {
    await requireAdmin(ctx);
    const b = await stayOf(ctx, bookingId);
    if (b.status === "cancelled")
      throw new ConvexError("That stay was cancelled.");
    return await addLine(ctx, b, petId, itemId, size);
  },
});

/** Takes an add-on back off the bill. */
export const removeExtra = mutation({
  args: { bookingId: v.id("bookings"), at: v.number() },
  handler: async (ctx, { bookingId, at }) => {
    await requireStaff(ctx);
    const b = await stayOf(ctx, bookingId);
    if (b.status !== "booked" && b.status !== "checked_in")
      throw new ConvexError("This stay is closed.");
    const x = (b.extras ?? [])[at];
    if (!x || x.amountPaise < 0) return;
    await ctx.db.patch("bookings", bookingId, {
      extras: (b.extras ?? []).filter((_, i) => i !== at),
      totalPaise: Math.max(0, (b.totalPaise ?? 0) - x.amountPaise),
    });
  },
});

const reportFields = {
  weightKg: v.optional(v.number()),
  temperature: v.optional(v.string()),
  condition: v.optional(
    v.union(v.literal("good"), v.literal("fair"), v.literal("poor")),
  ),
  findings: v.optional(v.string()),
  treatment: v.optional(v.string()),
  advice: v.optional(v.string()),
  plain: v.optional(v.string()),
  parentNote: v.optional(v.string()),
};

/** The doctor writes the report. Saving does not sign it. */
export const saveReport = mutation({
  args: { bookingId: v.id("bookings"), petId: v.id("pets"), ...reportFields },
  handler: async (ctx, { bookingId, petId, ...f }) => {
    const me = await requireStaff(ctx);
    if (!(await isDoctor(ctx)))
      throw new ConvexError("Only the doctor can write the medical report.");
    const b = await stayOf(ctx, bookingId);
    if (!b.petIds.includes(petId))
      throw new ConvexError("That pet isn't on this stay.");
    if (!b.doctorAsk)
      throw new ConvexError("The desk took this one back from you.");
    if (f.weightKg !== undefined && !(f.weightKg > 0 && f.weightKg < 150))
      throw new ConvexError("Check the weight.");
    for (const t of [f.findings, f.treatment, f.advice])
      if ((t?.length ?? 0) > 1500) throw new ConvexError("That's too long.");
    if ((f.temperature?.length ?? 0) > 20)
      throw new ConvexError("Check the temperature.");
    if ((f.plain?.length ?? 0) > 4000 || (f.parentNote?.length ?? 0) > 900)
      throw new ConvexError("That's too long.");
    const clean = {
      weightKg: f.weightKg,
      temperature: f.temperature?.trim() || undefined,
      condition: f.condition,
      findings: f.findings?.trim() || undefined,
      treatment: f.treatment?.trim() || undefined,
      advice: f.advice?.trim() || undefined,
      plain: f.plain?.trim() || undefined,
      parentNote: f.parentNote?.trim().replace(/\s+/g, " ") || undefined,
    };
    const old = (
      await ctx.db
        .query("medicalReports")
        .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
        .take(20)
    ).find((r) => r.petId === petId);
    if (old?.signedAt)
      throw new ConvexError("This report is signed and can't be changed.");
    if (old) {
      await ctx.db.patch("medicalReports", old._id, clean);
      return old._id;
    }
    return await ctx.db.insert("medicalReports", {
      bookingId,
      petId,
      ...clean,
      writtenBy: me.id,
      writtenByName: me.name,
    });
  },
});

/** The doctor's digital signature. After this the report is locked. */
export const signReport = mutation({
  args: { id: v.id("medicalReports") },
  handler: async (ctx, { id }) => {
    const me = await requireStaff(ctx);
    if (!(await isDoctor(ctx)))
      throw new ConvexError("Only the doctor can sign the medical report.");
    const r = await ctx.db.get("medicalReports", id);
    if (!r) throw new ConvexError("That report is gone.");
    if (r.signedAt) return;
    if (!r.condition || !r.findings)
      throw new ConvexError("Fill in the condition and findings first.");
    const temp = r.temperature ? Number(r.temperature) : null;
    if (temp !== null && Number.isFinite(temp) && (temp < 25 || temp > 45))
      throw new ConvexError(`${r.temperature} °C can't be right. Check it.`);
    await ctx.db.patch("medicalReports", id, {
      signedBy: me.id,
      signedByName: me.name,
      signedAt: Date.now(),
    });
    // The parent and whoever pushed it to the doctor both get the report.
    await ctx.scheduler.runAfter(0, internal.push.reportSigned, { id });
  },
});

/** For reportAi.draft: is this the doctor, and which pet is it about. */
export const reportContext = internalQuery({
  args: { bookingId: v.id("bookings"), petId: v.id("pets") },
  handler: async (ctx, { bookingId, petId }) => {
    await requireStaff(ctx);
    const b = await stayOf(ctx, bookingId);
    if (!b.petIds.includes(petId))
      throw new ConvexError("That pet isn't on this stay.");
    const p = await ctx.db.get("pets", petId);
    return {
      doctor: await isDoctor(ctx),
      pet: p?.name ?? "the pet",
      kind: [p?.species ?? "dog", p?.breed].filter(Boolean).join(", "),
      from: b.checkIn,
      to: b.checkOut,
    };
  },
});

/** For push.reportSigned: who hears that the doctor signed, and what. */
export const signedJob = internalQuery({
  args: { id: v.id("medicalReports") },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get("medicalReports", id);
    if (!r?.signedAt) return null;
    const b = await ctx.db.get("bookings", r.bookingId);
    if (!b) return null;
    const pet = (await ctx.db.get("pets", r.petId))?.name ?? "Your pet";
    const parent = await ctx.db.get("customers", b.customerId);
    const subs = await ctx.db.query("pushSubs").take(1000);
    const pick = (keep: (s: (typeof subs)[number]) => boolean) =>
      subs.filter(keep).map((s) => ({
        _id: s._id,
        endpoint: s.endpoint,
        p256dh: s.p256dh,
        auth: s.auth,
      }));
    const note =
      r.parentNote ??
      [r.findings, r.advice].filter(Boolean).join(" ").replace(/\s+/g, " ");
    return {
      pet,
      doctor: r.signedByName ?? "the doctor",
      note: note.slice(0, 900),
      parent: (parent?.name ?? "").trim().split(/\s+/)[0] || "there",
      phone: parent?.phone,
      desk: b.doctorAsk?.by ? pick((s) => s.staffId === b.doctorAsk!.by) : [],
      home: pick((s) => s.customerId === b.customerId),
    };
  },
});

/** The desk hands the stay to the doctor for the medical report. */
export const pushToDoctor = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const me = await requireStaff(ctx);
    const b = await stayOf(ctx, bookingId);
    if (b.status !== "checked_in")
      throw new ConvexError("Only a pet that is staying can go to the doctor.");
    await ctx.db.patch("bookings", bookingId, {
      doctorAsk: { at: Date.now(), byName: me.name, by: me.id },
    });
    await ctx.scheduler.runAfter(0, internal.push.doctorAsked, { bookingId });
  },
});

/** Takes the stay back from the doctor's list. */
export const pullFromDoctor = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    await requireStaff(ctx);
    await stayOf(ctx, bookingId);
    await ctx.db.patch("bookings", bookingId, { doctorAsk: undefined });
  },
});

/** Of these stays, the ones still waiting on the doctor. */
export const withDoctor = query({
  args: { bookingIds: v.array(v.id("bookings")) },
  handler: async (ctx, { bookingIds }) => {
    await requireStaff(ctx);
    const out: Id<"bookings">[] = [];
    for (const id of bookingIds.slice(0, 200)) {
      const b = await ctx.db.get("bookings", id);
      if (!b?.doctorAsk) continue;
      const reports = await ctx.db
        .query("medicalReports")
        .withIndex("by_booking", (q) => q.eq("bookingId", id))
        .take(20);
      if (
        !b.petIds.every((p) => reports.some((r) => r.petId === p && r.signedAt))
      )
        out.push(id);
    }
    return out;
  },
});

/** For push.doctorAsked: who to tell and what to say. */
export const doctorJob = internalQuery({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const b = await ctx.db.get("bookings", bookingId);
    if (!b?.doctorAsk) return null;
    const ids = (await doctors(ctx)).map((x) => x.id);
    const subs = (await ctx.db.query("pushSubs").take(1000))
      .filter((x) => x.staffId !== undefined && ids.includes(x.staffId))
      .map((x) => ({
        _id: x._id,
        endpoint: x.endpoint,
        p256dh: x.p256dh,
        auth: x.auth,
      }));
    if (subs.length === 0) return null;
    const pets = await Promise.all(
      b.petIds.map((id) => ctx.db.get("pets", id)),
    );
    const who = pets.map((p) => p?.name ?? "A pet").join(", ");
    return {
      subs,
      title: "Medical report needed",
      body: `${who} is checking out. ${b.doctorAsk.byName} is waiting for your report.`,
      tag: `doctor-${bookingId}`,
      url: "/checkouts",
    };
  },
});

// --- The QR code: a phone takes the photo for the computer at the desk. ---

const SNAP_MINUTES = 15;

/** Makes the ticket the QR code carries. */
export const newSnap = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    at: v.union(v.literal("in"), v.literal("out")),
  },
  handler: async (ctx, { bookingId, petId, at }) => {
    const me = await requireStaff(ctx);
    const b = await stayOf(ctx, bookingId);
    if (!b.petIds.includes(petId))
      throw new ConvexError("That pet isn't on this stay.");
    const token = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "");
    await ctx.db.insert("snaps", {
      token,
      bookingId,
      petId,
      at,
      by: me.name,
      expiresAt: Date.now() + SNAP_MINUTES * 60_000,
    });
    return token;
  },
});

/** The same ticket, for a schedule slot that needs a photo before its tick. */
export const newSlotSnap = mutation({
  args: {
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    date: v.string(),
    task: v.string(),
  },
  handler: async (ctx, { bookingId, petId, date, task }) => {
    const me = await requireStaff(ctx);
    const b = await stayOf(ctx, bookingId);
    if (!b.petIds.includes(petId))
      throw new ConvexError("That pet isn't on this stay.");
    if (!mediaOf(task))
      throw new ConvexError("That slot doesn't take a photo.");
    const token = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "");
    await ctx.db.insert("snaps", {
      token,
      bookingId,
      petId,
      task,
      date,
      by: me.name,
      byId: me.id,
      expiresAt: Date.now() + SNAP_MINUTES * 60_000,
    });
    return token;
  },
});

async function liveSnap(ctx: QueryCtx | MutationCtx, token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const snap = await ctx.db
    .query("snaps")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
  if (!snap || snap.usedAt || snap.expiresAt < Date.now()) return null;
  return snap;
}

/** What the phone shows after scanning: whose photo it is taking. */
export const snap = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const s = await liveSnap(ctx, token);
    if (!s) return null;
    const pet = await ctx.db.get("pets", s.petId);
    return {
      pet: pet?.name ?? "the pet",
      kind: (s.task && mediaOf(s.task)) || ("photo" as const),
      at: s.at ?? null,
      slot: SCHEDULE.find((t) => t.key === s.task)?.title ?? null,
    };
  },
});

/** Where the phone posts its one photo. */
export const snapUploadUrl = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    if (!(await liveSnap(ctx, token)))
      throw new ConvexError("This code has expired. Scan a new one.");
    return await ctx.storage.generateUploadUrl();
  },
});

/** Saves the phone's photo on the stay and spends the ticket. */
export const snapSave = mutation({
  args: {
    token: v.string(),
    photoId: v.id("_storage"),
    // A schedule slot sends the whole file's details, photo or video.
    media: v.optional(mediaValidator),
  },
  handler: async (ctx, { token, photoId, media }) => {
    const s = await liveSnap(ctx, token);
    if (!s) {
      await ctx.storage.delete(photoId);
      throw new ConvexError("This code has expired. Scan a new one.");
    }
    if (s.task && s.date) {
      // A schedule slot: off to the parent's app, and the slot is ticked.
      if (!media || media.storageId !== photoId)
        throw new ConvexError("That didn't upload. Try again.");
      await tickWithPhoto(
        ctx,
        { id: s.byId ?? s.by, name: s.by },
        {
          bookingId: s.bookingId,
          petId: s.petId,
          date: s.date,
          task: s.task,
        },
        media,
      );
      await ctx.db.patch("snaps", s._id, { usedAt: Date.now() });
      return;
    }
    const meta = await ctx.db.system.get("_storage", photoId);
    if (!meta) throw new ConvexError("The photo didn't upload. Try again.");
    if (!meta.contentType?.startsWith("image/") || meta.size > 2_000_000) {
      await ctx.storage.delete(photoId);
      throw new ConvexError("That file isn't a photo we can keep.");
    }
    const at = s.at ?? "in";
    const b = await ctx.db.get("bookings", s.bookingId);
    if (!b) throw new ConvexError("That stay is gone.");
    const same = (k: { petId: Id<"pets">; at: "in" | "out" }) =>
      k.petId === s.petId && k.at === at;
    const old = (b.pics ?? []).filter(same);
    await ctx.db.patch("bookings", b._id, {
      pics: [
        ...(b.pics ?? []).filter((k) => !same(k)),
        { petId: s.petId, at, photoId, by: s.by },
      ],
    });
    for (const k of old) await ctx.storage.delete(k.photoId);
    await ctx.db.patch("snaps", s._id, { usedAt: Date.now() });
  },
});
