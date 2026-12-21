"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ChevronLeft, MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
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
      {/* No page margin, so the browser leaves out its date and web
          address; the invoice carries its own margin instead. Everything
          around the invoice turns white, so no dark app shows on paper. */}
      <style>{`@media print {
        @page { size: A4; margin: 0; }
        html, body, *:has([data-print-sheet]) {
          background: #fff !important;
          color: #111 !important;
          box-shadow: none !important;
        }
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

      <InvoiceSheet inv={inv} number={number} date={date} owner={owner} />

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

type Inv = NonNullable<FunctionReturnType<typeof api.invoices.get>>;

/** The invoice itself: a white A4 sheet, the same on screen and on paper. */
export function InvoiceSheet({
  inv,
  number,
  date,
  owner,
}: {
  inv: Pick<
    Inv,
    | "status"
    | "customer"
    | "pets"
    | "stay"
    | "lines"
    | "totalPaise"
    | "paidPaise"
    | "duePaise"
    | "payments"
    | "refunds"
    | "note"
  >;
  number: string;
  date: string;
  owner: string;
}) {
  return (
    <>
      {/* A real sheet of paper, on screen and printed: white, with the
        logo, a yellow edge, and the money laid out like a proper bill. */}
      <article
        data-print-sheet
        className="relative overflow-hidden rounded-[20px] bg-white text-[#1d1d1f] shadow-[0_30px_80px_-30px_rgb(0_0_0/0.8)] [print-color-adjust:exact] print:rounded-none print:shadow-none"
      >
        <div aria-hidden className="h-2 bg-sunflower" />
        <div className="px-6 pt-8 pb-10 sm:px-12 sm:pt-10 print:px-[16mm] print:pt-[12mm] print:pb-[14mm]">
          <header className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo.png"
                alt="Risho's Paw Lounge"
                width={120}
                height={93}
                className="h-[72px] w-auto"
              />
              <div className="border-l border-[#e8e8e8] pl-4 text-[12.5px] leading-relaxed text-[#6b6b70]">
                {LOUNGE.place}
                <br />
                <span className="tabular-nums">{LOUNGE.phone}</span>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <p className="font-heading text-[30px] leading-none font-semibold tracking-[-0.03em]">
                {inv.status === "draft"
                  ? "Draft"
                  : inv.status === "void"
                    ? "Void"
                    : "Invoice"}
              </p>
              <p className="mt-2 text-[14px] font-semibold tabular-nums">
                {number}
              </p>
              <p className="mt-0.5 text-[13px] text-[#6b6b70]">
                {longDate(date)}
              </p>
            </div>
          </header>

          <div className="mt-10 grid gap-6 rounded-2xl bg-[#f7f6f2] px-6 py-5 sm:grid-cols-2 print:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8a8a90] uppercase">
                Billed to
              </p>
              <p className="mt-1.5 text-[16px] font-semibold">{owner}</p>
              {inv.customer && (
                <p className="mt-0.5 text-[13px] leading-relaxed text-[#6b6b70]">
                  <span className="tabular-nums">
                    {formatPhone(inv.customer.phone)}
                  </span>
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
                <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8a8a90] uppercase">
                  {inv.pets.length === 1 ? "Pet" : "Pets"}
                </p>
                <p className="mt-1.5 text-[16px] font-semibold">
                  {inv.pets.length ? petsText(inv.pets) : "None"}
                </p>
                {inv.stay && (
                  <p className="mt-0.5 text-[13px] text-[#6b6b70]">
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

          <table className="mt-9 w-full border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b-2 border-[#1d1d1f]">
                <th
                  scope="col"
                  className="pb-3 text-[11px] font-semibold tracking-[0.12em] text-[#8a8a90] uppercase"
                >
                  Item
                </th>
                <th
                  scope="col"
                  className="w-14 pb-3 text-right text-[11px] font-semibold tracking-[0.12em] text-[#8a8a90] uppercase"
                >
                  Qty
                </th>
                <th
                  scope="col"
                  className="w-28 pb-3 text-right text-[11px] font-semibold tracking-[0.12em] text-[#8a8a90] uppercase max-sm:hidden print:table-cell"
                >
                  Rate
                </th>
                <th
                  scope="col"
                  className="w-28 pb-3 text-right text-[11px] font-semibold tracking-[0.12em] text-[#8a8a90] uppercase"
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
                    className="border-b border-[#ececec]"
                  >
                    <td
                      className={cn(
                        "py-3.5 pr-3 align-top",
                        off ? "text-[#2f8a2a]" : "font-medium",
                      )}
                    >
                      {l.name}
                      {l.size && (
                        <span className="font-normal text-[#8a8a90]">
                          {" "}
                          {l.size}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 text-right align-top text-[#6b6b70] tabular-nums">
                      {off ? "" : l.qty}
                    </td>
                    <td className="py-3.5 text-right align-top text-[#6b6b70] tabular-nums max-sm:hidden print:table-cell">
                      {off || !l.qty
                        ? ""
                        : formatInr(Math.round(l.amountPaise / l.qty))}
                    </td>
                    <td
                      className={cn(
                        "py-3.5 text-right align-top font-medium tabular-nums",
                        off && "text-[#2f8a2a]",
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

          <div className="mt-6 flex flex-wrap items-start justify-between gap-8">
            {/* Paid in full gets a stamp; otherwise the space stays empty. */}
            <div className="min-h-16">
              {inv.status !== "draft" &&
                inv.status !== "void" &&
                inv.totalPaise > 0 &&
                inv.duePaise <= 0 && (
                  <span className="inline-flex -rotate-6 items-center rounded-xl border-[2.5px] border-[#2f8a2a] px-4 py-1.5 font-heading text-[20px] font-bold tracking-[0.18em] text-[#2f8a2a] uppercase">
                    Paid
                  </span>
                )}
            </div>
            <dl className="grid w-full max-w-[300px] grid-cols-[1fr_auto] gap-x-6 gap-y-2.5 text-[14px]">
              <dt className="text-[#6b6b70]">Total</dt>
              <dd className="text-right font-medium tabular-nums">
                {formatInr(inv.totalPaise)}
              </dd>
              <dt className="text-[#6b6b70]">Paid</dt>
              <dd className="text-right font-medium tabular-nums">
                {formatInr(Math.max(0, inv.paidPaise))}
              </dd>
              <dt
                className={cn(
                  "col-span-2 mt-2 flex items-center justify-between rounded-xl px-4 py-3",
                  inv.duePaise > 0 ? "bg-sunflower" : "bg-[#f7f6f2]",
                )}
              >
                <span className="font-semibold">Balance due</span>
                <span className="font-heading text-[20px] font-semibold tabular-nums">
                  {formatInr(inv.duePaise)}
                </span>
              </dt>
            </dl>
          </div>

          {inv.payments.length > 0 && (
            <div className="mt-10">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-[#8a8a90] uppercase">
                Payments received
              </p>
              <ul className="mt-3 grid gap-2 text-[13.5px]">
                {inv.payments.map((p) => (
                  <li
                    key={p._id}
                    className="flex justify-between gap-4 border-b border-dashed border-[#e2e2e2] pb-2"
                  >
                    <span className="text-[#6b6b70]">
                      {dayMonth(p.paidOn)}, {methodLabel(p.method)}
                      {p.ref && (
                        <span className="ml-1.5 font-mono text-[11.5px] text-[#8a8a90]">
                          {p.ref}
                        </span>
                      )}
                      {p.transId && (
                        <span className="ml-1.5 font-mono text-[11.5px] text-[#8a8a90]">
                          Txn {p.transId}
                        </span>
                      )}
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatInr(p.amountPaise)}
                    </span>
                  </li>
                ))}
                {inv.refunds
                  .filter((r) => r.kind === "refund")
                  .map((r) => (
                    <li
                      key={r._id}
                      className="flex justify-between gap-4 border-b border-dashed border-[#e2e2e2] pb-2"
                    >
                      <span className="text-[#6b6b70]">
                        {dayMonth(r.date)}, refunded
                      </span>
                      <span className="font-medium tabular-nums">
                        −{formatInr(r.amountPaise)}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}

          {inv.note && (
            <p className="mt-8 rounded-xl border-l-[3px] border-sunflower bg-[#fbfaf6] px-4 py-3 text-[13px] whitespace-pre-line text-[#55555a]">
              {inv.note}
            </p>
          )}

          <footer className="mt-12 flex flex-wrap items-end justify-between gap-4 border-t border-[#ececec] pt-5">
            <div>
              <p className="font-heading text-[16px] font-semibold">
                Thank you for trusting us with your pet.
              </p>
              <p className="mt-1 text-[12.5px] text-[#8a8a90]">
                Questions about this bill? Call or WhatsApp{" "}
                <span className="tabular-nums">{LOUNGE.phone}</span>.
              </p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/mark.png"
              alt=""
              width={36}
              height={36}
              className="size-9 opacity-90"
            />
          </footer>
        </div>
      </article>
    </>
  );
}
