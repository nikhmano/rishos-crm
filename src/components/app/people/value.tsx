"use client";

import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { addDays, dayMonth, today } from "@/lib/day";
import { cn } from "@/lib/utils";

// The same days filter as the money on Home.
const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week", label: "Last 7 days" },
  { value: "month", label: "This month" },
  { value: "30", label: "Last 30 days" },
  { value: "lifetime", label: "Lifetime" },
  { value: "custom", label: "Custom" },
] as const;
type Period = (typeof PERIODS)[number]["value"];

const toDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const rs = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/**
 * Customer value over the days picked: what they paid the lounge (less
 * refunds) plus what is still unpaid on their stays in those days.
 */
export function CustomerValue({
  payments,
  refunds,
  visits,
}: {
  payments: { on: string; rupees: number; method: string }[];
  refunds: { on: string; rupees: number; kind: string }[];
  visits: { from: string; status: string; dueRupees?: number }[];
}) {
  const date = today();
  const [period, setPeriod] = useState<Period>("lifetime");
  const [custom, setCustom] = useState({ from: date, to: date });
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();

  const range =
    period === "today"
      ? { from: date, to: date }
      : period === "week"
        ? { from: addDays(date, -6), to: date }
        : period === "month"
          ? { from: `${date.slice(0, 8)}01`, to: date }
          : period === "30"
            ? { from: addDays(date, -29), to: date }
            : period === "lifetime"
              ? { from: "", to: date }
              : custom;
  const inRange = (d: string) => d >= range.from && d <= range.to;

  // Money paid from their credit was already counted when it first came in.
  const paid = payments.filter((p) => inRange(p.on) && p.method !== "credit");
  const back = refunds.filter((r) => inRange(r.on) && r.kind === "refund");
  const spent =
    paid.reduce((n, p) => n + p.rupees, 0) -
    back.reduce((n, r) => n + r.rupees, 0);
  const stays = visits.filter((v) => inRange(v.from));
  const came = stays.filter((v) => v.status !== "booked").length;
  // Still owed on the stays that fall in these days.
  const unpaid = stays.reduce((n, v) => n + (v.dueRupees ?? 0), 0);
  const value = spent + unpaid;

  const rangeText =
    period === "lifetime"
      ? "All time"
      : range.from === range.to
        ? dayMonth(range.from)
        : `${dayMonth(range.from)} – ${dayMonth(range.to)}`;

  return (
    <section className="rounded-3xl border border-white/10 bg-[#16202b]/75 px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-[17px] font-semibold tracking-[-0.01em] text-ink">
          Customer value
        </h2>
        <div className="flex items-center gap-1">
          <Popover
            open={picking}
            onOpenChange={(o) => {
              if (o)
                setDraft(
                  range.from
                    ? { from: toDate(range.from), to: toDate(range.to) }
                    : undefined,
                );
              setPicking(o);
            }}
          >
            <PopoverTrigger className="h-9 min-w-[7.5rem] cursor-pointer rounded-lg px-2.5 text-right text-[13.5px] text-ink-soft tabular-nums hover:bg-white/[0.07] hover:text-ink">
              {rangeText}
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-auto border border-line bg-surface p-3"
            >
              <Calendar
                mode="range"
                selected={draft}
                onSelect={setDraft}
                defaultMonth={draft?.from ?? toDate(date)}
                endMonth={toDate(date)}
                showOutsideDays={false}
                disabled={{ after: toDate(date) }}
                className="bg-transparent"
              />
              <div className="mt-2 flex justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => setPicking(false)}
                  className="h-9 cursor-pointer rounded-lg px-3 text-[13.5px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!draft?.from}
                  onClick={() => {
                    if (!draft?.from) return;
                    setCustom({
                      from: toIso(draft.from),
                      to: toIso(draft.to ?? draft.from),
                    });
                    setPeriod("custom");
                    setPicking(false);
                  }}
                  className="h-9 cursor-pointer rounded-lg bg-sunflower px-3.5 text-[13.5px] font-semibold text-black hover:bg-[#f5cd4f] disabled:cursor-default disabled:opacity-40"
                >
                  Apply
                </button>
              </div>
            </PopoverContent>
          </Popover>
          <Select
            items={PERIODS}
            value={period}
            onValueChange={(v) => setPeriod(v as Period)}
          >
            <SelectTrigger
              aria-label="Period"
              className="h-9 w-[8.5rem] justify-between gap-1.5 rounded-lg border-0 bg-transparent px-2.5 text-[13.5px] font-medium text-ink shadow-none hover:bg-white/[0.07] dark:bg-transparent dark:hover:bg-white/[0.07]"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              align="end"
              alignItemWithTrigger={false}
              className="min-w-44 border border-line bg-surface"
            >
              {PERIODS.filter((p) => p.value !== "custom").map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <p
        className={cn(
          "mt-3 font-heading text-[56px] leading-none font-semibold tracking-[-0.045em] tabular-nums sm:text-[68px]",
          value > 0 ? "text-ink" : "text-ink-soft/70",
        )}
      >
        {rs(value)}
      </p>
      <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-2">
        <div>
          <dt className="text-[11.5px] text-ink-soft">Paid</dt>
          <dd className="font-heading text-[22px] font-semibold text-lawn tabular-nums">
            {rs(spent)}
          </dd>
        </div>
        <div>
          <dt className="text-[11.5px] text-ink-soft">Unpaid</dt>
          <dd
            className={cn(
              "font-heading text-[22px] font-semibold tabular-nums",
              unpaid > 0 ? "text-terracotta" : "text-ink-soft/70",
            )}
          >
            {rs(unpaid)}
          </dd>
        </div>
      </dl>
      <p className="mt-3 font-hand text-[20px] leading-none text-ink-soft">
        {paid.length === 0 && stays.length === 0
          ? "nothing in these days"
          : `${paid.length} ${paid.length === 1 ? "payment" : "payments"}, ${came} ${came === 1 ? "visit" : "visits"}${back.length ? `, ${rs(back.reduce((n, r) => n + r.rupees, 0))} refunded` : ""}`}
      </p>
    </section>
  );
}
