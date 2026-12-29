"use client";

import { SearchBox as Glow } from "../search-box";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  IndianRupee,
  Plus,
  Receipt,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { dayMonth, relativeDay, stayLabel, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer, button } from "../kit";
import { HeaderTools } from "../header-tools";
import { useMe } from "../me";
import { PillFilter } from "../pill-filter";
import { Stats } from "../stats";
import { outline } from "../enquiries/shared";
import {
  METHODS,
  RecordPayment,
  methodLabel,
  petsText,
  type Method,
} from "./record";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type Received = FunctionReturnType<typeof api.payments.received>[number];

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
  const [month, setMonth] = useState(() => monthStart(today()));
  const [panel, setPanel] = useState(false);
  const [forBooking, setForBooking] = useState<Id<"bookings"> | undefined>();
  const [opened, setOpened] = useState(0);

  const received = useQuery(api.payments.received, {
    from: month,
    to: monthEnd(month),
  });
  const balances = useQuery(api.payments.balances, {});
  const openBills = useQuery(api.payments.openInvoices, {});

  const open = (bookingId?: Id<"bookings">) => {
    setForBooking(bookingId);
    setOpened((n) => n + 1);
    setPanel(true);
  };

  const monthTotal = received?.reduce((s, p) => s + p.amountPaise, 0);
  const dueTotal =
    balances && openBills
      ? balances.reduce((s, b) => s + (b.duePaise ?? 0), 0) +
        openBills.reduce((s, i) => s + i.duePaise, 0)
      : undefined;

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <PageTitle>Money</PageTitle>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => open()}
            className={button.secondary}
          >
            <Plus className="size-4" strokeWidth={2.4} />
            Record payment
          </button>
          <HeaderTools />
        </div>
      </PageHeader>

      <PaymentStats
        month={month}
        rows={received}
        monthTotal={monthTotal}
        dueTotal={dueTotal}
        dueCount={
          balances && openBills
            ? balances.filter((b) => (b.duePaise ?? 0) > 0).length +
              openBills.length
            : undefined
        }
      />

      <ReceivedView month={month} setMonth={setMonth} rows={received} />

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

