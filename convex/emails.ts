import { Resend } from "@convex-dev/resend";
import { components } from "./_generated/api";
import { env, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { formatInr } from "./lib/money";
import { readSettings } from "./settings";

let client: Resend | null = null;
function resend(): Resend {
  client ??= new Resend(components.resend, {
    testMode: env.RESEND_TEST_MODE !== "false",
  });
  return client;
}

function escape(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Plain, readable layout. No images, no tracking pixels. */
function layout(business: string, heading: string, body: string, cta?: { label: string; href: string }) {
  const button = cta
    ? `<p style="margin:28px 0 8px"><a href="${cta.href}" style="background:#1f3a2e;color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:600;display:inline-block">${escape(cta.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f6f4ef;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1b19">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border:1px solid #e7e3da;border-radius:12px">
<tr><td style="padding:28px 28px 8px;font-size:13px;color:#6b665c;letter-spacing:.02em">${escape(business)}</td></tr>
<tr><td style="padding:0 28px 28px">
<h1 style="font-size:20px;line-height:1.3;margin:6px 0 14px">${escape(heading)}</h1>
<div style="font-size:15px;line-height:1.6">${body}</div>${button}
</td></tr></table>
<p style="font-size:12px;color:#8a8478;margin-top:16px">You're getting this because you have a booking with ${escape(business)}.</p>
</td></tr></table></body></html>`;
}

function stayLines(booking: Doc<"bookings">, service: Doc<"services"> | null, petNames: string[]) {
  return `<table style="font-size:14px;border-collapse:collapse;margin:8px 0">
<tr><td style="color:#6b665c;padding:3px 16px 3px 0">Pets</td><td>${escape(petNames.join(", "))}</td></tr>
<tr><td style="color:#6b665c;padding:3px 16px 3px 0">Service</td><td>${escape(service?.name ?? "")}</td></tr>
<tr><td style="color:#6b665c;padding:3px 16px 3px 0">Drop-off</td><td>${fmtDate(booking.checkIn)}</td></tr>
<tr><td style="color:#6b665c;padding:3px 16px 3px 0">Pick-up</td><td>${fmtDate(booking.checkOut)}</td></tr>
<tr><td style="color:#6b665c;padding:3px 16px 3px 0">Total</td><td>${formatInr(booking.totalPaise)}</td></tr>
</table>`;
}

async function context(ctx: MutationCtx, booking: Doc<"bookings">) {
  const [settings, service, customer, pets] = await Promise.all([
    readSettings(ctx),
    ctx.db.get("services", booking.serviceId),
    ctx.db.get("users", booking.customerId),
    Promise.all(booking.petIds.map((id) => ctx.db.get("pets", id))),
  ]);
  const petNames = pets.filter((p) => p !== null).map((p) => p.name);
  const link = `${env.SITE_URL.replace(/\/$/, "")}/bookings/${booking._id}`;
  return { settings, service, customer, petNames, link };
}

export async function emailNewRequest(ctx: MutationCtx, booking: Doc<"bookings">) {
  const { settings, service, customer, petNames, link } = await context(ctx, booking);
  const owners = await ctx.db
    .query("users")
    .withIndex("by_role", (q) => q.eq("role", "owner"))
    .take(20);
  const to = owners.filter((o) => o.active && o.email).map((o) => o.email);
  if (to.length === 0) return;
  for (const addr of to) {
    await resend().sendEmail(ctx, {
      from: env.EMAIL_FROM,
      to: addr,
      subject: `New booking request from ${customer?.name ?? "a customer"}`,
      html: layout(
        settings.businessName,
        "New booking request",
        `<p>${escape(customer?.name ?? "A customer")} has asked to book a stay.</p>${stayLines(booking, service, petNames)}`,
        { label: "Review request", href: link },
      ),
    });
  }
}

export async function emailApproved(ctx: MutationCtx, booking: Doc<"bookings">) {
  const { settings, service, customer, petNames, link } = await context(ctx, booking);
  if (!customer?.email) return;
  await resend().sendEmail(ctx, {
    from: env.EMAIL_FROM,
    to: customer.email,
    subject: `Your booking is approved — pay to confirm`,
    html: layout(
      settings.businessName,
      `Good news, ${escape(customer.name.split(" ")[0])}. We have room.`,
      `<p>Your request is approved. Pay online to lock in the dates.</p>${stayLines(booking, service, petNames)}`,
      { label: "Pay and confirm", href: link },
    ),
  });
}

export async function emailDeclined(ctx: MutationCtx, booking: Doc<"bookings">) {
  const { settings, service, customer, petNames } = await context(ctx, booking);
  if (!customer?.email) return;
  const reason = booking.declineReason
    ? `<p><strong>Note from us:</strong> ${escape(booking.declineReason)}</p>`
    : "";
  await resend().sendEmail(ctx, {
    from: env.EMAIL_FROM,
    to: customer.email,
    subject: `We can't take this booking`,
    html: layout(
      settings.businessName,
      "Sorry, we can't take this one",
      `<p>We weren't able to accept your request for these dates.</p>${reason}${stayLines(booking, service, petNames)}${settings.phone ? `<p>Call us on ${escape(settings.phone)} and we'll try to find another slot.</p>` : ""}`,
    ),
  });
}

export async function emailPaid(ctx: MutationCtx, booking: Doc<"bookings">, payment: Doc<"payments">) {
  const { settings, service, customer, petNames, link } = await context(ctx, booking);
  if (!customer?.email) return;
  await resend().sendEmail(ctx, {
    from: env.EMAIL_FROM,
    to: customer.email,
    subject: `Booking confirmed — ${petNames.join(" & ")}`,
    html: layout(
      settings.businessName,
      "You're all set",
      `<p>We've received ${formatInr(payment.amountPaise)}. Payment ID: <code>${escape(payment.razorpayPaymentId ?? "")}</code></p>${stayLines(booking, service, petNames)}<p>Drop-off from ${settings.checkInTime}. Pick-up by ${settings.checkOutTime}.</p>`,
      { label: "View booking", href: link },
    ),
  });
}
