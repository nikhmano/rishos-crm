import type { Metadata } from "next";
import { Reminders } from "@/components/app/reminders/reminders";

export const metadata: Metadata = { title: "Reminders · Risho's Paw Lounge" };

export default function RemindersPage() {
  return <Reminders />;
}
