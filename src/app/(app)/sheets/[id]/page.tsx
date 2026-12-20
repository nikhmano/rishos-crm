import type { Metadata } from "next";
import { TeamSheet } from "@/components/sheet/team";

export const metadata: Metadata = {
  title: "Admission sheet · Risho's Paw Lounge",
};

export default function SheetPage() {
  return <TeamSheet />;
}
