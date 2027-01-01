import { Suspense } from "react";
import type { Metadata } from "next";
import { MetaPixel } from "@/components/meta-pixel";
import { PublicConvex } from "@/components/public-convex";
import { QuickBookForm } from "@/components/quick-book/form";

export const metadata: Metadata = {
  title: "Book · Risho's Paw Lounge",
  description:
    "Book boarding, day care, grooming, a vaccination or a birthday party for your pet at Risho's Paw Lounge, Kengeri.",
};

export default function BookPage() {
  return (
    <PublicConvex>
      <MetaPixel />
      {/* The form reads today's date, so it renders on each visit, not ahead of time. */}
      <Suspense fallback={<div className="min-h-[100dvh] bg-[#f5f0e2]" />}>
        <QuickBookForm />
      </Suspense>
    </PublicConvex>
  );
}
