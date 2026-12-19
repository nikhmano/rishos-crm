import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicConvex } from "@/components/public-convex";
import { ParentSheet } from "@/components/sheet/parent";

export const metadata: Metadata = {
  title: "Admission form · Risho's Paw Lounge",
  robots: { index: false, follow: false },
};

export default function AdmissionPage() {
  return (
    <PublicConvex>
      <Suspense fallback={<div className="min-h-[100dvh] bg-app" />}>
        <ParentSheet />
      </Suspense>
    </PublicConvex>
  );
}
