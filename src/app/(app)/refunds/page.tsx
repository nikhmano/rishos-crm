import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { Refunds } from "@/components/app/refunds/refunds";

export const metadata: Metadata = { title: "Refunds · Risho's Paw Lounge" };

export default function RefundsPage() {
  return (
    <Suspense fallback={null}>
      <AdminOnly>
        <Refunds />
      </AdminOnly>
    </Suspense>
  );
}