function SearchBox({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Glow
      left
      value={value}
      onChange={onChange}
      label="Search owner, pet, phone or transaction ID"
      hint="Owner, pet, phone or transaction ID"
    />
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
    <div className="mt-4 overflow-x-auto rounded-3xl border border-white/10 bg-white/[0.05] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl">
      <table className="stack-table w-full min-w-[1120px] table-fixed border-collapse text-left">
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
    .filter(
      (p) =>
        (search.trim().length >= 3 &&
          [p.ref ?? "", p.transId ?? ""].some((id) =>
            id.toLowerCase().includes(search.trim().toLowerCase()),
          )) ||
        matches(search, p.booking ?? p.enquiry ?? p.other),
    );
  const sumOf = (m: Method | "credit" | "all") =>
    all
      // Paying from credit moves no new money, so "All" leaves it out.
      .filter((p) => (m === "all" ? p.method !== "credit" : p.method === m))
      .reduce((s, p) => s + p.amountPaise, 0);
  const thisMonth = monthStart(today());
  // A transaction ID finds its payment whatever month is open.
  const typedId = /^pay\d{4,12}$/i.test(search.trim()) ? search.trim() : null;
  const found = useQuery(
    api.payments.byRef,
    typedId && shown.length === 0 ? { ref: typedId } : "skip",
  );
  const list = shown.length === 0 && found ? [found] : shown;

  return (
    <section aria-label="Transaction history" className="mt-10">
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
          <PillFilter
            id="payment-method"
            label="Paid by"
            value={method}
            onChange={setMethod}
            items={(
              [
                "all",
                ...METHODS.map((m) => m.value),
                ...(usedCredit ? (["credit"] as const) : []),
              ] as const
            ).map((m) => ({
              value: m,
              label: m === "all" ? "All" : methodLabel(m),
              extra: rows ? formatInr(sumOf(m)) : "",
            }))}
          />
        </div>
        {/* Its own line, from the left corner. */}
        <div className="order-first w-full">
          <SearchBox value={search} onChange={setSearch} />
        </div>
      </div>

      <TableShell
        heads={[
          { label: "Paid on", className: "w-[9%]" },
          { label: "Transaction ID", className: "w-[11%]" },
          { label: "Bank / UPI ref", className: "w-[12%]" },
          { label: "Owner", className: "w-[13%]" },
          { label: "For", className: "w-[20%]" },
          { label: "Method", className: "w-[9%]" },
          { label: "Amount", className: "w-[10%] text-right" },
          { label: "Noted by", className: "w-[10%]" },
          { label: "", className: "w-[6%]" },
        ]}
        loading={rows === undefined}
        empty={
          list.length > 0
            ? undefined
            : all.length === 0
              ? `No payments in ${monthName(month, false)} yet.`
              : list.length === 0
                ? "Nothing matches that."
                : undefined
        }
      >
        {list.map((p) => (
          <ReceivedRow key={p._id} p={p} />
        ))}
      </TableShell>
    </section>
  );
}

function ReceivedRow({ p }: { p: Received }) {
  const remove = useMutation(api.payments.remove);
  const record = useMutation(api.payments.record);
  const payPack = useMutation(api.packs.pay);
  const isAdmin = useMe().access === "admin";
  const b = p.booking;
  const takeBack = async () => {
    try {
      const { saleId } = await remove({ id: p._id });
      const putBack = () =>
        saleId && p.method !== "credit"
          ? payPack({
              saleId,
              method: p.method,
              transId: p.transId,
              paidOn: p.paidOn,
              note: p.note,
            })
          : record({
              bookingId: p.bookingId,
              enquiryId: p.enquiryId,
              invoiceId: p.invoiceId,
              amountPaise: p.amountPaise,
              items: p.items,
              method: p.method,
              paidOn: p.paidOn,
              note: p.note,
              transId: p.transId,
            });
      toast(`${formatInr(p.amountPaise)} payment removed`, {
        action: {
          label: "Undo",
          onClick: () =>
            void putBack().catch((err) => toast.error(errorText(err))),
        },
      });
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <tr className="group border-b border-line last:border-0 hover:bg-surface">
      <td className={cn(cell, "text-ink tabular-nums")}>
        {relativeDay(p.paidOn) === "Today"
          ? "Today"
          : p.paidOn.slice(0, 4) === today().slice(0, 4)
            ? dayMonth(p.paidOn)
            : `${dayMonth(p.paidOn)} ${p.paidOn.slice(0, 4)}`}
      </td>
      <td className={cn(cell, "font-mono text-[12.5px] text-ink-soft")}>
        {p.ref ?? ""}
      </td>
      <td
        className={cn(cell, "font-mono text-[12.5px] text-ink-soft")}
        title={p.transId}
      >
        {p.transId ?? ""}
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
                p.invoice &&
                  `Invoice #${String(p.invoice.number).padStart(4, "0")}`,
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
        {isAdmin && (
          <button
            type="button"
            aria-label="Remove this payment"
            title="Remove this payment"
            onClick={takeBack}
            className="grid size-8 cursor-pointer place-items-center rounded-lg text-ink-soft opacity-0 transition hover:bg-surface-2 hover:text-ink group-hover:opacity-100"
          >
            <X className="size-4" />
          </button>
        )}
      </td>
    </tr>
  );
}

const METHOD_TONES = ["#f2c230", "#f59e5b", "#e2734f", "#8a8a90"];

/** The month's money in, what's still owed, and how people pay. */
function PaymentStats({
  month,
  rows,
  monthTotal,
  dueTotal,
  dueCount,
}: {
  month: string;
  rows?: Received[];
  monthTotal?: number;
  dueTotal?: number;
  dueCount?: number;
}) {
  // Paying from credit moves no new money, so it stays out of these.
  const all = (rows ?? []).filter((p) => p.method !== "credit");
  const last = Number(monthEnd(month).slice(8));
  const weeks = Array.from({ length: Math.ceil(last / 7) }, (_, i) => ({
    label: `Days ${i * 7 + 1} to ${Math.min(last, i * 7 + 7)}`,
    n: all
      .filter((p) => Math.floor((Number(p.paidOn.slice(8)) - 1) / 7) === i)
      .reduce((s, p) => s + p.amountPaise, 0),
  }));
  const byMethod = METHODS.map((m, i) => ({
    label: m.label,
    n: all
      .filter((p) => p.method === m.value)
      .reduce((s, p) => s + p.amountPaise, 0),
    color: METHOD_TONES[i],
  }))
    .filter((m) => m.n > 0)
    .sort((a, b) => b.n - a.n);
  const total = all.reduce((s, p) => s + p.amountPaise, 0);
  const top = byMethod[0];

  return (
    <Stats
      loading={rows === undefined}
      stats={[
        {
          label: `Came in, ${monthName(month, false)}`,
          value: formatInr(monthTotal ?? 0),
          hint: `${all.length} ${all.length === 1 ? "payment" : "payments"}`,
          icon: IndianRupee,
          bars: weeks,
        },
        {
          label: "Still due",
          value: dueTotal === undefined ? "–" : formatInr(dueTotal),
          hint:
            dueCount === undefined
              ? undefined
              : dueCount === 0
                ? "All settled"
                : `From ${dueCount} ${dueCount === 1 ? "bill" : "bills"}`,
          icon: Clock,
          tone: "#e2734f",
        },
        {
          label: "Most paid by",
          value: top?.label ?? "Nothing yet",
          hint: top
            ? `${Math.round((top.n / Math.max(1, total)) * 100)}% of the money`
            : undefined,
          icon: CreditCard,
          tone: "#f59e5b",
          split: byMethod.length > 1 ? byMethod : undefined,
          share: true,
        },
        {
          label: "Average payment",
          value: formatInr(Math.round(total / Math.max(1, all.length))),
          hint: "Per payment this month",
          icon: Receipt,
        },
      ]}
    />
  );
}
