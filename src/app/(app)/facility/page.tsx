import type { Metadata } from "next";
import { Tasks } from "@/components/app/tasks/board";

export const metadata: Metadata = {
  title: "Facility tasks · Risho's Paw Lounge",
};

export default function FacilityPage() {
  return <Tasks kind="facility" />;
}
