import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { ReportPrint } from "@/components/app/reports/print";

export const metadata: Metadata = {
  title: "Business report · Risho's Paw Lounge",
};

export default function ReportPrintPage() {
  return (
    <Suspense fallback={null}>
      <AdminOnly>
        <ReportPrint />
      </AdminOnly>
    </Suspense>
  );
}
