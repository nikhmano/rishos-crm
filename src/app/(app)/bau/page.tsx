import type { Metadata } from "next";
import { Bau } from "@/components/app/bau/bau";

export const metadata: Metadata = { title: "BAU · Risho's Paw Lounge" };

export default function BauPage() {
  return <Bau />;
}
