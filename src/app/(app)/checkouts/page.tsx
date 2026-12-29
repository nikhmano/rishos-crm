import type { Metadata } from "next";
import { Checkouts } from "@/components/app/checkouts/checkouts";
import { StaffGate } from "@/components/app/staff-gate";

export const metadata: Metadata = {
  title: "Check in / out · Risho's Paw Lounge",
};

// Owners run the desk. The doctor comes here only to approve check-outs.
export default function CheckoutsPage() {
  return (
    <StaffGate href="/checkouts">
      <Checkouts />
    </StaffGate>
  );
}
