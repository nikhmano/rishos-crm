import { ConvexError, v } from "convex/values";
import {
  env,
  internalMutation,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { whatsappReady } from "./lib/whatsapp";
import type { Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { PRICE_LIST } from "./lib/prices";
import { addDays, addMonths, diffDays, isIsoDate } from "./lib/dates";

// Reminders are worked out on the fly. Each care item comes round a set time
// after the pet last had it. The last time is the latest of what the parent
// told us (booking form, pet record) and what they bought here, so buying it
// at the lounge restarts the clock from the day of purchase. reminderDone
// only remembers which reminders were dealt with.

const MISSED_DAYS = 60; // how far back a missed grooming or birthday shows
const MISSED_HEALTH_DAYS = 180; // vaccines and deworming stay up longer
const AHEAD_DAYS = 30; // how far ahead "coming up" looks

export type Kind = "vaccine" | "deworming" | "grooming" | "birthday" | "custom";
type Item =
  | "rabies"
  | "dhppi"
  | "kennel_cough"
  | "deworming"
  | "groom"
  | "nails"
  | "ears";

/** What each item is called, which tab it sits under, and when it comes round. */
const RULES: Record<
  Item,
  { kind: Kind; label: string; every: string; next: (last: string) => string }
> = {
  rabies: {
    kind: "vaccine",
    label: "Rabies vaccine",
    every: "2 years",
    next: (d) => addMonths(d, 24),
  },
  dhppi: {
    kind: "vaccine",
    label: "DHPPi vaccine",
    every: "2 years",
    next: (d) => addMonths(d, 24),
  },
  kennel_cough: {
    kind: "vaccine",
    label: "Kennel Cough vaccine",
    every: "1 year",
    next: (d) => addMonths(d, 12),
  },
  deworming: {
    kind: "deworming",
    label: "Deworming",
    every: "3 months",
    next: (d) => addMonths(d, 3),
  },
  groom: {
    kind: "grooming",
    label: "Grooming",
    every: "8 weeks",
    next: (d) => addDays(d, 56),
  },
  nails: {
    kind: "grooming",
    label: "Nail clipping",
    every: "4 weeks",
    next: (d) => addDays(d, 28),
  },
  ears: {
    kind: "grooming",
    label: "Ear cleaning",
    every: "1 month",
    next: (d) => addMonths(d, 1),
  },
};

const groupItems = (ids: string[]) =>
  PRICE_LIST.filter((g) => ids.includes(g.id)).flatMap((g) =>
    g.items.map((i) => i.id),
  );

/** What buying each price-list item counts as. A full groom covers nails and ears too. */
const BOUGHT: Record<string, Item[]> = {
  ...Object.fromEntries(
    groupItems(["dog_grooming", "cat_grooming", "bundles"]).map((id) => [
      id,
      ["groom"] as Item[],
    ]),
  ),
  signature_grooming: ["groom", "nails", "ears"],
  complete_makeover: ["groom", "nails", "ears"],
  spa_day_out: ["groom", "nails", "ears"],
  birthday_glow_up: ["groom", "nails", "ears"],
  cat_basic: ["groom", "nails"],
  cat_advanced: ["groom", "nails", "ears"],
  cat_styling: ["groom", "nails", "ears"],
  nail_clipping: ["nails"],
  ear_cleaning: ["ears"],
  triple_treat: ["nails", "ears"],
  rabies: ["rabies"],
  dhppi: ["dhppi"],
  dhppi_rabies: ["dhppi", "rabies"],
  tricat_rabies: ["rabies"],
  kennel_cough: ["kennel_cough"],
};

/** Which vaccines a shot's name covers: "DHPPi + Rabies" is two. */
function vaccineItems(name: string): Item[] {
  const n = name.toLowerCase();
  const out: Item[] = [];
  if (n.includes("rabies")) out.push("rabies");
  if (n.includes("dhpp")) out.push("dhppi");
  if (n.includes("kennel")) out.push("kennel_cough");
  return out;
}

export type Reminder = {
  key: string;
  kind: Kind;
  title: string;
  date: string; // YYYY-MM-DD
  owner: string;
  phone: string;
  pets: string[];
  // Same order as pets.
  petIds: string[];
  age?: number;
  /** Care items: what it is, when the pet last had it, and where. */
  item?: string;
  last?: string;
  from?: "lounge" | "parent";
  every?: string;
  /** Bought at the lounge on this day, which is what moved it to Done. */
  paid?: string;
  /** Added by hand, with its note and who added it. */
  custom?: boolean;
  /** What kind the team said it is, if they said. */
  type?: Exclude<Kind, "custom">;
  note?: string;
  addedBy?: string;
};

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
    await requireStaff(ctx);
    return board(ctx, today);
  },
});

