import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicConvex } from "@/components/public-convex";
import { EnquiryForm } from "@/components/enquiry-form";

export const metadata: Metadata = {
  title: "Book a free visit · Risho's Paw Lounge",
  description:
    "Come and see where your pet will stay. Book a free visit.",
};

export default function EnquiryFormPage() {
  return (
    <PublicConvex>
      {/* The form reads today's date, so it renders on each visit, not ahead of time. */}
      <Suspense fallback={<div className="min-h-[100dvh] bg-app" />}>
        <EnquiryForm />
      </Suspense>
    </PublicConvex>
  );
}
