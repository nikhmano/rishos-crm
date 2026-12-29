import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { Bookings } from "@/components/app/bookings/board";

export const metadata: Metadata = { title: "Kennels · Risho's Paw Lounge" };

// /kennels[/day|week|month][/YYYY-MM-DD]: the kennel board from the Lounge.
export default function KennelsPage() {
  return (
    <AdminOnly>
      <Bookings kennels />
    </AdminOnly>
  );
}
