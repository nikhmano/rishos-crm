import type { Metadata } from "next";
import { Refunds } from "@/components/app/refunds/refunds";

export const metadata: Metadata = { title: "Refunds · Risho's Paw Lounge" };

export default function RefundsPage() {
  return <Refunds />;
}
