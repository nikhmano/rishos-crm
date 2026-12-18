import { redirect } from "next/navigation";

// New bookings open as a panel on the board.
export default function NewBookingPage() {
  redirect("/bookings");
}
