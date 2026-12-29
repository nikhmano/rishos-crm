import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireStaff, requireAdmin } from "./lib/auth";
import { normalizePhone, requireName, requirePhone, tidy } from "./lib/clean";
import { withoutMoney } from "./lib/money";
import { cleanTags } from "./lib/tags";
import { addDays } from "./lib/dates";
import { petCode } from "./lib/petId";

async function petsOf(ctx: QueryCtx, customerId: Id<"customers">) {
  return await ctx.db
    .query("pets")
    .withIndex("by_customer", (q) =>
      q.eq("customerId", customerId).eq("archived", false),
    )
    .take(30);
}

/** Typing slips: letters swapped, missed or extra cost one each. */
function slips(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) =>
      i === 0 ? j : j === 0 ? i : 0,
    ),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** How close a typed word is to a name: its nearest word, or its start. */
function closeness(typed: string, name: string) {
  let best = Infinity;
  for (const w of name.toLowerCase().split(/\s+/).filter(Boolean)) {
    best = Math.min(
      best,
      slips(typed, w),
      slips(typed, w.slice(0, typed.length)),
    );
  }
  return best;
}

/**
 * When a search finds nobody, the owner whose name (or pet's name) is
 * nearest to what was typed, allowing for a slip or two.
 */
export const guess = query({
  args: { q: v.string() },
  handler: async (ctx, { q }) => {
    await requireStaff(ctx);
    const typed = q.trim().toLowerCase();
    // Too short to guess from, or a phone number.
    if (typed.length < 3 || /\d/.test(typed)) return null;
    const allowed = typed.length <= 4 ? 1 : 2;
    let best: { id: Id<"customers">; slips: number; said: string } | null =
      null;
    const consider = (id: Id<"customers">, name: string) => {
      const n = closeness(typed, name);
      if (n <= allowed && (!best || n < best.slips))
        best = { id, slips: n, said: name };
    };
    for (const c of await ctx.db.query("customers").take(3000))
      consider(c._id, c.name);
    for (const p of await ctx.db.query("pets").take(5000)) {
      if (!p.archived) consider(p.customerId, p.name);
    }
    const found = best as { id: Id<"customers">; said: string } | null;
    if (!found) return null;
    const c = await ctx.db.get("customers", found.id);
    if (!c) return null;
    return {
      said: found.said,
      owner: { ...c, pets: await petsOf(ctx, c._id) },
    };
  },
});

/** Owners matching a name, a pet's name or part of a phone number. Empty = newest. */
export const search = query({
  args: { q: v.string() },
  handler: async (ctx, { q }) => {
    await requireStaff(ctx);
    const text = q.trim();
    let found: Doc<"customers">[];
    if (!text) {
      found = await ctx.db.query("customers").order("desc").take(50);
    } else {
      const digits = normalizePhone(text);
      const byPhone =
        digits.length >= 3 && /^[\d\s+()-]+$/.test(text)
          ? await ctx.db
              .query("customers")
              .withIndex("by_phone", (i) =>
                i.gte("phone", digits).lt("phone", `${digits}￿`),
              )
              .take(20)
          : [];
      const byName = await ctx.db
        .query("customers")
        .withSearchIndex("search_name", (s) => s.search("name", text))
        .take(20);
      const pets = await ctx.db
        .query("pets")
        .withSearchIndex("search_name", (s) =>
          s.search("name", text).eq("archived", false),
        )
        .take(20);
      const petOwners = await Promise.all(
        pets.map((p) => ctx.db.get("customers", p.customerId)),
      );
      const seen = new Set<string>();
      found = [];
      for (const c of [...byPhone, ...byName, ...petOwners]) {
        if (c && !seen.has(c._id)) {
          seen.add(c._id);
          found.push(c);
        }
      }
    }
    return await Promise.all(
      found.map(async (c) => ({ ...c, pets: await petsOf(ctx, c._id) })),
    );
  },
});

/** A lead as Add booking needs it, with the customer their number belongs to. */
async function asBookable(ctx: QueryCtx, e: Doc<"enquiries">) {
  const c = await ctx.db
    .query("customers")
    .withIndex("by_phone", (i) => i.eq("phone", e.phone))
    .first();
  return {
    _id: e._id,
    name: e.name,
    phone: e.phone,
    petName: e.petName,
    species: e.species,
    breed: e.breed,
    serviceId: e.serviceId,
    from: e.from,
    to: e.to,
    visitDate: e.visitStatus === "pending" ? undefined : e.visitDate,
    owner: c ? { ...c, pets: await petsOf(ctx, c._id) } : null,
  };
}

