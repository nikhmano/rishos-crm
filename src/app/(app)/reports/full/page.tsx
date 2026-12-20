import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminOnly } from "@/components/app/admin-only";
import { FullReport } from "@/components/app/reports/full";

export const metadata: Metadata = {
  title: "Business report · Risho's Paw Lounge",
};

export default function FullReportPage() {
  return (
    <Suspense fallback={null}>
      <AdminOnly>
        <FullReport />
      </AdminOnly>
    </Suspense>
  );
}
