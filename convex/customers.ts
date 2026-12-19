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
      bookings.map(async (b) => {
        if (!services.has(b.serviceId)) {
          services.set(b.serviceId, await ctx.db.get("services", b.serviceId));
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
    return await ctx.db.insert("customers", { ...fields, createdBy: me.id });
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
      if (b.status === "cancelled") continue;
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
