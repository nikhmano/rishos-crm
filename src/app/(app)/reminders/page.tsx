import type { Metadata } from "next";
import { Reminders } from "@/components/app/reminders/reminders";

import { StaffGate } from "@/components/app/staff-gate";

export const metadata: Metadata = { title: "Reminders · Risho's Paw Lounge" };

export default function RemindersPage() {
  return (
    <StaffGate href="/reminders">
      <Reminders />
    </StaffGate>
  );
}
