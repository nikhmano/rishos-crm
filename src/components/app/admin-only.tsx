import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentStaff } from "@/lib/session";

/**
 * Money screens (payments, invoices, refunds, offers, expenses, reports).
 * Checked on the server, so a staff sign-in never gets the page at all.
 * The database checks again on every query.
 */
export async function AdminOnly({ children }: { children: ReactNode }) {
  const me = await currentStaff();
  if (!me) redirect("/");
  if (me.access !== "admin") redirect("/home");
  return children;
}
