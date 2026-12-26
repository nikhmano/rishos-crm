import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { InvoiceView } from "@/components/app/invoices/view";

export const metadata: Metadata = { title: "Invoice · Risho's Paw Lounge" };

export default function InvoicePage() {
  return (
    <Suspense fallback={null}>
      <AdminOnly>
        <InvoiceView />
      </AdminOnly>
    </Suspense>
  );
}
