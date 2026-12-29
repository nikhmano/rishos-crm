import { defineApp } from "convex/server";
import { v } from "convex/values";
import resend from "@convex-dev/resend/convex.config.js";

// Everything is optional so the database runs before each service is set up.
// Each module checks for the keys it needs.
const app = defineApp({
  env: {
    // Public key (JWKS as a data: URI) that checks staff sign-in tokens
    // issued by the Next.js app after someone enters their PIN.
    STAFF_JWKS: v.optional(v.string()),
    // Clerk Frontend API URL, for customer accounts later.
    CLERK_JWT_ISSUER_DOMAIN: v.optional(v.string()),
    // Public URL of the Next.js app, used in email links.
    SITE_URL: v.optional(v.string()),
    RAZORPAY_KEY_ID: v.optional(v.string()),
    RAZORPAY_KEY_SECRET: v.optional(v.string()),
    RAZORPAY_WEBHOOK_SECRET: v.optional(v.string()),
    // Shared with the website, which sends its free-visit leads here.
    WEBSITE_LEADS_SECRET: v.optional(v.string()),
    RESEND_API_KEY: v.optional(v.string()),
    // "Risho's Paw Lounge <hello@yourdomain>" from a domain verified in Resend.
    EMAIL_FROM: v.optional(v.string()),
    // "false" sends real emails. Anything else keeps Resend in test mode.
    RESEND_TEST_MODE: v.optional(v.string()),
    // Web push (VAPID) keys for notifications on parents' and staff phones.
    VAPID_PUBLIC_KEY: v.optional(v.string()),
    VAPID_PRIVATE_KEY: v.optional(v.string()),
    // "mailto:..." the push services can reach us on.
    VAPID_SUBJECT: v.optional(v.string()),
    // WhatsApp (Meta Cloud API). The token and number id send messages; the
    // verify token and app secret let Meta tell us when a parent replies.
    WHATSAPP_TOKEN: v.optional(v.string()),
    WHATSAPP_PHONE_NUMBER_ID: v.optional(v.string()),
    WHATSAPP_VERIFY_TOKEN: v.optional(v.string()),
    WHATSAPP_APP_SECRET: v.optional(v.string()),
    // The AI assistant on the Internal reporting menu (Claude API).
    ANTHROPIC_API_KEY: v.optional(v.string()),
  },
});

app.use(resend);

export default app;
