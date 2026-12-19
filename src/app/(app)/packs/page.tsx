import type { Metadata } from "next";
import { Packs } from "@/components/app/packs/packs";

export const metadata: Metadata = { title: "Packs · Risho's Paw Lounge" };

export default function PacksPage() {
  return <Packs />;
}
