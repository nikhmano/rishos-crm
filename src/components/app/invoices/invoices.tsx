"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { Plus, Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { dayMonth, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { SectionSwitch } from "../section-switch";
import { primary } from "../enquiries/shared";
import { petsText } from "../payments/record";
import { NewInvoice } from "./new";
import { STATES, StatePill, invoiceNo, type InvoiceState } from "./shared";
import { PageHeader, PageTitle } from "@/components/app/page-header";

const th = "h-10 px-4 text-[12.5px] font-medium text-ink-soft";
const cell = "h-12 truncate px-4 text-[13.5px]";

/** Numbered invoices, for a stay or on their own. Admins only. */
export function Invoices() {
  const router = useRouter();

  const [state, setState] = useState<InvoiceState | "all">("all");
  const [search, setSearch] = useState("");
  const [panel, setPanel] = useState(false);
  const [opened, setOpened] = useState(0);

  const rows = useQuery(api.invoices.list, {});

  const all = rows ?? [];
  const t = search.trim().toLowerCase();
  const digits = t.replace(/\D/g, "");
  const shown = all
    .filter((r) => state === "all" || r.state === state)
    .filter(
      (r) =>
        !t ||
        r.owner.toLowerCase().includes(t) ||
        r.pets.some((p) => p.toLowerCase().includes(t)) ||
        (digits.length >= 3 && r.phone.includes(digits)) ||
        (digits.length > 0 && String(r.number) === String(Number(digits))),
    );
  const countOf = (s: InvoiceState | "all") =>
    all.filter((r) => s === "all" || r.state === s).length;
  const owed = all
    .filter((r) => r.state === "unpaid" || r.state === "part paid")
    .reduce((s, r) => s + Math.max(0, r.totalPaise - r.paidPaise), 0);

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            <PageTitle>Invoice</PageTitle>
            <SectionSwitch group="invoice" />
          </div>
          <p className="mt-1.5 flex items-baseline gap-1.5 text-[15px] text-ink-soft">
            <span className="font-heading text-[20px] font-semibold text-ink tabular-nums">
              {rows === undefined ? "–" : formatInr(owed)}
            </span>
            still to come in on issued invoices
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpened((n) => n + 1);
            setPanel(true);
          }}
          className={primary}
        >
          <Plus className="size-4" strokeWidth={2.4} />
          New invoice
        </button>
      </PageHeader>

      <section aria-label="Invoices" className="mt-10">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["all", ...STATES.map((s) => s.value)] as const).map((s) => {
              const on = state === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setState(s)}
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
                    on
                      ? "border-line bg-surface-2 text-ink"
                      : "border-transparent text-ink-soft hover:text-ink",
                  )}
                >
                  {s === "all"
                    ? "All"
                    : STATES.find((x) => x.value === s)!.label}
                  <span className="text-ink-soft tabular-nums">
                    {rows ? countOf(s) : ""}
                  </span>
                </button>
              );
            })}
          </div>
          <label className="relative w-full sm:w-auto">
            <span className="sr-only">Search</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Owner, pet or number"
              className="h-9 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-[13.5px] text-ink outline-none placeholder:text-[#6b6b73] focus:border-sunflower/70 sm:w-64"
            />
          </label>
        </div>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
          <table className="stack-table w-full min-w-[900px] table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={cn(th, "w-[10%]")}>
                  Number
                </th>
                <th scope="col" className={cn(th, "w-[10%]")}>
                  Date
                </th>
                <th scope="col" className={cn(th, "w-[20%]")}>
                  Bill to
                </th>
                <th scope="col" className={cn(th, "w-[20%]")}>
                  Pets
                </th>
                <th scope="col" className={cn(th, "w-[12%] text-right")}>
                  Total
                </th>
                <th scope="col" className={cn(th, "w-[12%] text-right")}>
                  Paid
                </th>
                <th scope="col" className={cn(th, "w-[16%]")}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows === undefined ? (
                [0, 1, 2].map((i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td colSpan={7} className="px-4 py-3">
                      <Shimmer className="h-6 rounded-md" />
                    </td>
                  </tr>
                ))
              ) : shown.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-14 text-center text-[14px] text-ink-soft"
                  >
                    {all.length === 0
                      ? "No invoices yet. Make one here, or from a stay on the Due list."
                      : "Nothing matches that."}
                  </td>
                </tr>
              ) : (
                shown.map((r) => {
                  const day = r.date ?? today(new Date(r.createdAt));
                  return (
                    <tr
                      key={r._id}
                      onClick={() => router.push(`/invoices/${r._id}`)}
                      className="cursor-pointer border-b border-line last:border-0 hover:bg-surface"
                    >
                      <td
                        className={cn(
                          cell,
                          "font-semibold text-ink tabular-nums",
                        )}
                      >
                        <Link
                          href={`/invoices/${r._id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="hover:text-sunflower"
                        >
                          {invoiceNo(r.number)}
                        </Link>
                      </td>
                      <td className={cn(cell, "text-ink-soft tabular-nums")}>
                        {dayMonth(day)}
                      </td>
                      <td className={cn(cell, "font-semibold text-ink")}>
                        {r.owner}
                      </td>
                      <td className={cn(cell, "text-ink")}>
                        {petsText(r.pets)}
                        {r.bookingId && (
                          <span className="text-ink-soft"> Stay</span>
                        )}
                      </td>
                      <td
                        className={cn(
                          cell,
                          "text-right font-semibold text-ink tabular-nums",
                        )}
                      >
                        {formatInr(r.totalPaise)}
                      </td>
                      <td
                        className={cn(
                          cell,
                          "text-right text-ink-soft tabular-nums",
                        )}
                      >
                        {formatInr(r.paidPaise)}
                      </td>
                      <td className="h-12 px-4">
                        <StatePill state={r.state} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Sheet open={panel} onOpenChange={setPanel}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[540px]"
        >
          <NewInvoice
            key={opened}
            onDone={(id) => {
              setPanel(false);
              if (id) router.push(`/invoices/${id}`);
            }}
          />
        </SheetContent>
      </Sheet>
    </main>
  );
}
