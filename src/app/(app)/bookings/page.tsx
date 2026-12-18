import type { Metadata } from "next";
import { Bookings } from "@/components/app/bookings/board";

export const metadata: Metadata = { title: "Bookings · Risho's Paw Lounge" };

export default function BookingsPage() {
  return <Bookings />;
}
