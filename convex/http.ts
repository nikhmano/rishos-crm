import { httpRouter } from "convex/server";
import { env, httpAction } from "./_generated/server";
import { internal } from "./_generated/api";

const http = httpRouter();

async function signatureOk(body: string, signature: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(body),
  );
  const hex = [...new Uint8Array(mac)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  if (hex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++)
    diff |= hex.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

// Razorpay calls this when a QR code or payment link is paid. We don't trust
// what it says: it only tells us which request to look at, and check() asks
// Razorpay itself. Set the webhook in the Razorpay dashboard to
// <convex site url>/razorpay/webhook with the events qr_code.credited and
// payment_link.paid, and put the same secret in RAZORPAY_WEBHOOK_SECRET.
http.route({
  path: "/razorpay/webhook",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return new Response("Not set up", { status: 503 });
    const body = await req.text();
    const signature = req.headers.get("x-razorpay-signature") ?? "";
    if (!(await signatureOk(body, signature, secret)))
      return new Response("Bad signature", { status: 401 });

    let razorpayId: string | undefined;
    try {
      const event = JSON.parse(body) as {
        payload?: {
          qr_code?: { entity?: { id?: string } };
          payment_link?: { entity?: { id?: string } };
        };
      };
      razorpayId =
        event.payload?.qr_code?.entity?.id ??
        event.payload?.payment_link?.entity?.id;
    } catch {
      return new Response("Bad body", { status: 400 });
    }
    if (razorpayId) {
      const id = await ctx.runQuery(internal.razorpay.byRazorpayId, {
        razorpayId,
      });
      if (id)
        await ctx.scheduler.runAfter(0, internal.razorpay.check, {
          id,
          once: true,
        });
    }
    return new Response("ok");
  }),
});

// The website sends each free-visit lead here, with the shared secret.
http.route({
  path: "/website/lead",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = env.WEBSITE_LEADS_SECRET;
    if (!secret) return new Response("Not set up", { status: 503 });
    const given = req.headers.get("x-website-secret") ?? "";
    let diff = given.length ^ secret.length;
    for (let i = 0; i < Math.min(given.length, secret.length); i++)
      diff |= given.charCodeAt(i) ^ secret.charCodeAt(i);
    if (diff !== 0) return new Response("Wrong secret", { status: 401 });
    let lead: Record<string, unknown>;
    try {
      lead = (await req.json()) as Record<string, unknown>;
    } catch {
      return new Response("Bad body", { status: 400 });
    }
    const str = (k: string, max = 200) =>
      typeof lead[k] === "string" && lead[k]
        ? (lead[k] as string).slice(0, max)
        : undefined;
    const leadId = str("leadId");
    if (!leadId) return new Response("No lead", { status: 400 });
    await ctx.runMutation(internal.enquiries.fromWebsite, {
      leadId,
      parentName: str("parentName"),
      phone: str("phone"),
      email: str("email"),
      petName: str("petName"),
      petType: str("petType"),
      petWeight: str("petWeight"),
      breed: str("breed"),
      service: str("service"),
      stayFrom: str("stayFrom"),
      stayTo: str("stayTo"),
      about: str("about", 500),
      page: str("page"),
      utmSource: str("utmSource"),
      utmMedium: str("utmMedium"),
      utmCampaign: str("utmCampaign"),
      visitDate: str("visitDate"),
      visitTime: str("visitTime"),
    });
    return new Response("ok");
  }),
});

export default http;
