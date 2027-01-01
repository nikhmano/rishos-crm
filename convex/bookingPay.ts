import { ConvexError, v } from "convex/values";
import { action, internalAction, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { todayIst } from "./lib/dates";
import { placeAdvance } from "./lib/advances";
import { newPaymentRef } from "./lib/paymentRef";
import { keys, rzp } from "./razorpay";

// "Pay now" on the public booking link.
//
// 1. bookingRequests.submit saves the form, then makes a Razorpay order for
//    the estimate (order()), and hands the order to the page.
// 2. The page opens Razorpay's checkout. When it's paid, Razorpay gives the
//    page a signature, and the page calls confirm() with it.
// 3. confirm() checks the signature with our secret, asks Razorpay about
//    the payment, and settle() writes it as an advance on the lead.
// 4. check() asks Razorpay again a few times, for a parent who paid and
//    closed the tab before the page could tell us.

type RzpPayment = {
  id: string;
  order_id: string;
  amount: number;
  method: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
};

const METHOD: Record<string, Doc<"payments">["method"]> = {
  upi: "upi",
  card: "card",
  netbanking: "bank",
  emi: "card",
};

/** Makes the order. Null when Razorpay isn't connected or there's no sum. */
export async function order(args: {
  amountPaise: number;
  receipt: string;
  name: string;
}): Promise<{ orderId: string; keyId: string; amountPaise: number } | null> {
  const k = keys();
  if (!k || args.amountPaise < 100) return null;
  const o = await rzp<{ id: string }>("orders", {
    method: "POST",
    body: {
      amount: args.amountPaise,
      currency: "INR",
      receipt: args.receipt.slice(0, 40),
      notes: { from: "Booking form", name: args.name.slice(0, 80) },
    },
  });
  return { orderId: o.id, keyId: k.id, amountPaise: args.amountPaise };
}

export const opened = internalMutation({
  args: {
    id: v.id("bookingRequests"),
    orderId: v.string(),
    amountPaise: v.number(),
  },
  handler: async (ctx, { id, orderId, amountPaise }) => {
    await ctx.db.patch("bookingRequests", id, {
      payOrderId: orderId,
      payAmountPaise: amountPaise,
    });
    // In case the page never gets to say it was paid.
    for (const min of [3, 15, 60, 24 * 60])
      await ctx.scheduler.runAfter(min * 60_000, internal.bookingPay.check, {
        orderId,
      });
  },
});

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function signed(text: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)),
  );
}

/** Compares without stopping at the first wrong letter. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The page says it was paid. Believed only with Razorpay's signature. */
export const confirm = action({
  args: {
    orderId: v.string(),
    paymentId: v.string(),
    signature: v.string(),
  },
  handler: async (ctx, a): Promise<{ paidPaise: number }> => {
    const k = keys();
    if (!k) throw new ConvexError("Payments aren't set up.");
    if (
      a.orderId.length > 60 ||
      a.paymentId.length > 60 ||
      !same(await signed(`${a.orderId}|${a.paymentId}`, k.secret), a.signature)
    )
      throw new ConvexError("That payment couldn't be checked.");
    let p = await rzp<RzpPayment>(`payments/${a.paymentId}`);
    if (p.order_id !== a.orderId)
      throw new ConvexError("That payment couldn't be checked.");
    // Held but not taken yet (an account set to capture by hand): take it,
    // so nothing is written down as paid before the money is ours.
    if (p.status === "authorized")
      p = await rzp<RzpPayment>(`payments/${p.id}/capture`, {
        method: "POST",
        body: { amount: p.amount, currency: "INR" },
      });
    if (p.status !== "captured")
      throw new ConvexError("That payment didn't go through.");
    await ctx.runMutation(internal.bookingPay.settle, {
      orderId: a.orderId,
      amountPaise: p.amount,
      method: p.method,
      razorpayPaymentId: p.id,
    });
    return { paidPaise: p.amount };
  },
});

/** Asks Razorpay whether the order was paid. */
export const check = internalAction({
  args: { orderId: v.string() },
  handler: async (ctx, { orderId }) => {
    if (!keys()) return null;
    const r = await rzp<{ items: RzpPayment[] }>(`orders/${orderId}/payments`);
    const p = r.items.find((x) => x.status === "captured");
    if (p)
      await ctx.runMutation(internal.bookingPay.settle, {
        orderId,
        amountPaise: p.amount,
        method: p.method,
        razorpayPaymentId: p.id,
      });
    return null;
  },
});

/** Money arrived. Writes the payment once, however many times it's called. */
export const settle = internalMutation({
  args: {
    orderId: v.string(),
    amountPaise: v.number(),
    method: v.string(),
    razorpayPaymentId: v.string(),
  },
  handler: async (ctx, a) => {
    const request = await ctx.db
      .query("bookingRequests")
      .withIndex("by_payOrder", (q) => q.eq("payOrderId", a.orderId))
      .unique();
    // The short form at /book keeps its orders in its own table.
    const quick = request
      ? null
      : await ctx.db
          .query("quickBookings")
          .withIndex("by_payOrder", (q) => q.eq("payOrderId", a.orderId))
          .unique();
    const r = request ?? quick;
    if (!r || r.paidPaymentId) return null;
    const via = a.method in METHOD || a.method === "" ? "" : ` (${a.method})`;
    // An advance on the lead. It moves to the stay when the request is
    // accepted, the same as an advance taken by the team.
    const paymentId = await ctx.db.insert("payments", {
      ref: await newPaymentRef(ctx),
      transId: a.razorpayPaymentId,
      enquiryId: r.enquiryId,
      customerId: r.enquiryId ? undefined : request?.customerId,
      amountPaise: a.amountPaise,
      method: METHOD[a.method] ?? "upi",
      paidOn: todayIst(),
      note: `Razorpay, paid on the booking form${via}`,
      razorpayPaymentId: a.razorpayPaymentId,
      createdBy: "booking form",
      createdByName: "Booking form",
    });
    const paid = { paidPaymentId: paymentId, paidPaise: a.amountPaise };
    if (request) await ctx.db.patch("bookingRequests", request._id, paid);
    else await ctx.db.patch("quickBookings", quick!._id, paid);
    if (r.enquiryId) await placeAdvance(ctx, paymentId);
    await ctx.scheduler.runAfter(0, internal.push.toAdmins, {
      title: `Paid ₹${(a.amountPaise / 100).toLocaleString("en-IN")}: ${request ? request.owner.name : quick!.name}`,
      body: request
        ? "Paid online on the booking form. Check the dates and accept the request."
        : "Paid online on the booking form. Call to confirm the booking.",
      tag: `request-paid-${r._id}`,
      url: request ? "/requests" : "/enquiries/leads",
    });
    return null;
  },
});
