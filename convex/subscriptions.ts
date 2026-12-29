import { ConvexError, v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { addDays, diffDays, isIsoDate, todayIst } from "./lib/dates";
import { newPaymentRef } from "./lib/paymentRef";
import {
  chargesFor,
  chargeText,
  cycleOf,
  repeatText,
  visits,
  type Ends,
  type Repeat,
} from "./lib/repeat";
import { settledOnStay } from "./lib/stayMoney";
import { insertBooking, markPaid } from "./bookings";
import { keys, rzp } from "./razorpay";
import { checkRoom } from "./rooms";

// A booking that repeats, paid by Razorpay autopay.
//
// 1. The booking form saves the first visit and calls begin().
// 2. create() makes a plan and a subscription on Razorpay. Razorpay gives a
//    link; the parent opens it once and approves the autopay (UPI or card).
// 3. sync() asks Razorpay how it stands: on the webhook, and by itself a few
//    times while we wait. Every charge it finds is written as a payment.
// 4. bookAhead() runs each morning and books the visits of the coming week.

export const repeatValidator = v.object({
  every: v.number(),
  unit: v.union(v.literal("day"), v.literal("week"), v.literal("month")),
  weekdays: v.optional(v.array(v.number())),
});
export const endsValidator = v.union(
  v.object({ kind: v.literal("never") }),
  v.object({ kind: v.literal("count"), count: v.number() }),
  v.object({ kind: v.literal("on"), date: v.string() }),
);

/** Called by the booking form's save, in the same step as the first visit. */
export async function begin(
  ctx: MutationCtx,
  me: { id: string; name: string },
  args: {
    customerId: Id<"customers">;
    bookingIds: Id<"bookings">[];
    repeat: Repeat;
    ends: Ends;
  },
) {
  const r = args.repeat;
  if (!Number.isInteger(r.every) || r.every < 1 || r.every > 30)
    throw new ConvexError("Repeat every 1 to 30.");
  if (r.weekdays?.some((d) => !Number.isInteger(d) || d < 0 || d > 6))
    throw new ConvexError("Pick the days of the week again.");
  if (
    args.ends.kind === "count" &&
    !(args.ends.count >= 2 && args.ends.count <= 500)
  )
    throw new ConvexError("A subscription needs at least 2 visits.");
  if (!keys())
    throw new ConvexError(
      "Razorpay isn't connected yet, so autopay can't be set up.",
    );
  const first = await ctx.db.get("bookings", args.bookingIds[0]);
  if (!first) throw new ConvexError("That booking is gone.");
  if (
    args.ends.kind === "on" &&
    (!isIsoDate(args.ends.date) || args.ends.date <= first.checkIn)
  )
    throw new ConvexError("The last day has to be after the first visit.");
  let perVisitPaise = 0;
  for (const id of args.bookingIds)
    perVisitPaise += (await ctx.db.get("bookings", id))?.totalPaise ?? 0;
  if (perVisitPaise < 100)
    throw new ConvexError("A subscription needs a price for each visit.");
  const chargePaise = perVisitPaise * cycleOf(r, first.checkIn).visits;
  const id = await ctx.db.insert("subscriptions", {
    customerId: args.customerId,
    bookingId: first._id,
    startsOn: first.checkIn,
    repeat: r,
    ends: args.ends,
    perVisitPaise,
    chargePaise,
    status: "setting_up",
    booked: [first.checkIn],
    createdBy: me.id,
    createdByName: me.name,
  });
  for (const b of args.bookingIds)
    await ctx.db.patch("bookings", b, { subscriptionId: id });
  await ctx.scheduler.runAfter(0, internal.subscriptions.create, { id });
  return id;
}

export const get = internalQuery({
  args: { id: v.id("subscriptions") },
  handler: async (ctx, { id }) => {
    const s = await ctx.db.get("subscriptions", id);
    if (!s) return null;
    const customer = await ctx.db.get("customers", s.customerId);
    const first = await ctx.db.get("bookings", s.bookingId);
    const pets = await Promise.all(
      (first?.petIds ?? []).map((p) => ctx.db.get("pets", p)),
    );
    const service = first
      ? await ctx.db.get("services", first.serviceId)
      : null;
    return {
      ...s,
      customerName: customer?.name ?? "",
      phone: customer?.phone ?? "",
      what: `${service?.name ?? "Visit"} for ${pets.flatMap((p) => (p ? [p.name] : [])).join(", ")}`,
    };
  },
});

export const patch = internalMutation({
  args: {
    id: v.id("subscriptions"),
    status: v.optional(
      v.union(
        v.literal("waiting"),
        v.literal("active"),
        v.literal("halted"),
        v.literal("cancelled"),
        v.literal("ended"),
        v.literal("failed"),
      ),
    ),
    razorpayPlanId: v.optional(v.string()),
    razorpayId: v.optional(v.string()),
    shortUrl: v.optional(v.string()),
    nextChargeAt: v.optional(v.number()),
    paidCount: v.optional(v.number()),
    problem: v.optional(v.string()),
    checks: v.optional(v.number()),
  },
  handler: async (ctx, { id, ...rest }) => {
    if (await ctx.db.get("subscriptions", id))
      await ctx.db.patch("subscriptions", id, rest);
  },
});

type RzpSub = {
  id: string;
  status:
    | "created"
    | "authenticated"
    | "active"
    | "pending"
    | "halted"
    | "cancelled"
    | "completed"
    | "expired";
  short_url?: string;
  charge_at?: number | null;
  paid_count?: number;
};

/** Makes the plan and the subscription on Razorpay. */
export const create = internalAction({
  args: { id: v.id("subscriptions") },
  handler: async (ctx, { id }) => {
    const s = await ctx.runQuery(internal.subscriptions.get, { id });
    if (!s || s.status !== "setting_up") return;
    try {
      const c = cycleOf(s.repeat, s.startsOn);
      const plan = await rzp<{ id: string }>("plans", {
        method: "POST",
        body: {
          period: c.period,
          interval: c.interval,
          item: {
            name: s.what.slice(0, 120),
            amount: s.chargePaise,
            currency: "INR",
            description: repeatText(s.repeat, s.startsOn),
          },
        },
      });
      const sub = await rzp<RzpSub>("subscriptions", {
        method: "POST",
        body: {
          plan_id: plan.id,
          total_count: chargesFor(s.repeat, s.ends, s.startsOn),
          quantity: 1,
          customer_notify: true,
          notes: {
            from: "PawStay subscription",
            name: s.customerName.slice(0, 80),
          },
          ...(s.phone.length === 10
            ? { notify_info: { notify_phone: s.phone } }
            : {}),
        },
      });
      await ctx.runMutation(internal.subscriptions.patch, {
        id,
        status: "waiting",
        razorpayPlanId: plan.id,
        razorpayId: sub.id,
        shortUrl: sub.short_url,
        checks: 0,
      });
      await ctx.scheduler.runAfter(15_000, internal.subscriptions.sync, { id });
    } catch (err) {
      await ctx.runMutation(internal.subscriptions.patch, {
        id,
        status: "failed",
        problem: err instanceof Error ? err.message : "Razorpay said no.",
      });
    }
  },
});

const STATUS: Record<RzpSub["status"], Doc<"subscriptions">["status"]> = {
  created: "waiting",
  authenticated: "active",
  active: "active",
  pending: "halted",
  halted: "halted",
  cancelled: "cancelled",
  completed: "ended",
  expired: "ended",
};

/** Asks Razorpay how the subscription stands and writes any new charge. */
export const sync = internalAction({
  args: { id: v.id("subscriptions"), once: v.optional(v.boolean()) },
  handler: async (ctx, { id, once }) => {
    const s = await ctx.runQuery(internal.subscriptions.get, { id });
    if (!s?.razorpayId || s.status === "cancelled" || s.status === "ended")
      return;
    const sub = await rzp<RzpSub>(`subscriptions/${s.razorpayId}`);
    const bills = await rzp<{
      items?: {
        payment_id?: string | null;
        status?: string;
        amount_paid?: number;
      }[];
    }>(`invoices?subscription_id=${s.razorpayId}&count=100`);
    for (const b of bills.items ?? [])
      if (b.status === "paid" && b.payment_id && b.amount_paid)
        await ctx.runMutation(internal.subscriptions.charged, {
          id,
          razorpayPaymentId: b.payment_id,
          amountPaise: b.amount_paid,
        });
    const status = STATUS[sub.status] ?? s.status;
    const checks = (s.checks ?? 0) + 1;
    await ctx.runMutation(internal.subscriptions.patch, {
      id,
      status: status === "setting_up" ? undefined : status,
      nextChargeAt: sub.charge_at ? sub.charge_at * 1000 : undefined,
      paidCount: sub.paid_count,
      problem:
        status === "halted"
          ? "Razorpay couldn't take the last payment. Ask the parent to check their autopay."
          : undefined,
      checks,
    });
    // Still waiting for the parent: look again, less often as time passes,
    // for about two days. After that the webhook or the morning sweep has it.
    if (!once && status === "waiting" && checks < 60)
      await ctx.scheduler.runAfter(
        checks < 20 ? 15_000 : checks < 40 ? 5 * 60_000 : 3_600_000,
        internal.subscriptions.sync,
        { id },
      );
  },
});

/** One autopay charge, written once, against the oldest visit still owing. */
export const charged = internalMutation({
  args: {
    id: v.id("subscriptions"),
    razorpayPaymentId: v.string(),
    amountPaise: v.number(),
  },
  handler: async (ctx, args) => {
    const s = await ctx.db.get("subscriptions", args.id);
    if (!s) return;
    const theirs = await ctx.db
      .query("payments")
      .withIndex("by_customer", (q) => q.eq("customerId", s.customerId))
      .take(1000);
    if (theirs.some((p) => p.razorpayPaymentId === args.razorpayPaymentId))
      return;
    const stays = (
      await ctx.db
        .query("bookings")
        .withIndex("by_customer", (q) => q.eq("customerId", s.customerId))
        .take(500)
    )
      .filter((b) => b.subscriptionId === s._id && b.status !== "cancelled")
      .sort((a, b) => a.checkIn.localeCompare(b.checkIn));
    let target = stays.at(-1);
    for (const b of stays)
      if ((b.totalPaise ?? 0) - (await settledOnStay(ctx, b)) > 0) {
        target = b;
        break;
      }
    await ctx.db.insert("payments", {
      ref: await newPaymentRef(ctx),
      transId: args.razorpayPaymentId,
      bookingId: target?._id ?? s.bookingId,
      customerId: s.customerId,
      amountPaise: args.amountPaise,
      method: "upi",
      paidOn: todayIst(),
      note: "Razorpay autopay",
      razorpayPaymentId: args.razorpayPaymentId,
      createdBy: s.createdBy,
      createdByName: s.createdByName,
    });
    if (target) await markPaid(ctx, target._id);
  },
});

export const byRazorpayId = internalQuery({
  args: { razorpayId: v.string() },
  handler: async (ctx, { razorpayId }) =>
    (
      await ctx.db
        .query("subscriptions")
        .withIndex("by_razorpay", (q) => q.eq("razorpayId", razorpayId))
        .first()
    )?._id ?? null,
});

function shape(s: Doc<"subscriptions">, money: boolean) {
  const today = todayIst();
  return {
    id: s._id,
    bookingId: s.bookingId,
    status: s.status,
    startsOn: s.startsOn,
    repeat: repeatText(s.repeat, s.startsOn),
    ends:
      s.ends.kind === "never"
        ? null
        : s.ends.kind === "count"
          ? `after ${s.ends.count} visits`
          : `on ${s.ends.date}`,
    endsOn: s.ends.kind === "on" ? s.ends.date : null,
    charge: chargeText(s.repeat, s.startsOn),
    chargePaise: money ? s.chargePaise : null,
    shortUrl: s.shortUrl ?? null,
    paidCount: s.paidCount ?? 0,
    problem: s.problem ?? null,
    next: visits(s.startsOn, s.repeat, s.ends, today, addDays(today, 90)).slice(
      0,
      3,
    ),
    by: s.createdByName,
  };
}

/** The subscription made with a booking, for the form's last screen. */
export const forBooking = query({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const me = await requireStaff(ctx);
    const s = await ctx.db
      .query("subscriptions")
      .withIndex("by_booking", (q) => q.eq("bookingId", bookingId))
      .first();
    return s ? shape(s, me.access === "admin") : null;
  },
});

