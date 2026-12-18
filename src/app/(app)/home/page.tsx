import type { Metadata } from "next";
import { Home } from "@/components/app/home";

export const metadata: Metadata = { title: "Home · Risho's Paw Lounge" };

export default function HomePage() {
  return <Home />;
}
