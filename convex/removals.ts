import { ConvexError, v } from "convex/values";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin, requireStaff } from "./lib/auth";
import { markPaid } from "./bookings";

/*
 * Deleting a booking or a customer for good. Admins only. Everything that
 * belongs to it goes too (payments, invoices, care notes, photos), so the
 * rest of the CRM never points at something that's gone. There's no undo,
 * which is why the app asks first and says what will go with it.
 */

type Summary = {
  bookings: number;
  pets: number;
  payments: number;
  paidPaise: number;
  invoices: number;
};

async function moneyFor(
  ctx: QueryCtx,
  bookingId: Id<"bookings">,
): Promise<{ payments: Doc<"payments">[]; invoices: Doc<"invoices">[] }> {
  const payments = await ctx.db
    .query("payments")
    .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
    .collect();
  const invoices = await ctx.db
    .query("invoices")
    .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
    .collect();
  return { payments, invoices };
}

/** What deleting would take with it, for the confirm box. */
export const preview = query({
  args: {
    bookingId: v.optional(v.id("bookings")),
    customerId: v.optional(v.id("customers")),
  },
  handler: async (ctx, { bookingId, customerId }): Promise<Summary> => {
    await requireAdmin(ctx);
    if (bookingId) {
      const { payments, invoices } = await moneyFor(ctx, bookingId);
      return {
        bookings: 1,
        pets: 0,
        payments: payments.length,
        paidPaise: payments.reduce((s, p) => s + p.amountPaise, 0),
        invoices: invoices.length,
      };
    }
    if (!customerId) throw new ConvexError("Nothing picked.");
    const bookings = await ctx.db
      .query("bookings")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect();
    const pets = await ctx.db
      .query("pets")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect();
    const payments = await ctx.db
      .query("payments")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect();
    const invoices = await ctx.db
      .query("invoices")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect();
    return {
      bookings: bookings.length,
      pets: pets.length,
      payments: payments.length,
      paidPaise: payments.reduce((s, p) => s + p.amountPaise, 0),
      invoices: invoices.length,
    };
  },
});

async function dropMedia(ctx: MutationCtx, media: Doc<"petUpdates">["media"]) {
  for (const m of media ?? []) {
    await ctx.storage.delete(m.storageId).catch(() => {});
    if (m.posterId) await ctx.storage.delete(m.posterId).catch(() => {});
  }
}

export async function deleteBookingDeep(
  ctx: MutationCtx,
  bookingId: Id<"bookings">,
) {
  const booking = await ctx.db.get("bookings", bookingId);
  if (!booking) return;
  const by = <T extends { bookingId?: Id<"bookings"> }>(rows: T[]) =>
    rows.filter((r) => r.bookingId === bookingId);

  const { payments, invoices } = await moneyFor(ctx, bookingId);
  for (const r of payments) await ctx.db.delete("payments", r._id);
  for (const r of invoices) await ctx.db.delete("invoices", r._id);
  for (const r of await ctx.db
    .query("careLogs")
    .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
    .collect())
    await ctx.db.delete("careLogs", r._id);
  for (const r of await ctx.db
    .query("petUpdates")
    .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
    .collect()) {
    await dropMedia(ctx, r.media);
    await ctx.db.delete("petUpdates", r._id);
  }
  for (const r of await ctx.db
    .query("sheets")
    .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
    .collect())
    await ctx.db.delete("sheets", r._id);
  for (const r of by(await ctx.db.query("payRequests").collect()))
    await ctx.db.delete("payRequests", r._id);
  for (const r of by(await ctx.db.query("tasks").collect()))
    await ctx.db.delete("tasks", r._id);
  for (const r of by(await ctx.db.query("packUses").collect()))
    await ctx.db.delete("packUses", r._id);
  for (const r of by(
    await ctx.db
      .query("refunds")
      .withIndex("by_customer", (q) => q.eq("customerId", booking.customerId))
      .collect(),
  ))
    await ctx.db.delete("refunds", r._id);
  for (const petId of booking.petIds)
    for (const r of await ctx.db
      .query("dailyChecks")
      .withIndex("by_pet_date", (q) => q.eq("petId", petId))
      .collect())
      if (r.bookingId === bookingId) await ctx.db.delete("dailyChecks", r._id);
  // Chat stays: it belongs to the family, not the stay.
  for (const r of by(
    await ctx.db
      .query("chatMessages")
      .withIndex("by_customer", (q) => q.eq("customerId", booking.customerId))
      .collect(),
  ))
    await ctx.db.patch("chatMessages", r._id, { bookingId: undefined });
  await ctx.db.delete("bookings", bookingId);
}

