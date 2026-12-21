import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin, requireStaff } from "./lib/auth";
import { addDays, isIsoDate } from "./lib/dates";
import { formatInr } from "./lib/money";

// Reminders are worked out on the fly from vaccines, birthdays, money owed
// and enquiries going cold. reminderDone only remembers which were dealt with.

const MISSED_DAYS = 60; // how far back a missed reminder still shows
const AHEAD_DAYS = 30; // how far ahead "coming up" looks
const LEAD_COLD_DAYS = 2; // a new enquiry with no visit after this long

export type Kind = "vaccine" | "birthday" | "payment" | "enquiry";

export type Reminder = {
  key: string;
  kind: Kind;
  title: string;
  date: string; // YYYY-MM-DD
  owner: string;
  phone: string;
  pets: string[];
  // Same order as pets; leads have none.
  petIds: string[];
  // Only what the WhatsApp message needs.
  vaccine?: string;
  age?: number;
  amountPaise?: number;
  /** For money: collect before the stay, or still owed after it. */
  when?: "before" | "after";
};

/** IST calendar day of a timestamp. Pure, so it's fine inside a query. */
function istDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    ms,
  );
}

const both = (names: string[]) =>
  names.length <= 2
    ? names.join(" and ")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const possessive = (name: string) =>
  name.endsWith("s") ? `${name}'` : `${name}'s`;

/** Owners looked up once each. */
function makeOwners(ctx: QueryCtx) {
  const load = (id: Id<"customers">) => ctx.db.get("customers", id);
  const cache = new Map<string, ReturnType<typeof load>>();
  return (id: Id<"customers">) => {
    if (!cache.has(id)) cache.set(id, load(id));
    return cache.get(id)!;
  };
}

/** Birthday in a given year. 29 Feb falls on 28 Feb in other years. */
function birthdayIn(birthDate: string, year: number): string {
  const md = birthDate.slice(5);
  const iso = `${year}-${md}`;
  return isIsoDate(iso) ? iso : `${year}-02-28`;
}

export const list = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    const from = addDays(today, -MISSED_DAYS);
    const to = addDays(today, AHEAD_DAYS);
    const inWindow = (d: string) => d >= from && d <= to;
    const owner = makeOwners(ctx);
    const out: Reminder[] = [];

    // Vaccines due in the window.
    const shots = await ctx.db
      .query("vaccinations")
      .withIndex("by_dueOn", (q) => q.gte("dueOn", from).lte("dueOn", to))
      .take(1000);
    for (const s of shots) {
      if (!s.dueOn) continue;
      const pet = await ctx.db.get("pets", s.petId);
      if (!pet || pet.archived) continue;
      const c = await owner(pet.customerId);
      out.push({
        key: `vax:${s._id}:${s.dueOn}`,
        kind: "vaccine",
        title: `${pet.name} is due for the ${s.vaccine} vaccine`,
        date: s.dueOn,
        owner: c?.name ?? "Unknown owner",
        phone: c?.phone ?? "",
        pets: [pet.name],
        petIds: [pet._id],
        vaccine: s.vaccine,
      });
    }

    // Birthdays. The window can cross New Year, so try both years.
    const pets = await ctx.db.query("pets").take(3000);
    const years = new Set([Number(from.slice(0, 4)), Number(to.slice(0, 4))]);
    for (const pet of pets) {
      if (pet.archived || !pet.birthDate || !isIsoDate(pet.birthDate)) continue;
      const born = Number(pet.birthDate.slice(0, 4));
      for (const year of years) {
        const date = birthdayIn(pet.birthDate, year);
        if (!inWindow(date) || year <= born) continue;
        const c = await owner(pet.customerId);
        const age = year - born;
        out.push({
          key: `bday:${pet._id}:${year}`,
          kind: "birthday",
          title: `${pet.name} turns ${age}`,
          date,
          owner: c?.name ?? "Unknown owner",
          phone: c?.phone ?? "",
          pets: [pet.name],
          petIds: [pet._id],
          age,
        });
      }
    }

    if (me.access === "admin") {
      // Money: collect from 2 days before check-in, or still owed after the
      // stay. Same paid and total sums as payments.balances.
      const stays = await ctx.db
        .query("bookings")
        .withIndex("by_checkIn", (q) =>
          q
            .gte("checkIn", addDays(from, -90))
            .lte("checkIn", addDays(today, 2)),
        )
        .take(1500);
      for (const b of stays) {
        if (b.status === "cancelled" || b.unpaid || b.totalPaise === undefined)
          continue;
        const after = b.status === "checked_out";
        const date = after ? b.checkOut : b.checkIn;
        if (!inWindow(date)) continue;
        const paid = await ctx.db
          .query("payments")
          .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
          .take(200);
        const due = b.totalPaise - paid.reduce((s, p) => s + p.amountPaise, 0);
        if (due <= 0) continue;
        const c = await owner(b.customerId);
        const petDocs = await Promise.all(
          b.petIds.map((id) => ctx.db.get("pets", id)),
        );
        const found = petDocs.filter((p) => p !== null);
        const names = found.map((p) => p.name);
        const stay = names.length
          ? `${possessive(both(names))} stay`
          : "the stay";
        const who = c?.name ?? "Unknown owner";
        out.push({
          key: `due:${b._id}`,
          kind: "payment",
          title: after
            ? `${who} still owes ${formatInr(due)} for ${stay}`
            : `Collect ${formatInr(due)} for ${stay}`,
          date,
          owner: who,
          phone: c?.phone ?? "",
          pets: names,
          petIds: found.map((p) => p._id),
          amountPaise: due,
          when: after ? "after" : "before",
        });
      }
    }

    {
      // Enquiries still "new" after a couple of days, with no visit booked.
      const leads = await ctx.db
        .query("enquiries")
        .withIndex("by_stage", (q) => q.eq("stage", "new"))
        .take(500);
      for (const e of leads) {
        if (e.visitDate) continue;
        const date = addDays(istDay(e.stageAt), LEAD_COLD_DAYS);
        if (date > today || !inWindow(date)) continue;
        out.push({
          key: `lead:${e._id}`,
          kind: "enquiry",
          title: e.petName
            ? `Follow up with ${e.name} about ${e.petName}`
            : `Follow up with ${e.name}`,
          date,
          owner: e.name,
          phone: e.phone,
          pets: e.petName ? [e.petName] : [],
          petIds: [],
        });
      }
    }

    const done = await Promise.all(
      out.map((r) =>
        ctx.db
          .query("reminderDone")
          .withIndex("by_key", (q) => q.eq("key", r.key))
          .first(),
      ),
    );
    // Every reminder comes back with where it sits on the board.
    return out
      .map((r, i) => {
        const d = done[i];
        return {
          ...r,
          stage: !d ? ("pending" as const) : (d.stage ?? ("done" as const)),
          by: d?.doneByName,
        };
      })
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
      );
  },
});

