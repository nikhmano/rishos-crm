"use client";

import { SearchBox } from "../search-box";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { CircleCheck, FilePen, FileText, Hourglass, Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { dayMonth, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { PillFilter } from "../pill-filter";
import { Stats } from "../stats";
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

      <Stats loading={rows === undefined} stats={invoiceStats(all, owed)} />

      <section aria-label="Invoices" className="mt-10">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <PillFilter
              id="invoice-state"
              label="Status"
              value={state}
              onChange={setState}
              items={(["all", ...STATES.map((x) => x.value)] as const).map(
                (x) => ({
                  value: x,
                  label:
                    x === "all"
                      ? "All"
                      : STATES.find((y) => y.value === x)!.label,
                  extra: rows ? countOf(x) : "",
                }),
              )}
            />
          </div>
          {/* Its own line, from the left corner. */}
          <div className="order-first w-full">
            <SearchBox
              left
              value={search}
              onChange={setSearch}
              label="Owner, pet or number"
              hint="Owner, pet or number"
            />
          </div>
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

type Row = {
  state: InvoiceState;
  date: string | null;
  createdAt: number;
  totalPaise: number;
  paidPaise: number;
};

const monthKey = (iso: string) => iso.slice(0, 7);

/** Money still to come in, how bills are going, and the last six months. */
function invoiceStats(all: Row[], owed: number) {
  const open = all.filter(
    (r) => r.state === "unpaid" || r.state === "part paid",
  );
  const live = all.filter((r) => r.state !== "void" && r.state !== "draft");
  const count = (st: InvoiceState) => all.filter((r) => r.state === st).length;
  const now = today();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(`${now.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    return {
      label: d.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }),
      n: live.filter(
        (r) => monthKey(r.date ?? today(new Date(r.createdAt))) === key,
      ).length,
    };
  });
  const thisMonth = months[5].n;
  const paid = count("paid");
  return [
    {
      label: "Still to come in",
      value: formatInr(owed),
      hint: `On ${open.length} ${open.length === 1 ? "invoice" : "invoices"}`,
      icon: Hourglass,
      tone: "#e2734f",
    },
    {
      label: "Invoices this month",
      value: thisMonth,
      hint: "Last 6 months",
      icon: FileText,
      bars: months,
    },
    {
      label: "Paid in full",
      value: paid,
      hint: live.length
        ? `${Math.round((paid / live.length) * 100)}% of issued`
        : undefined,
      icon: CircleCheck,
      tone: "#4fae4a",
      split:
        live.length > 0
          ? [
              { label: "Paid", n: paid, color: "#4fae4a" },
              { label: "Part paid", n: count("part paid"), color: "#f2c230" },
              { label: "Unpaid", n: count("unpaid"), color: "#e2734f" },
            ].filter((x) => x.n > 0)
          : undefined,
    },
    {
      label: "Drafts",
      value: count("draft"),
      hint: count("draft") ? "Not sent yet" : "None waiting",
      icon: FilePen,
      tone: "#8a8a90",
    },
  ];
}
