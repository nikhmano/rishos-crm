import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { insertBooking } from "./bookings";
import { checkRoom } from "./rooms";
import { placeAdvances } from "./lib/advances";
import { requireAdmin } from "./lib/auth";
import {
  AGREEMENT_DATE,
  coreVaccine,
  digits,
  formProblems,
  formValidator,
  MAX_PETS,
  PLANS,
  runs,
  type FormPet,
  MAX_BOOKLET,
  PAY_WAYS,
  bandSize,
} from "./lib/bookingForm";
import { order } from "./bookingPay";
import { estimate, rupees } from "./lib/bookingEstimate";
import { addDays, diffDays, todayIst } from "./lib/dates";
import { linkLeadHistory } from "./lib/leadLink";
import { nextPetNum } from "./lib/petId";
import { boardSizeFromKg, priceItem, type BoardSize } from "./lib/prices";

// The public booking link. A parent fills it in without signing in, so it
// never says whether a number is already on file or shows anything saved.

const MAX_FILE = 600 * 1024;
const AGAIN_MS = 10 * 60_000; // one request per number in this time
const HOUR_MAX = 20; // and this many from everyone in an hour
const DAY_MAX = 100; // or in a day
// All of one form's pictures together. Keeps a flood of forms from
// filling our storage.
const MAX_PICTURES = 12 * 1024 * 1024;

/* ------------------------------------------------------------------ */
/* The public side                                                     */
/* ------------------------------------------------------------------ */

/** The picture's real type, from its first bytes. Null if it isn't one. */
function imageType(data: ArrayBuffer): string | null {
  const b = new Uint8Array(data.slice(0, 12));
  const text = (from: number, to: number) =>
    String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && text(1, 4) === "PNG") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return null;
}

async function tooSoon(ctx: QueryCtx, phone: string) {
  const now = Date.now();
  const last = await ctx.db
    .query("bookingRequests")
    .withIndex("by_phone", (q) => q.eq("phone", phone))
    .order("desc")
    .first();
  // One request per number until we've answered it, and a short wait
  // after that.
  if (last && (last.status === "new" || now - last._creationTime < AGAIN_MS))
    return "We already have a request from this number. We'll call you soon.";
  const recent = await ctx.db
    .query("bookingRequests")
    .withIndex("by_creation_time", (q) =>
      q.gt("_creationTime", now - 3_600_000),
    )
    .take(HOUR_MAX);
  if (recent.length >= HOUR_MAX)
    return "We're getting a lot of requests right now. Please call us instead.";
  const today = await ctx.db
    .query("bookingRequests")
    .withIndex("by_creation_time", (q) =>
      q.gt("_creationTime", now - 86_400_000),
    )
    .take(DAY_MAX);
  if (today.length >= DAY_MAX)
    return "We're getting a lot of requests right now. Please call us instead.";
  return null;
}

/**
 * Asked on the first step, so nobody fills in the whole form only to be
 * told at the end. Says only that a request is waiting, nothing about it.
 */
export const canSend = query({
  args: { phone: v.string() },
  handler: async (ctx, { phone }) => {
    const p = digits(phone);
    return p.length === 10 ? await tooSoon(ctx, p) : null;
  },
});

export const blocked = internalQuery({
  args: { phone: v.string() },
  handler: (ctx, { phone }) => tooSoon(ctx, phone),
});

/**
 * Sends the whole form in one go, pictures included. The pictures are stored
 * only once the form is good, so nobody can fill our storage from outside.
 */