/** Every reminder on the board, with where each one sits. */
export async function board(ctx: QueryCtx, today: string) {
  {
    if (!isIsoDate(today)) throw new ConvexError("Bad date.");
    const from = addDays(today, -MISSED_DAYS);
    const fromHealth = addDays(today, -MISSED_HEALTH_DAYS);
    const to = addDays(today, AHEAD_DAYS);
    const inWindow = (d: string) => d >= from && d <= to;
    const owner = makeOwners(ctx);
    const out: Reminder[] = [];

    // The last time each pet had each item. What was bought here comes first:
    // the parent's own date is used only when we have no record of ours.
    type Last = { date: string; from: "lounge" | "parent" };
    const seen = new Map<Id<"pets">, Partial<Record<Item, Last[]>>>();
    const note = (
      petId: Id<"pets">,
      item: Item,
      date: string | undefined,
      src: Last["from"],
    ) => {
      if (!date || !isIsoDate(date) || date > today) return;
      const mine = seen.get(petId) ?? {};
      seen.set(petId, mine);
      (mine[item] ??= []).push({ date, from: src });
    };

    // Bought here: add-ons on a stay's bill. Vaccines last two years, so
    // look that far back.
    const stays = await ctx.db
      .query("bookings")
      .withIndex("by_checkIn", (q) =>
        q.gte("checkIn", addDays(addMonths(fromHealth, -24), -90)),
      )
      .take(8000);
    for (const b of stays) {
      if (b.status === "cancelled") continue;
      for (const e of b.extras ?? []) {
        for (const item of BOUGHT[e.itemId] ?? [])
          for (const petId of e.petId ? [e.petId] : b.petIds)
            note(petId, item, e.date, "lounge");
      }
    }

    // Bought here: shots given by our vet. Those records are ours; every
    // other shot on file is what the parent told us.
    const visits = await ctx.db
      .query("vaccineVisits")
      .withIndex("by_date", (q) =>
        q.gte("date", addMonths(fromHealth, -24)).lte("date", today),
      )
      .take(5000);
    const ours = new Set<Id<"vaccinations">>();
    for (const vis of visits) {
      if (vis.status !== "given") continue;
      if (vis.shotId) ours.add(vis.shotId);
      if (vis.petId)
        for (const item of vaccineItems(vis.vaccine))
          note(vis.petId, item, vis.date, "lounge");
    }
    const shots = await ctx.db.query("vaccinations").take(8000);
    for (const s of shots)
      for (const item of vaccineItems(s.vaccine))
        note(s.petId, item, s.givenOn, ours.has(s._id) ? "lounge" : "parent");

    const pets = await ctx.db.query("pets").take(3000);
    const petById = new Map(pets.map((p) => [p._id, p]));
    for (const pet of pets)
      note(pet._id, "deworming", pet.dewormedOn, "parent");

    const newest = (list: Last[], src: Last["from"], before?: string) =>
      list
        .filter((x) => x.from === src && (!before || x.date < before))
        .sort((a, b) => b.date.localeCompare(a.date))[0];
    for (const [petId, mine] of seen) {
      const pet = petById.get(petId) ?? (await ctx.db.get("pets", petId));
      if (!pet || pet.archived) continue;
      for (const [item, list] of Object.entries(mine) as [Item, Last[]][]) {
        const rule = RULES[item];
        const health = rule.kind === "vaccine" || rule.kind === "deworming";
        const floor = health ? fromHealth : from;
        const bought = newest(list, "lounge");
        const last = bought ?? newest(list, "parent");
        if (!last) continue;
        const title =
          item === "groom"
            ? `${pet.name} is due for a groom`
            : rule.kind === "vaccine"
              ? `${pet.name} is due for the ${rule.label}`
              : `${pet.name} is due for ${rule.label.toLowerCase()}`;

        // Just bought here (it is on the bill): the reminder that was running
        // for it shows as Done for a month, instead of vanishing from the board.
        if (bought && diffDays(bought.date, today) <= PAID_SHOWN_DAYS) {
          const prev = [
            newest(list, "lounge", bought.date),
            newest(list, "parent", bought.date),
          ]
            .filter((x) => !!x)
            .sort((a, b) => b.date.localeCompare(a.date))[0];
          const due = prev && rule.next(prev.date);
          if (
            prev &&
            due &&
            due >= floor &&
            due <= addDays(bought.date, AHEAD_DAYS)
          ) {
            const c = await owner(pet.customerId);
            out.push({
              key: `care:${petId}:${item}:${prev.date}`,
              kind: rule.kind,
              title,
              date: due,
              owner: c?.name ?? "Unknown owner",
              phone: c?.phone ?? "",
              pets: [pet.name],
              petIds: [pet._id],
              item: rule.label,
              last: prev.date,
              from: prev.from,
              every: rule.every,
              paid: bought.date,
            });
          }
        }

        const date = rule.next(last.date);
        if (date > to || date < floor) continue;
        const c = await owner(pet.customerId);
        out.push({
          key: `care:${petId}:${item}:${last.date}`,
          kind: rule.kind,
          title,
          date,
          owner: c?.name ?? "Unknown owner",
          phone: c?.phone ?? "",
          pets: [pet.name],
          petIds: [pet._id],
          item: rule.label,
          last: last.date,
          from: last.from,
          every: rule.every,
        });
      }
    }

    // Birthdays, every year. The window can cross New Year, so try both years.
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

    // The ones the team added by hand: missed ones still in the window, and
    // every one to come, however far off, so a new one never looks lost.
    const custom = await ctx.db
      .query("customReminders")
      .withIndex("by_date", (q) => q.gte("date", from))
      .take(300);
    for (const c of custom) {
      const pet = c.petId ? await ctx.db.get("pets", c.petId) : null;
      const o = pet ? await owner(pet.customerId) : null;
      out.push({
        key: `custom:${c._id}`,
        kind: "custom",
        custom: true,
        type: c.type,
        title: c.what,
        date: c.date,
        owner: o?.name ?? "",
        phone: o?.phone ?? "",
        pets: pet ? [pet.name] : [],
        petIds: pet ? [pet._id] : [],
        note: c.note,
        addedBy: c.addedByName,
      });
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
      .flatMap((r, i) => {
        const d = done[i];
        // Deleted by hand: gone from the board.
        if (d?.stage === "deleted") return [];
        return [
          {
            ...r,
            stage: r.paid
              ? ("done" as const)
              : !d
                ? ("pending" as const)
                : d.stage === "doing"
                  ? ("sent" as const)
                  : (d.stage ?? ("done" as const)),
            by: r.paid ? undefined : d?.doneByName,
            // Moved by the CRM itself (bought here, or a WhatsApp reply)
            // rather than by someone on the team.
            auto: r.paid ? true : d ? d.doneBy === "whatsapp" : undefined,
          },
        ];
      })
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
      );
  }
}

