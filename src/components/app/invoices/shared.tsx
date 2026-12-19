"use client";

import { cn } from "@/lib/utils";

export type InvoiceState = "draft" | "unpaid" | "part paid" | "paid" | "void";

export const STATES: { value: InvoiceState; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "unpaid", label: "Unpaid" },
  { value: "part paid", label: "Part paid" },
  { value: "paid", label: "Paid" },
  { value: "void", label: "Void" },
];

const TONE: Record<InvoiceState, string> = {
  draft: "bg-surface-2 text-ink-soft",
  unpaid: "bg-terracotta/15 text-terracotta",
  "part paid": "bg-sunflower/15 text-sunflower",
  paid: "bg-lawn/15 text-lawn",
  void: "bg-surface-2 text-ink-soft line-through",
};

/** "#0007" */
export const invoiceNo = (n: number) => `#${String(n).padStart(4, "0")}`;

export function StatePill({ state }: { state: InvoiceState }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap",
        TONE[state],
      )}
    >
      {STATES.find((s) => s.value === state)?.label ?? state}
    </span>
  );
}