/**
 * People who asked or came to visit, by name, pet's name or phone, so a
 * booking can start from what they already told us. One row per number.
 */
export const leads = query({
  args: { q: v.string() },
  handler: async (ctx, { q }) => {
    await requireStaff(ctx);
    const text = q.trim();
    if (!text) return [];
    const digits = normalizePhone(text);
    let found =
      digits.length >= 3 && /^[\d\s+()-]+$/.test(text)
        ? await ctx.db
            .query("enquiries")
            .withIndex("by_phone", (i) =>
              i.gte("phone", digits).lt("phone", `${digits}\uffff`),
            )
            .take(20)
        : (
            await Promise.all([
              ctx.db
                .query("enquiries")
                .withSearchIndex("search_petName", (s) =>
                  s.search("petName", text),
                )
                .take(20),
              ctx.db
                .query("enquiries")
                .withSearchIndex("search_name", (s) => s.search("name", text))
                .take(20),
            ])
          ).flat();
    // Nobody? Allow a slip or two in the spelling.
    if (found.length === 0 && text.length >= 3 && !/\d/.test(text)) {
      const typed = text.toLowerCase();
      const allowed = typed.length <= 4 ? 1 : 2;
      found = (await ctx.db.query("enquiries").order("desc").take(1000)).filter(
        (e) =>
          closeness(typed, e.name) <= allowed ||
          (e.petName && closeness(typed, e.petName) <= allowed),
      );
    }
    const newest = new Map<string, Doc<"enquiries">>();
    for (const e of found) {
      const was = newest.get(e.phone);
      if (!was || e._creationTime > was._creationTime) newest.set(e.phone, e);
    }
    return await Promise.all(
      [...newest.values()].slice(0, 6).map((e) => asBookable(ctx, e)),
    );
  },
});

/** One lead, for the Book a stay button on their visit. */
export const lead = query({
  args: { id: v.id("enquiries") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    const e = await ctx.db.get("enquiries", id);
    return e ? await asBookable(ctx, e) : null;
  },
});

/** Live check while typing a phone number, so nobody saves the same owner twice. */
export const byPhone = query({
  args: { phone: v.string() },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    const phone = normalizePhone(args.phone);
    if (phone.length < 7) return null;
    return await ctx.db
      .query("customers")
      .withIndex("by_phone", (i) => i.eq("phone", phone))
      .first();
  },
});

export const get = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const me = await requireStaff(ctx);
    const customer = await ctx.db.get("customers", customerId);
    if (!customer) return null;
    const pets = await petsOf(ctx, customerId);
    const bookings = await ctx.db
      .query("bookings")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .order("desc")
      .take(50);
    const services = new Map<string, Doc<"services"> | null>();
    const rows = await Promise.all(
      bookings
        .filter((b) => !b.unpaid)
        .map(async (b) => {
          if (!services.has(b.serviceId)) {
            services.set(
              b.serviceId,
              await ctx.db.get("services", b.serviceId),
            );
          }
          return withoutMoney(me, {
            ...b,
            serviceName: services.get(b.serviceId)?.name ?? "Stay",
            petNames: b.petIds.map(
              (id) => pets.find((p) => p._id === id)?.name ?? "Old pet",
            ),
          });
        }),
    );
    rows.sort((a, b) => (a.checkIn < b.checkIn ? 1 : -1));
    return { customer, pets, bookings: rows };
  },
});

const customerFields = {
  name: v.string(),
  phone: v.string(),
  altPhone: v.optional(v.string()),
  email: v.optional(v.string()),
  address: v.optional(v.string()),
  notes: v.optional(v.string()),
};

function prepare(args: {
  name: string;
  phone: string;
  altPhone?: string;
  email?: string;
  address?: string;
  notes?: string;
}) {
  const fields = tidy(args);
  const email = fields.email?.toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ConvexError("That email doesn't look right.");
  }
  return {
    ...fields,
    name: requireName(args.name, "The owner"),
    phone: requirePhone(args.phone),
    altPhone: fields.altPhone ? requirePhone(fields.altPhone) : undefined,
    email,
  };
}

