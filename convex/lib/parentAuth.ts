import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { STAFF_ISSUER } from "./staffToken";

type Ctx = QueryCtx | MutationCtx;

/** SHA-256 of a link secret, as hex. Only this is ever stored. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A fresh link secret: 32 random bytes, base64url (43 characters). */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export type Parent = { customer: Doc<"customers">; link: Doc<"parentLinks"> };

/**
 * The pet parent behind this request, or null. The Next.js app signs a token
 * with access "parent" whose subject is the parent's link secret; we look the
 * link up by its hash every time, so turning a link off works at once.
 */
export async function getParent(ctx: Ctx): Promise<Parent | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || identity.issuer !== STAFF_ISSUER || identity.access !== "parent") return null;
  if (!TOKEN_SHAPE.test(identity.subject)) return null;
  const tokenHash = await hashToken(identity.subject);
  const link = await ctx.db
    .query("parentLinks")
    .withIndex("by_hash", (q) => q.eq("tokenHash", tokenHash))
    .unique();
  if (!link || link.revoked) return null;
  const customer = await ctx.db.get("customers", link.customerId);
  if (!customer) return null;
  return { customer, link };
}

export async function requireParent(ctx: Ctx): Promise<Parent> {
  const parent = await getParent(ctx);
  if (!parent) throw new ConvexError("This link isn't working any more. Ask us for a new one.");
  return parent;
}
