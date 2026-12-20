import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { addDays, isIsoDate } from "./lib/dates";
import { OVERDUE_DAYS, supersededBy } from "./lib/shotDue";
import { getParent, requireParent } from "./lib/parentAuth";

// Everything a pet parent sees in their app. Every function here starts from
// the parent's own link and only ever reads their own pets and stays. No
// money, no staff-only notes, nothing about anyone else.

async function ownPets(ctx: QueryCtx, customerId: Id<"customers">) {
  return ctx.db
    .query("pets")
    .withIndex("by_customer", (q) =>
      q.eq("customerId", customerId).eq("archived", false),
    )
    .take(30);
}

async function ownBookings(ctx: QueryCtx, customerId: Id<"customers">) {
  const all = await ctx.db
    .query("bookings")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .order("desc")
    .take(200);
  return all.filter((b) => b.status !== "cancelled" && !b.unpaid);
}

/** The parts of a pet a parent sees. */
function petCard(p: Doc<"pets">) {
  return {
    _id: p._id,
    name: p.name,
    species: p.species,
    breed: p.breed,
    sex: p.sex,
    birthDate: p.birthDate,
  };
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Who is signed in. Null when the link was turned off or never worked. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const parent = await getParent(ctx);
    if (!parent) return null;
    const pets = await ownPets(ctx, parent.customer._id);
    return {
      name: parent.customer.name,
      firstName: firstName(parent.customer.name),
      petNames: pets.map((p) => p.name),
    };
  },
});

/** Remembers when the parent last opened the app, so the team can see it's in use. */
export const seen = mutation({
  args: { app: v.optional(v.boolean()) },
  handler: async (ctx, { app }) => {
    const { link } = await requireParent(ctx);
    const now = Date.now();
    const hour = 3_600_000;
    // Once an hour is plenty, unless the app just got (re)installed.
    const fresh =
      app === true &&
      (!link.appAt ||
        now - link.appAt > hour ||
        (link.appGoneAt ?? 0) > link.appAt);
    if (fresh || !link.lastSeenAt || now - link.lastSeenAt > hour) {
      await ctx.db.patch("parentLinks", link._id, {
        lastSeenAt: now,
        ...(app === true ? { appAt: now } : {}),
      });
    }
  },
});

const ROUNDS = [
  { kind: "meal", slot: "am", label: "Breakfast" },
  { kind: "meal", slot: "pm", label: "Dinner" },
  { kind: "walk", slot: "am", label: "Morning walk" },
  { kind: "walk", slot: "pm", label: "Evening walk" },
  { kind: "medication", slot: "am", label: "Morning meds" },
  { kind: "medication", slot: "pm", label: "Evening meds" },
] as const;

/** Home: the parent's pets, who is staying now, and today's care ticks. */
export const home = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const { customer } = await requireParent(ctx);
    if (!isIsoDate(date)) throw new ConvexError("Bad date.");
    const [pets, bookings] = await Promise.all([
      ownPets(ctx, customer._id),
      ownBookings(ctx, customer._id),
    ]);
    const here = bookings.filter((b) => b.status === "checked_in");
    const next = bookings
      .filter((b) => b.status === "booked" && b.checkIn >= date)
      .sort((a, b) => a.checkIn.localeCompare(b.checkIn));

    const logs = (
      await Promise.all(
        here.map((b) =>
          ctx.db
            .query("careLogs")
            .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
            .take(1000),
        ),
      )
    )
      .flat()
      .filter((l) => l.date === date);

    // The next shot each pet needs, if it's due within a month or overdue.
    const shotDue = new Map<string, { vaccine: string; dueOn: string }>();
    await Promise.all(
      pets.map(async (p) => {
        const shots = await ctx.db
          .query("vaccinations")
          .withIndex("by_pet", (q) => q.eq("petId", p._id))
          .take(100);
        const open = shots
          .filter(
            (s) =>
              s.dueOn &&
              s.dueOn <= addDays(date, 30) &&
              s.dueOn >= addDays(date, -OVERDUE_DAYS),
          )
          .filter((s) => !supersededBy(s, shots))
          .sort((a, b) => a.dueOn!.localeCompare(b.dueOn!));
        if (open[0])
          shotDue.set(p._id, {
            vaccine: open[0].vaccine,
            dueOn: open[0].dueOn!,
          });
      }),
    );

    return {
      firstName: firstName(customer.name),
      pets: pets.map((p) => {
        const stay = here.find((b) => b.petIds.includes(p._id));
        const soon = next.find((b) => b.petIds.includes(p._id));
        const mine = stay
          ? logs.filter((l) => l.petId === p._id && l.bookingId === stay._id)
          : [];
        const care = stay
          ? ROUNDS.filter(
              (r) => r.kind !== "medication" || Boolean(p.medication?.trim()),
            ).map((r) => {
              const log = mine.find(
                (l) => l.kind === r.kind && l.slot === r.slot,
              );
              return {
                key: `${r.kind}-${r.slot}`,
                label: r.label,
                doneAt: log?._creationTime,
              };
            })
          : [];
        return {
          ...petCard(p),
          stay: stay
            ? { checkIn: stay.checkIn, checkOut: stay.checkOut }
            : null,
          nextStay:
            !stay && soon
              ? { checkIn: soon.checkIn, checkOut: soon.checkOut }
              : null,
          shotDue: shotDue.get(p._id) ?? null,
          care,
        };
      }),
    };
  },
});