export const create = mutation({
  args: customerFields,
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    const fields = prepare(args);
    const existing = await ctx.db
      .query("customers")
      .withIndex("by_phone", (i) => i.eq("phone", fields.phone))
      .first();
    if (existing) {
      throw new ConvexError(
        `That number is already saved for ${existing.name}.`,
      );
    }
    return await ctx.db.insert("customers", {
      ...fields,
      createdBy: me.id,
    });
  },
});

export const update = mutation({
  args: { customerId: v.id("customers"), ...customerFields },
  handler: async (ctx, { customerId, ...args }) => {
    await requireAdmin(ctx);
    const customer = await ctx.db.get("customers", customerId);
    if (!customer) throw new ConvexError("Owner not found.");
    const fields = prepare(args);
    const clash = await ctx.db
      .query("customers")
      .withIndex("by_phone", (i) => i.eq("phone", fields.phone))
      .first();
    if (clash && clash._id !== customerId) {
      throw new ConvexError(`That number is already saved for ${clash.name}.`);
    }
    await ctx.db.patch("customers", customerId, fields);
  },
});

/** Put labels like "regular" on an owner. Offers can be tied to a tag. */
export const setTags = mutation({
  args: { customerId: v.id("customers"), tags: v.array(v.string()) },
  handler: async (ctx, { customerId, tags }) => {
    await requireAdmin(ctx);
    const customer = await ctx.db.get("customers", customerId);
    if (!customer) throw new ConvexError("Owner not found.");
    await ctx.db.patch("customers", customerId, { tags: cleanTags(tags) });
  },
});

/** Every tag already on an owner, most used first, for suggestions. */
export const allTags = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const count = new Map<string, number>();
    for (const c of await ctx.db.query("customers").take(4000)) {
      for (const t of c.tags ?? []) count.set(t, (count.get(t) ?? 0) + 1);
    }
    return [...count.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([t]) => t);
  },
});

/**
 * Every pet with its owner, one row each, for the Customers table. Stays and
 * shots come along so the table can show the last visit and what's due.
 */
export const pets = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const pets = (await ctx.db.query("pets").order("desc").take(1000)).filter(
      (p) => !p.archived,
    );
    const owners = new Map<string, Doc<"customers"> | null>();
    for (const p of pets) {
      if (!owners.has(p.customerId)) {
        owners.set(p.customerId, await ctx.db.get("customers", p.customerId));
      }
    }

    const stays = new Map<
      string,
      {
        count: number;
        last?: string;
        next?: string;
        here?: boolean;
        lastB?: Doc<"bookings">;
      }
    >();
    // Every day a pet spent with us: each night of a stay, each day care day,
    // and any single visit (grooming, a vaccine shot) as one day.
    const days = new Map<string, Set<string>>();
    const addDay = (petId: string, day: string) => {
      const set = days.get(petId) ?? new Set<string>();
      set.add(day);
      days.set(petId, set);
    };
    const bookings = await ctx.db
      .query("bookings")
      .withIndex("by_checkIn")
      .order("desc")
      .take(2000);
    for (const b of bookings) {
      if (b.status === "cancelled" || b.unpaid) continue;
      for (const id of b.petIds) {
        const s = stays.get(id) ?? { count: 0 };
        s.count += 1;
        if (b.status === "checked_in") s.here = true;
        if (b.status === "booked") {
          if (!s.next || b.checkIn < s.next) s.next = b.checkIn;
        } else if (!s.last || b.checkIn > s.last) {
          s.last = b.checkIn;
          s.lastB = b;
        }
        stays.set(id, s);
        if (b.status === "booked") continue; // not here yet
        if (b.checkOut > b.checkIn) {
          for (let d = b.checkIn; d < b.checkOut; d = addDays(d, 1))
            addDay(id, d);
        } else addDay(id, b.checkIn);
      }
      if (b.status === "booked") continue;
      for (const x of b.extras ?? []) {
        if (x.amountPaise < 0) continue; // offer lines
        for (const id of x.petId ? [x.petId] : b.petIds) addDay(id, x.date);
      }
    }
    const visits = await ctx.db.query("vaccineVisits").take(4000);
    for (const v of visits)
      if (v.petId && v.status === "given") addDay(v.petId, v.date);

    const shots = new Map<string, { vaccine: string; dueOn?: string }[]>();
    const vaccinations = await ctx.db.query("vaccinations").take(4000);
    for (const v of vaccinations) {
      const list = shots.get(v.petId) ?? [];
      list.push({ vaccine: v.vaccine, dueOn: v.dueOn });
      shots.set(v.petId, list);
    }

    // Names for the last stay's service and kennel, as Went home showed them.
    const serviceName = new Map(
      (await ctx.db.query("services").take(100)).map((x) => [x._id, x.name]),
    );
    const roomName = new Map(
      (await ctx.db.query("rooms").take(200)).map((x) => [
        x._id,
        x.name.replace(/^Kennel\s+/, "K").replace(/^Cat\s+/, "C"),
      ]),
    );

    const rows = [];
    for (const p of pets) {
      const owner = owners.get(p.customerId);
      if (!owner) continue;
      const s = stays.get(p._id);
      rows.push({
        _id: p._id,
        name: p.name,
        species: p.species,
        breed: p.breed,
        addedAt: owner.addedAt ?? p._creationTime,
        customerId: owner._id,
        owner: owner.name,
        phone: owner.phone,
        tags: owner.tags ?? [],
        code: p.num ? petCode(p.num) : "",
        num: p.num ?? 0,
        stays: s?.count ?? 0,
        // Green: here now. Blue: booked to come. Grey: stayed before.
        status: s?.here
          ? ("here" as const)
          : s?.next
            ? ("coming" as const)
            : s?.last
              ? ("past" as const)
              : ("new" as const),
        days: days.get(p._id)?.size ?? 0,
        lastStay: s?.last,
        lastOut: s?.lastB?.checkOut,
        lastService: s?.lastB ? serviceName.get(s.lastB.serviceId) : undefined,
        lastKennel: (() => {
          const r = s?.lastB?.rooms?.find((x) => x.petId === p._id);
          return r ? roomName.get(r.roomId) : undefined;
        })(),
        nextStay: s?.next,
        vaccines: shots.get(p._id) ?? [],
      });
    }
    return rows;
  },
});