const KEY = /^(vax|bday|due|lead):[A-Za-z0-9_:-]{1,120}$/;

async function checkKey(ctx: QueryCtx, key: string) {
  if (!KEY.test(key))
    throw new ConvexError("That reminder doesn't look right.");
  // Money is admin business. Everything else, the whole team can tick off.
  return key.startsWith("due:") ? requireAdmin(ctx) : requireStaff(ctx);
}

/** Mark a reminder as dealt with. Safe to call twice. */
export const done = mutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const me = await checkKey(ctx, key);
    const existing = await ctx.db
      .query("reminderDone")
      .withIndex("by_key", (q) => q.eq("key", key))
      .first();
    if (existing) return;
    await ctx.db.insert("reminderDone", {
      key,
      doneBy: me.id,
      doneByName: me.name,
    });
  },
});

/** Move a reminder on the board: Pending, Doing or Done. */
export const move = mutation({
  args: {
    key: v.string(),
    stage: v.union(v.literal("pending"), v.literal("doing"), v.literal("done")),
  },
  handler: async (ctx, { key, stage }) => {
    const me = await checkKey(ctx, key);
    const rows = await ctx.db
      .query("reminderDone")
      .withIndex("by_key", (q) => q.eq("key", key))
      .take(10);
    if (stage === "pending") {
      for (const r of rows) await ctx.db.delete("reminderDone", r._id);
      return;
    }
    const [first, ...extra] = rows;
    for (const r of extra) await ctx.db.delete("reminderDone", r._id);
    const row = { stage, doneBy: me.id, doneByName: me.name, at: Date.now() };
    if (first) await ctx.db.patch("reminderDone", first._id, row);
    else await ctx.db.insert("reminderDone", { key, ...row });
  },
});

/** Bring a reminder back. */
export const undo = mutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    await checkKey(ctx, key);
    const rows = await ctx.db
      .query("reminderDone")
      .withIndex("by_key", (q) => q.eq("key", key))
      .take(10);
    for (const r of rows) await ctx.db.delete("reminderDone", r._id);
  },
});
