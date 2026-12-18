import { defineApp } from "convex/server";
import { v } from "convex/values";
import resend from "@convex-dev/resend/convex.config.js";

const app = defineApp({
  env: {
    // Clerk Frontend API URL, e.g. https://verb-noun-00.clerk.accounts.dev
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    // Comma-separated emails that become "owner" on first sign-in.
    OWNER_EMAILS: v.string(),
    // Public URL of the Next.js app, used in email links.
    SITE_URL: v.string(),
    RAZORPAY_KEY_ID: v.string(),
    RAZORPAY_KEY_SECRET: v.string(),
    RAZORPAY_WEBHOOK_SECRET: v.string(),
    RESEND_API_KEY: v.string(),
    // "Business Name <bookings@yourdomain.com>" — must be a domain verified in Resend.
    EMAIL_FROM: v.string(),
    // "false" to send real emails. Anything else keeps Resend in test mode.
    RESEND_TEST_MODE: v.optional(v.string()),
  },
});

app.use(resend);

export default app;
