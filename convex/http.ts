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

export default http;