export const submit = action({
  args: {
    form: formValidator,
    files: v.array(
      v.object({
        kind: v.union(
          v.literal("id"),
          v.literal("photo"),
          v.literal("vaccine"),
        ),
        pet: v.optional(v.number()),
        data: v.bytes(),
      }),
    ),
    agreed: v.boolean(),
    // Hidden box people never see. Bots fill it in.
    website: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { form, files, agreed, website },
  ): Promise<null | {
    orderId: string;
    keyId: string;
    amountPaise: number;
  }> => {
    if (website) return null;
    if (!agreed) throw new ConvexError("Tick the box to agree to the terms.");
    const wrong = Object.values(formProblems(form, todayIst()))[0];
    if (wrong) throw new ConvexError(wrong);

    if (form.kind === "visit" && !PAY_WAYS.some((x) => x.value === form.pay))
      throw new ConvexError("Pick how you'd like to pay.");
    if (
      files.length > 1 + MAX_PETS * (1 + MAX_BOOKLET) ||
      files.reduce((n, f) => n + f.data.byteLength, 0) > MAX_PICTURES
    )
      throw new ConvexError(
        "That's too many pictures. Take a few booklet photos off.",
      );
    // One photo of each pet, and up to five pages of its booklet.
    const seen = new Map<string, number>();
    const ready = files.map((f) => {
      if (process.env.DEMO === "1")
        throw new ConvexError("This is a demo. The booking form is off here.");
      const key = f.kind === "id" ? "id" : `${f.kind}-${f.pet}`;
      const type = imageType(f.data);
      if (
        (seen.get(key) ?? 0) >= (f.kind === "vaccine" ? MAX_BOOKLET : 1) ||
        (f.kind !== "id" && !form.pets[f.pet ?? -1]) ||
        !type ||
        f.data.byteLength > MAX_FILE
      )
        throw new ConvexError(
          "One of the pictures didn't work. Take it off and add it again.",
        );
      seen.set(key, (seen.get(key) ?? 0) + 1);
      return { ...f, type };
    });
    // Each pet comes with its own photo and its vaccine booklet page.
    for (const [i, pet] of form.pets.entries())
      for (const [kind, what] of [
        ["photo", "a photo"],
        ["vaccine", "the vaccine booklet photo"],
      ] as const)
        if (!seen.has(`${kind}-${i}`))
          throw new ConvexError(`Add ${what} for ${pet.name.trim()}.`);

    const no = await ctx.runQuery(internal.bookingRequests.blocked, {
      phone: digits(form.owner.phone),
    });
    if (no) throw new ConvexError(no);

    const stored: Id<"_storage">[] = [];
    let requestId: Id<"bookingRequests">;
    try {
      const saved: {
        kind: "id" | "photo" | "vaccine";
        pet?: number;
        storageId: Id<"_storage">;
      }[] = [];
      for (const f of ready) {
        const storageId = await ctx.storage.store(
          new Blob([f.data], { type: f.type }),
        );
        stored.push(storageId);
        saved.push({ kind: f.kind, pet: f.pet, storageId });
      }
      requestId = await ctx.runMutation(internal.bookingRequests.save, {
        form,
        files: saved,
      });
    } catch (err) {
      for (const id of stored) await ctx.storage.delete(id);
      throw err;
    }
    // Pay now: an order for the estimate, for the page to open checkout on.
    // The request is in either way; if Razorpay is down they pay later.
    if (form.kind !== "visit" || form.pay !== "now") return null;
    try {
      const o = await order({
        amountPaise: estimate(form).total * 100,
        receipt: `form_${requestId}`,
        name: form.owner.name.trim(),
      });
      if (!o) return null;
      await ctx.runMutation(internal.bookingPay.opened, {
        id: requestId,
        orderId: o.orderId,
        amountPaise: o.amountPaise,
      });
      return o;
    } catch (err) {
      console.error("Booking form order failed", err);
      return null;
    }
  },
});

const clean = (s?: string) => s?.trim() || undefined;
// Every question has to be answered now, so "None" and "Not sure" come in as
// answers. They aren't worth keeping on the pet.
const real = (s?: string) =>
  /^(none|no|nil|na|n\/a|not sure|-+)\.?$/i.test(s?.trim() ?? "")
    ? undefined
    : clean(s);

// The line a form leaves on its lead. A second form replaces the first.
const FORM_LINE = "Booking form: ";

const list = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