/** Deletes one booking and everything tied to it. */
export const deleteBooking = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get("bookings", bookingId)))
      throw new ConvexError("That booking is already gone.");
    await deleteBookingDeep(ctx, bookingId);
  },
});

/** Deletes a customer, their pets, every booking, and everything tied to them. */
export const deleteCustomer = mutation({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get("customers", customerId)))
      throw new ConvexError("That customer is already gone.");
    await deleteCustomerDeep(ctx, customerId);
  },
});

export async function deleteCustomerDeep(
  ctx: MutationCtx,
  customerId: Id<"customers">,
) {
  {
    const mine = <T extends { customerId?: Id<"customers"> }>(rows: T[]) =>
      rows.filter((r) => r.customerId === customerId);

    for (const b of await ctx.db
      .query("bookings")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect())
      await deleteBookingDeep(ctx, b._id);

    const pets = await ctx.db
      .query("pets")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect();
    const petIds = new Set<Id<"pets">>(pets.map((p) => p._id));
    const ofPet = <T extends { petId?: Id<"pets"> }>(rows: T[]) =>
      rows.filter((r) => r.petId !== undefined && petIds.has(r.petId));

    for (const p of pets) {
      for (const r of await ctx.db
        .query("vaccinations")
        .withIndex("by_pet", (q) => q.eq("petId", p._id))
        .collect())
        await ctx.db.delete("vaccinations", r._id);
      for (const r of await ctx.db
        .query("dailyChecks")
        .withIndex("by_pet_date", (q) => q.eq("petId", p._id))
        .collect())
        await ctx.db.delete("dailyChecks", r._id);
      for (const r of await ctx.db
        .query("packSales")
        .withIndex("by_pet", (q) => q.eq("petId", p._id))
        .collect())
        await ctx.db.delete("packSales", r._id);
    }
    for (const r of ofPet(await ctx.db.query("vaccineVisits").collect()))
      await ctx.db.delete("vaccineVisits", r._id);
    for (const r of ofPet(await ctx.db.query("tasks").collect()))
      await ctx.db.delete("tasks", r._id);
    for (const r of ofPet(await ctx.db.query("careLogs").collect()))
      await ctx.db.delete("careLogs", r._id);
    for (const r of ofPet(await ctx.db.query("sheets").collect()))
      await ctx.db.delete("sheets", r._id);
    for (const p of pets) await ctx.db.delete("pets", p._id);

    for (const r of await ctx.db
      .query("payments")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect())
      await ctx.db.delete("payments", r._id);
    for (const r of await ctx.db
      .query("invoices")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect())
      await ctx.db.delete("invoices", r._id);
    for (const r of await ctx.db
      .query("refunds")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect())
      await ctx.db.delete("refunds", r._id);
    for (const r of await ctx.db
      .query("packSales")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect())
      await ctx.db.delete("packSales", r._id);
    for (const r of await ctx.db
      .query("chatMessages")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect()) {
      await dropMedia(ctx, (r as { media?: Doc<"petUpdates">["media"] }).media);
      await ctx.db.delete("chatMessages", r._id);
    }
    for (const who of ["team", "parent"] as const)
      for (const r of await ctx.db
        .query("typing")
        .withIndex("by_customer_who", (q) =>
          q.eq("customerId", customerId).eq("who", who),
        )
        .collect())
        await ctx.db.delete("typing", r._id);
    for (const r of await ctx.db
      .query("parentLinks")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect())
      await ctx.db.delete("parentLinks", r._id);
    for (const r of await ctx.db
      .query("pushSubs")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .collect())
      await ctx.db.delete("pushSubs", r._id);
    for (const r of mine(await ctx.db.query("broadcasts").collect()))
      await ctx.db.delete("broadcasts", r._id);

    await ctx.db.delete("customers", customerId);
  }
}

