"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ChevronLeft, MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { dayMonth, stayLabel, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Empty, Shimmer, formatPhone } from "../kit";
import { outline, primary, quiet } from "../enquiries/shared";
import { RecordPayment, methodLabel, petsText } from "../payments/record";
import { StatePill, invoiceNo } from "./shared";

const LOUNGE = {
  name: "Risho's Paw Lounge",
  place: "Kengeri, Bengaluru",
  phone: "99000 06817",
};

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** One invoice, laid out to print. */
export function InvoiceView() {
  const { id } = useParams<{ id: string }>();
  const inv = useQuery(api.invoices.get, { id });
  const issue = useMutation(api.invoices.issue);
  const voidIt = useMutation(api.invoices.voidInvoice);
  const [panel, setPanel] = useState(false);
  const [opened, setOpened] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast(done);
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  };

  const shell = (children: React.ReactNode) => (
    <main className="animate-in fade-in mx-auto w-full max-w-[860px] px-5 pt-8 pb-20 duration-500 sm:px-8 lg:pt-12 print:max-w-none print:p-0">
      {/* Prints on plain white paper with dark text, without the app around it. */}
      <style>{`@media print {
        html, body { background: #fff !important; color: #111 !important; }
        @page { margin: 14mm; }
      }`}</style>
      <Link
        href="/invoices"
        className="mb-5 inline-flex items-center gap-1 text-[13.5px] font-medium text-ink-soft hover:text-ink print:hidden"
      >
        <ChevronLeft className="size-4" />
        Invoices
      </Link>
      {children}
    </main>
  );

  if (inv === undefined)
    return shell(<Shimmer className="h-[560px] rounded-[20px]" />);
  if (inv === null)
    return shell(
      <Empty
        title="That invoice isn't here."
        body="It may have a wrong link. Find it on the Invoices list."
      />,
    );

  const number = invoiceNo(inv.number);
  const date = inv.issuedOn ?? today(new Date(inv.createdAt));
  const owner = inv.customer?.name ?? "Removed customer";
  const open = inv.status !== "void";

  const whatsapp = () => {
    const phone = inv.customer?.phone.replace(/\D/g, "") ?? "";
    const to = phone.length === 10 ? `91${phone}` : phone;
    const first = owner.split(" ")[0];
    const lines = [
      `Hi ${first}, this is ${LOUNGE.name}.`,
      `Invoice ${number}${inv.pets.length ? ` for ${petsText(inv.pets)}` : ""} comes to ${formatInr(inv.totalPaise)}.`,
      inv.duePaise > 0
        ? `${formatInr(inv.duePaise)} is still due.${inv.paidPaise > 0 ? ` We've received ${formatInr(inv.paidPaise)}, thank you.` : ""}`
        : "It's all paid. Thank you!",
    ];
    window.open(
      `https://wa.me/${to}?text=${encodeURIComponent(lines.join("\n"))}`,
      "_blank",
      "noopener",
    );
  };

  return shell(
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <h1 className="font-heading text-[26px] leading-tight font-semibold tracking-[-0.025em] text-ink tabular-nums sm:text-[30px]">
            {number}
          </h1>
          <StatePill state={inv.state} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {inv.status === "draft" && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(() => issue({ id: inv._id }), `${number} issued`)
              }
              className={primary}
            >
              Issue
            </button>
          )}
          {open && inv.duePaise > 0 && (
            <button
              type="button"
              onClick={() => {
                setOpened((n) => n + 1);
                setPanel(true);
              }}
              className={
                inv.status === "draft"
                  ? cn(outline, "h-10 rounded-xl px-3.5 text-[14px]")
                  : primary
              }
            >
              Record payment
            </button>
          )}
          {open && inv.customer && (
            <button
              type="button"
              onClick={whatsapp}
              className={cn(outline, "h-10 rounded-xl px-3.5 text-[14px]")}
            >
              <MessageCircle className="size-4" />
              WhatsApp
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className={cn(outline, "h-10 rounded-xl px-3.5 text-[14px]")}
          >
            <Printer className="size-4" />
            Print
          </button>
          {open &&
            (sure ? (
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => voidIt({ id: inv._id }),
                      `${number} is void`,
                    ).then(() => setSure(false))
                  }
                  className="inline-flex h-10 cursor-pointer items-center rounded-xl px-3.5 text-[14px] font-semibold text-terracotta transition-colors hover:bg-terracotta/10"
                >
                  Yes, void it
                </button>
                <button
                  type="button"
                  onClick={() => setSure(false)}
                  className={quiet}
                >
                  Keep
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setSure(true)}
                className={quiet}
              >
                Void
              </button>
            ))}
        </div>
      </div>

      <article className="rounded-[20px] border border-line bg-surface px-5 py-7 sm:px-10 sm:py-10 print:rounded-none print:border-0 print:bg-white print:p-0 print:text-[#111]">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="font-heading text-[20px] font-semibold tracking-[-0.02em] text-ink print:text-[#111]">
              {LOUNGE.name}
            </p>
            <p className="mt-1 text-[13.5px] text-ink-soft print:text-[#555]">
              {LOUNGE.place}
              <br />
              {LOUNGE.phone}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-[13px] font-medium tracking-[0.08em] text-ink-soft uppercase print:text-[#555]">
              {inv.status === "draft"
                ? "Draft invoice"
                : inv.status === "void"
                  ? "Void invoice"
                  : "Invoice"}
            </p>
            <p className="mt-1 font-heading text-[22px] font-semibold text-ink tabular-nums print:text-[#111]">
              {number}
            </p>
            <p className="mt-0.5 text-[13.5px] text-ink-soft print:text-[#555]">
              {longDate(date)}
            </p>
          </div>
        </header>

        <div className="mt-9 grid gap-6 sm:grid-cols-2">
          <div>
            <p className="text-[12px] font-medium tracking-[0.08em] text-ink-soft uppercase print:text-[#555]">
              Bill to
            </p>
            <p className="mt-1.5 text-[15px] font-semibold text-ink print:text-[#111]">
              {owner}
            </p>
            {inv.customer && (
              <p className="mt-0.5 text-[13.5px] text-ink-soft print:text-[#555]">
                {formatPhone(inv.customer.phone)}
                {inv.customer.address && (
                  <>
                    <br />
                    {inv.customer.address}
                  </>
                )}
              </p>
            )}
          </div>
          {(inv.pets.length > 0 || inv.stay) && (
            <div>
              <p className="text-[12px] font-medium tracking-[0.08em] text-ink-soft uppercase print:text-[#555]">
                {inv.pets.length === 1 ? "Pet" : "Pets"}
              </p>
              <p className="mt-1.5 text-[15px] font-semibold text-ink print:text-[#111]">
                {inv.pets.length ? petsText(inv.pets) : "None"}
              </p>
              {inv.stay && (
                <p className="mt-0.5 text-[13.5px] text-ink-soft print:text-[#555]">
                  {inv.stay.service},{" "}
                  {stayLabel(
                    inv.stay.checkIn,
                    inv.stay.checkOut,
                    inv.stay.unit,
                  )}
                </p>
              )}
            </div>
          )}
        </div>

        <table className="stack-table mt-9 w-full border-collapse text-left text-[14px]">
          <thead>
            <tr className="border-b border-line print:border-[#ccc]">
              <th
                scope="col"
                className="pb-2.5 text-[12.5px] font-medium text-ink-soft print:text-[#555]"
              >
                Item
              </th>
              <th
                scope="col"
                className="w-14 pb-2.5 text-right text-[12.5px] font-medium text-ink-soft print:text-[#555]"
              >
                Qty
              </th>
              <th
                scope="col"
                className="w-28 pb-2.5 text-right text-[12.5px] font-medium text-ink-soft print:text-[#555]"
              >
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => {
              const off = l.amountPaise < 0;
              return (
                <tr
                  key={`${l.itemId}-${i}`}
                  className="border-b border-line/60 print:border-[#e5e5e5]"
                >
                  <td
                    className={cn(
                      "py-3 pr-3 align-top",
                      off
                        ? "text-lawn print:text-[#111]"
                        : "text-ink print:text-[#111]",
                    )}
                  >
                    {l.name}
                    {l.size && (
                      <span className="text-ink-soft print:text-[#555]">
                        {" "}
                        {l.size}
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-right align-top text-ink-soft tabular-nums print:text-[#555]">
                    {off ? "" : l.qty}
                  </td>
                  <td
                    className={cn(
                      "py-3 text-right align-top tabular-nums",
                      off
                        ? "text-lawn print:text-[#111]"
                        : "text-ink print:text-[#111]",
                    )}
                  >
                    {off
                      ? `−${formatInr(-l.amountPaise)}`
                      : formatInr(l.amountPaise)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <dl className="mt-5 ml-auto grid max-w-[280px] grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-[14px]">
          <dt className="font-semibold text-ink print:text-[#111]">Total</dt>
          <dd className="text-right font-heading text-[18px] font-semibold text-ink tabular-nums print:text-[#111]">
            {formatInr(inv.totalPaise)}
          </dd>
          <dt className="text-ink-soft print:text-[#555]">Paid</dt>
          <dd className="text-right text-ink-soft tabular-nums print:text-[#555]">
            {formatInr(Math.max(0, inv.paidPaise))}
          </dd>
          <dt className="font-semibold text-ink print:text-[#111]">Balance</dt>
          <dd
            className={cn(
              "text-right font-semibold tabular-nums print:text-[#111]",
              inv.duePaise > 0 ? "text-terracotta" : "text-lawn",
            )}
          >
            {formatInr(inv.duePaise)}
          </dd>
        </dl>

        {inv.note && (
          <p className="mt-8 text-[13.5px] whitespace-pre-line text-ink-soft print:text-[#555]">
            {inv.note}
          </p>
        )}

        {inv.payments.length > 0 && (
          <div className="mt-9">
            <p className="text-[12px] font-medium tracking-[0.08em] text-ink-soft uppercase print:text-[#555]">
              Payments
            </p>
            <ul className="mt-2 grid gap-1.5 text-[13.5px]">
              {inv.payments.map((p) => (
                <li key={p._id} className="flex justify-between gap-4">
                  <span className="text-ink-soft print:text-[#555]">
                    {dayMonth(p.paidOn)}, {methodLabel(p.method)}
                  </span>
                  <span className="text-ink tabular-nums print:text-[#111]">
                    {formatInr(p.amountPaise)}
                  </span>
                </li>
              ))}
              {inv.refunds
                .filter((r) => r.kind === "refund")
                .map((r) => (
                  <li key={r._id} className="flex justify-between gap-4">
                    <span className="text-ink-soft print:text-[#555]">
                      {dayMonth(r.date)}, refunded
                    </span>
                    <span className="text-ink tabular-nums print:text-[#111]">
                      −{formatInr(r.amountPaise)}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        )}

        <p className="mt-10 text-[13px] text-ink-soft print:text-[#555]">
          Thank you for trusting us with your pet.
        </p>
      </article>

      <Sheet open={panel} onOpenChange={setPanel}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[540px]"
        >
          <RecordPayment
            key={opened}
            bookingId={inv.bookingId ?? undefined}
            invoiceId={inv.bookingId ? undefined : (inv._id as Id<"invoices">)}
            onDone={() => setPanel(false)}
          />
        </SheetContent>
      </Sheet>
    </>,
  );
}