export const save = internalMutation({
  args: {
    form: formValidator,
    files: v.array(
      v.object({
        kind: v.union(
          v.literal("id"),
          v.literal("photo"),
          v.literal("vaccine"),
        ),
        pet: v.optional(v.number()),
        storageId: v.id("_storage"),
      }),
    ),
  },
  handler: async (ctx, { form, files }) => {
    const phone = digits(form.owner.phone);
    // Checked again here, so two taps at once can't both get in.
    const no = await tooSoon(ctx, phone);
    if (no) throw new ConvexError(no);
    const owner = {
      name: form.owner.name.trim(),
      phone,
      emergencyName: form.owner.emergencyName.trim(),
      emergencyPhone: digits(form.owner.emergencyPhone),
      address: form.owner.address.trim(),
      city: form.owner.city.trim(),
      state: form.owner.state.trim(),
      pincode: form.owner.pincode.trim(),
    };
    const pets = form.pets.map((p) => ({
      ...p,
      name: p.name.trim(),
      breed: p.breed.trim(),
      bloodGroup: real(p.bloodGroup),
      microchip: real(p.microchip),
      instagram: real(p.instagram),
      tick: real(p.tick),
      allergies: clean(p.allergies),
      vetName: clean(p.vetName),
      vetPhone: p.vetPhone ? digits(p.vetPhone) || undefined : undefined,
      meds: p.meds.filter((m) => m.name.trim()),
      meals: p.meals.filter((m) => m.food.trim()),
    }));
    const id = await ctx.db.insert("bookingRequests", {
      kind: form.kind,
      status: "new",
      pay: form.kind === "visit" ? form.pay : undefined,
      phone,
      owner,
      pets,
      want: form.kind === "visit" ? form.want : {},
      idProof: files.find((f) => f.kind === "id")?.storageId,
      photos: files.flatMap((f) =>
        f.kind === "id"
          ? []
          : [{ pet: f.pet!, kind: f.kind, storageId: f.storageId }],
      ),
      agreed: AGREEMENT_DATE,
    });

    // Every form is a lead too, so it shows with the rest and the whole
    // team hears about it.
    const w = form.kind === "visit" ? form.want : {};
    const days = [
      w.boarding?.from,
      w.boarding?.to,
      w.pool?.date,
      ...(w.daycare?.dates ?? []),
    ]
      .filter((d): d is string => !!d)
      .sort();
    const from = w.boarding?.from ?? days[0];
    const to = w.boarding?.to ?? days[days.length - 1];
    const services = await ctx.db
      .query("services")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(50);
    const serviceId = w.boarding
      ? services.find((s) => /board/i.test(s.name))?._id
      : w.daycare
        ? services.find((s) => /day/i.test(s.name))?._id
        : undefined;
    const wants = [
      ...(w.boarding ? ["boarding"] : []),
      ...(w.daycare
        ? [
            `day care (${w.daycare.dates.length} ${w.daycare.dates.length === 1 ? "day" : "days"})`,
          ]
        : []),
      ...(w.pool ? ["pool"] : []),
    ];
    const cost = form.kind === "visit" ? estimate(form).total : 0;
    const line = `${FORM_LINE}${
      wants.length ? list(wants) : "profile only"
    } for ${list(pets.map((p) => p.name))}.${
      form.kind === "visit" && form.pay
        ? ` ${PAY_WAYS.find((x) => x.value === form.pay)!.label}.`
        : ""
    }${cost > 0 ? ` Estimate ${rupees(cost)}.` : ""} Answers are in Requests.`;
    const first = pets[0];
    const old = (
      await ctx.db
        .query("enquiries")
        .withIndex("by_phone", (q) => q.eq("phone", phone))
        .order("desc")
        .take(10)
    ).find((e) => e.stage !== "booked");
    let enquiryId: Id<"enquiries">;
    if (old) {
      enquiryId = old._id;
      const kept = (old.note ?? "")
        .split("\n")
        .filter((l) => l && !l.startsWith(FORM_LINE))
        .join("\n");
      await ctx.db.patch("enquiries", old._id, {
        // Names and breed only fill gaps, so the team's corrections stay.
        petName: old.petName ?? first.name,
        species: old.species ?? first.species,
        breed: old.breed ?? (first.breed || undefined),
        serviceId: serviceId ?? old.serviceId,
        from: from ?? old.from,
        to: to ?? old.to,
        note: [kept.slice(0, 990 - line.length), line]
          .filter(Boolean)
          .join("\n"),
        // They came back, so a lost lead is worth another call.
        ...(old.stage === "lost"
          ? { stage: "new" as const, stageAt: Date.now() }
          : {}),
      });
    } else {
      enquiryId = await ctx.db.insert("enquiries", {
        name: owner.name.slice(0, 80),
        phone,
        petName: first.name,
        species: first.species,
        breed: first.breed || undefined,
        serviceId,
        from,
        to,
        source: "booking_form",
        note: line,
        stage: "new",
        stageAt: Date.now(),
        askedAt: Date.now(),
        createdBy: "booking form",
      });
    }
    await ctx.db.patch("bookingRequests", id, { enquiryId });
    await ctx.scheduler.runAfter(0, internal.push.newLead, {
      id: enquiryId,
      kind: "lead",
    });
    return id;
  },
});

