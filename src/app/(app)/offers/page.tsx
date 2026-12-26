import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { Offers } from "@/components/app/offers/offers";

export const metadata: Metadata = { title: "Offers · Risho's Paw Lounge" };

export default function OffersPage() {
  return (
    <Suspense fallback={null}>
      <AdminOnly>
        <Offers />
      </AdminOnly>
    </Suspense>
  );
}
