import { settledOnStay } from "./lib/stayMoney";
import { ConvexError, v } from "convex/values";
import { giveCustomerNum } from "./lib/customerNum";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { placeAdvances } from "./lib/advances";
import { requireStaff, type Staff } from "./lib/auth";
import { addDays, diffDays, isIsoDate, stayDates, todayIst } from "./lib/dates";
import { withoutMoney } from "./lib/money";
import { readSettings } from "./settings";
import {
  boardSizeFromKg,
  extrasQuote,
  stayQuote,
  type BoardSize,
} from "./lib/prices";

// Longest stay we accept. Also how far back we look for stays that overlap a date.
export const LONGEST_STAY = 120;

type Ctx = QueryCtx | MutationCtx;

/** Still here after the day they were due out. */
export const isOverdue = (
  b: Pick<Doc<"bookings">, "status" | "checkOut">,
  today = todayIst(),
) => b.status === "checked_in" && b.checkOut < today;

/**
 * When the pet really leaves, as far as anyone knows: the booked day, or for
 * one that's overdue, not before tonight is over. Used for kennels and the
 * day's sheet; the bill still goes by the booked dates.
 */
export function leavesOn(
  b: Pick<Doc<"bookings">, "status" | "checkOut">,
  unit: "night" | "day",
  today = todayIst(),
) {
  if (!isOverdue(b, today)) return b.checkOut;
  return unit === "night" ? addDays(today, 1) : today;
}

/**
 * Bookings that aren't cancelled and touch any day from `from` to `to`.
 * Unpaid ones are left out unless asked for: they still hold their kennel.
 * A pet that's overdue counts as here up to today.
 */
export async function touching(
  ctx: Ctx,
  from: string,
  to: string,
  opts: { unpaid?: boolean } = {},
) {
  const rows = await ctx.db
    .query("bookings")
    .withIndex("by_checkIn", (q) =>
      q.gte("checkIn", addDays(from, -LONGEST_STAY)).lte("checkIn", to),
    )
    .take(3000);
  const today = todayIst();
  return rows.filter(
    (b) =>
      b.status !== "cancelled" &&
      (isOverdue(b, today) ? today : b.checkOut) >= from &&
      (opts.unpaid || !b.unpaid),
  );
}

/** Joins a booking with its owner, pets and service. Hides money from non-admins. */
export function makeEnricher(ctx: Ctx, me: Staff) {
  const customers = new Map<string, Promise<Doc<"customers"> | null>>();
  const services = new Map<string, Promise<Doc<"services"> | null>>();
  const pets = new Map<string, Promise<Doc<"pets"> | null>>();
  const once = <T extends string, D>(
    cache: Map<string, Promise<D>>,
    id: T,
    load: (id: T) => Promise<D>,
  ) => {
    if (!cache.has(id)) cache.set(id, load(id));
    return cache.get(id)!;
  };
  return async (b: Doc<"bookings">) => {
    const [customer, service, petDocs] = await Promise.all([
      once(customers, b.customerId, (id) => ctx.db.get("customers", id)),
      once(services, b.serviceId, (id) => ctx.db.get("services", id)),
      Promise.all(
        b.petIds.map((id) => once(pets, id, (pid) => ctx.db.get("pets", pid))),
      ),
    ]);
    return withoutMoney(me, {
      ...b,
      customer: customer
        ? { _id: customer._id, name: customer.name, phone: customer.phone }
        : { _id: b.customerId, name: "Unknown owner", phone: "" },
      service: {
        name: service?.name ?? "Stay",
        unit: service?.unit ?? "night",
      },
      pets: petDocs.filter((p): p is Doc<"pets"> => p !== null),
    });
  };
}

export type BookingView = Awaited<ReturnType<ReturnType<typeof makeEnricher>>>;

/** Every booking that touches the range, earliest first. */
export const list = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    const me = await requireStaff(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || to < from)
      throw new ConvexError("Bad dates.");
    if (diffDays(from, to) > 92)
      throw new ConvexError("Pick three months or less.");
    const enrich = makeEnricher(ctx, me);
    const rows = await Promise.all((await touching(ctx, from, to)).map(enrich));
    return rows.sort(
      (a, b) =>
        a.checkIn.localeCompare(b.checkIn) || a._creationTime - b._creationTime,
    );
  },
});

