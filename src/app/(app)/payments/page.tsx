import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { Payments } from "@/components/app/payments/payments";

export const metadata: Metadata = { title: "Payments · Risho's Paw Lounge" };

export default function PaymentsPage() {
  return (
    <AdminOnly>
      <Payments />
    </AdminOnly>
  );
}
