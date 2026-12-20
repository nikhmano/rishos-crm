"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { diffDays } from "@/lib/day";

// Small pieces shared by the parent app's screens.

const TONE = {
  dog: "bg-pillar/15 text-pillar-ink",
  cat: "bg-white/10 text-ink",
  other: "bg-lawn/15 text-[#8fd08b]",
} as const;

/** A pet's initial in a soft disc, until we have their photo. */
export function PetFace({
  name,
  species,
  size = 48,
}: {
  name: string;
  species: keyof typeof TONE;
  size?: number;
}) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-heading font-semibold",
        TONE[species],
      )}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** "3 yrs", "7 months", "5 weeks". */
export function ageText(birth: string, base: string): string {
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = base.split("-").map(Number);
  const months = (ty - by) * 12 + (tm - bm) - (td < bd ? 1 : 0);
  if (months < 0) return "";
  if (months === 0) {
    const weeks = Math.floor(diffDays(birth, base) / 7);
    return weeks <= 1 ? "A few days old" : `${weeks} weeks`;
  }
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"}`;
  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? "yr" : "yrs"}`;
}

/** "12 Mar 2026" */
export function fullDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "Bruno", "Bruno and Coco", "Bruno, Coco and Max". */
export function joinNames(list: string[]): string {
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/** A plain heading over a part of the screen. */
export function Heading({
  children,
  aside,
}: {
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="font-heading text-[19px] font-semibold tracking-[-0.015em] text-ink">
        {children}
      </h2>
      {aside}
    </div>
  );
}

export function Shimmer({ className }: { className?: string }) {
  return (
    <div className={cn("animate-pulse rounded-2xl bg-surface-2", className)} />
  );
}
