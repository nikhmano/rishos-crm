import { v } from "convex/values";
import { internalQuery, query, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { diffDays, isIsoDate } from "./lib/dates";
import type { Doc } from "./_generated/dataModel";
import { board } from "./reminders";
import { customerCode } from "./lib/customerNum";
import { SCHEDULE } from "./lib/schedule";
import { staff } from "../src/lib/staff";
import { internalMutation } from "./_generated/server";

const day = (ms: number) =>
  new Date(ms + 5.5 * 36e5).toISOString().slice(0, 10);

export type Person = {
  key: string;
  /** Set for someone on the customer list: their card opens a profile. */
  customerId?: string;
  /** Customer ID, like RPLC001. */
  code?: string;
  name: string;
  phone: string;
  pets: string[];
  /** Which animals they have with us: dog, cat or both. Empty when unknown. */
  kinds: ("dog" | "cat")[];
  /** Visits that happened or are happening: checked in at least once. */
  visits: number;
  /** Days with us across every visit, this one included. */
  days: number;
  /** Staying now: when this visit began, how long so far, and going home. */
  here?: { since: string; days: number; until: string };
  /** Last check-in; or the next one booked; or the day they first asked. */
  date: string;
  /** A stay is booked but they have not come yet. */
  next?: string;
  /** Where a not-converted person stands: a lead's stage, or on file only. */
  where?: "new" | "visited" | "follow_up" | "lost" | "on_file";
  why?: string;
};

type Tally = {
  visits: number;
  days: number;
  last: string;
  next?: string;
  here?: { since: string; until: string };
};

/**
 * Everyone the lounge knows, in two piles. Converted: has stayed or has a stay
 * booked. Not converted: asked, visited or filled the form, but never booked.
 * One row per phone number.
 */
export async function everyone(ctx: QueryCtx, today: string) {
  const customers = await ctx.db.query("customers").take(5000);
  const pets = await ctx.db.query("pets").take(8000);
  const bookings = await ctx.db.query("bookings").take(10000);
  const leads = await ctx.db.query("enquiries").order("desc").take(3000);

  const petsOf = new Map<string, string[]>();
  const kindsOf = new Map<string, Set<"dog" | "cat">>();
  for (const p of pets) {
    if (p.archived) continue;
    const list = petsOf.get(p.customerId) ?? [];
    list.push(p.name);
    petsOf.set(p.customerId, list);
    const kinds = kindsOf.get(p.customerId) ?? new Set();
    if (p.species !== "other") kinds.add(p.species);
    kindsOf.set(p.customerId, kinds);
  }
  // A day care day counts as one day; a stay counts its nights, at least one.
  const span = (from: string, to: string) => Math.max(1, diffDays(from, to));
  const tallies = new Map<string, Tally>();
  for (const b of bookings) {
    if (b.status === "cancelled") continue;
    const t = tallies.get(b.customerId) ?? { visits: 0, days: 0, last: "" };
    if (b.status === "booked") {
      if (!t.next || b.checkIn < t.next) t.next = b.checkIn;
    } else {
      t.visits += 1;
      if (b.checkIn > t.last) t.last = b.checkIn;
      if (b.status === "checked_in") {
        t.days += span(b.checkIn, today < b.checkIn ? b.checkIn : today);
        if (!t.here || b.checkOut > t.here.until)
          t.here = {
            since:
              t.here && t.here.since < b.checkIn ? t.here.since : b.checkIn,
            until: b.checkOut,
          };
      } else t.days += span(b.checkIn, b.checkOut);
    }
    tallies.set(b.customerId, t);
  }

  const converted: Person[] = [];
  const not: Person[] = [];
  const seen = new Set<string>();
  for (const c of customers) {
    const t = tallies.get(c._id);
    seen.add(c.phone);
    const row = {
      key: c._id as string,
      customerId: c._id as string,
      code: customerCode(c.num),
      name: c.name,
      phone: c.phone,
      pets: petsOf.get(c._id) ?? [],
      kinds: [...(kindsOf.get(c._id) ?? [])],
    };
    if (t)
      converted.push({
        ...row,
        visits: t.visits,
        days: t.days,
        date: t.last || t.next || "",
        next: t.next,
        here: t.here && {
          ...t.here,
          days: span(t.here.since, today < t.here.since ? t.here.since : today),
        },
      });
    else
      // No stay, no ID: a number shows only once they have booked.
      not.push({
        ...row,
        code: undefined,
        visits: 0,
        days: 0,
        date: day(c.addedAt ?? c._creationTime),
        where: "on_file",
      });
  }
  // Leads come newest first, so the first one per number is the latest word.
  for (const e of leads) {
    if (seen.has(e.phone)) continue;
    seen.add(e.phone);
    not.push({
      key: e._id,
      name: e.name,
      phone: e.phone,
      pets: e.petName ? [e.petName] : [],
      kinds: e.species && e.species !== "other" ? [e.species] : [],
      visits: 0,
      days: 0,
      date: day(e.askedAt ?? e._creationTime),
      where: e.stage === "booked" ? "visited" : e.stage,
      why: e.stage === "lost" ? e.lostReason : undefined,
    });
  }
  // Customers go in the order of their ID, lowest first; any still waiting
  // for a number sit at the end, newest first.
  const numOf = (code?: string) =>
    code ? Number(code.replace(/\D/g, "")) : Infinity;
  converted.sort(
    (a, b) => numOf(a.code) - numOf(b.code) || b.date.localeCompare(a.date),
  );
  not.sort((a, b) => b.date.localeCompare(a.date));
  return { converted, not };
}

export const list = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(today)) throw new Error("Bad date.");
    return await everyone(ctx, today);
  },
});

