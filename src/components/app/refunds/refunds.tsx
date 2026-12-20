"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { dayMonth, relativeDay, stayLabel, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { SectionSwitch } from "../section-switch";
import { primary } from "../enquiries/shared";
import { MonthNav, monthEnd, monthName, monthStart } from "../expenses/shared";
import { methodLabel, petsText } from "../payments/record";
import { invoiceNo } from "../invoices/shared";
import { AddRefund } from "./add";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type Row = FunctionReturnType<typeof api.refunds.list>[number];
type Kind = "refund" | "credit";

const th = "h-10 px-4 text-[12.5px] font-medium text-ink-soft";
const cell = "h-12 truncate px-4 text-[13.5px]";

export const kindLabel = (k: Kind) =>
  k === "refund" ? "Refund" : "Credit note";

/** Money paid back, and credit kept for later. Admins only. */
export function Refunds() {
  const [month, setMonth] = useState(() => monthStart(today()));
  const [kind, setKind] = useState<Kind | "all">("all");
  const [search, setSearch] = useState("");
  const [panel, setPanel] = useState(false);
  const [opened, setOpened] = useState(0);

  const rows = useQuery(api.refunds.list, { from: month, to: monthEnd(month) });

  const all = rows ?? [];
  const t = search.trim().toLowerCase();
  const digits = t.replace(/\D/g, "");
  const shown = all
    .filter((r) => kind === "all" || r.kind === kind)
    .filter(
      (r) =>
        !t ||
        r.owner.toLowerCase().includes(t) ||
        r.reason.toLowerCase().includes(t) ||
        (r.stay?.pets ?? []).some((p) => p.toLowerCase().includes(t)) ||
        (digits.length >= 3 && r.phone.includes(digits)),
    );
  const sumOf = (k: Kind | "all") =>
    all
      .filter((r) => k === "all" || r.kind === k)
      .reduce((s, r) => s + r.amountPaise, 0);

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            <PageTitle>Invoice</PageTitle>
            <SectionSwitch group="invoice" />
          </div>
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 text-[15px] text-ink-soft">
            <span className="font-heading text-[20px] font-semibold text-ink tabular-nums">
              {rows === undefined ? "–" : formatInr(sumOf("refund"))}
            </span>
            paid back and
            <span className="font-heading text-[20px] font-semibold text-ink tabular-nums">
              {rows === undefined ? "–" : formatInr(sumOf("credit"))}
            </span>
            given as credit in {monthName(month, false)}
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
          Refund or credit
        </button>
      </PageHeader>

      <section aria-label="Refunds and credit notes" className="mt-10">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <MonthNav
              month={month}
              setMonth={(m) => {
                setMonth(m);
                setKind("all");
              }}
            />
            {(["all", "refund", "credit"] as const).map((k) => {
              const on = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setKind(k)}
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
                    on
                      ? "border-line bg-surface-2 text-ink"
                      : "border-transparent text-ink-soft hover:text-ink",
                  )}
                >
                  {k === "all"
                    ? "All"
                    : k === "refund"
                      ? "Refunds"
                      : "Credit notes"}
                  <span className="text-ink-soft tabular-nums">
                    {rows ? formatInr(sumOf(k)) : ""}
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
              placeholder="Owner, pet or reason"
              className="h-9 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-[13.5px] text-ink outline-none placeholder:text-[#6b6b73] focus:border-sunflower/70 sm:w-64"
            />
          </label>
        </div>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
          <table className="stack-table w-full min-w-[960px] table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={cn(th, "w-[9%]")}>
                  Date
                </th>
                <th scope="col" className={cn(th, "w-[14%]")}>
                  Kind
                </th>
                <th scope="col" className={cn(th, "w-[15%]")}>
                  Customer
                </th>
                <th scope="col" className={cn(th, "w-[22%]")}>
                  For
                </th>
                <th scope="col" className={cn(th, "w-[10%]")}>
                  Method
                </th>
                <th scope="col" className={cn(th, "w-[11%] text-right")}>
                  Amount
                </th>
                <th scope="col" className={cn(th, "w-[14%]")}>
                  Reason
                </th>
                <th scope="col" className={cn(th, "w-[5%]")} />
              </tr>
            </thead>
            <tbody>
              {rows === undefined ? (
                [0, 1, 2].map((i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td colSpan={8} className="px-4 py-3">
                      <Shimmer className="h-6 rounded-md" />
                    </td>
                  </tr>
                ))
              ) : shown.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-14 text-center text-[14px] text-ink-soft"
                  >
                    {all.length === 0
                      ? `No refunds or credit notes in ${monthName(month, false)}.`
                      : "Nothing matches that."}
                  </td>
                </tr>
              ) : (
                shown.map((r) => <RefundRow key={r._id} r={r} />)
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Sheet open={panel} onOpenChange={setPanel}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[520px]"
        >
          <AddRefund key={opened} onDone={() => setPanel(false)} />
        </SheetContent>
      </Sheet>
    </main>
  );
}

