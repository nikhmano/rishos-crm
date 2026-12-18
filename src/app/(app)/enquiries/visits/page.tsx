import type { Metadata } from "next";
import { Visits } from "@/components/app/enquiries/visits";

export const metadata: Metadata = { title: "Visits · Risho's Paw Lounge" };

export default function VisitsPage() {
  return <Visits />;
}
