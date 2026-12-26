import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { Invoices } from "@/components/app/invoices/invoices";

export const metadata: Metadata = { title: "Invoices · Risho's Paw Lounge" };

export default function InvoicesPage() {
  return (
    <Suspense fallback={null}>
      <AdminOnly>
        <Invoices />
      </AdminOnly>
    </Suspense>
  );
}
