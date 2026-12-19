import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentStaff } from "@/lib/session";

/**
 * Owner-only screens (expenses, send notifications, reports).
 * Checked on the server, so a staff sign-in never gets the page at all.
 * The database checks again on every query.
 */
export async function AdminOnly({ children }: { children: ReactNode }) {
  const me = await currentStaff();
  if (!me) redirect("/");
  if (me.access !== "admin") redirect("/bookings");
  return children;
}
