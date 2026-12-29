"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Banknote, QrCode, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ARCHIVED } from "@/lib/archived";
import { errorText } from "@/lib/convex-error";
import { addDays, dayMonth, shortDay, stayLabel, today } from "@/lib/day";
import { formatInr, parseRupees } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Choice, Label, field } from "../kit";
import {
  outline,
  primary,
  quiet,
  toDate,
  toIso,
  unroll,
} from "../enquiries/shared";
import { BillPicker, billFor, emptyBill, type Bill } from "./bill";
import { PayRequest } from "./request";
import { useSendForm } from "../../sheet/use-send-form";

export type Balance = FunctionReturnType<typeof api.payments.balances>[number];
type Enquiry = FunctionReturnType<typeof api.payments.enquiries>[number];
type Pick =
  | { kind: "booking"; id: Id<"bookings"> }
  | { kind: "enquiry"; id: Id<"enquiries"> };

const STAGE_TEXT: Record<Enquiry["stage"], string> = {
  new: "New enquiry",
  visited: "Visited",
  follow_up: "Follow up",
  booked: "Booked enquiry",
  lost: "Lost enquiry",
};
export type Method = "upi" | "cash" | "card" | "bank";

export const METHODS: { value: Method; label: string }[] = [
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank", label: "Bank transfer" },
];
export const methodLabel = (m: Method | "credit") =>
  m === "credit" ? "Credit" : (METHODS.find((x) => x.value === m)?.label ?? m);

export const petsText = (pets: string[]) =>
  pets.length === 0
    ? "No pets"
    : pets.length <= 2
      ? pets.join(" and ")
      : `${pets.slice(0, -1).join(", ")} and ${pets.at(-1)}`;

/**
 * Note down money a pet parent paid. Opens on a booking, or lets you pick any
 * booking, or an enquiry paying an advance before they've booked.
 */
export function RecordPayment({
  bookingId,
  invoiceId,
  afterBooking,
  firstPaise,
  way,
  inline,
  onDone,
}: {
  bookingId?: Id<"bookings">;
  /** Straight after Add booking, when they're paying only part of it now. */
  firstPaise?: number;
  /** Shown in a drop-down instead of the side panel: plain headings. */
  inline?: boolean;
  /** Opened for one way of paying: note it down, a QR code, or a payment link. */
  way?: "record" | "qr" | "link";
  /** Straight after Add booking: pay for the whole stay up front. */
  afterBooking?: boolean;
  /** A stand-alone invoice being paid from its own page. */
  invoiceId?: Id<"invoices">;
  onDone: () => void;
}) {
  if (invoiceId)
    return <InvoicePayment invoiceId={invoiceId} onDone={onDone} />;
  return (
    <StayPayment
      bookingId={bookingId}
      afterBooking={afterBooking}
      firstPaise={firstPaise}
      way={way}
      inline={inline}
      onDone={onDone}
    />
  );
}