/* ------------------------------------------------------------------ */
/* The owners' side                                                    */
/* ------------------------------------------------------------------ */

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Requests in one pile, newest first, with who they already are to us. */
export const board = query({
  args: {
    status: v.union(
      v.literal("new"),
      v.literal("accepted"),
      v.literal("declined"),
    ),
  },
  handler: async (ctx, { status }) => {
    await requireAdmin(ctx);
    const rows = await ctx.db
      .query("bookingRequests")
      .withIndex("by_status", (q) => q.eq("status", status))
      .order("desc")
      .take(100);
    return await Promise.all(
      rows.map(async (r) => {
        const known = await ctx.db
          .query("customers")
          .withIndex("by_phone", (q) => q.eq("phone", r.phone))
          .first();
        const theirs = known
          ? await ctx.db
              .query("pets")
              .withIndex("by_customer", (q) =>
                q.eq("customerId", known._id).eq("archived", false),
              )
              .take(50)
          : [];
        return {
          ...r,
          known: known ? known.name : null,
          // The size we'd bill each dog at, if we can tell.
          sizes: r.pets.map((p) => {
            const old = theirs.find(
              (t) => t.species === p.species && sameName(t.name, p.name),
            );
            return (
              bandSize(p.weightBand) ??
              boardSizeFromKg(p.weightKg) ??
              old?.boardSize ??
              boardSizeFromKg(old?.weightKg) ??
              null
            );
          }),
          idUrl: r.idProof ? await ctx.storage.getUrl(r.idProof) : null,
          pictures: await Promise.all(
            r.photos.map(async (p) => ({
              pet: p.pet,
              kind: p.kind,
              url: await ctx.storage.getUrl(p.storageId),
            })),
          ),
        };
      }),
    );
  },
});

/** How many are waiting, for Home. */
export const waiting = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db
      .query("bookingRequests")
      .withIndex("by_status", (q) => q.eq("status", "new"))
      .take(100);
    return rows.length;
  },
});

async function open(ctx: MutationCtx, id: Id<"bookingRequests">) {
  const r = await ctx.db.get("bookingRequests", id);
  if (!r) throw new ConvexError("That request is gone.");
  return r;
}

export const decline = mutation({
  args: { id: v.id("bookingRequests") },
  handler: async (ctx, { id }) => {
    const me = await requireAdmin(ctx);
    if ((await open(ctx, id)).status !== "new")
      throw new ConvexError("That request was already answered.");
    await ctx.db.patch("bookingRequests", id, {
      status: "declined",
      decidedAt: Date.now(),
      decidedBy: me.id,
    });
  },
});

