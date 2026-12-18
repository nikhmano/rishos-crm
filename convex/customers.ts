import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { normalizePhone, requireName, requirePhone, tidy } from "./lib/clean";
import { withoutMoney } from "./lib/money";

async function petsOf(ctx: QueryCtx, customerId: Id<"customers">) {
  return await ctx.db
    .query("pets")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId).eq("archived", false))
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
              .withIndex("by_phone", (i) => i.gte("phone", digits).lt("phone", `${digits}￿`))
              .take(20)
          : [];
      const byName = await ctx.db
        .query("customers")
        .withSearchIndex("search_name", (s) => s.search("name", text))
        .take(20);
      const pets = await ctx.db
        .query("pets")
        .withSearchIndex("search_name", (s) => s.search("name", text).eq("archived", false))
        .take(20);
      const petOwners = await Promise.all(pets.map((p) => ctx.db.get("customers", p.customerId)));
      const seen = new Set<string>();
      found = [];
      for (const c of [...byPhone, ...byName, ...petOwners]) {
        if (c && !seen.has(c._id)) {
          seen.add(c._id);
          found.push(c);
        }
      }
    }
    return await Promise.all(found.map(async (c) => ({ ...c, pets: await petsOf(ctx, c._id) })));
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
      throw new ConvexError(`That number is already saved for ${existing.name}.`);
    }
    return await ctx.db.insert("customers", { ...fields, createdBy: me.id });
  },
});

export const update = mutation({
  args: { customerId: v.id("customers"), ...customerFields },
  handler: async (ctx, { customerId, ...args }) => {
    await requireStaff(ctx);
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