/** The same two piles, for the AI search. */
export const all = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => await everyone(ctx, today),
});

/**
 * One customer's profile: who they are, their pets with everything the
 * booking form asked, each form they sent, and every visit, newest first.
 * Opened by customer ID (RPLC001), or by a customer's or a pet's record.
 */
export const profile = query({
  args: { today: v.string(), id: v.string() },
  handler: async (ctx, { today, id }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(today)) throw new Error("Bad date.");
    const code = /^RPLC0*(\d{1,7})$/i.exec(id.trim());
    let c = code
      ? await ctx.db
          .query("customers")
          .withIndex("by_num", (q) => q.eq("num", Number(code[1])))
          .first()
      : null;
    let openedPet: string | undefined;
    if (!c && !code) {
      const cid = ctx.db.normalizeId("customers", id);
      if (cid) c = await ctx.db.get("customers", cid);
      const pid = c ? null : ctx.db.normalizeId("pets", id);
      const pet = pid ? await ctx.db.get("pets", pid) : null;
      if (pet) {
        openedPet = pet._id;
        c = await ctx.db.get("customers", pet.customerId);
      }
    }
    // Someone who only asked or visited has no customer record: their
    // profile is built from the lead, plus anything else under their number.
    let lead: Doc<"enquiries"> | null = null;
    if (!c && !code) {
      const eid = ctx.db.normalizeId("enquiries", id);
      lead = eid ? await ctx.db.get("enquiries", eid) : null;
      if (lead) {
        const phone = lead.phone;
        c = await ctx.db
          .query("customers")
          .withIndex("by_phone", (q) => q.eq("phone", phone))
          .first();
      }
    }
    if (!c && !lead) return null;
    const cid = c?._id ?? null;
    const owner: Pick<
      Doc<"customers">,
      | "name"
      | "phone"
      | "num"
      | "altPhone"
      | "email"
      | "notes"
      | "tags"
      | "addedAt"
      | "_creationTime"
      | "address"
      | "passHash"
      | "createdBy"
    > = c ?? {
      name: lead!.name,
      phone: lead!.phone,
      num: undefined,
      altPhone: undefined,
      email: lead!.email,
      notes: lead!.note,
      tags: undefined,
      addedAt: lead!.askedAt,
      _creationTime: lead!._creationTime,
      address: undefined,
      passHash: undefined,
      createdBy: lead!.createdBy,
    };

    // Every form sent from this number, newest first.
    const forms = (
      await ctx.db
        .query("bookingRequests")
        .withIndex("by_phone", (q) => q.eq("phone", owner.phone))
        .take(50)
    ).sort((a, b) => b._creationTime - a._creationTime);
    const latest = forms[0];

    // What the form said about a pet, from the newest form that names it.
    const said = async (name: string) => {
      const key = name.trim().toLowerCase();
      for (const f of forms) {
        const at = f.pets.findIndex((p) => p.name.trim().toLowerCase() === key);
        if (at < 0) continue;
        const files = f.photos.filter((p) => p.pet === at);
        const urls = async (kind: "photo" | "vaccine") =>
          (
            await Promise.all(
              files
                .filter((p) => p.kind === kind)
                .map((p) => ctx.storage.getUrl(p.storageId)),
            )
          ).flatMap((u) => (u ? [u] : []));
        return {
          ...f.pets[at],
          photos: await urls("photo"),
          booklet: await urls("vaccine"),
        };
      }
      return null;
    };

    const rows = cid
      ? await ctx.db
          .query("pets")
          .withIndex("by_customer", (q) =>
            q.eq("customerId", cid).eq("archived", false),
          )
          .take(50)
      : [];
    const pets = await Promise.all(
      rows.map(async (p) => ({
        id: p._id as string,
        code: p.num ? `RPL${String(p.num).padStart(3, "0")}` : undefined,
        name: p.name,
        species: p.species,
        breed: p.breed,
        sex: p.sex,
        born: p.birthDate,
        weightKg: p.weightKg,
        neutered: p.neutered,
        diet: p.diet,
        feeding: p.feeding,
        medication: p.medication,
        medicalNotes: p.medicalNotes,
        allergies: p.allergies,
        dewormedOn: p.dewormedOn,
        tickTreatedOn: p.tickTreatedOn,
        behaviourNotes: p.behaviourNotes,
        vaccinationNotes: p.vaccinationNotes,
        vetName: p.vetName,
        vetPhone: p.vetPhone,
        form: await said(p.name),
      })),
    );
    const petName = new Map(pets.map((p) => [p.id, p.name]));
    const services = new Map(
      (await ctx.db.query("services").take(100)).map((s) => [s._id, s.name]),
    );
    const span = (from: string, to: string) => Math.max(1, diffDays(from, to));
    const stays = (
      cid
        ? await ctx.db
            .query("bookings")
            .withIndex("by_customer", (q) => q.eq("customerId", cid))
            .take(500)
        : []
    )
      .filter((b) => b.status !== "cancelled")
      .sort((a, b) => b.checkIn.localeCompare(a.checkIn));
    const roomName = new Map(
      (await ctx.db.query("rooms").take(300)).map((r) => [r._id, r.name]),
    );

    // Every payment of theirs: against a stay, or straight to the customer.
    const money = new Map<string, Doc<"payments">>();
    for (const pay of cid
      ? await ctx.db
          .query("payments")
          .withIndex("by_customer", (q) => q.eq("customerId", cid))
          .take(500)
      : [])
      money.set(pay._id, pay);
    const paidOn = new Map<string, number>();
    for (const b of stays) {
      const rows = await ctx.db
        .query("payments")
        .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
        .take(100);
      for (const pay of rows) money.set(pay._id, pay);
      paidOn.set(
        b._id,
        rows.reduce((n, pay) => n + pay.amountPaise, 0),
      );
    }
    const refunds = cid
      ? await ctx.db
          .query("refunds")
          .withIndex("by_customer", (q) => q.eq("customerId", cid))
          .take(100)
      : [];
    const invoices = cid
      ? await ctx.db
          .query("invoices")
          .withIndex("by_customer", (q) => q.eq("customerId", cid))
          .take(200)
      : [];
    const packs = cid
      ? await ctx.db
          .query("packSales")
          .withIndex("by_customer", (q) => q.eq("customerId", cid))
          .take(100)
      : [];

    const time = (ms?: number) =>
      ms === undefined
        ? undefined
        : new Date(ms + 5.5 * 36e5).toISOString().slice(11, 16);
    const visits = [];
    for (const b of stays) {
      const paid = paidOn.get(b._id) ?? 0;
      // What the desk saved at check-in and check-out.
      const photos = [];
      for (const k of b.pics ?? []) {
        const url = await ctx.storage.getUrl(k.photoId);
        if (url)
          photos.push({
            url,
            at: k.at,
            pet: petName.get(k.petId) ?? "a pet",
            by: k.by,
          });
      }
      const reports = (
        await ctx.db
          .query("medicalReports")
          .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
          .take(20)
      ).map((r) => ({
        id: r._id as string,
        pet: petName.get(r.petId) ?? "a pet",
        weightKg: r.weightKg,
        temperature: r.temperature,
        condition: r.condition,
        findings: r.findings,
        treatment: r.treatment,
        advice: r.advice,
        parentNote: r.parentNote,
        writtenBy: r.writtenByName,
        signedBy: r.signedByName,
        signedAt: r.signedAt,
      }));
      visits.push({
        id: b._id as string,
        from: b.checkIn,
        to: b.checkOut,
        status: b.status,
        service: services.get(b.serviceId) ?? "Stay",
        pets: b.petIds.map((x) => petName.get(x) ?? "a pet"),
        petIds: b.petIds.filter((x) => petName.has(x)) as string[],
        days:
          b.status === "checked_in"
            ? span(b.checkIn, today < b.checkIn ? b.checkIn : today)
            : span(b.checkIn, b.checkOut),
        billRupees: b.totalPaise === undefined ? undefined : b.totalPaise / 100,
        paidRupees: paid / 100,
        dueRupees:
          b.totalPaise === undefined
            ? undefined
            : Math.max(0, b.totalPaise - paid) / 100,
        kennels: [
          ...new Set(
            (b.rooms ?? []).flatMap((r) => roomName.get(r.roomId) ?? []),
          ),
        ],
        addOns: (b.extras ?? []).map((e) => ({
          name: e.name,
          rupees: e.amountPaise / 100,
        })),
        belongings: (b.belongings ?? []).map((x) => ({
          name: x.name,
          back: !!x.back,
        })),
        returnedBy: b.belongingsBack?.by,
        photos,
        reports,
        cameAt: time(b.checkedInAt),
        leftAt: time(b.checkedOutAt),
        notes: b.notes,
      });
    }

    // What they asked before they booked: every lead from this number.
    const asks = (
      await ctx.db
        .query("enquiries")
        .withIndex("by_phone", (q) => q.eq("phone", owner.phone))
        .take(50)
    )
      .sort((a, b) => b._creationTime - a._creationTime)
      .map((e) => ({
        id: e._id as string,
        on: day(e.askedAt ?? e._creationTime),
        source: e.source as string,
        stage: e.stage as string,
        pet: e.petName,
        from: e.from,
        to: e.to,
        visitDate: e.visitDate,
        visitTime: e.visitTime,
        note: e.note,
        lostReason: e.lostReason,
      }));

    // Reminders now on the board for this family.
    const reminders = (await board(ctx, today))
      .filter((r) => r.phone === owner.phone)
      .map((r) => ({
        key: r.key,
        title: r.title,
        item: r.item,
        pets: r.pets,
        date: r.date,
        stage: r.stage as string,
      }));

    // Shots on each pet's record.
    const shots = (
      await Promise.all(
        rows.map(async (pet) =>
          (
            await ctx.db
              .query("vaccinations")
              .withIndex("by_pet", (q) => q.eq("petId", pet._id))
              .take(60)
          ).map((x) => ({
            id: x._id as string,
            pet: pet.name,
            vaccine: x.vaccine,
            givenOn: x.givenOn,
            dueOn: x.dueOn,
            note: x.note,
          })),
        ),
      )
    ).flat();

    const payments = [...money.values()]
      .sort((a, b) => b.paidOn.localeCompare(a.paidOn))
      .map((pay) => ({
        id: pay._id as string,
        ref: pay.ref,
        on: pay.paidOn,
        rupees: pay.amountPaise / 100,
        method: pay.method as string,
        note: pay.note,
        by: pay.createdByName,
      }));
    const billed = stays.reduce((n, b) => n + (b.totalPaise ?? 0), 0);
    const paidAll = payments.reduce((n, x) => n + x.rupees, 0);
    const been = visits.filter((x) => x.status !== "booked");
    const o = latest?.owner;
    return {
      name: owner.name,
      customerId: cid ?? null,
      // No stay, no ID.
      code: stays.length ? customerCode(owner.num) : undefined,
      phone: owner.phone,
      altPhone: owner.altPhone,
      email: owner.email,
      notes: owner.notes,
      tags: owner.tags ?? [],
      since: day(owner.addedAt ?? owner._creationTime),
      emergencyName: o?.emergencyName || undefined,
      emergencyPhone: o?.emergencyPhone || owner.altPhone,
      address:
        [o?.address, o?.city, o?.state, o?.pincode]
          .filter(Boolean)
          .join(", ") ||
        owner.address ||
        undefined,
      openedPet: openedPet ? petName.get(openedPet) : undefined,
      pets,
      forms: forms.map((f) => ({
        id: f._id as string,
        sent: day(f._creationTime),
        kind: f.kind,
        status: f.status,
        pay: f.pay,
        paidRupees: f.paidPaise ? f.paidPaise / 100 : undefined,
        agreed: f.agreed,
        pets: f.pets.map((p) => p.name),
        want: f.want,
      })),
      visits,
      asks,
      reminders,
      shots,
      payments,
      billedRupees: billed / 100,
      paidRupees: paidAll,
      dueRupees: visits.reduce((n, x) => n + (x.dueRupees ?? 0), 0),
      refunds: refunds.map((r) => ({
        id: r._id as string,
        kind: r.kind as string,
        on: r.date,
        rupees: r.amountPaise / 100,
        reason: r.reason,
      })),
      invoices: invoices
        .filter((x) => x.status !== "void")
        .map((x) => ({
          id: x._id as string,
          number: `#${String(x.number).padStart(4, "0")}`,
          on: x.issuedOn,
          status: x.status as string,
          rupees: x.totalPaise / 100,
        })),
      packs: packs
        .filter((x) => !x.cancelled)
        .map((x) => ({
          id: x._id as string,
          name: x.name,
          pet: petName.get(x.petId) ?? "a pet",
          sessions: x.sessions,
          rupees: x.pricePaise / 100,
          from: x.startsOn,
          until: x.expiresOn,
        })),
      usesApp: !!owner.passHash,
      addedBy: owner.createdBy,
      times: been.length,
      days: been.reduce((n, x) => n + x.days, 0),
    };
  },
});