/** Undo for a request that was turned down. */
export const reopen = mutation({
  args: { id: v.id("bookingRequests") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    if ((await open(ctx, id)).status !== "declined")
      throw new ConvexError("Only a turned down request can be put back.");
    await ctx.db.patch("bookingRequests", id, {
      status: "new",
      decidedAt: undefined,
      decidedBy: undefined,
    });
  },
});

/** Deletes an answered request with its pictures. Bookings made from it stay. */
export const remove = mutation({
  args: { id: v.id("bookingRequests") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const r = await open(ctx, id);
    if (r.status === "new")
      throw new ConvexError("Accept it or turn it down first.");
    for (const f of [r.idProof, ...r.photos.map((p) => p.storageId)])
      if (f && (await ctx.db.system.get("_storage", f)))
        await ctx.storage.delete(f);
    await ctx.db.delete("bookingRequests", id);
  },
});

/** What they told us now goes first; what we had is kept under it. */
function keepBoth(now: string | undefined, before: string | undefined) {
  if (!now) return before;
  if (!before || now.includes(before)) return now;
  if (before.includes(now)) return before;
  return `${now}\n${before}`;
}

const lines = (rows: (string | false | undefined)[]) =>
  rows.filter(Boolean).join("\n") || undefined;

function petFields(p: FormPet, old?: Doc<"pets">) {
  const diet =
    p.diet === "veg"
      ? ("veg" as const)
      : p.diet
        ? ("nonveg" as const)
        : undefined;
  const later = (a?: string, b?: string) =>
    a && b ? (a > b ? a : b) : (a ?? b);
  return {
    breed: old?.breed ?? p.breed,
    sex: p.sex ?? old?.sex,
    birthDate: old?.birthDate ?? p.birthDate,
    weightKg: p.weightKg ?? old?.weightKg,
    neutered:
      p.neutered === "yes" ? true : p.neutered === "no" ? false : old?.neutered,
    vaccinated: true,
    diet: diet ?? old?.diet,
    feeding: keepBoth(
      lines([
        p.diet === "egg" && "Eats eggs, no meat",
        ...p.meals.map((m) =>
          [m.food, m.qty, m.time].filter(Boolean).join(", "),
        ),
      ]),
      old?.feeding,
    ),
    medication: keepBoth(
      lines(
        p.meds.map((m) => [m.name, m.dose, m.time].filter(Boolean).join(", ")),
      ),
      old?.medication,
    ),
    allergies: keepBoth(p.allergies, old?.allergies),
    medicalNotes: keepBoth(
      lines([
        p.tick && `Tick prevention: ${p.tick}`,
        p.bloodGroup && `Blood group: ${p.bloodGroup}`,
        p.microchip && `Microchip: ${p.microchip}`,
      ]),
      old?.medicalNotes,
    ),
    dewormedOn: later(p.dewormedOn, old?.dewormedOn),
    vetName: p.vetName ?? old?.vetName,
    vetPhone: p.vetPhone ?? old?.vetPhone,
  };
}

const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

/**
 * Yes to a request: saves the owner (or finds them by phone), each pet and
 * their shots, and puts the stays on the Lounge with the whole bill owing.
 * All of it, or none.
 */