/** Pets on site per day, for the strip on Bookings and the "nearly full" warning. */
export const occupancy = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireStaff(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || to < from)
      throw new ConvexError("Bad dates.");
    if (diffDays(from, to) > 92)
      throw new ConvexError("Pick three months or less.");
    const counts = new Map<string, number>();
    for (let d = from; d <= to; d = addDays(d, 1)) counts.set(d, 0);
    const units = new Map<string, "night" | "day">();
    for (const b of await touching(ctx, from, to)) {
      if (!units.has(b.serviceId)) {
        units.set(
          b.serviceId,
          (await ctx.db.get("services", b.serviceId))?.unit ?? "night",
        );
      }
      for (const d of stayDates(
        b.checkIn,
        leavesOn(b, units.get(b.serviceId)!),
        units.get(b.serviceId)!,
      )) {
        if (counts.has(d)) counts.set(d, counts.get(d)! + b.petIds.length);
      }
    }
    const { capacity } = await readSettings(ctx);
    return {
      capacity: capacity ?? null,
      days: [...counts].map(([date, pets]) => ({ date, pets })),
    };
  },
});

export const get = query({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const me = await requireStaff(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (!b) return null;
    const logs = await ctx.db
      .query("careLogs")
      .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
      .order("desc")
      .take(300);
    return { ...(await makeEnricher(ctx, me)(b)), logs };
  },
});

const createArgs = {
  customerId: v.id("customers"),
  serviceId: v.id("services"),
  petIds: v.array(v.id("pets")),
  checkIn: v.string(),
  checkOut: v.string(),
  notes: v.optional(v.string()),
  // Admins can agree a different rate per pet per night/day.
  unitPricePaise: v.optional(v.number()),
};

export const create = mutation({
  args: createArgs,
  handler: async (ctx, args) => {
    const id = await insertBooking(ctx, await requireStaff(ctx), args);
    await placeAdvances(ctx, args.customerId);
    return id;
  },
});

