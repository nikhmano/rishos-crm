import "server-only";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { StaffMember } from "@/lib/staff";

/**
 * Someone added from the People page, in the same shape as the fixed team
 * list, or null if there's no such person (or they were taken off).
 * Admins see everything; everyone else gets the daily-work view.
 */
export async function addedMember(id: string): Promise<StaffMember | null> {
  if (!/^[a-z0-9]{20,}$/.test(id)) return null;
  const m = await fetchQuery(api.team.face, { id });
  if (!m) return null;
  return {
    id: m.id,
    name: m.name,
    role: m.role,
    access: m.access,
    photo: m.photo ?? undefined,
    tone: "sunflower",
  };
}
