import { ConvexError, v } from "convex/values";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { todayIst } from "./lib/dates";
import { billArgs, resolveBill } from "./payments";
import { markPaid } from "./bookings";
import { placeAdvance } from "./lib/advances";
import { newPaymentRef } from "./lib/paymentRef";

// How Razorpay is asked for money, and how we find out it arrived.
//
// 1. start() saves a payRequest and schedules create().
// 2. create() makes a UPI QR code or a payment link on Razorpay.
// 3. check() asks Razorpay how it's going, every few seconds at first and
//    less often later, until it's paid, closed or out of time. In production
//    Razorpay's webhook (convex/http.ts) calls check() the moment money lands.
// 4. settle() writes the payment, once, and the panel turns to "Paid".

const QR_MINUTES = 120; // Razorpay closes single-use QR codes after 2 hours at most
const LINK_DAYS = 7;

export function keys() {
  const id = env.RAZORPAY_KEY_ID;
  const secret = env.RAZORPAY_KEY_SECRET;
  if (!id || !secret) return null;
  return { id, secret };
}

export async function rzp<T>(
  path: string,
  init?: { method?: string; body?: unknown },
) {
  const k = keys();
  if (!k) throw new Error("Razorpay isn't connected yet.");
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Basic ${btoa(`${k.id}:${k.secret}`)}`,
      "Content-Type": "application/json",
    },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { description?: string };
  };
  if (!res.ok) {
    throw new Error(
      data.error?.description ?? `Razorpay said no (${res.status}).`,
    );
  }
  return data as T;
}

/** Ask Razorpay for a QR code or a payment link for a bill. */
export const start = mutation({
  args: {
    bookingId: v.optional(v.id("bookings")),
    enquiryId: v.optional(v.id("enquiries")),
    bill: billArgs,
    kind: v.union(v.literal("qr"), v.literal("link")),
  },
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx);
    if (args.bill.discount && me.access !== "admin")
      throw new ConvexError("Only admins can give a discount.");
    if (!keys())
      throw new ConvexError(
        "Razorpay isn't connected yet. Add the Razorpay keys first.",
      );
    const { link, payer, lines, totalPaise } = await resolveBill(
      ctx,
      args,
      args.bill,
    );
    if (args.kind === "link") {
      if (totalPaise < 100)
        throw new ConvexError("A payment link needs at least ₹1.");
      if (payer.phone.length !== 10)
        throw new ConvexError(
          "There's no 10-digit phone number to send it to.",
        );
    }
    const now = Date.now();
    const id = await ctx.db.insert("payRequests", {
      bookingId: link.bookingId,
      enquiryId: link.enquiryId,
      kind: args.kind,
      amountPaise: totalPaise,
      items: lines,
      status: "creating",
      sentTo:
        args.kind === "link"
          ? { phone: payer.phone, email: payer.email || undefined }
          : undefined,
      expiresAt:
        args.kind === "qr"
          ? now + QR_MINUTES * 60_000
          : now + LINK_DAYS * 86_400_000,
      createdBy: me.id,
      createdByName: me.name,
    });
    await ctx.scheduler.runAfter(0, internal.razorpay.create, { id });
    return id;
  },
});

/**
 * Whether Razorpay is connected, and with test keys (rzp_test_...) or live
 * ones. Test mode moves no real money. The secret never leaves the server.
 */
export const mode = query({
  args: {},
  handler: async (ctx): Promise<"off" | "test" | "live"> => {
    await requireStaff(ctx);
    const k = keys();
    if (!k) return "off";
    return k.id.startsWith("rzp_test_") ? "test" : "live";
  },
});

/** One request, for the panel to watch until it's paid. */
export const get = query({
  args: { id: v.id("payRequests") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    return ctx.db.get("payRequests", id);
  },
});

/** Stop waiting: closes the QR code or cancels the link. */
export const cancel = mutation({
  args: { id: v.id("payRequests") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    const r = await ctx.db.get("payRequests", id);
    if (!r || r.status === "paid" || r.status === "closed") return;
    await ctx.db.patch("payRequests", id, { status: "closed" });
    if (r.razorpayId)
      await ctx.scheduler.runAfter(0, internal.razorpay.closeOnRazorpay, {
        id,
        kind: r.kind,
        razorpayId: r.razorpayId,
      });
  },
});

// ---------------------------------------------------------------------------

export const load = internalQuery({
  args: { id: v.id("payRequests") },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get("payRequests", id);
    if (!r) return null;
    let name = "";
    let pets: string[] = [];
    if (r.bookingId) {
      const b = await ctx.db.get("bookings", r.bookingId);
      if (b) {
        name = (await ctx.db.get("customers", b.customerId))?.name ?? "";
        const ps = await Promise.all(
          b.petIds.map((p) => ctx.db.get("pets", p)),
        );
        pets = ps.filter((p) => p !== null).map((p) => p.name);
      }
    } else if (r.enquiryId) {
      const e = await ctx.db.get("enquiries", r.enquiryId);
      if (e) {
        name = e.name;
        if (e.petName) pets = [e.petName];
      }
    }
    return { ...r, name, pets };
  },
});

export const opened = internalMutation({
  args: {
    id: v.id("payRequests"),
    razorpayId: v.string(),
    url: v.string(),
  },
  handler: async (ctx, { id, razorpayId, url }) => {
    const r = await ctx.db.get("payRequests", id);
    if (!r) return false;
    await ctx.db.patch("payRequests", id, {
      razorpayId,
      url,
      qrFromLink:
        r.kind === "qr" && razorpayId.startsWith("plink_") ? true : undefined,
    });
    // Cancelled while Razorpay was making it: close it there too.
    if (r.status !== "creating") return false;
    await ctx.db.patch("payRequests", id, { status: "waiting" });
    return true;
  },
});

export const failed = internalMutation({
  args: { id: v.id("payRequests"), error: v.string() },
  handler: async (ctx, { id, error }) => {
    const r = await ctx.db.get("payRequests", id);
    if (!r || r.status === "paid") return;
    await ctx.db.patch("payRequests", id, { status: "failed", error });
  },
});

export const closed = internalMutation({
  args: { id: v.id("payRequests") },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get("payRequests", id);
    if (!r || r.status === "paid") return;
    await ctx.db.patch("payRequests", id, { status: "closed" });
  },
});

const METHOD: Record<string, Doc<"payments">["method"]> = {
  upi: "upi",
  card: "card",
  netbanking: "bank",
  emi: "card",
};

/** Money arrived. Writes the payment once, however many times it's called. */
export const settle = internalMutation({
  args: {
    id: v.id("payRequests"),
    amountPaise: v.number(),
    method: v.string(),
    razorpayPaymentId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const r = await ctx.db.get("payRequests", args.id);
    if (!r || r.paymentId) return;
    const method = METHOD[args.method] ?? "upi";
    const via =
      args.method in METHOD || args.method === "" ? "" : ` (${args.method})`;
    const paymentId: Id<"payments"> = await ctx.db.insert("payments", {
      ref: await newPaymentRef(ctx),
      transId: args.razorpayPaymentId,
      bookingId: r.bookingId,
      enquiryId: r.enquiryId,
      customerId: r.bookingId
        ? (await ctx.db.get("bookings", r.bookingId))?.customerId
        : undefined,
      amountPaise: args.amountPaise,
      method,
      paidOn: todayIst(),
      note: `Razorpay ${r.kind === "qr" ? "QR code" : "payment link"}${via}`,
      items: r.items,
      razorpayPaymentId: args.razorpayPaymentId,
      createdBy: r.createdBy,
      createdByName: r.createdByName,
    });
    await ctx.db.patch("payRequests", r._id, { status: "paid", paymentId });
    if (r.bookingId) await markPaid(ctx, r.bookingId);
    else await placeAdvance(ctx, paymentId);
  },
});

export const byRazorpayId = internalQuery({
  args: { razorpayId: v.string() },
  handler: async (ctx, { razorpayId }) => {
    const r = await ctx.db
      .query("payRequests")
      .withIndex("by_razorpayId", (q) => q.eq("razorpayId", razorpayId))
      .unique();
    return r?._id ?? null;
  },
});

// ---------------------------------------------------------------------------

type QrCode = {
  id: string;
  image_url: string;
  status: "active" | "closed";
  close_reason: string | null;
  payments_amount_received: number;
};
type PaymentLink = {
  id: string;
  short_url: string;
  status: "created" | "partially_paid" | "expired" | "cancelled" | "paid";
  amount_paid: number;
  payments: { payment_id: string; method: string; status: string }[] | null;
};

const forWhat = (pets: string[], items: { name: string }[]) =>
  [pets.join(" and "), items.map((i) => i.name).join(", ")]
    .filter(Boolean)
    .join(": ")
    .slice(0, 250);

export const create = internalAction({
  args: { id: v.id("payRequests") },
  handler: async (ctx, { id }) => {
    const r = await ctx.runQuery(internal.razorpay.load, { id });
    if (!r || r.status !== "creating") return;
    const notes = { pawlounge_request: id };
    const test = keys()?.id.startsWith("rzp_test_") ?? false;
    try {
      let razorpayId: string;
      let url: string;
      if (r.kind === "qr" && test) {
        const pl = await rzp<PaymentLink>("payment_links/", {
          method: "POST",
          body: {
            amount: r.amountPaise,
            currency: "INR",
            description: forWhat(r.pets, r.items) || "Risho's Paw Lounge",
            reference_id: id.slice(-40),
            notify: { sms: false, email: false },
            expire_by: Math.max(
              Math.floor(r.expiresAt / 1000),
              Math.floor(Date.now() / 1000) + 20 * 60,
            ),
            notes,
          },
        });
        razorpayId = pl.id;
        url = pl.short_url;
      } else if (r.kind === "qr") {
        const qr = await rzp<QrCode>("payments/qr_codes", {
          method: "POST",
          body: {
            type: "upi_qr",
            name: "Risho's Paw Lounge",
            usage: "single_use",
            fixed_amount: true,
            payment_amount: r.amountPaise,
            description: forWhat(r.pets, r.items),
            close_by: Math.floor(r.expiresAt / 1000),
            notes,
          },
        });
        razorpayId = qr.id;
        url = qr.image_url;
      } else {
        const sentTo = r.sentTo!;
        const pl = await rzp<PaymentLink>("payment_links/", {
          method: "POST",
          body: {
            amount: r.amountPaise,
            currency: "INR",
            description: forWhat(r.pets, r.items) || "Risho's Paw Lounge",
            reference_id: id.slice(-40),
            customer: {
              name: r.name || undefined,
              contact: `+91${sentTo.phone}`,
              email: sentTo.email,
            },
            // Test keys never message anyone: the link is opened by hand.
            notify: test
              ? { sms: false, email: false }
              : { sms: true, email: Boolean(sentTo.email) },
            reminder_enable: true,
            expire_by: Math.floor(r.expiresAt / 1000),
            notes,
          },
        });
        razorpayId = pl.id;
        url = pl.short_url;
      }
      const live = await ctx.runMutation(internal.razorpay.opened, {
        id,
        razorpayId,
        url,
      });
      if (live) {
        await ctx.scheduler.runAfter(4_000, internal.razorpay.check, { id });
      } else {
        await ctx.runAction(internal.razorpay.closeOnRazorpay, {
          id,
          kind: r.kind,
          razorpayId,
        });
      }
    } catch (err) {
      let error =
        err instanceof Error ? err.message : "Razorpay didn't answer.";
      // Razorpay's test mode can't make one-time QR codes and says only
      // "facing some trouble". Point at what does work.
      if (r.kind === "qr" && /some trouble/i.test(error))
        error = test
          ? "Razorpay's test mode can't make QR codes. Send a payment link instead."
          : "Razorpay couldn't make a QR code just now. Try again, or send a payment link.";
      await ctx.runMutation(internal.razorpay.failed, { id, error });
    }
  },
});

/** Wait a little at first, longer as it gets older. */
function nextCheck(ageMs: number) {
  if (ageMs < 15 * 60_000) return 4_000;
  if (ageMs < 2 * 3_600_000) return 20_000;
  return 5 * 60_000;
}

type Look =
  | { state: "paid"; amountPaise: number; method: string; paymentId?: string }
  | { state: "open" }
  | { state: "over" };

/** Where a QR code or link stands on Razorpay right now. */
async function look(kind: "qr" | "link", razorpayId: string): Promise<Look> {
  if (kind === "qr" && !razorpayId.startsWith("plink_")) {
    const qr = await rzp<QrCode>(`payments/qr_codes/${razorpayId}`);
    if (qr.payments_amount_received > 0) {
      const list = await rzp<{
        items: { id: string; method: string }[];
      }>(`payments/qr_codes/${razorpayId}/payments`).catch(() => null);
      const p = list?.items[0];
      return {
        state: "paid",
        amountPaise: qr.payments_amount_received,
        method: p?.method ?? "upi",
        paymentId: p?.id,
      };
    }
    return qr.status === "closed" ? { state: "over" } : { state: "open" };
  }
  const pl = await rzp<PaymentLink>(`payment_links/${razorpayId}`);
  if (pl.status === "paid") {
    const p = pl.payments?.find((x) => x.status === "captured");
    return {
      state: "paid",
      amountPaise: pl.amount_paid,
      method: p?.method ?? "",
      paymentId: p?.payment_id,
    };
  }
  return pl.status === "expired" || pl.status === "cancelled"
    ? { state: "over" }
    : { state: "open" };
}

export const check = internalAction({
  args: { id: v.id("payRequests"), once: v.optional(v.boolean()) },
  handler: async (ctx, { id, once }) => {
    const r = await ctx.runQuery(internal.razorpay.load, { id });
    if (!r || r.status !== "waiting" || !r.razorpayId) return;
    try {
      const now = await look(r.kind, r.razorpayId);
      if (now.state === "paid") {
        await ctx.runMutation(internal.razorpay.settle, {
          id,
          amountPaise: now.amountPaise,
          method: now.method,
          razorpayPaymentId: now.paymentId,
        });
        return;
      }
      if (now.state === "over") {
        await ctx.runMutation(internal.razorpay.closed, { id });
        return;
      }
    } catch {
      // Network hiccup or Razorpay busy: try again on the next round.
    }
    if (once) return; // a webhook nudge; the regular rounds carry on anyway
    const t = Date.now();
    if (t > r.expiresAt + 60_000) {
      await ctx.runMutation(internal.razorpay.closed, { id });
      return;
    }
    await ctx.scheduler.runAfter(
      nextCheck(t - r._creationTime),
      internal.razorpay.check,
      { id },
    );
  },
});

/**
 * Closes the QR code or cancels the link on Razorpay. If the customer paid
 * just before, the money is still written down.
 */
export const closeOnRazorpay = internalAction({
  args: {
    id: v.optional(v.id("payRequests")),
    kind: v.union(v.literal("qr"), v.literal("link")),
    razorpayId: v.string(),
  },
  handler: async (ctx, { id, kind, razorpayId }) => {
    await rzp(
      kind === "qr" && !razorpayId.startsWith("plink_")
        ? `payments/qr_codes/${razorpayId}/close`
        : `payment_links/${razorpayId}/cancel`,
      { method: "POST" },
    ).catch(() => {
      // Already paid, closed or expired there. The look below sorts it out.
    });
    if (!id) return;
    const now = await look(kind, razorpayId).catch(() => null);
    if (now?.state === "paid")
      await ctx.runMutation(internal.razorpay.settle, {
        id,
        amountPaise: now.amountPaise,
        method: now.method,
        razorpayPaymentId: now.paymentId,
      });
  },
});
