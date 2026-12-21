"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { longDay, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { useMe } from "../me";
import { outline, primary } from "../enquiries/shared";
import { METHODS } from "../payments/record";
import {
  categoryLabel,
  monthEnd,
  monthName,
  monthStart,
  shiftMonth,
} from "../expenses/shared";

type Report = FunctionReturnType<typeof api.reports.month>;

/** "2026-12" from the address, or this month. */
function monthFrom(param: string | null) {
  const iso =
    param && /^\d{4}-(0[1-9]|1[0-2])$/.test(param) ? `${param}-01` : today();
  return monthStart(iso);
}

const money = (paise: number) =>
  `${paise < 0 ? "−" : ""}${formatInr(Math.abs(paise))}`;

/**
 * The month's business report laid out for A4. Opens the print dialog once
 * the numbers are in, so it can be saved as a PDF and shared.
 */
export function ReportPrint() {
  const me = useMe();
  const router = useRouter();
  const isAdmin = me.access === "admin";
  useEffect(() => {
    if (!isAdmin) router.replace("/home");
  }, [isAdmin, router]);

  const month = monthFrom(useSearchParams().get("month"));
  const report = useQuery(
    api.reports.month,
    isAdmin ? { from: month, to: monthEnd(month) } : "skip",
  );

  const printed = useRef(false);
  useEffect(() => {
    if (report === undefined || printed.current) return;
    printed.current = true;
    // Let the page paint before the dialog takes over.
    const t = setTimeout(() => window.print(), 300);
    return () => clearTimeout(t);
  }, [report]);

  if (!isAdmin) return null;

  return (
    <main className="mx-auto w-full max-w-[860px] px-4 pt-8 pb-16 sm:px-8 print:max-w-none print:p-0">
      <style>{`@media print {
        @page { size: A4; margin: 14mm; }
        html, body, *:has([data-print-sheet]) {
          background: #fff !important;
          box-shadow: none !important;
        }
      }`}</style>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/reports" className={cn(outline, "gap-2")}>
          <ArrowLeft className="size-4" />
          Reports
        </Link>
        <button
          type="button"
          disabled={report === undefined}
          onClick={() => window.print()}
          className={cn(primary, "gap-2")}
        >
          <Printer className="size-4" />
          Save as PDF
        </button>
      </div>

      <article
        data-print-sheet
        className="rounded-2xl bg-white px-5 py-8 text-[#1d1d1f] shadow-[0_20px_60px_-30px_rgb(0_0_0/0.6)] [print-color-adjust:exact] sm:px-12 sm:py-12 print:rounded-none print:p-0 print:shadow-none"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#dddddd] pb-6">
          <div>
            <p className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-[#111111]">
              Risho&rsquo;s Paw Lounge
            </p>
            <p className="mt-0.5 text-[13px] text-[#5c5c63]">
              Kengeri, Bengaluru
            </p>
          </div>
          <div className="text-right max-sm:text-left">
            <p className="text-[13px] text-[#5c5c63]">Business report</p>
            <p className="font-heading text-[20px] font-semibold text-[#111111]">
              {monthName(month)}
            </p>
            <p className="mt-0.5 text-[12px] text-[#5c5c63]">
              Made on {longDay(today())}
            </p>
          </div>
        </header>

        {report === undefined ? (
          <div className="mt-8 grid gap-4">
            <Shimmer className="h-20 bg-[#f0f0f0]" />
            <Shimmer className="h-48 bg-[#f0f0f0]" />
          </div>
        ) : (
          <Sheet r={report} month={month} />
        )}
      </article>
    </main>
  );
}

function Sheet({ r, month }: { r: Report; month: string }) {
  const prevName = monthName(shiftMonth(month, -1), false);
  const left = r.inPaise - r.outPaise - r.refundPaise;
  const prevLeft = r.prev.inPaise - r.prev.outPaise - r.prev.refundPaise;

  return (
    <>
      <section className="grid grid-cols-2 gap-x-6 gap-y-5 border-b border-[#dddddd] py-6 sm:grid-cols-4">
        <Figure label="Money in" value={money(r.inPaise)} />
        <Figure label="Spent" value={money(r.outPaise)} />
        <Figure label="Refunds paid out" value={money(r.refundPaise)} />
        <Figure
          label="What's left"
          value={money(left)}
          tone={left < 0 ? "text-[#b4482b]" : "text-[#2f7a2b]"}
        />
      </section>

      <div className="grid gap-x-10 sm:grid-cols-2 print:grid-cols-2">
        <Part title="Money in by method">
          <Table
            rows={METHODS.map((m) => [m.label, money(r.byMethod[m.value])])}
            total={["Money in", money(r.inPaise)]}
          />
          {r.creditUsedPaise > 0 && (
            <p className="mt-3 text-[12.5px] text-[#5c5c63]">
              Also {money(r.creditUsedPaise)} paid from credit notes. That
              settles bills but is not new money, so it is not counted above.
            </p>
          )}
        </Part>

        <Part title="Money out">
          {r.byCategory.length === 0 ? (
            <Quiet>Nothing spent this month.</Quiet>
          ) : (
            <Table
              rows={r.byCategory.map((c) => [
                categoryLabel(c.category),
                money(c.amountPaise),
              ])}
              total={["Spent", money(r.outPaise)]}
            />
          )}
        </Part>

        <Part title="Refunds and credit">
          <Table
            rows={[
              [`Refunds paid out (${r.refunds})`, money(r.refundPaise)],
              [
                `Credit notes given (${r.creditIssued})`,
                money(r.creditIssuedPaise),
              ],
              [`Paid from credit (${r.creditUsed})`, money(r.creditUsedPaise)],
            ]}
          />
          <p className="mt-3 text-[12.5px] text-[#5c5c63]">
            Refunds come off what&rsquo;s left. Credit notes are kept for the
            customer&rsquo;s next visit.
          </p>
        </Part>

        <Part title="Stays">
          <Table
            rows={[
              ["Bookings starting this month", String(r.bookings)],
              ["Pets", String(r.pets)],
              ["Pet nights booked", String(r.nights)],
              ["Pets a night on average", r.avgPets.toFixed(1)],
              ["New customers", String(r.newCustomers)],
              ...r.byService.map((s): [string, string] => [
                s.name,
                String(s.count),
              ]),
            ]}
          />
        </Part>
      </div>

      <Part title={`Compared with ${prevName}`}>
        <table className="stack-table w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#dddddd] text-[#5c5c63]">
              <th scope="col" className="py-2 pr-3 font-medium" />
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                {monthName(month, false)}
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                {prevName}
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["Money in", r.inPaise, r.prev.inPaise, true],
                ["Spent", r.outPaise, r.prev.outPaise, true],
                ["Refunds paid out", r.refundPaise, r.prev.refundPaise, true],
                ["What's left", left, prevLeft, true],
                ["Bookings", r.bookings, r.prev.bookings, false],
                ["New customers", r.newCustomers, r.prev.newCustomers, false],
              ] as const
            ).map(([label, now, before, isMoney]) => {
              const show = (n: number) => (isMoney ? money(n) : String(n));
              const d = now - before;
              return (
                <tr
                  key={label}
                  className="border-b border-[#eeeeee] last:border-0 max-md:border-[#eeeeee]"
                >
                  <td className="py-2 pr-3 text-[#111111]">{label}</td>
                  <td className="py-2 pr-3 text-right tabular-nums text-[#111111]">
                    {show(now)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums text-[#5c5c63]">
                    <span className="md:hidden print:hidden">{prevName} </span>
                    {show(before)}
                  </td>
                  <td className="py-2 text-right tabular-nums text-[#5c5c63]">
                    <span className="md:hidden print:hidden">Change </span>
                    {d === 0
                      ? "Same"
                      : `${d > 0 ? "+" : "−"}${show(Math.abs(d))}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Part>

      <Part title="Still owed">
        <p className="text-[13px] text-[#1d1d1f]">
          {r.owing === 0
            ? "Nobody owes anything."
            : `${money(r.owedPaise)} on ${r.owing} ${r.owing === 1 ? "stay" : "stays"}, all months.`}
        </p>
      </Part>
    </>
  );
}

function Figure({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-[#5c5c63]">{label}</p>
      <p
        className={cn(
          "mt-1 truncate font-heading text-[20px] font-semibold tracking-[-0.01em] tabular-nums",
          tone ?? "text-[#111111]",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid border-b border-[#dddddd] py-6 last:border-0">
      <h2 className="mb-3 text-[14px] font-semibold text-[#111111]">{title}</h2>
      {children}
    </section>
  );
}

/** Two columns: what, and how much. */
function Table({
  rows,
  total,
}: {
  rows: [string, string][];
  total?: [string, string];
}) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <tbody>
        {rows.map(([a, b]) => (
          <tr key={a} className="border-b border-[#eeeeee]">
            <td className="py-1.5 pr-3 text-[#1d1d1f]">{a}</td>
            <td className="py-1.5 text-right tabular-nums text-[#1d1d1f]">
              {b}
            </td>
          </tr>
        ))}
        {total && (
          <tr>
            <td className="pt-2 pr-3 font-semibold text-[#111111]">
              {total[0]}
            </td>
            <td className="pt-2 text-right font-semibold tabular-nums text-[#111111]">
              {total[1]}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => (
  <p className="text-[13px] text-[#5c5c63]">{children}</p>
);
