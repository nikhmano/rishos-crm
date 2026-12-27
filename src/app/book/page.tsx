import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicConvex } from "@/components/public-convex";
import { BookingForm } from "@/components/booking-form/form";

export const metadata: Metadata = {
  title: "Book a stay · Risho's Paw Lounge",
  description:
    "Ask for boarding, day care or pool time for your pet at Risho's Paw Lounge, Kengeri.",
};

export default function BookPage() {
  return (
    <PublicConvex>
      {/* The form reads today's date, so it renders on each visit, not ahead of time. */}
      <Suspense fallback={<div className="min-h-[100dvh] bg-app" />}>
        <BookingForm />
      </Suspense>
    </PublicConvex>
  );
}
