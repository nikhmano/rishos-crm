import type { Metadata } from "next";
import { Tasks } from "@/components/app/tasks/board";

export const metadata: Metadata = { title: "Pet care · Risho's Paw Lounge" };

export default function PetCarePage() {
  return <Tasks kind="pet" />;
}
