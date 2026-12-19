import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Home } from "@/components/app/home";
import { currentStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Home · Risho's Paw Lounge" };

// Home is for owners. Everyone else starts on Lounge.
export default async function HomePage() {
  const me = await currentStaff();
  if (me && me.access !== "admin") redirect("/bookings");
  return <Home />;
}