/**
 * Sets the customer IDs afresh: only people who have booked get one, in the
 * order they first booked. Everyone else has none. Run once when the IDs are
 * first turned on; after that each new booking gives the ID by itself.
 */
export const numberEveryone = internalMutation({
  args: {},
  handler: async (ctx) => {
    const first = new Map<string, number>();
    for (const b of await ctx.db.query("bookings").take(10000)) {
      if (b.status === "cancelled") continue;
      const at = first.get(b.customerId);
      if (at === undefined || b._creationTime < at)
        first.set(b.customerId, b._creationTime);
    }
    const all = await ctx.db.query("customers").take(8000);
    const order = all
      .filter((c) => first.has(c._id))
      .sort((a, b) => first.get(a._id)! - first.get(b._id)!);
    const want = new Map(order.map((c, i) => [c._id, i + 1]));
    for (const c of all) {
      const num = want.get(c._id);
      if (c.num !== num) await ctx.db.patch("customers", c._id, { num });
    }
    return { numbered: order.length, without: all.length - order.length };
  },
});

/**
 * Everything that happened on one stay, for the customer profile: who checked
 * the pet in and out, each day's care with who did it, every photo and video
 * sent, the care notes, the doctor hand-off and each payment.
 */
export const stayStory = query({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    await requireAdmin(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (!b) return null;
    const team = await ctx.db.query("teamMembers").take(300);
    const who = (id?: string) =>
      id === undefined
        ? undefined
        : (staff.find((x) => x.id === id)?.name ??
          team.find((x) => (x._id as string) === id)?.name ??
          undefined);
    const stamp = (ms?: number) =>
      ms === undefined
        ? undefined
        : new Date(ms + 5.5 * 36e5)
            .toISOString()
            .slice(0, 16)
            .replace("T", " ");
    const petName = new Map<string, string>();
    for (const id of b.petIds)
      petName.set(id, (await ctx.db.get("pets", id))?.name ?? "A pet");
    const title = new Map<string, string>(
      SCHEDULE.map((t) => [t.key, t.title]),
    );

    // The daily list: every box ticked for these pets on this stay.
    const ticks = [];
    for (const petId of b.petIds) {
      const rows = await ctx.db
        .query("dailyChecks")
        .withIndex("by_pet_date", (q) => q.eq("petId", petId))
        .take(2000);
      for (const r of rows)
        if (r.bookingId === bookingId)
          ticks.push({
            date: r.date,
            task: title.get(r.task) ?? r.task,
            order: SCHEDULE.findIndex((t) => t.key === r.task),
            pet: petName.get(petId) ?? "A pet",
            by: r.staffName,
            at: stamp(r._creationTime)?.slice(11),
          });
    }
    ticks.sort((x, y) => x.date.localeCompare(y.date) || x.order - y.order);

    const updates = [];
    for (const u of await ctx.db
      .query("petUpdates")
      .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
      .take(500)) {
      const media = [];
      for (const m of u.media ?? []) {
        const url = await ctx.storage.getUrl(m.storageId);
        if (!url) continue;
        media.push({
          kind: m.kind,
          url,
          poster: m.posterId ? await ctx.storage.getUrl(m.posterId) : null,
        });
      }
      updates.push({
        id: u._id as string,
        date: u.date,
        message: u.message,
        pets: u.petIds.map((id) => petName.get(id) ?? "A pet"),
        by: u.sentByName,
        media,
      });
    }
    updates.sort((x, y) => x.date.localeCompare(y.date));

    const notes = (
      await ctx.db
        .query("careLogs")
        .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
        .take(500)
    )
      .map((c) => ({
        id: c._id as string,
        date: c.date,
        kind: c.kind as string,
        note: c.note,
        pet: petName.get(c.petId) ?? "A pet",
        by: c.staffName,
      }))
      .sort((x, y) => x.date.localeCompare(y.date));

    const payments = (
      await ctx.db
        .query("payments")
        .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
        .take(100)
    )
      .map((pay) => ({
        id: pay._id as string,
        ref: pay.ref,
        date: pay.paidOn,
        method: pay.method as string,
        rupees: pay.amountPaise / 100,
        by: pay.createdByName,
      }))
      .sort((x, y) => x.date.localeCompare(y.date));

    return {
      bookedFrom: b.checkIn,
      bookedTo: b.checkOut,
      cameAt: stamp(b.checkedInAt),
      cameBy: who(b.checkedInBy),
      leftAt: stamp(b.checkedOutAt),
      leftBy: who(b.checkedOutBy),
      doctor: b.doctorAsk
        ? { by: b.doctorAsk.byName, at: stamp(b.doctorAsk.at) }
        : null,
      ticks,
      updates,
      notes,
      payments,
    };
  },
});