/** A customer's subscriptions, newest first, for their profile. */
export const forCustomer = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const me = await requireStaff(ctx);
    const rows = await ctx.db
      .query("subscriptions")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .order("desc")
      .take(50);
    return rows.map((s) => shape(s, me.access === "admin"));
  },
});

/** Stops the autopay and the repeat. Visits already booked stay. */
export const cancel = mutation({
  args: { id: v.id("subscriptions") },
  handler: async (ctx, { id }) => {
    const me = await requireStaff(ctx);
    if (me.access !== "admin")
      throw new ConvexError("Only admins can stop a subscription.");
    const s = await ctx.db.get("subscriptions", id);
    if (!s) throw new ConvexError("That subscription is gone.");
    if (s.status === "cancelled" || s.status === "ended") return;
    await ctx.db.patch("subscriptions", id, {
      status: "cancelled",
      problem: undefined,
    });
    if (s.razorpayId)
      await ctx.scheduler.runAfter(0, internal.subscriptions.cancelAtRazorpay, {
        razorpayId: s.razorpayId,
      });
  },
});

export const cancelAtRazorpay = internalAction({
  args: { razorpayId: v.string() },
  handler: async (_ctx, { razorpayId }) => {
    await rzp(`subscriptions/${razorpayId}/cancel`, {
      method: "POST",
      body: { cancel_at_cycle_end: 0 },
    });
  },
});

