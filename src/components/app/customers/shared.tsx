"use client";

import { useState, type ReactNode } from "react";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { dayMonth, diffDays, today } from "@/lib/day";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { field } from "../kit";
import { toDate, toIso, unroll } from "../enquiries/shared";

/* ------------------------------------------------------------------ */
/* Vaccines                                                            */
/* ------------------------------------------------------------------ */

export const DOG_VACCINES = [
  "DHPPi",
  "Rabies",
  "Kennel Cough",
  "Lepto",
  "Corona",
];
export const CAT_VACCINES = ["Tricat", "Rabies"];

export function vaccinesFor(species: "dog" | "cat" | "other") {
  if (species === "dog") return DOG_VACCINES;
  if (species === "cat") return CAT_VACCINES;
  return [...DOG_VACCINES, "Tricat"];
}

export type ShotState = "valid" | "soon" | "overdue";

/** Valid, due within 30 days, or past its due date. */
export function shotState(
  dueOn: string | undefined,
  base = today(),
): ShotState {
  if (!dueOn) return "valid";
  const d = diffDays(base, dueOn);
  if (d < 0) return "overdue";
  if (d <= 30) return "soon";
  return "valid";
}

type Shot = { vaccine: string; dueOn?: string };

/** The newest shot of each vaccine. An older Rabies shot stops counting once a new one is saved. */
export function latestShots<T extends Shot>(shots: T[]): T[] {
  const best = new Map<string, T>();
  for (const s of shots) {
    const key = s.vaccine.trim().toLowerCase();
    const have = best.get(key);
    if (!have || (s.dueOn ?? "") > (have.dueOn ?? "")) best.set(key, s);
  }
  return [...best.values()];
}

export type Summary = { text: string; tone: "none" | ShotState };

/** One line for the table: "Up to date", "Rabies due 21 Jan", "Rabies overdue". */
export function vaccineSummary(shots: Shot[], base = today()): Summary {
  if (shots.length === 0) return { text: "None saved", tone: "none" };
  const due = latestShots(shots)
    .filter((s) => s.dueOn)
    .sort((a, b) => a.dueOn!.localeCompare(b.dueOn!));
  const first = due[0];
  if (!first) return { text: "Up to date", tone: "valid" };
  const state = shotState(first.dueOn, base);
  if (state === "overdue")
    return { text: `${first.vaccine} overdue`, tone: "overdue" };
  if (state === "soon")
    return {
      text: `${first.vaccine} due ${dayMonth(first.dueOn!)}`,
      tone: "soon",
    };
  return { text: "Up to date", tone: "valid" };
}

export const TONE_TEXT: Record<Summary["tone"], string> = {
  none: "text-ink-soft/50",
  valid: "text-ink-soft",
  soon: "text-sunflower",
  overdue: "text-terracotta",
};

/* ------------------------------------------------------------------ */
/* Dates and words                                                     */
/* ------------------------------------------------------------------ */

/** "21 Jan", or "21 Jan 2025" when it isn't this year. */
export function dateText(iso: string, base = today()): string {
  if (iso.slice(0, 4) === base.slice(0, 4)) return dayMonth(iso);
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Same day next year. 29 Feb becomes 28 Feb. */
export function addYear(iso: string): string {
  const [y, m, d] = iso.split("-");
  const day = m === "02" && d === "29" ? "28" : d;
  return `${Number(y) + 1}-${m}-${day}`;
}

/** "3 yrs", "8 months", "2 weeks". */
export function ageText(birth: string, base = today()): string {
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = base.split("-").map(Number);
  const months = (ty - by) * 12 + (tm - bm) - (td < bd ? 1 : 0);
  if (months < 0) return "Not born yet";
  if (months === 0) {
    const weeks = Math.floor(diffDays(birth, base) / 7);
    return weeks <= 1 ? "Newborn" : `${weeks} weeks`;
  }
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"}`;
  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? "yr" : "yrs"}`;
}

export const speciesWord = (s: "dog" | "cat" | "other") =>
  s === "dog" ? "Dog" : s === "cat" ? "Cat" : "Other";

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

/** A titled stretch of the profile. Sections are split by a line, never boxed. */
export function Section({
  title,
  action,
  icon: Icon,
  tone = "bg-sunflower/12 text-sunflower",
  children,
}: {
  title: string;
  action?: ReactNode;
  /** A line icon in a small tinted circle beside the title. */
  icon?: LucideIcon;
  tone?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line px-6 py-7">
      <div className="mb-5 flex h-8 items-center justify-between gap-3">
        <h3 className="flex items-center gap-2.5 text-[15px] font-semibold tracking-[-0.01em] text-ink">
          {Icon && (
            <span
              className={cn(
                "grid size-8 place-items-center rounded-full",
                tone,
              )}
            >
              <Icon className="size-4" strokeWidth={1.75} />
            </span>
          )}
          {title}
        </h3>
        {action && <div className="flex items-center gap-1">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export const small =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-default disabled:opacity-40";
export const smallPrimary =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-sunflower px-3 text-[13px] font-semibold text-black transition-colors hover:bg-[#f5cd4f] disabled:cursor-default disabled:opacity-40";

/** Label above, value below. Empty values say so quietly. */
export function Fact({
  label,
  children,
  wide,
}: {
  label: string;
  children?: ReactNode;
  wide?: boolean;
}) {
  const empty = children === undefined || children === null || children === "";
  return (
    <div className={cn("min-w-0", wide && "sm:col-span-2")}>
      <p className="text-[12.5px] text-ink-soft">{label}</p>
      <div
        className={cn(
          "mt-1 text-[14.5px] leading-relaxed break-words whitespace-pre-line",
          empty ? "text-ink-soft/45" : "text-ink",
        )}
      >
        {empty ? "Not added" : children}
      </div>
    </div>
  );
}

export const area = cn(field, "h-auto min-h-20 py-3 leading-relaxed");

/** One day from a calendar. */
export function DayField({
  id,
  value,
  onChange,
  placeholder = "Pick a day",
  notAfter,
  years,
  clearable = true,
}: {
  id?: string;
  value?: string;
  onChange: (iso?: string) => void;
  placeholder?: string;
  /** Latest day that can be picked. */
  notAfter?: string;
  /** Show month and year menus, for birthdays. */
  years?: boolean;
  clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const now = toDate(today());
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        className={cn(
          field,
          "flex cursor-pointer items-center text-left tabular-nums",
          !value && "text-[#6b6b73]",
        )}
      >
        {value ? dateText(value) : placeholder}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn("w-auto border border-line bg-surface p-3", unroll)}
      >
        <Calendar
          mode="single"
          selected={value ? toDate(value) : undefined}
          onSelect={(d) => {
            if (d) onChange(toIso(d));
            setOpen(false);
          }}
          defaultMonth={value ? toDate(value) : undefined}
          disabled={notAfter ? { after: toDate(notAfter) } : undefined}
          captionLayout={years ? "dropdown" : "label"}
          startMonth={years ? new Date(now.getFullYear() - 30, 0) : undefined}
          endMonth={years ? now : undefined}
          showOutsideDays={false}
          className="bg-transparent"
        />
        {clearable && value && (
          <div className="mt-2 flex justify-end border-t border-line pt-3">
            <button
              type="button"
              onClick={() => {
                onChange(undefined);
                setOpen(false);
              }}
              className={small}
            >
              Clear
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
