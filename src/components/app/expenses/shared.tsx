"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { today } from "@/lib/day";
import { outline } from "../enquiries/shared";

export type Category =
  | "food"
  | "supplies"
  | "salary"
  | "rent"
  | "utilities"
  | "vet"
  | "repairs"
  | "marketing"
  | "other";

export const CATEGORIES: { value: Category; label: string }[] = [
  { value: "food", label: "Food" },
  { value: "supplies", label: "Supplies" },
  { value: "salary", label: "Salary" },
  { value: "rent", label: "Rent" },
  { value: "utilities", label: "Utilities" },
  { value: "vet", label: "Vet" },
  { value: "repairs", label: "Repairs" },
  { value: "marketing", label: "Marketing" },
  { value: "other", label: "Other" },
];
export const categoryLabel = (c: Category) =>
  CATEGORIES.find((x) => x.value === c)?.label ?? c;

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
export const monthStart = (iso: string) => `${iso.slice(0, 8)}01`;
export function monthEnd(iso: string) {
  const d = toDate(monthStart(iso));
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
}
export function shiftMonth(iso: string, n: number) {
  const d = toDate(monthStart(iso));
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
export const monthName = (iso: string, year = true) =>
  toDate(iso).toLocaleDateString("en-IN", {
    month: "long",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });

const arrow =
  "grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent";

/** This month, back, forward and the month's name, as on Payments. */
export function MonthNav({
  month,
  setMonth,
}: {
  month: string;
  setMonth: (m: string) => void;
}) {
  const thisMonth = monthStart(today());
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setMonth(thisMonth)}
        className={outline}
      >
        This month
      </button>
      <button
        type="button"
        aria-label="Previous month"
        onClick={() => setMonth(shiftMonth(month, -1))}
        className={arrow}
      >
        <ChevronLeft className="size-[18px]" />
      </button>
      <button
        type="button"
        aria-label="Next month"
        disabled={month >= thisMonth}
        onClick={() => setMonth(shiftMonth(month, 1))}
        className={arrow}
      >
        <ChevronRight className="size-[18px]" />
      </button>
      <h2 className="mr-3 ml-1 text-[18px] font-semibold tracking-[-0.01em] whitespace-nowrap text-ink">
        {monthName(month)}
      </h2>
    </div>
  );
}
