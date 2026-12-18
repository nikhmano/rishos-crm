import type { Metadata } from "next";
import { Leads } from "@/components/app/enquiries/leads";

export const metadata: Metadata = { title: "Leads · Risho's Paw Lounge" };

export default function LeadsPage() {
  return <Leads />;
}
