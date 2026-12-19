import type { Metadata } from "next";
import { Meds } from "@/components/app/meds/meds";

export const metadata: Metadata = { title: "Meds · Risho's Paw Lounge" };

export default function MedsPage() {
  return <Meds />;
}
