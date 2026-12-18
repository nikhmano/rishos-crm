import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";

type Ctx = QueryCtx | MutationCtx;
export type Role = Doc<"users">["role"];

/** The signed-in user's row, or null if signed out or not yet stored. */
export async function getCurrentUser(ctx: Ctx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireUser(ctx: Ctx): Promise<Doc<"users">> {
  const user = await getCurrentUser(ctx);
  if (!user) throw new ConvexError("You need to sign in.");
  if (!user.active) throw new ConvexError("This account has been deactivated.");
  return user;
}

export async function requireRole(ctx: Ctx, roles: Role[]): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (!roles.includes(user.role)) {
    throw new ConvexError("You don't have access to this.");
  }
  return user;
}

export const isStaffRole = (role: Role) => role === "owner" || role === "staff";