/** Each morning: book next week's visits, and look in on Razorpay. */
export const bookAhead = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = todayIst();
    for (const status of ["active", "waiting", "halted"] as const) {
      const subs = await ctx.db
        .query("subscriptions")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(300);
      for (const s of subs) {
        await ctx.scheduler.runAfter(0, internal.subscriptions.sync, {
          id: s._id,
          once: true,
        });
        // Visits are only booked once the parent has approved the autopay.
        if (status !== "active") continue;
        const first = await ctx.db.get("bookings", s.bookingId);
        if (!first) continue;
        const span = diffDays(first.checkIn, first.checkOut);
        const due = visits(
          s.startsOn,
          s.repeat,
          s.ends,
          addDays(today, 1),
          addDays(today, 7),
        ).filter((d) => !s.booked.includes(d));
        let problem: string | undefined;
        for (const date of due) {
          try {
            const id = await insertBooking(
              ctx,
              { id: s.createdBy, name: s.createdByName, access: "admin" },
              {
                customerId: s.customerId,
                serviceId: first.serviceId,
                petIds: first.petIds,
                checkIn: date,
                checkOut: addDays(date, span),
                notes: first.notes,
                unitPricePaise: first.unitPricePaise,
              },
            );
            await ctx.db.patch("bookings", id, { subscriptionId: s._id });
            const rooms: { petId: Id<"pets">; roomId: Id<"rooms"> }[] = [];
            for (const r of first.rooms ?? []) {
              const b = (await ctx.db.get("bookings", id))!;
              try {
                await checkRoom(ctx, b, r.petId, r.roomId);
                rooms.push(r);
                await ctx.db.patch("bookings", id, { rooms });
              } catch {
                problem = `The visit on ${date} is booked but its usual kennel is taken. Give it a kennel.`;
              }
            }
          } catch (err) {
            problem = `The visit on ${date} couldn't be booked: ${err instanceof ConvexError ? String(err.data) : "something went wrong"}. Book it by hand.`;
          }
        }
        if (due.length > 0)
          await ctx.db.patch("subscriptions", s._id, {
            booked: [...s.booked, ...due].slice(-120),
            ...(problem ? { problem } : {}),
          });
      }
    }
  },
});
