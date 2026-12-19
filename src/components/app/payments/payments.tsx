"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ChevronLeft, ChevronRight, FileText, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { dayMonth, relativeDay, stayLabel, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer, StatusPill } from "../kit";
import { useMe } from "../me";
import { outline, primary } from "../enquiries/shared";
import {
  METHODS,
  RecordPayment,
  methodLabel,
  petsText,
  type Balance,
  type Method,
} from "./record";

type Received = FunctionReturnType<typeof api.payments.received>[number];
type Mode = "received" | "due";

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const monthStart = (iso: string) => `${iso.slice(0, 8)}01`;
function monthEnd(iso: string) {
  const d = toDate(monthStart(iso));
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
}
function shiftMonth(iso: string, n: number) {
  const d = toDate(monthStart(iso));
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
const monthName = (iso: string, year = true) =>
  toDate(iso).toLocaleDateString("en-IN", {
    month: "long",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });

const th = "h-10 px-4 text-[12.5px] font-medium text-ink-soft";
const cell = "h-12 truncate px-4 text-[13.5px]";

/** Money in and money owed. Admins only. */
export function Payments() {
  const me = useMe();
  const router = useRouter();
  const isAdmin = me.access === "admin";
  useEffect(() => {
    if (!isAdmin) router.replace("/home");
  }, [isAdmin, router]);

  const mode: Mode =
    useSearchParams().get("view") === "due" ? "due" : "received";
  const [month, setMonth] = useState(() => monthStart(today()));
  const [panel, setPanel] = useState(false);
  const [forBooking, setForBooking] = useState<Id<"bookings"> | undefined>();
  const [opened, setOpened] = useState(0);

  const received = useQuery(
    api.payments.received,
    isAdmin ? { from: month, to: monthEnd(month) } : "skip",
  );
  const balances = useQuery(api.payments.balances, isAdmin ? {} : "skip");
  const openBills = useQuery(api.payments.openInvoices, isAdmin ? {} : "skip");
  const createInvoice = useMutation(api.invoices.createFromBooking);
  if (!isAdmin) return null;

  const open = (bookingId?: Id<"bookings">) => {
    setForBooking(bookingId);
    setOpened((n) => n + 1);
    setPanel(true);
  };

  const makeInvoice = async (bookingId: Id<"bookings">) => {
    try {
      const id = await createInvoice({ bookingId });
      router.push(`/invoices/${id}`);
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const monthTotal = received?.reduce((s, p) => s + p.amountPaise, 0);
  const dueTotal =
    balances && openBills
      ? balances.reduce((s, b) => s + (b.duePaise ?? 0), 0) +
        openBills.reduce((s, i) => s + i.duePaise, 0)
      : undefined;

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-10 pb-20 duration-500 sm:px-8 lg:pt-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <h1 className="font-heading text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[34px]">
            {mode === "due" ? "Dues" : "Payments"}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="flex items-baseline gap-6 pb-1">
            <Figure
              value={monthTotal}
              label={`in ${monthName(month, false)}`}
            />
            <Figure value={dueTotal} label="due" />
          </div>
          <button type="button" onClick={() => open()} className={primary}>
            <Plus className="size-4" strokeWidth={2.4} />
            Record payment
          </button>
        </div>
      </div>

      {mode === "received" ? (
        <ReceivedView month={month} setMonth={setMonth} rows={received} />
      ) : (
        <DueView rows={balances} bills={openBills} onRecord={open} onInvoice={makeInvoice} />
      )}

      <Sheet open={panel} onOpenChange={setPanel}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[540px]"
        >
          <RecordPayment
            key={opened}
            bookingId={forBooking}
            onDone={() => setPanel(false)}
          />
        </SheetContent>
      </Sheet>
    </main>
  );
}

function Figure({ value, label }: { value?: number; label: string }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="font-heading text-[20px] font-semibold text-ink tabular-nums">
        {value === undefined ? "–" : formatInr(value)}
      </span>
      <span className="text-[13.5px] text-ink-soft">{label}</span>
    </span>
  );
}

function SearchBox({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="relative">
      <span className="sr-only">Search</span>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search owner, pet or phone"
        className="h-9 w-64 rounded-lg border border-line bg-surface pr-3 pl-9 text-[13.5px] text-ink outline-none placeholder:text-[#6b7590] focus:border-sunflower/70"
      />
    </label>
  );
}

const matches = (
  q: string,
  b: { owner: string; pets: string[]; phone: string } | null,
) => {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  if (!b) return false;
  const digits = t.replace(/\D/g, "");
  return (
    b.owner.toLowerCase().includes(t) ||
    b.pets.some((p) => p.toLowerCase().includes(t)) ||
    (digits.length >= 3 && b.phone.includes(digits))
  );
};

function TableShell({
  heads,
  loading,
  empty,
  children,
}: {
  heads: { label: string; className?: string }[];
  loading: boolean;
  empty?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
      <table className="stack-table w-full min-w-[1000px] table-fixed border-collapse text-left">
        <thead>
          <tr className="border-b border-line">
            {heads.map((h) => (
              <th key={h.label} scope="col" className={cn(th, h.className)}>
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            [0, 1, 2].map((i) => (
              <tr key={i} className="border-b border-line last:border-0">
                <td colSpan={heads.length} className="px-4 py-3">
                  <Shimmer className="h-6 rounded-md" />
                </td>
              </tr>
            ))
          ) : empty ? (
            <tr>
              <td
                colSpan={heads.length}
                className="px-4 py-14 text-center text-[14px] text-ink-soft"
              >
                {empty}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ReceivedView({
  month,
  setMonth,
  rows,
}: {
  month: string;
  setMonth: (m: string) => void;
  rows?: Received[];
}) {
  const [method, setMethod] = useState<Method | "credit" | "all">("all");
  const usedCredit = (rows ?? []).some((p) => p.method === "credit");
  const [search, setSearch] = useState("");
  const all = rows ?? [];
  const shown = all
    .filter((p) => method === "all" || p.method === method)
    .filter((p) => matches(search, p.booking ?? p.enquiry ?? p.other));
  const sumOf = (m: Method | "credit" | "all") =>
    all
      // Paying from credit moves no new money, so "All" leaves it out.
      .filter((p) => (m === "all" ? p.method !== "credit" : p.method === m))
      .reduce((s, p) => s + p.amountPaise, 0);
  const thisMonth = monthStart(today());

  return (
    <section aria-label="Money received" className="mt-10">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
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
            className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <ChevronLeft className="size-[18px]" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            disabled={month >= thisMonth}
            onClick={() => setMonth(shiftMonth(month, 1))}
            className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronRight className="size-[18px]" />
          </button>
          <h2 className="mr-3 ml-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">
            {monthName(month)}
          </h2>
          {([
            "all",
            ...METHODS.map((m) => m.value),
            ...(usedCredit ? (["credit"] as const) : []),
          ] as const).map((m) => {
            const on = method === m;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={on}
                onClick={() => setMethod(m)}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
                  on
                    ? "border-line bg-surface-2 text-ink"
                    : "border-transparent text-ink-soft hover:text-ink",
                )}
              >
                {m === "all" ? "All" : methodLabel(m)}
                <span className="text-ink-soft tabular-nums">
                  {rows ? formatInr(sumOf(m)) : ""}
                </span>
              </button>
            );
          })}
        </div>
        <SearchBox value={search} onChange={setSearch} />
      </div>

      <TableShell
        heads={[
          { label: "Paid on", className: "w-[11%]" },
          { label: "Owner", className: "w-[16%]" },
          { label: "For", className: "w-[27%]" },
          { label: "Method", className: "w-[12%]" },
          { label: "Amount", className: "w-[12%] text-right" },
          { label: "Noted by", className: "w-[16%]" },
          { label: "", className: "w-[6%]" },
        ]}
        loading={rows === undefined}
        empty={
          all.length === 0
            ? `No payments in ${monthName(month, false)} yet.`
            : shown.length === 0
              ? "Nothing matches that."
              : undefined
        }
      >
        {shown.map((p) => (
          <ReceivedRow key={p._id} p={p} />
        ))}
      </TableShell>
    </section>
  );
}

function ReceivedRow({ p }: { p: Received }) {
  const remove = useMutation(api.payments.remove);
  const record = useMutation(api.payments.record);
  const b = p.booking;
  const takeBack = async () => {
    try {
      await remove({ id: p._id });
      toast(`${formatInr(p.amountPaise)} payment removed`, {
        action: {
          label: "Undo",
          onClick: () =>
            void record({
              bookingId: p.bookingId,
              enquiryId: p.enquiryId,
              invoiceId: p.invoiceId,
              amountPaise: p.amountPaise,
              method: p.method,
              paidOn: p.paidOn,
              note: p.note,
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
        {relativeDay(p.paidOn) === "Today" ? "Today" : dayMonth(p.paidOn)}
      </td>
      <td className={cn(cell, "font-semibold text-ink")}>
        {b?.owner ?? p.enquiry?.owner ?? p.other?.owner ?? "Removed"}
      </td>
      <td className={cn(cell, "text-ink")} title={p.note}>
        {b ? (
          <>
            {petsText(b.pets)}
            <span className="text-ink-soft">
              {" "}
              {b.service}, {stayLabel(b.checkIn, b.checkOut, b.unit)}
            </span>
          </>
        ) : p.enquiry ? (
          <>
            {petsText(p.enquiry.pets.length ? p.enquiry.pets : ["Pet"])}
            <span className="text-ink-soft"> Advance, from an enquiry</span>
          </>
        ) : p.other ? (
          <>
            {p.other.pets.length > 0 && `${petsText(p.other.pets)} `}
            <span className="text-ink-soft">
              {[
                p.invoice && `Invoice #${String(p.invoice.number).padStart(4, "0")}`,
                p.other.what.join(", "),
              ]
                .filter(Boolean)
                .join(", ") || "Other"}
            </span>
          </>
        ) : (
          <span className="text-ink-soft">None</span>
        )}
      </td>
      <td className={cn(cell, "text-ink")}>{methodLabel(p.method)}</td>
      <td
        className={cn(cell, "text-right font-semibold text-ink tabular-nums")}
      >
        {formatInr(p.amountPaise)}
      </td>
      <td className={cn(cell, "text-ink-soft")}>{p.createdByName}</td>
      <td className="h-12 px-2 text-right">
        <button
          type="button"
          aria-label="Remove this payment"
          title="Remove this payment"
          onClick={takeBack}
          className="grid size-8 cursor-pointer place-items-center rounded-lg text-ink-soft opacity-0 transition hover:bg-surface-2 hover:text-ink group-hover:opacity-100"
        >
          <X className="size-4" />
        </button>
      </td>
    </tr>
  );
}

/* ------------------------------------------------------------------ */

function DueView({
  rows,
  bills,
  onRecord,
  onInvoice,
}: {
  rows?: Balance[];
  bills?: FunctionReturnType<typeof api.payments.openInvoices>;
  onRecord: (bookingId: Id<"bookings">) => void;
  onInvoice: (bookingId: Id<"bookings">) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const all = rows ?? [];
  const owing = all.filter((b) => (b.duePaise ?? 0) > 0);
  const unpriced = all.filter(
    (b) => b.totalPaise === null && b.status !== "booked",
  ).length;
  const shown = owing
    .filter((b) => matches(search, b))
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn));
  const openBills = (bills ?? []).filter((i) =>
    matches(search, { owner: i.owner, phone: i.phone, pets: [] }),
  );
  const count = owing.length + (bills?.length ?? 0);

  return (
    <section aria-label="Money due" className="mt-10">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] text-ink-soft">
          {rows === undefined
            ? ""
            : count === 0
              ? "Nobody owes anything."
              : `${count} ${count === 1 ? "bill has" : "bills have"} money left to pay.`}
        </p>
        <SearchBox value={search} onChange={setSearch} />
      </div>

      <TableShell
        heads={[
          { label: "Owner", className: "w-[16%]" },
          { label: "Pets", className: "w-[15%]" },
          { label: "Stay", className: "w-[21%]" },
          { label: "Status", className: "w-[10%]" },
          { label: "Bill", className: "w-[9%] text-right" },
          { label: "Paid", className: "w-[9%] text-right" },
          { label: "Due", className: "w-[9%] text-right" },
          { label: "", className: "w-[11%]" },
        ]}
        loading={rows === undefined}
        empty={
          count === 0
            ? "All paid up."
            : shown.length + openBills.length === 0
              ? "Nothing matches that."
              : undefined
        }
      >
        {shown.map((b) => (
          <tr
            key={b.bookingId}
            className="border-b border-line last:border-0 hover:bg-surface"
          >
            <td className={cn(cell, "font-semibold text-ink")}>{b.owner}</td>
            <td className={cn(cell, "text-ink")}>{petsText(b.pets)}</td>
            <td className={cn(cell, "text-ink")}>
              {b.service}
              <span className="text-ink-soft">
                , {stayLabel(b.checkIn, b.checkOut, b.unit)}
              </span>
            </td>
            <td className="h-12 px-4">
              <StatusPill status={b.status} />
            </td>
            <td className={cn(cell, "text-right text-ink-soft tabular-nums")}>
              {formatInr(b.totalPaise ?? 0)}
            </td>
            <td className={cn(cell, "text-right text-ink-soft tabular-nums")}>
              {formatInr(b.paidPaise)}
            </td>
            <td
              className={cn(
                cell,
                "text-right font-semibold text-sunflower tabular-nums",
              )}
            >
              {formatInr(b.duePaise ?? 0)}
            </td>
            <td className="h-12 px-3 text-right whitespace-nowrap">
              <button
                type="button"
                aria-label={`Invoice for ${b.owner}`}
                title="Make an invoice for this stay"
                onClick={() => void onInvoice(b.bookingId)}
                className="inline-grid size-8 cursor-pointer place-items-center rounded-lg align-middle text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <FileText className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => onRecord(b.bookingId)}
                className="h-8 cursor-pointer rounded-lg px-3 text-[13px] font-medium text-ink transition-colors hover:bg-surface-2"
              >
                Record
              </button>
            </td>
          </tr>
        ))}
        {openBills.map((i) => (
          <tr key={i.invoiceId} className="border-b border-line last:border-0 hover:bg-surface">
            <td className={cn(cell, "font-semibold text-ink")}>{i.owner}</td>
            <td className={cn(cell, "text-ink-soft")}>-</td>
            <td className={cn(cell, "text-ink")}>
              Invoice #{String(i.number).padStart(4, "0")}
            </td>
            <td className="h-12 px-4" />
            <td className={cn(cell, "text-right text-ink-soft tabular-nums")}>{formatInr(i.totalPaise)}</td>
            <td className={cn(cell, "text-right text-ink-soft tabular-nums")}>{formatInr(i.paidPaise)}</td>
            <td className={cn(cell, "text-right font-semibold text-sunflower tabular-nums")}>{formatInr(i.duePaise)}</td>
            <td className="h-12 px-3 text-right whitespace-nowrap">
              <Link
                href={`/invoices/${i.invoiceId}`}
                className="inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-medium text-ink transition-colors hover:bg-surface-2"
              >
                Open
              </Link>
            </td>
          </tr>
        ))}
      </TableShell>

      {unpriced > 0 && (
        <p className="mt-3 text-[13px] text-ink-soft">
          {unpriced} {unpriced === 1 ? "stay has" : "stays have"} no price yet,
          so {unpriced === 1 ? "it isn't" : "they aren't"} counted here.
        </p>
      )}
    </section>
  );
}
