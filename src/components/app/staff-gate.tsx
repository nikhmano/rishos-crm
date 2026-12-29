import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentStaff } from "@/lib/session";
import { screensFor } from "@/lib/staff";

/**
 * Lets in only the people whose menu has this page. Checked on the server,
 * so typing the address does not get around the menu.
 */
export async function StaffGate({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  const me = await currentStaff();
  if (!me) redirect("/");
  const mine = screensFor(me);
  if (mine && !mine.includes(href)) redirect("/home");
  return children;
}
