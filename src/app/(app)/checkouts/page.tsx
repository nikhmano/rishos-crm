import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { Checkouts } from "@/components/app/checkouts/checkouts";

export const metadata: Metadata = { title: "Check in / out · Risho's Paw Lounge" };

export default function CheckoutsPage() {
  return (
    <AdminOnly>
      <Checkouts />
    </AdminOnly>
  );
}
