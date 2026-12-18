import type { AuthConfig } from "convex/server";
import { env } from "./_generated/server";
import { STAFF_AUDIENCE, STAFF_ISSUER } from "./lib/staffToken";

// Staff: the Next.js app signs a short-lived token after a correct PIN.
// Customers (Clerk) get added here once their keys exist.
export default {
  providers: [
    {
      type: "customJwt",
      issuer: STAFF_ISSUER,
      applicationID: STAFF_AUDIENCE,
      jwks: env.STAFF_JWKS ?? "",
      algorithm: "ES256",
    },
  ],
} satisfies AuthConfig;