/**
 * A loyalty discount for Add booking: 10% for someone new, rising with each
 * finished stay to 20% for regulars (10 or more).
 */
export const loyalty = query({
  args: { customerId: v.optional(v.id("customers")) },
  handler: async (ctx, { customerId }) => {
    await requireStaff(ctx);
    if (!customerId) return { visits: 0, percent: 10 };
    const past = await ctx.db
      .query("bookings")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .take(500);
    const visits = past.filter((b) => b.status === "checked_out").length;
    const percent =
      visits >= 10
        ? 20
        : visits >= 7
          ? 18
          : visits >= 4
            ? 15
            : visits >= 2
              ? 12
              : 10;
    return { visits, percent };
  },
});

/**
 * Every dated thing per pet, for the Customers search: each stay (service
 * and dates), each add-on (a groom, a swim) and each vaccine given. Lets
 * "boarding on 13 Sep" or "rabies in March" find the right pets.
 */
export const history = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const serviceName = new Map(
      (await ctx.db.query("services").take(100)).map((x) => [x._id, x.name]),
    );
    const out: Record<
      string,
      {
        stays: { service: string; from: string; to: string }[];
        extras: { name: string; date: string }[];
        shots: { vaccine: string; on: string }[];
      }
    > = {};
    const of = (id: string) =>
      (out[id] ??= { stays: [], extras: [], shots: [] });
    const bookings = await ctx.db
      .query("bookings")
      .withIndex("by_checkIn")
      .order("desc")
      .take(4000);
    for (const b of bookings) {
      if (b.status === "cancelled" || b.unpaid) continue;
      const service = serviceName.get(b.serviceId) ?? "";
      for (const id of b.petIds)
        of(id).stays.push({ service, from: b.checkIn, to: b.checkOut });
      for (const x of b.extras ?? []) {
        if (x.amountPaise < 0) continue; // offer lines
        for (const id of x.petId ? [x.petId] : b.petIds)
          of(id).extras.push({ name: x.name, date: x.date });
      }
    }
    for (const v of await ctx.db.query("vaccinations").take(4000))
      if (v.givenOn)
        of(v.petId).shots.push({ vaccine: v.vaccine, on: v.givenOn });
    for (const v of await ctx.db.query("vaccineVisits").take(4000))
      // A given visit usually saved a vaccination already; count it once.
      if (v.petId && v.status === "given" && !v.shotId)
        of(v.petId).shots.push({ vaccine: v.vaccine, on: v.date });
    return out;
  },
});