function StayPayment({
  bookingId,
  afterBooking = false,
  firstPaise,
  way,
  inline = false,
  onDone,
}: {
  bookingId?: Id<"bookings">;
  afterBooking?: boolean;
  firstPaise?: number;
  way?: "record" | "qr" | "link";
  inline?: boolean;
  onDone: () => void;
}) {
  // Straight after Add booking the stay isn't on the lists yet: ask for it.
  const balances = useQuery(
    api.payments.balances,
    afterBooking && bookingId ? { include: bookingId } : {},
  );
  // Test keys move no real money: say so while they're in.
  const rzpMode = useQuery(api.razorpay.mode);
  const enquiries = useQuery(api.payments.enquiries);
  const record = useMutation(api.payments.record);
  const remove = useMutation(api.payments.remove);
  const sendForm = useSendForm();
  const startRequest = useMutation(api.razorpay.start);
  const openSheets = useMutation(api.sheets.openForBooking);
  const router = useRouter();
  // After Add booking, paying leads straight into the admission sheet.
  const toSheet = async () => {
    // While the admission sheets are archived, stay on the page we booked from.
    if (!bookingId || ARCHIVED) return onDone();
    try {
      const id = await openSheets({ bookingId });
      router.push(`/sheets/${id}`);
    } catch (err) {
      toast.error(errorText(err));
    }
    onDone();
  };

  const [picked, setPicked] = useState<Pick | undefined>(
    bookingId ? { kind: "booking", id: bookingId } : undefined,
  );
  const [q, setQ] = useState("");
  const [bill, setBill] = useState<Bill>(emptyBill());
  const [menuQ, setMenuQ] = useState("");
  // Paid in cash or some other way: note it down instead of asking Razorpay.
  const [manual, setManual] = useState(way === "record");
  const [requestId, setRequestId] = useState<Id<"payRequests"> | undefined>();
  const [method, setMethod] = useState<Method | "credit">("upi");
  const [transId, setTransId] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [dayOpen, setDayOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const booking =
    picked?.kind === "booking"
      ? balances?.find((b) => b.bookingId === picked.id)
      : undefined;
  const enquiry =
    picked?.kind === "enquiry"
      ? enquiries?.find((e) => e.enquiryId === picked.id)
      : undefined;
  const chosen = booking ?? enquiry;
  // What's left on the stay. It can be paid ahead, before the pet arrives.
  const stayDue = booking?.leftPaise ?? 0;

  // Start the bill the first time something is chosen: what's left on the
  // stay. The dog size is left for them to tap.
  const [filledFor, setFilledFor] = useState<string | undefined>(undefined);
  const chosenId = booking?.bookingId ?? enquiry?.enquiryId;
  if (chosenId && filledFor !== chosenId) {
    setFilledFor(chosenId);
    setBill(
      emptyBill(
        stayDue
          ? (firstPaise !== undefined
              ? Math.min(firstPaise, stayDue)
              : stayDue) / 100
          : undefined,
        undefined,
        booking?.pets.filter((_, i) => booking.petInfo[i]?.species === "dog"),
      ),
    );
    setMenuQ("");
  }
  const species = new Set<string>(
    booking
      ? booking.petInfo.map((p) => p.species)
      : enquiry?.species
        ? [enquiry.species]
        : [],
  );

  const t = q.trim().toLowerCase();
  const digits = t.replace(/\D/g, "");
  const hit = (x: { owner: string; pets: string[]; phone: string }) =>
    !t ||
    x.owner.toLowerCase().includes(t) ||
    x.pets.some((p) => p.toLowerCase().includes(t)) ||
    (digits.length >= 3 && x.phone.includes(digits));
  const bookingHits = (balances ?? [])
    .filter(hit)
    // Unpaid ones first, then the latest stays.
    .sort(
      (a, b) =>
        Number((b.duePaise ?? 0) > 0) - Number((a.duePaise ?? 0) > 0) ||
        b.checkIn.localeCompare(a.checkIn),
    );
  const enquiryHits = (enquiries ?? []).filter(hit);

  const credit = useQuery(
    api.refunds.creditBalance,
    booking ? { customerId: booking.customerId } : "skip",
  );
  const hasStay = stayDue > 0;
  // An advance from their enquiry can already cover a new booking.
  const covered = afterBooking && booking?.leftPaise === 0;
  const total = billFor(bill, hasStay);
  const overCredit =
    manual && method === "credit" && total.totalPaise > (credit ?? 0);
  const ready =
    chosen !== undefined &&
    total.problem === null &&
    total.totalPaise > 0 &&
    !overCredit &&
    (!manual || !needsTransId(method) || transId.trim() !== "");
  const forArgs = booking
    ? { bookingId: booking.bookingId }
    : enquiry
      ? { enquiryId: enquiry.enquiryId }
      : {};

  const ask = async (kind: "qr" | "link") => {
    if (!ready) return;
    setSaving(true);
    try {
      setRequestId(await startRequest({ ...forArgs, bill: total.args, kind }));
    } catch (err) {
      toast.error(errorText(err));
    }
    setSaving(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!manual || !ready || !chosen) return;
    setSaving(true);
    try {
      const id = await record({
        ...forArgs,
        bill: total.args,
        method,
        paidOn,
        note: note.trim() || undefined,
        transId: needsTransId(method) ? transId.trim() : undefined,
      });
      const stay = booking?.bookingId;
      if (afterBooking) {
        toast(`${formatInr(total.totalPaise)} from ${chosen.owner} saved`);
        await toSheet();
        return;
      }
      toast(`${formatInr(total.totalPaise)} from ${chosen.owner} saved`, {
        duration: stay ? 10000 : undefined,
        cancel: { label: "Undo", onClick: () => void remove({ id }) },
        ...(stay && {
          action: {
            label: "Send admission form",
            onClick: () => void sendForm(stay),
          },
        }),
      });
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  // Inside the booking pop-up there's no sheet, so plain headings there.
  const Title = afterBooking || inline ? "h2" : SheetTitle;
  const Description = afterBooking || inline ? "p" : SheetDescription;
  const header = (
    <div className="px-6 pt-7 pb-6">
      <Title className="flex items-center gap-2.5 font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
        {afterBooking ? "Proceed to pay" : "Record payment"}
        {rzpMode === "test" && (
          <span className="rounded-full border border-sunflower/40 bg-sunflower/10 px-2.5 py-0.5 font-sans text-[12px] font-semibold tracking-normal text-sunflower">
            Razorpay test mode
          </span>
        )}
      </Title>
      <Description className="mt-1 text-[13.5px] text-ink-soft">
        {requestId
          ? "Through Razorpay."
          : afterBooking
            ? covered
              ? "Booked. Their advance covers the whole stay."
              : booking?.paidPaise
                ? `Booked. The ${formatInr(booking.paidPaise)} advance is already taken off.`
                : "Booked. Pick how they're paying."
            : "Tick what they're paying for, then take the money."}
      </Description>
    </div>
  );

  if (requestId && chosen) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {header}
        <div className="min-h-0 flex-1">
          <PayRequest
            id={requestId}
            who={chosen.owner}
            pets={
              booking
                ? petsText(booking.pets)
                : (enquiry!.pets[0] ?? "their pet")
            }
            onBack={() => setRequestId(undefined)}
            onDone={onDone}
            onPaid={afterBooking ? () => void toSheet() : undefined}
          />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col">
      {header}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">For</p>
            {chosen ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
                {booking ? (
                  <BookingLine b={booking} />
                ) : (
                  <EnquiryLine e={enquiry!} />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPicked(undefined);
                    setFilledFor(undefined);
                    setManual(false);
                  }}
                  className="shrink-0 cursor-pointer text-[13px] font-medium text-ink-soft hover:text-ink"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="grid gap-2">
                <label className="relative">
                  <span className="sr-only">Find a booking</span>
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft" />
                  <input
                    autoFocus
                    className={cn(field, "pl-10")}
                    placeholder="Owner, pet or phone"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    autoComplete="off"
                  />
                </label>
                {balances === undefined || enquiries === undefined ? (
                  <p className="px-1 py-2 text-[13.5px] text-ink-soft">
                    Loading
                  </p>
                ) : bookingHits.length + enquiryHits.length === 0 ? (
                  <p className="px-1 py-2 text-[13.5px] text-ink-soft">
                    Nobody matches that.
                  </p>
                ) : (
                  <>
                    {bookingHits.length > 0 && (
                      <PickList title="Bookings">
                        {bookingHits.map((b) => (
                          <li key={b.bookingId}>
                            <button
                              type="button"
                              onClick={() =>
                                setPicked({ kind: "booking", id: b.bookingId })
                              }
                              className={pickRow}
                            >
                              <BookingLine b={b} />
                            </button>
                          </li>
                        ))}
                      </PickList>
                    )}
                    {enquiryHits.length > 0 && (
                      <PickList title="Enquiries">
                        {enquiryHits.map((e) => (
                          <li key={e.enquiryId}>
                            <button
                              type="button"
                              onClick={() =>
                                setPicked({ kind: "enquiry", id: e.enquiryId })
                              }
                              className={pickRow}
                            >
                              <EnquiryLine e={e} />
                            </button>
                          </li>
                        ))}
                      </PickList>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {chosen && (
            <>
              <BillPicker
                bill={bill}
                onChange={setBill}
                species={species}
                duePaise={afterBooking ? 0 : (booking?.leftPaise ?? null)}
                bookingId={booking?.bookingId}
                search={menuQ}
                onSearch={setMenuQ}
              />
            </>
          )}

          {chosen && manual && (
            <>
              <div>
                <p className="mb-2.5 text-[13px] font-semibold text-ink">
                  Paid by
                </p>
                <MethodChoice
                  value={method}
                  onChange={setMethod}
                  creditPaise={credit ?? 0}
                />
              </div>

              <TransIdField
                method={method}
                value={transId}
                onChange={setTransId}
              />

              <div>
                <p className="mb-2.5 text-[13px] font-semibold text-ink">
                  Paid on
                </p>
                <Popover open={dayOpen} onOpenChange={setDayOpen}>
                  <PopoverTrigger
                    aria-label="Paid on"
                    className={cn(
                      field,
                      "flex cursor-pointer items-center text-left",
                    )}
                  >
                    {paidOn === today()
                      ? "Today"
                      : paidOn === addDays(today(), -1)
                        ? "Yesterday"
                        : shortDay(paidOn)}
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className={cn(
                      "w-auto border border-line bg-surface p-3",
                      unroll,
                    )}
                  >
                    <Calendar
                      mode="single"
                      selected={toDate(paidOn)}
                      onSelect={(d) => {
                        if (d) setPaidOn(toIso(d));
                        setDayOpen(false);
                      }}
                      defaultMonth={toDate(paidOn)}
                      disabled={{ after: toDate(today()) }}
                      showOutsideDays={false}
                      className="bg-transparent"
                    />
                  </PopoverContent>
                </Popover>
              </div>

              <div>
                <Label htmlFor="pay-note" hint="Optional">
                  Note
                </Label>
                <textarea
                  id="pay-note"
                  className={cn(field, "h-auto min-h-20 py-3")}
                  placeholder="UPI reference, advance, anything to remember"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={300}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="border-t border-line px-6 py-4">
        {chosen && (
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-ink-soft">
              {total.problem ??
                (overCredit
                  ? `Only ${formatInr(credit ?? 0)} in credit`
                  : null) ??
                (total.lines.length === 0
                  ? "Tick something above"
                  : `${total.lines.length} ${total.lines.length === 1 ? "thing" : "things"}`)}
            </span>
            <span className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
              {formatInr(total.totalPaise)}
            </span>
          </div>
        )}
        {manual ? (
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setManual(false)}
              className={quiet}
            >
              Back
            </button>
            <button
              type="submit"
              disabled={!ready || saving}
              className={cn(primary, "min-w-32")}
            >
              {saving ? "Saving" : "Save payment"}
            </button>
          </div>
        ) : covered && total.totalPaise === 0 ? (
          <button
            type="button"
            onClick={() => void toSheet()}
            className={cn(primary, "w-full")}
          >
            Done
          </button>
        ) : afterBooking && chosen ? (
          <div className="grid gap-2">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!ready || saving}
                onClick={() => void ask("qr")}
                className={cn(
                  outline,
                  "h-14 flex-col gap-1 rounded-xl text-[13.5px]",
                )}
              >
                <QrCode className="size-5" />
                UPI QR
              </button>
              <button
                type="button"
                disabled={!ready || saving}
                onClick={() => void ask("link")}
                className={cn(
                  outline,
                  "h-14 flex-col gap-1 rounded-xl text-[13.5px]",
                )}
              >
                <Send className="size-5" />
                Payment link
              </button>
              <button
                type="button"
                disabled={!ready || saving}
                onClick={() => {
                  setMethod("cash");
                  setManual(true);
                }}
                className={cn(
                  outline,
                  "h-14 flex-col gap-1 rounded-xl text-[13.5px]",
                )}
              >
                <Banknote className="size-5" />
                Cash
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={chosen ? () => setManual(true) : onDone}
              className={cn(quiet, "mr-auto px-2.5 whitespace-nowrap")}
            >
              {chosen ? "Paid another way" : "Cancel"}
            </button>
            {chosen && (
              <>
                {way !== "link" && (
                  <button
                    type="button"
                    disabled={!ready || saving}
                    onClick={() => void ask("qr")}
                    className={cn(
                      way === "qr"
                        ? primary
                        : cn(outline, "h-10 rounded-xl px-3.5 text-[14px]"),
                      "whitespace-nowrap",
                    )}
                  >
                    <QrCode className="size-4" />
                    UPI QR code
                  </button>
                )}
                {way !== "qr" && (
                  <button
                    type="button"
                    disabled={!ready || saving}
                    onClick={() => void ask("link")}
                    className={cn(primary, "whitespace-nowrap")}
                  >
                    <Send className="size-4" />
                    Send payment link
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </form>
  );
}

const pickRow =
  "flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2";

function PickList({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-2">
      <p className="px-3 pb-1 text-[12px] font-medium text-ink-soft">{title}</p>
      <ul className="grid gap-1">{children}</ul>
    </div>
  );
}

function EnquiryLine({ e }: { e: Enquiry }) {
  const pet =
    e.pets[0] ??
    e.breed ??
    (e.species === "dog" ? "Dog" : e.species === "cat" ? "Cat" : "");
  return (
    <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block truncate text-[14.5px] font-medium text-ink">
          {e.owner}
          {pet && <span className="font-normal text-ink-soft"> {pet}</span>}
        </span>
        <span className="block truncate text-[12.5px] text-ink-soft">
          {STAGE_TEXT[e.stage]}
          {e.from
            ? `, ${dayMonth(e.from)}${e.to && e.to !== e.from ? ` to ${dayMonth(e.to)}` : ""}`
            : ""}
        </span>
      </span>
      <span className="shrink-0 text-[13px] text-ink-soft tabular-nums">
        {e.paidPaise > 0 ? `${formatInr(e.paidPaise)} paid` : "Enquiry"}
      </span>
    </span>
  );
}

function BookingLine({ b }: { b: Balance }) {
  return (
    <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block truncate text-[14.5px] font-medium text-ink">
          {b.owner}
          <span className="font-normal text-ink-soft"> {petsText(b.pets)}</span>
        </span>
        <span className="block truncate text-[12.5px] text-ink-soft">
          {b.service}, {stayLabel(b.checkIn, b.checkOut, b.unit)}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 text-[13px] tabular-nums",
          b.duePaise ? "font-semibold text-sunflower" : "text-ink-soft",
        )}
      >
        {b.duePaise === null
          ? "No price"
          : b.duePaise > 0
            ? `${formatInr(b.duePaise)} due`
            : b.leftPaise
              ? `${formatInr(b.leftPaise)} to pay`
              : "Paid"}
      </span>
    </span>
  );
}

/** UPI, cash, card or bank, plus their credit when they have some. */
function MethodChoice({
  value,
  onChange,
  creditPaise,
}: {
  value: Method | "credit";
  onChange: (m: Method | "credit") => void;
  creditPaise: number;
}) {
  const options: { value: Method | "credit"; label: string }[] =
    creditPaise > 0
      ? [
          ...METHODS,
          { value: "credit", label: `Credit, ${formatInr(creditPaise)}` },
        ]
      : METHODS;
  return (
    <Choice
      label="Paid by"
      value={value === "credit" && creditPaise <= 0 ? undefined : value}
      options={options}
      onChange={onChange}
    />
  );
}

/** Money taken against a stand-alone invoice: an amount, not a bill. */
function InvoicePayment({
  invoiceId,
  onDone,
}: {
  invoiceId: Id<"invoices">;
  onDone: () => void;
}) {
  const inv = useQuery(api.invoices.get, { id: invoiceId });
  const credit = useQuery(
    api.refunds.creditBalance,
    inv ? { customerId: inv.customerId } : "skip",
  );
  const record = useMutation(api.payments.record);
  const remove = useMutation(api.payments.remove);
  const [amount, setAmount] = useState<string | undefined>();
  const [method, setMethod] = useState<Method | "credit">("upi");
  const [transId, setTransId] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [dayOpen, setDayOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const due = inv?.duePaise ?? 0;
  const typed = amount ?? (due ? String(due / 100) : "");
  const paise = parseRupees(typed) ?? 0;
  const problem = !inv
    ? null
    : paise <= 0
      ? "Enter an amount"
      : paise > due
        ? `Only ${formatInr(due)} is left`
        : method === "credit" && paise > (credit ?? 0)
          ? `Only ${formatInr(credit ?? 0)} in credit`
          : needsTransId(method) && !transId.trim()
            ? "Add the transaction ID"
            : null;
  const ready = inv && problem === null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !inv) return;
    setSaving(true);
    try {
      const id = await record({
        invoiceId,
        amountPaise: paise,
        method,
        paidOn,
        note: note.trim() || undefined,
        transId: needsTransId(method) ? transId.trim() : undefined,
      });
      toast(`${formatInr(paise)} from ${inv.customer?.name ?? "them"} saved`, {
        cancel: { label: "Undo", onClick: () => void remove({ id }) },
      });
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          Record payment
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          {inv
            ? `Invoice #${String(inv.number).padStart(4, "0")} for ${inv.customer?.name ?? "a removed customer"}, ${formatInr(due)} left to pay.`
            : "Loading"}
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          <div>
            <Label htmlFor="inv-pay-amount">Amount</Label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
                ₹
              </span>
              <input
                id="inv-pay-amount"
                inputMode="decimal"
                className={cn(field, "pl-8 tabular-nums")}
                placeholder="0"
                value={typed}
                onChange={(e) =>
                  setAmount(e.target.value.replace(/[^\d.,]/g, ""))
                }
                autoComplete="off"
              />
            </div>
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Paid by</p>
            <MethodChoice
              value={method}
              onChange={setMethod}
              creditPaise={credit ?? 0}
            />
          </div>

          <TransIdField method={method} value={transId} onChange={setTransId} />

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Paid on</p>
            <Popover open={dayOpen} onOpenChange={setDayOpen}>
              <PopoverTrigger
                aria-label="Paid on"
                className={cn(
                  field,
                  "flex cursor-pointer items-center text-left",
                )}
              >
                {paidOn === today()
                  ? "Today"
                  : paidOn === addDays(today(), -1)
                    ? "Yesterday"
                    : shortDay(paidOn)}
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className={cn(
                  "w-auto border border-line bg-surface p-3",
                  unroll,
                )}
              >
                <Calendar
                  mode="single"
                  selected={toDate(paidOn)}
                  onSelect={(d) => {
                    if (d) setPaidOn(toIso(d));
                    setDayOpen(false);
                  }}
                  defaultMonth={toDate(paidOn)}
                  disabled={{ after: toDate(today()) }}
                  showOutsideDays={false}
                  className="bg-transparent"
                />
              </PopoverContent>
            </Popover>
          </div>

          <div>
            <Label htmlFor="inv-pay-note" hint="Optional">
              Note
            </Label>
            <textarea
              id="inv-pay-note"
              className={cn(field, "h-auto min-h-20 py-3")}
              placeholder="UPI reference, anything to remember"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
            />
          </div>
        </div>
      </div>

      <div className="border-t border-line px-6 py-4">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <span className="text-[13px] text-ink-soft">
            {problem ?? "Paying"}
          </span>
          <span className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
            {formatInr(paise)}
          </span>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button data-cancel type="button" onClick={onDone} className={quiet}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={!ready || saving}
            className={cn(primary, "min-w-32")}
          >
            {saving ? "Saving" : "Save payment"}
          </button>
        </div>
      </div>
    </form>
  );
}

/** UPI, card and bank payments carry the transaction ID from the receipt. */
export const needsTransId = (m: Method | "credit") =>
  m === "upi" || m === "card" || m === "bank";

export function TransIdField({
  method,
  value,
  onChange,
}: {
  method: Method | "credit";
  value: string;
  onChange: (v: string) => void;
}) {
  if (!needsTransId(method)) return null;
  return (
    <div>
      <Label htmlFor={`trans-id-${method}`}>Transaction ID</Label>
      <input
        id={`trans-id-${method}`}
        className={cn(field, "font-mono tracking-wide")}
        placeholder={
          method === "upi"
            ? "UTR or UPI reference, e.g. 412345678901"
            : "Reference on the receipt"
        }
        value={value}
        maxLength={60}
        onChange={(e) => onChange(e.target.value.replace(/\s+/g, ""))}
        autoComplete="off"
      />
      <p className="mt-1.5 text-[12.5px] text-ink-soft">
        From the parent&rsquo;s payment screen or the bank message.
      </p>
    </div>
  );
}
