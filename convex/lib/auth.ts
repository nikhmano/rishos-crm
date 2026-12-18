import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx, ActionCtx } from "../_generated/server";
import { STAFF_ISSUER } from "./staffToken";

type Ctx = QueryCtx | MutationCtx | ActionCtx;

export type Access = "admin" | "staff";
export type Staff = { id: string; name: string; access: Access };

/** The signed-in team member, or null. Only tokens our own app signed count. */
export async function getStaff(ctx: Ctx): Promise<Staff | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || identity.issuer !== STAFF_ISSUER) return null;
  const access = identity.access;
  if (access !== "admin" && access !== "staff") return null;
  return { id: identity.subject, name: identity.name ?? identity.subject, access };
}

export async function requireStaff(ctx: Ctx): Promise<Staff> {
  const staff = await getStaff(ctx);
  if (!staff) throw new ConvexError("Your session ended. Sign in again.");
  return staff;
}

export async function requireAdmin(ctx: Ctx): Promise<Staff> {
  const staff = await requireStaff(ctx);
  if (staff.access !== "admin") throw new ConvexError("Only admins can do that.");
  return staff;
}
