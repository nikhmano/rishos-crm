import type { Metadata } from "next";
import { Payments } from "@/components/app/payments/payments";

import { StaffGate } from "@/components/app/staff-gate";

export const metadata: Metadata = { title: "Money · Risho's Paw Lounge" };

export default function PaymentsPage() {
  return (
    <StaffGate href="/payments">
      <Payments />
    </StaffGate>
  );
}
