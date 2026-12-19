import type { Metadata } from "next";
import { Bookings } from "@/components/app/bookings/board";

export const metadata: Metadata = { title: "Lounge · Risho's Paw Lounge" };

// /bookings                       Manage
// /bookings/kennel[/day|week|month][/YYYY-MM-DD]
// /bookings/table
// /bookings/<booking id>          opens that stay
export default function BookingsPage() {
  return <Bookings />;
}
