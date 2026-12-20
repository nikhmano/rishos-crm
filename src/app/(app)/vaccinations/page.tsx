import type { Metadata } from "next";
import { Vaccinations } from "@/components/app/vaccinations/vaccinations";

export const metadata: Metadata = {
  title: "Vaccinations · Risho's Paw Lounge",
};

export default function VaccinationsPage() {
  return <Vaccinations />;
}
