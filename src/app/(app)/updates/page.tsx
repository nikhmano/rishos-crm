import type { Metadata } from "next";
import { Suspense } from "react";
import { Updates } from "@/components/app/updates/updates";

export const metadata: Metadata = { title: "Updates · Risho's Paw Lounge" };

export default function UpdatesPage() {
  // Updates reads the open chat from the address.
  return (
    <Suspense>
      <Updates />
    </Suspense>
  );
}