/** Updates the team sent, newest first. `limit` grows as the parent scrolls. */
export const feed = query({
  args: { limit: v.number(), petId: v.optional(v.id("pets")) },
  handler: async (ctx, args) => {
    const { customer } = await requireParent(ctx);
    const limit = Math.min(Math.max(Math.floor(args.limit), 1), 100);
    const [pets, bookings] = await Promise.all([
      ownPets(ctx, customer._id),
      ownBookings(ctx, customer._id),
    ]);
    const names = new Map(pets.map((p) => [p._id as string, p.name]));
    if (args.petId && !names.has(args.petId))
      throw new ConvexError("That pet isn't one of yours.");

    // The newest stays carry the newest updates; 30 is far more than one screen.
    const lists = await Promise.all(
      bookings.slice(0, 30).map((b) =>
        ctx.db
          .query("petUpdates")
          .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
          .order("desc")
          .take(limit + 1),
      ),
    );
    const all = lists
      .flat()
      .filter((u) => !args.petId || u.petIds.includes(args.petId))
      .sort((a, b) => b._creationTime - a._creationTime);
    const page = all.slice(0, limit);

    const items = await Promise.all(
      page.map(async (u) => ({
        _id: u._id,
        at: u._creationTime,
        date: u.date,
        message: u.message,
        tags: u.tags,
        from: firstName(u.sentByName),
        pets: u.petIds
          .map((id) => names.get(id))
          .filter((n): n is string => Boolean(n)),
        media: (
          await Promise.all(
            (u.media ?? []).map(async (m) => {
              const url = await ctx.storage.getUrl(m.storageId);
              if (!url) return null;
              return {
                kind: m.kind,
                url,
                width: m.width,
                height: m.height,
                durationS: m.durationS,
                poster: m.posterId
                  ? ((await ctx.storage.getUrl(m.posterId)) ?? undefined)
                  : undefined,
              };
            }),
          )
        ).filter((m) => m !== null),
      })),
    );
    return { items, more: all.length > limit };
  },
});

/** One pet in full: details, shots, booked vet visits and past stays. */
export const pet = query({
  args: { petId: v.string(), date: v.string() },
  handler: async (ctx, args) => {
    const { customer } = await requireParent(ctx);
    if (!isIsoDate(args.date)) throw new ConvexError("Bad date.");
    // The id comes from the address bar, so a bad one just means "not found".
    const petId = ctx.db.normalizeId("pets", args.petId);
    const p = petId ? await ctx.db.get("pets", petId) : null;
    if (!p || p.customerId !== customer._id || p.archived) return null;

    const [shots, visits, bookings] = await Promise.all([
      ctx.db
        .query("vaccinations")
        .withIndex("by_pet", (q) => q.eq("petId", p._id))
        .take(100),
      ctx.db
        .query("vaccineVisits")
        .withIndex("by_date", (q) => q.gte("date", args.date))
        .take(500),
      ownBookings(ctx, customer._id),
    ]);

    const services = new Map<string, Doc<"services"> | null>();
    const stays = [];
    for (const b of bookings) {
      if (!b.petIds.includes(p._id)) continue;
      if (!services.has(b.serviceId))
        services.set(b.serviceId, await ctx.db.get("services", b.serviceId));
      const s = services.get(b.serviceId);
      stays.push({
        _id: b._id,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        status: b.status,
        service: s?.name ?? "Stay",
        unit: s?.unit ?? ("night" as const),
      });
    }
    stays.sort((a, b) => b.checkIn.localeCompare(a.checkIn));

    // Latest record for each vaccine, so "next due" isn't repeated.
    const byVaccine = new Map<string, Doc<"vaccinations">>();
    for (const s of shots) {
      const key = s.vaccine.trim().toLowerCase();
      const have = byVaccine.get(key);
      const when = (x: Doc<"vaccinations">) => x.givenOn ?? x.dueOn ?? "";
      if (!have || when(s) > when(have)) byVaccine.set(key, s);
    }

    return {
      pet: {
        ...petCard(p),
        weightKg: p.weightKg,
        neutered: p.neutered,
        feeding: p.feeding,
        medication: p.medication,
        allergies: p.allergies,
        dewormedOn: p.dewormedOn,
        tickTreatedOn: p.tickTreatedOn,
        vetName: p.vetName,
        vetPhone: p.vetPhone,
      },
      shots: [...byVaccine.values()]
        .map((s) => ({
          _id: s._id,
          vaccine: s.vaccine,
          givenOn: s.givenOn,
          dueOn: s.dueOn,
          done: supersededBy(s, shots),
        }))
        .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999")),
      booked: visits
        .filter((x) => x.petId === p._id && x.status === "booked")
        .map((x) => ({
          _id: x._id,
          vaccine: x.vaccine,
          date: x.date,
          time: x.time,
        })),
      stays,
    };
  },
});

const subArgs = { endpoint: v.string(), p256dh: v.string(), auth: v.string() };

/** Saves this phone so it gets a ping for meals and new photos. */
export const subscribe = mutation({
  args: subArgs,
  handler: async (ctx, args) => {
    const { customer } = await requireParent(ctx);
    if (!args.endpoint.startsWith("https://") || args.endpoint.length > 2000) {
      throw new ConvexError("That doesn't look like a push address.");
    }
    const have = await ctx.db
      .query("pushSubs")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint))
      .unique();
    if (have) {
      await ctx.db.patch("pushSubs", have._id, {
        customerId: customer._id,
        p256dh: args.p256dh,
        auth: args.auth,
      });
    } else {
      await ctx.db.insert("pushSubs", { ...args, customerId: customer._id });
    }
  },
});

/** Stops pings on this phone. */
export const unsubscribe = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const { customer } = await requireParent(ctx);
    const have = await ctx.db
      .query("pushSubs")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .unique();
    if (have && have.customerId === customer._id)
      await ctx.db.delete("pushSubs", have._id);
  },
});