// How long a reminder stays in Done after the item is bought here.
const PAID_SHOWN_DAYS = 30;

const KEY = /^(care|bday|custom):[A-Za-z0-9_:-]{1,120}$/;

async function checkKey(ctx: QueryCtx, key: string) {
  if (!KEY.test(key))
    throw new ConvexError("That reminder doesn't look right.");
  return requireStaff(ctx);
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

/** Move a reminder on the board: Pending, Reminder sent, Client coming, Done or Client said no. */
export const move = mutation({
  args: {
    key: v.string(),
    stage: v.union(
      v.literal("pending"),
      v.literal("sent"),
      v.literal("coming"),
      v.literal("done"),
      v.literal("no"),
    ),
  },
  handler: async (ctx, { key, stage }) => {
    const me = await checkKey(ctx, key);
    const rows = await ctx.db
      .query("reminderDone")
      .withIndex("by_key", (q) => q.eq("key", key))
      .take(10);
    // A birthday that has been wished stays wished.
    if (key.startsWith("bday:") && rows.length > 0)
      throw new ConvexError("That birthday has already been wished.");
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
    if (key.startsWith("bday:"))
      throw new ConvexError("A wished birthday stays wished.");
    const rows = await ctx.db
      .query("reminderDone")
      .withIndex("by_key", (q) => q.eq("key", key))
      .take(10);
    for (const r of rows) await ctx.db.delete("reminderDone", r._id);
  },
});

/** Pets by name, with their owner, for picking who a custom reminder is about. */
export const pets = query({
  args: { q: v.string() },
  handler: async (ctx, { q }) => {
    await requireStaff(ctx);
    const text = q.trim().slice(0, 40);
    if (text.length < 2) return [];
    const found = await ctx.db
      .query("pets")
      .withSearchIndex("search_name", (s) =>
        s.search("name", text).eq("archived", false),
      )
      .take(8);
    return Promise.all(
      found.map(async (p) => {
        const o = await ctx.db.get("customers", p.customerId);
        return {
          id: p._id,
          name: p.name,
          owner: o?.name ?? "Unknown owner",
          phone: o?.phone ?? "",
        };
      }),
    );
  },
});

/** Add a reminder by hand. */
export const addCustom = mutation({
  args: {
    what: v.string(),
    date: v.string(),
    petId: v.optional(v.id("pets")),
    type: v.optional(
      v.union(
        v.literal("vaccine"),
        v.literal("birthday"),
        v.literal("deworming"),
        v.literal("grooming"),
      ),
    ),
    note: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const me = await requireStaff(ctx);
    const what = a.what.trim();
    if (what.length < 2) throw new ConvexError("Give the reminder a title.");
    if (what.length > 80)
      throw new ConvexError("Keep the title under 80 letters.");
    if (!isIsoDate(a.date)) throw new ConvexError("Pick a deadline.");
    const note = a.note?.trim() || undefined;
    if (note && note.length > 300)
      throw new ConvexError("Keep the note under 300 letters.");
    const pet = a.petId ? await ctx.db.get("pets", a.petId) : null;
    if (a.petId && (!pet || pet.archived))
      throw new ConvexError("That pet isn't on record.");
    await ctx.db.insert("customReminders", {
      what,
      date: a.date,
      petId: a.petId,
      type: a.type,
      note,
      addedBy: me.id,
      addedByName: me.name,
    });
  },
});

/**
 * Delete a reminder. One added by hand is removed for good. One worked out
 * from a pet's records is kept off the board for this due date; the next one
 * (next year's birthday, the next dose) still comes when it is due.
 */
export const remove = mutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const me = await checkKey(ctx, key);
    const rows = await ctx.db
      .query("reminderDone")
      .withIndex("by_key", (q) => q.eq("key", key))
      .take(10);
    if (key.startsWith("custom:")) {
      const id = ctx.db.normalizeId("customReminders", key.slice(7));
      if (id && (await ctx.db.get("customReminders", id)))
        await ctx.db.delete("customReminders", id);
      for (const r of rows) await ctx.db.delete("reminderDone", r._id);
      return;
    }
    const [first, ...extra] = rows;
    for (const r of extra) await ctx.db.delete("reminderDone", r._id);
    const row = {
      stage: "deleted" as const,
      doneBy: me.id,
      doneByName: me.name,
      at: Date.now(),
    };
    if (first) await ctx.db.patch("reminderDone", first._id, row);
    else await ctx.db.insert("reminderDone", { key, ...row });
  },
});