/*
 * A booking from Add booking waits off the Lounge until it's paid. If the
 * money never comes, it goes, with the owner and pets first saved with it.
 */
type Drop = { done: true } | { waitUntil: number };

async function dropIfUnpaid(
  ctx: MutationCtx,
  bookingId: Id<"bookings">,
): Promise<Drop> {
  const b = await ctx.db.get("bookings", bookingId);
  if (!b?.unpaid) return { done: true };
  // Paid after all: put it on the Lounge instead.
  const paid = await ctx.db
    .query("payments")
    .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
    .first();
  if (paid) {
    await markPaid(ctx, bookingId);
    return { done: true };
  }
  // A QR code or link still open: they may yet pay.
  const now = Date.now();
  const open = (
    await ctx.db
      .query("payRequests")
      .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
      .take(50)
  ).filter(
    (r) =>
      (r.status === "creating" || r.status === "waiting") &&
      r.expiresAt > now - 60_000,
  );
  if (open.length > 0)
    return { waitUntil: Math.max(...open.map((r) => r.expiresAt)) };

  const kin = (
    await ctx.db
      .query("bookings")
      .withIndex("by_customer", (q) => q.eq("customerId", b.customerId))
      .take(200)
  ).filter((k) => k._id !== bookingId && k.unpaid && k.payWith === bookingId);
  for (const k of kin) await deleteBookingDeep(ctx, k._id);
  await deleteBookingDeep(ctx, bookingId);

  const made = b.madeWith;
  if (!made) return { done: true };
  const left = await ctx.db
    .query("bookings")
    .withIndex("by_customer", (q) => q.eq("customerId", b.customerId))
    .take(200);
  if (made.customerId && left.length === 0) {
    await deleteCustomerDeep(ctx, made.customerId);
    return { done: true };
  }
  for (const petId of made.petIds) {
    if (left.some((k) => k.petIds.includes(petId))) continue;
    if (await ctx.db.get("pets", petId)) await ctx.db.delete("pets", petId);
  }
  return { done: true };
}

/** The pay screen was closed without paying. */
export const dropUnpaid = mutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    await requireStaff(ctx);
    const r = await dropIfUnpaid(ctx, bookingId);
    if ("waitUntil" in r)
      await ctx.scheduler.runAt(
        r.waitUntil + 5 * 60_000,
        internal.removals.sweepUnpaid,
        { bookingId },
      );
  },
});

/** Runs after the payment window: clears the booking if nobody paid. */
export const sweepUnpaid = internalMutation({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const r = await dropIfUnpaid(ctx, bookingId);
    if ("waitUntil" in r)
      await ctx.scheduler.runAt(
        r.waitUntil + 5 * 60_000,
        internal.removals.sweepUnpaid,
        { bookingId },
      );
  },
});

/**
 * Deletes live stays that have a pet with no kennel, with everything tied to
 * them. Every pet stays in a kennel now; these are old imports to bring in
 * again later. A few per call: run again while `left` is above zero.
 */
export const dropLoose = internalMutation({
  args: {},
  handler: async (ctx) => {
    const live = [
      ...(await ctx.db
        .query("bookings")
        .withIndex("by_status_checkIn", (q) => q.eq("status", "booked"))
        .take(2000)),
      ...(await ctx.db
        .query("bookings")
        .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
        .take(2000)),
    ];
    const loose = live.filter((b) => {
      const placed = new Set((b.rooms ?? []).map((r) => r.petId));
      return b.petIds.some((id) => !placed.has(id));
    });
    const now = loose.slice(0, 3);
    for (const b of now) await deleteBookingDeep(ctx, b._id);
    return { removed: now.length, left: loose.length - now.length };
  },
});
