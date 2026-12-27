import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { Requests } from "@/components/app/requests/requests";

export const metadata: Metadata = {
  title: "Booking requests · Risho's Paw Lounge",
};

export default function RequestsPage() {
  return (
    <AdminOnly>
      <Requests />
    </AdminOnly>
  );
}