/** Checks a booking and saves it. Shared with the New booking screen's one-step save. */
export async function insertBooking(
  ctx: MutationCtx,
  me: Staff,
  args: {
    customerId: Id<"customers">;
    serviceId: Id<"services">;
    petIds: Id<"pets">[];
    checkIn: string;
    checkOut: string;
    notes?: string;
    unitPricePaise?: number;
    // Money off, agreed by an admin. Saved as a minus line with the extras.
    discountPaise?: number;
    // Boarding size per pet, when the screen asked for it.
    sizes?: Partial<Record<Id<"pets">, BoardSize>>;
    // Add-ons from the price list. petId left out means the whole booking.
    extras?: {
      itemId: string;
      qty: number;
      petId?: Id<"pets">;
      date: string;
    }[];
    // Nights of boarding on this visit, for the Check-out Fresh offer.
    boardingNights?: number;
  },
) {
  const service = await ctx.db.get("services", args.serviceId);
  if (!service || !service.active) throw new ConvexError("Pick a service.");
  if (!isIsoDate(args.checkIn) || !isIsoDate(args.checkOut)) {
    throw new ConvexError("Pick the dates.");
  }
  const span = diffDays(args.checkIn, args.checkOut);
  if (service.unit === "night" && span < 1) {
    throw new ConvexError("Check-out has to be at least a day after check-in.");
  }
  if (service.unit === "day" && span < 0) {
    throw new ConvexError("The last day can't be before the first day.");
  }
  if (span > LONGEST_STAY)
    throw new ConvexError(`Stays can be ${LONGEST_STAY} days at most.`);

  const petIds = [...new Set(args.petIds)];
  if (petIds.length === 0) throw new ConvexError("Pick at least one pet.");
  const pets = await Promise.all(petIds.map((id) => ctx.db.get("pets", id)));
  for (const pet of pets) {
    if (!pet || pet.customerId !== args.customerId || pet.archived) {
      throw new ConvexError("One of those pets isn't this owner's.");
    }
  }

  // Same pet, overlapping days: almost always a double entry.
  const days = new Set(stayDates(args.checkIn, args.checkOut, service.unit));
  for (const other of await touching(ctx, args.checkIn, args.checkOut, {
    unpaid: true,
  })) {
    const shared = other.petIds.filter((id) =>
      petIds.includes(id as Id<"pets">),
    );
    if (shared.length === 0) continue;
    const otherUnit =
      (await ctx.db.get("services", other.serviceId))?.unit ?? "night";
    if (
      stayDates(other.checkIn, leavesOn(other, otherUnit), otherUnit).some(
        (d) => days.has(d),
      )
    ) {
      const name = pets.find((p) => p?._id === shared[0])?.name ?? "This pet";
      if (isOverdue(other))
        throw new ConvexError(
          `${name} is still here from the last stay. Check them out first.`,
        );
      throw new ConvexError(
        `${name} is already booked from ${other.checkIn} to ${other.checkOut}.`,
      );
    }
  }

  if (args.unitPricePaise !== undefined) {
    if (me.access !== "admin")
      throw new ConvexError("Only admins can change the rate.");
    if (!Number.isInteger(args.unitPricePaise) || args.unitPricePaise < 0) {
      throw new ConvexError("The rate looks wrong.");
    }
  }
  // Admin's own rate, else the service's set price, else the price sheet
  // (with its multi-pet and long-stay savings).
  const units = days.size;
  // An add-on service (grooming, a party...) has no stay charge of its own.
  const addOn = service.groups !== undefined;
  const fixed = addOn ? 0 : (args.unitPricePaise ?? service.pricePaise);
  const sizeOf = (pet: Doc<"pets">) =>
    args.sizes?.[pet._id] ?? pet.boardSize ?? boardSizeFromKg(pet.weightKg);
  const quote =
    fixed === undefined
      ? stayQuote(
          service.unit,
          units,
          pets.map((pet) => ({
            species: pet!.species,
            size: sizeOf(pet!),
          })),
        )
      : undefined;
  const rate = addOn
    ? undefined
    : (fixed ??
      (quote && petIds.length === 1
        ? Math.round(quote.fullPaise / units)
        : undefined));
  const stayPaise =
    fixed !== undefined ? fixed * units * petIds.length : quote?.totalPaise;

  // Add-ons, priced from the list here, never from what the screen sent.
  let extras: Doc<"bookings">["extras"];
  let extrasPaise = 0;
  if (args.extras && args.extras.length > 0) {
    if (args.extras.length > 40)
      throw new ConvexError("That's too many extras.");
    for (const x of args.extras) {
      if (!isIsoDate(x.date)) throw new ConvexError("An extra has no day.");
      if (x.petId && !petIds.includes(x.petId)) {
        throw new ConvexError("An extra is for a pet not on this booking.");
      }
    }
    let quoted;
    try {
      quoted = extrasQuote(
        args.extras.map((x) => {
          const pet = x.petId
            ? pets.find((p) => p!._id === x.petId)!
            : undefined;
          return {
            itemId: x.itemId,
            qty: x.qty,
            pet: x.petId ? petIds.indexOf(x.petId) : undefined,
            species: pet?.species,
            size: pet ? sizeOf(pet) : undefined,
          };
        }),
        args.boardingNights ?? 0,
      );
    } catch (err) {
      throw new ConvexError((err as Error).message);
    }
    extrasPaise = quoted.totalPaise;
    extras = quoted.lines.map((l, i) => {
      const src = args.extras![i];
      return {
        itemId: l.itemId,
        name: l.name,
        qty: l.qty,
        petId: l.pet !== undefined ? petIds[l.pet] : undefined,
        // The offer line has no pick of its own: it takes the first day.
        date: src?.date ?? args.extras![0].date,
        amountPaise: l.amountPaise,
      };
    });
  }
  if (args.discountPaise !== undefined && args.discountPaise !== 0) {
    if (me.access !== "admin")
      throw new ConvexError("Only admins can give a discount.");
    const off = args.discountPaise;
    if (!Number.isInteger(off) || off < 0)
      throw new ConvexError("The discount looks wrong.");
    if (stayPaise === undefined)
      throw new ConvexError("Set a price before giving a discount.");
    if (off > stayPaise + extrasPaise)
      throw new ConvexError("The discount is more than the bill.");
    extras = [
      ...(extras ?? []),
      {
        itemId: "discount",
        name: "Discount",
        qty: 1,
        date: args.checkIn,
        amountPaise: -off,
      },
    ];
    extrasPaise -= off;
  }
  // Unknown if the stay itself has no price yet.
  const totalPaise =
    stayPaise === undefined ? undefined : stayPaise + extrasPaise;
  // Their first booking makes them a customer with an ID.
  await giveCustomerNum(ctx, args.customerId);
  return await ctx.db.insert("bookings", {
    customerId: args.customerId,
    serviceId: args.serviceId,
    petIds,
    checkIn: args.checkIn,
    checkOut: args.checkOut,
    units,
    unitPricePaise: rate,
    totalPaise,
    status: "booked",
    notes: args.notes?.trim() || undefined,
    extras,
    createdBy: me.id,
  });
}