export const accept = mutation({
  args: {
    id: v.id("bookingRequests"),
    // By place in pets. Boarding is priced by a dog's size.
    sizes: v.array(
      v.union(
        v.literal("small"),
        v.literal("medium"),
        v.literal("large"),
        v.literal("giant"),
        v.null(),
      ),
    ),
    // By place in pets too: the kennel each boarder goes in, if picked now.
    kennels: v.optional(v.array(v.union(v.id("rooms"), v.null()))),
  },
  handler: async (ctx, { id, sizes, kennels }) => {
    const me = await requireAdmin(ctx);
    const r = await open(ctx, id);
    if (r.status !== "new")
      throw new ConvexError("That request was already answered.");
    const w = r.want;
    for (const i of w.boarding?.pets ?? [])
      if (r.pets[i].species === "dog" && !sizes[i])
        throw new ConvexError(`Pick ${r.pets[i].name}'s size first.`);

    // The owner.
    const known = await ctx.db
      .query("customers")
      .withIndex("by_phone", (q) => q.eq("phone", r.phone))
      .first();
    const o = r.owner;
    // The form stopped asking for an address; older requests still have one.
    const address =
      [o.address, o.city, [o.state, o.pincode].filter(Boolean).join(" ")]
        .filter(Boolean)
        .join(", ") || undefined;
    const agreedTo = r.pets.filter((p) => p.photoConsent).map((p) => p.name);
    const tags = r.pets.filter((p) => p.instagram);
    const notes = lines([
      `Emergency contact: ${o.emergencyName}, ${o.emergencyPhone}`,
      agreedTo.length > 0 && `Photos for marketing: yes for ${list(agreedTo)}`,
      ...tags.map((p) => `${p.name}'s Instagram: ${p.instagram}`),
      ...r.pets.filter((p) => p.adopted).map((p) => `${p.name} is adopted`),
    ]);
    let customerId: Id<"customers">;
    if (known) {
      customerId = known._id;
      await ctx.db.patch("customers", known._id, {
        altPhone: known.altPhone ?? o.emergencyPhone,
        address: known.address ?? address,
        notes: keepBoth(notes, known.notes),
      });
    } else {
      customerId = await ctx.db.insert("customers", {
        name: o.name,
        phone: r.phone,
        altPhone: o.emergencyPhone,
        address,
        notes,
        createdBy: me.id,
      });
    }

    // The pets. One we already have (same name and kind) is brought up to date.
    const theirs = await ctx.db
      .query("pets")
      .withIndex("by_customer", (q) =>
        q.eq("customerId", customerId).eq("archived", false),
      )
      .take(50);
    const petIds: Id<"pets">[] = [];
    const sizeOf: Partial<Record<Id<"pets">, BoardSize>> = {};
    for (const [i, p] of r.pets.entries()) {
      const old = theirs.find(
        (t) =>
          !petIds.includes(t._id) &&
          t.species === p.species &&
          sameName(t.name, p.name),
      );
      const size = p.species === "dog" ? (sizes[i] ?? undefined) : undefined;
      const fields = petFields(p, old);
      let petId: Id<"pets">;
      if (old) {
        petId = old._id;
        await ctx.db.patch("pets", petId, {
          ...fields,
          boardSize: size ?? old.boardSize,
        });
      } else {
        petId = await ctx.db.insert("pets", {
          customerId,
          name: p.name,
          species: p.species,
          ...fields,
          boardSize: size,
          archived: false,
          num: await nextPetNum(ctx),
        });
        await linkLeadHistory(ctx, petId, me.id);
      }
      petIds.push(petId);
      if (size) sizeOf[petId] = size;

      const have = await ctx.db
        .query("vaccinations")
        .withIndex("by_pet", (q) => q.eq("petId", petId))
        .take(200);
      for (const [vaccine, givenOn] of [
        ["Rabies", p.rabiesOn],
        [coreVaccine(p.species), p.coreOn],
        ["Corona", p.coronaOn],
        ["Kennel Cough", p.kennelCoughOn],
      ] as const) {
        if (!givenOn) continue;
        if (
          have.some(
            (h) => h.givenOn === givenOn && sameName(h.vaccine, vaccine),
          )
        )
          continue;
        await ctx.db.insert("vaccinations", {
          petId,
          vaccine,
          givenOn,
          dueOn: addDays(givenOn, 365),
          note: "From the booking form",
          createdBy: me.id,
        });
      }
    }

    // The stays. A swim during a stay goes on that stay's bill.
    const services = await ctx.db
      .query("services")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(20);
    const board = services.find((s) => s.unit === "night");
    const care = services.find((s) => s.unit === "day" && !s.groups);
    const pool = services.find((s) => s.groups?.includes("swimming"));
    const bookingIds: Id<"bookings">[] = [];
    const swimmers = new Set(w.pool?.pets ?? []);
    const swims = (pets: number[], from: string, to: string) => {
      const s = w.pool;
      if (!s || s.date < from || s.date > to) return [];
      return pets
        .filter((i) => swimmers.delete(i))
        .map((i) => ({
          itemId: "swim_guest",
          qty: 1,
          petId: petIds[i],
          date: s.date,
        }));
    };
    const poolNote = (has: boolean) =>
      has && `Swim at ${clock(w.pool!.time)} on ${w.pool!.date}`;

    if (w.boarding) {
      const b = w.boarding;
      if (!board) throw new ConvexError("Boarding isn't set up.");
      const extras = swims(b.pets, b.from, b.to);
      const stayId: Id<"bookings"> = await insertBooking(ctx, me, {
        customerId,
        serviceId: board._id,
        petIds: b.pets.map((i) => petIds[i]),
        checkIn: b.from,
        checkOut: b.to,
        sizes: sizeOf,
        extras,
        boardingNights: diffDays(b.from, b.to),
        notes: lines([
          `Drop-off ${clock(b.inTime)}, pick-up ${clock(b.outTime)}`,
          b.pickup && "Wants us to pick up from home",
          poolNote(extras.length > 0),
        ]),
      });
      bookingIds.push(stayId);
      // Kennels picked while accepting. A full one stops the whole accept.
      for (const i of b.pets) {
        const roomId = kennels?.[i];
        // No pet is booked in without a kennel.
        if (!roomId)
          throw new ConvexError(`Pick a kennel for ${r.pets[i].name} first.`);
        const stay = await ctx.db.get("bookings", stayId);
        if (!stay) break;
        // Sharing with a pet already in there was confirmed on screen.
        await checkRoom(ctx, stay, petIds[i], roomId, true);
        await ctx.db.patch("bookings", stayId, {
          rooms: [...(stay.rooms ?? []), { petId: petIds[i], roomId }],
        });
      }
    }
    if (w.daycare) {
      const c = w.daycare;
      if (!care) throw new ConvexError("Day care isn't set up.");
      const half = priceItem("half_day")?.item.price;
      for (const run of runs(c.dates)) {
        const extras = swims(c.pets, run.from, run.to);
        bookingIds.push(
          await insertBooking(ctx, me, {
            customerId,
            serviceId: care._id,
            petIds: c.pets.map((i) => petIds[i]),
            checkIn: run.from,
            checkOut: run.to,
            unitPricePaise:
              c.plan === "half" && typeof half === "number"
                ? half * 100
                : undefined,
            sizes: sizeOf,
            extras,
            notes: lines([
              `${PLANS.find((x) => x.value === c.plan)!.label}, drop-off ${clock(c.time)}`,
              c.pickup && "Wants us to pick up from home",
              poolNote(extras.length > 0),
            ]),
          }),
        );
      }
    }
    if (w.pool && swimmers.size > 0) {
      const s = w.pool;
      if (!pool) throw new ConvexError("The pool isn't set up.");
      const dow = new Date(`${s.date}T00:00:00Z`).getUTCDay();
      const pets = [...swimmers].map((i) => petIds[i]);
      bookingIds.push(
        await insertBooking(ctx, me, {
          customerId,
          serviceId: pool._id,
          petIds: pets,
          checkIn: s.date,
          checkOut: s.date,
          sizes: sizeOf,
          extras: pets.map((petId) => ({
            itemId: dow === 0 || dow === 6 ? "swim_weekend" : "swim_weekday",
            qty: 1,
            petId,
            date: s.date,
          })),
          notes: `Swim at ${clock(s.time)}`,
        }),
      );
    }
    // An advance paid while they were still a lead comes off this stay.
    if (bookingIds.length > 0) await placeAdvances(ctx, customerId);

    await ctx.db.patch("bookingRequests", id, {
      status: "accepted",
      decidedAt: Date.now(),
      decidedBy: me.id,
      customerId,
      bookingIds,
    });
    return { customerId, bookings: bookingIds.length };
  },
});
