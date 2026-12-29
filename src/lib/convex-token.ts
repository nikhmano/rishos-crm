import "server-only";
import {
  createPrivateKey,
  sign,
  type JsonWebKey,
  type KeyObject,
} from "node:crypto";
import type { StaffMember } from "@/lib/staff";

// Must match convex/lib/staffToken.ts.
const ISSUER = "https://staff.rishospawlounge.app";
const AUDIENCE = "rishos-paw-lounge";
const KEY_ID = "staff-1";
const LIFETIME_S = 60 * 60;

let key: KeyObject | null = null;
function privateKey(): KeyObject {
  if (key) return key;
  const raw = process.env.STAFF_JWT_PRIVATE_JWK;
  if (!raw) throw new Error("STAFF_JWT_PRIVATE_JWK must be set in .env.local");
  key = createPrivateKey({ key: JSON.parse(raw) as JsonWebKey, format: "jwk" });
  return key;
}

const b64 = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** A one-hour ES256 token that tells Convex who is signed in and what they can see. */
export function convexTokenFor(member: StaffMember, nowS: number): string {
  const head = b64({ alg: "ES256", typ: "JWT", kid: KEY_ID });
  const body = b64({
    iss: ISSUER,
    aud: AUDIENCE,
    sub: member.id,
    name: member.name,
    access: member.access,
    // Job title. Only used to tell a doctor from the rest of the team.
    role: member.role,
    iat: nowS,
    exp: nowS + LIFETIME_S,
  });
  const signature = sign("sha256", Buffer.from(`${head}.${body}`), {
    key: privateKey(),
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  return `${head}.${body}.${signature}`;
}

/**
 * A one-hour token for a pet parent. Same key and issuer as staff, but
 * access "parent", so Convex's staff checks always turn it away. The subject
 * is the parent's link secret: Convex hashes it and looks the link up on
 * every call, so turning a link off takes effect at once.
 */
export function parentConvexToken(linkSecret: string, nowS: number): string {
  const head = b64({ alg: "ES256", typ: "JWT", kid: KEY_ID });
  const body = b64({
    iss: ISSUER,
    aud: AUDIENCE,
    sub: linkSecret,
    access: "parent",
    iat: nowS,
    exp: nowS + LIFETIME_S,
  });
  const signature = sign("sha256", Buffer.from(`${head}.${body}`), {
    key: privateKey(),
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  return `${head}.${body}.${signature}`;
}