function RefundRow({ r }: { r: Row }) {
  const remove = useMutation(api.refunds.remove);
  const create = useMutation(api.refunds.create);
  const takeBack = async () => {
    try {
      await remove({ id: r._id });
      toast(`${kindLabel(r.kind)} of ${formatInr(r.amountPaise)} removed`, {
        action: {
          label: "Undo",
          onClick: () =>
            void create({
              kind: r.kind,
              customerId: r.customerId,
              bookingId: r.bookingId,
              invoiceId: r.invoiceId,
              paymentId: r.paymentId,
              amountPaise: r.amountPaise,
              method: r.method,
              reason: r.reason,
              date: r.date,
            }),
        },
      });
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <tr className="group border-b border-line last:border-0 hover:bg-surface">
      <td className={cn(cell, "text-ink tabular-nums")}>
        {relativeDay(r.date) === "Today" ? "Today" : dayMonth(r.date)}
      </td>
      <td className={cn(cell, "text-ink")}>
        {kindLabel(r.kind)}
        <span className="text-ink-soft tabular-nums"> {r.number}</span>
      </td>
      <td className={cn(cell, "font-semibold text-ink")}>{r.owner}</td>
      <td className={cn(cell, "text-ink")}>
        {r.stay ? (
          <>
            {petsText(r.stay.pets)}
            <span className="text-ink-soft">
              , {stayLabel(r.stay.checkIn, r.stay.checkOut, "night")}
            </span>
          </>
        ) : r.invoiceNumber !== null && r.invoiceId ? (
          <Link
            href={`/invoices/${r.invoiceId}`}
            className="hover:text-sunflower"
          >
            Invoice {invoiceNo(r.invoiceNumber)}
          </Link>
        ) : (
          <span className="text-ink-soft">Not tied to a bill</span>
        )}
      </td>
      <td className={cn(cell, "text-ink")}>
        {r.method ? (
          methodLabel(r.method)
        ) : (
          <span className="text-ink-soft">Kept as credit</span>
        )}
      </td>
      <td
        className={cn(
          cell,
          "text-right font-semibold tabular-nums",
          r.kind === "refund" ? "text-terracotta" : "text-sunflower",
        )}
      >
        {formatInr(r.amountPaise)}
      </td>
      <td className={cn(cell, "text-ink-soft")} title={r.reason}>
        {r.reason}
      </td>
      <td className="h-12 px-2 text-right">
        <button
          type="button"
          aria-label="Remove this"
          title="Remove this"
          onClick={takeBack}
          className="grid size-8 cursor-pointer place-items-center rounded-lg text-ink-soft opacity-0 transition hover:bg-surface-2 hover:text-ink group-hover:opacity-100"
        >
          <X className="size-4" />
        </button>
      </td>
    </tr>
  );
}
