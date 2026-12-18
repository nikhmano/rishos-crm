import type { Metadata } from "next";
import { Payments } from "@/components/app/payments/payments";

export const metadata: Metadata = { title: "Payments · Risho's Paw Lounge" };

export default function PaymentsPage() {
  return <Payments />;
}