/**
 * Send the pending reminders to their parents: a WhatsApp message and a
 * notification in the parent app. One that reaches the parent either way
 * moves to "Reminder sent"; one that can't be reached stays in Pending.
 */
export const sendAll = mutation({
  args: {
    today: v.string(),
    items: v.array(v.object({ key: v.string(), text: v.string() })),
  },
  handler: async (ctx, { today, items }) => {
    const me = await requireStaff(ctx);
    if (items.length > 100)
      throw new ConvexError("Send up to 100 reminders at a time.");
    const rows = new Map((await board(ctx, today)).map((r) => [r.key, r]));
    const whatsapp = whatsappReady(env);
    let sent = 0;
    let app = 0;
    let missed = 0;
    for (const { key, text } of items) {
      const r = rows.get(key);
      const body = text.trim().slice(0, 600);
      // Only what is still waiting, and only when it is about a pet on record.
      if (!r || r.stage !== "pending" || !body) continue;
      const petId = r.petIds[0] && ctx.db.normalizeId("pets", r.petIds[0]);
      const pet = petId ? await ctx.db.get("pets", petId) : null;
      if (!pet) {
        missed++;
        continue;
      }
      const subs = await ctx.db
        .query("pushSubs")
        .withIndex("by_customer", (q) => q.eq("customerId", pet.customerId))
        .take(10);
      const phone = whatsapp && r.phone ? r.phone : undefined;
      if (subs.length === 0 && !phone) {
        missed++;
        continue;
      }
      await ctx.scheduler.runAfter(0, internal.push.reminderOut, {
        key,
        name: r.owner.trim().split(/\s+/)[0] ?? "",
        text: body,
        phone,
        subs: subs.map((x) => ({
          _id: x._id,
          endpoint: x.endpoint,
          p256dh: x.p256dh,
          auth: x.auth,
        })),
      });
      const done = await ctx.db
        .query("reminderDone")
        .withIndex("by_key", (q) => q.eq("key", key))
        .first();
      const row = {
        stage: "sent" as const,
        doneBy: me.id,
        doneByName: me.name,
        at: Date.now(),
        // So a yes or no from this number on WhatsApp can find it.
        phone,
      };
      if (done) await ctx.db.patch("reminderDone", done._id, row);
      else await ctx.db.insert("reminderDone", { key, ...row });
      sent++;
      if (subs.length > 0) app++;
    }
    return { sent, app, missed, whatsapp };
  },
});

/**
 * A parent answered a reminder on WhatsApp. Yes moves it to Client coming,
 * no to Client said no. Only when exactly one reminder is waiting on that
 * number: with two or more we can't tell which one they mean, so the team
 * moves those by hand.
 */
export const replied = internalMutation({
  args: { phone: v.string(), yes: v.boolean() },
  handler: async (ctx, { phone, yes }) => {
    const waiting = await ctx.db
      .query("reminderDone")
      .withIndex("by_phone", (q) => q.eq("phone", phone).eq("stage", "sent"))
      .take(5);
    if (waiting.length !== 1) return waiting.length;
    await ctx.db.patch("reminderDone", waiting[0]._id, {
      stage: yes ? "coming" : "no",
      doneBy: "whatsapp",
      doneByName: "WhatsApp reply",
      at: Date.now(),
    });
    return 1;
  },
});
