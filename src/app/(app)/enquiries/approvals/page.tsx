import type { Metadata } from "next";
import { Approvals } from "@/components/app/enquiries/approvals";

export const metadata: Metadata = { title: "Approvals · Risho's Paw Lounge" };

export default function ApprovalsPage() {
  return <Approvals />;
}