async function move(
  ctx: MutationCtx,
  bookingId: Id<"bookings">,
  from: Doc<"bookings">["status"],
  patch: (me: Staff, now: number) => Partial<Doc<"bookings">>,
  wrong: string,
) {
  const me = await requireStaff(ctx);
  const b = await ctx.db.get("bookings", bookingId);
  if (!b) throw new ConvexError("Booking not found.");
  if (b.status !== from) throw new ConvexError(wrong);
  await ctx.db.patch("bookings", bookingId, patch(me, Date.now()));
  return me;
}

export const checkIn = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const me = await move(
      ctx,
      bookingId,
      "booked",
      (me, now) => ({
        status: "checked_in",
        checkedInAt: now,
        checkedInBy: me.id,
        settleDone: undefined,
      }),
      "This booking can't be checked in.",
    );
    // The team hears it now; the parent gets a welcome ten minutes later.
    await ctx.scheduler.runAfter(0, internal.push.teamMove, {
      bookingId,
      kind: "in",
      by: me.name,
    });
    await ctx.scheduler.runAfter(10 * 60_000, internal.push.welcome, {
      bookingId,
    });
    await ctx.scheduler.runAfter(45 * 60_000, internal.push.settleNudge, {
      bookingId,
    });
  },
});

/** For a check-in tapped by mistake. */
export const undoCheckIn = mutation({
  args: { bookingId: v.id("bookings") },
  handler: (ctx, { bookingId }) =>
    move(
      ctx,
      bookingId,
      "checked_in",
      () => ({
        status: "booked",
        checkedInAt: undefined,
        checkedInBy: undefined,
      }),
      "This pet isn't checked in.",
    ),
});

export const checkOut = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    // Every step at the desk is a must before a pet goes home.
    const b = await ctx.db.get("bookings", bookingId);
    if (b && b.status === "checked_in") {
      const pics = b.pics ?? [];
      if (
        !b.petIds.every((id) =>
          pics.some((k) => k.petId === id && k.at === "out"),
        )
      )
        throw new ConvexError("Take each pet's photo first.");
      if ((b.belongings ?? []).some((x) => !x.back))
        throw new ConvexError("Tick every belonging as handed back first.");
      if (
        b.totalPaise !== undefined &&
        b.totalPaise - (await settledOnStay(ctx, b)) > 0
      )
        throw new ConvexError("Clear the pending dues first.");
      const reports = await ctx.db
        .query("medicalReports")
        .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
        .take(50);
      if (
        !b.petIds.every((id) =>
          reports.some((r) => r.petId === id && r.signedAt),
        )
      )
        throw new ConvexError(
          "The doctor has to sign the medical report first.",
        );
    }
    const me = await move(
      ctx,
      bookingId,
      "checked_in",
      (me, now) => ({
        status: "checked_out",
        checkedOutAt: now,
        checkedOutBy: me.id,
      }),
      "Only pets that are here can be checked out.",
    );
    await ctx.scheduler.runAfter(0, internal.push.teamMove, {
      bookingId,
      kind: "out",
      by: me.name,
    });
  },
});

export const cancel = mutation({
  args: { bookingId: v.id("bookings") },
  handler: (ctx, { bookingId }) =>
    move(
      ctx,
      bookingId,
      "booked",
      (me, now) => ({
        status: "cancelled",
        cancelledAt: now,
        cancelledBy: me.id,
      }),
      "Only bookings that haven't started can be cancelled.",
    ),
});

/** Money came in for a booking held for payment: it goes on the Lounge now. */
export async function markPaid(ctx: MutationCtx, bookingId: Id<"bookings">) {
  const b = await ctx.db.get("bookings", bookingId);
  if (!b?.unpaid) return;
  await ctx.db.patch("bookings", bookingId, {
    unpaid: undefined,
    madeWith: undefined,
  });
  const kin = await ctx.db
    .query("bookings")
    .withIndex("by_customer", (q) => q.eq("customerId", b.customerId))
    .order("desc")
    .take(200);
  for (const k of kin)
    if (k.unpaid && k.payWith === bookingId)
      await ctx.db.patch("bookings", k._id, {
        unpaid: undefined,
        payWith: undefined,
      });
}
