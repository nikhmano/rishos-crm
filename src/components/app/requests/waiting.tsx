"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { ChevronRight } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";

/** On Home, only while someone's booking request is waiting for an answer. */
export function RequestsWaiting({ className }: { className?: string }) {
  const n = useQuery(api.bookingRequests.waiting);
  if (!n) return null;
  return (
    <Link
      href="/requests"
      className={cn(
        "flex min-h-14 items-center justify-between gap-3 rounded-[22px] bg-sunflower px-6 text-[15.5px] font-semibold text-black transition-colors hover:bg-[#f5cd4f] sm:px-8 print:hidden",
        className,
      )}
    >
      {n === 1 ? "1 booking request" : `${n} booking requests`} waiting
      <ChevronRight className="size-5" />
    </Link>
  );
}
