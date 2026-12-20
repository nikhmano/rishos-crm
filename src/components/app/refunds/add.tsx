"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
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
import { errorText } from "@/lib/convex-error";
import { addDays, dayMonth, shortDay, stayLabel, today } from "@/lib/day";
import { formatInr, parseRupees } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Choice, Label, field } from "../kit";
import { primary, quiet, toDate, toIso, unroll } from "../enquiries/shared";
import {
  METHODS,
  methodLabel,
  petsText,
  type Method,
} from "../payments/record";
import { CustomerPick, type Customer } from "../invoices/customer-pick";
import { invoiceNo } from "../invoices/shared";

type Kind = "refund" | "credit";

/** Pay money back, or keep it with us as the customer's credit. */
export function AddRefund({ onDone }: { onDone: () => void }) {
  const create = useMutation(api.refunds.create);
  const remove = useMutation(api.refunds.remove);

  const [kind, setKind] = useState<Kind>("refund");
  const [customer, setCustomer] = useState<Customer | undefined>();
  const [paymentId, setPaymentId] = useState<Id<"payments"> | undefined>();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("upi");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(today);
  const [dayOpen, setDayOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const info = useQuery(
    api.refunds.forCustomer,
    customer ? { customerId: customer._id } : "skip",
  );
  const payment = info?.payments.find((p) => p._id === paymentId);
  const paise = parseRupees(amount) ?? 0;
  const over = kind === "refund" && payment && paise > payment.leftPaise;
  const ready =
    customer !== undefined && paise > 0 && reason.trim() !== "" && !over;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !customer) return;
    setSaving(true);
    try {
      const id = await create({
        kind,
        customerId: customer._id,
        paymentId,
        amountPaise: paise,
        method: kind === "refund" ? method : undefined,
        reason: reason.trim(),
        date,
      });
      toast(
        kind === "refund"
          ? `${formatInr(paise)} refunded to ${customer.name}`
          : `${formatInr(paise)} credit for ${customer.name}`,
        { action: { label: "Undo", onClick: () => void remove({ id }) } },
      );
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
          {kind === "refund" ? "Refund" : "Credit note"}
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          {kind === "refund"
            ? "Money going back to a pet parent."
            : "Money we keep for them. They can pay with it next time."}
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          <Choice
            label="Kind"
            value={kind}
            options={[
              { value: "refund", label: "Refund" },
              { value: "credit", label: "Credit note" },
            ]}
            onChange={setKind}
          />

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">
              Customer
            </p>
            <CustomerPick
              value={customer}
              onChange={(c) => {
                setCustomer(c);
                setPaymentId(undefined);
              }}
            />
            {info && info.creditPaise > 0 && (
              <p className="mt-2 text-[13px] text-ink-soft">
                Has {formatInr(info.creditPaise)} in credit already.
              </p>
            )}
          </div>

          {customer && info && info.payments.length > 0 && (
            <div>
              <p className="mb-2.5 text-[13px] font-semibold text-ink">
                Against a payment{" "}
                <span className="font-normal text-ink-soft">Optional</span>
              </p>
              <ul className="grid gap-1">
                {info.payments.map((p) => {
                  const on = paymentId === p._id;
                  return (
                    <li key={p._id}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          setPaymentId(on ? undefined : p._id);
                          if (!on && !amount && p.leftPaise > 0)
                            setAmount(String(p.leftPaise / 100));
                        }}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                          on
                            ? "border-sunflower/50 bg-sunflower/6"
                            : "border-transparent hover:bg-surface-2",
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-medium text-ink">
                            {formatInr(p.amountPaise)}
                            <span className="font-normal text-ink-soft">
                              {" "}
                              {methodLabel(p.method)}, {dayMonth(p.paidOn)}
                            </span>
                          </span>
                          <span className="block truncate text-[12.5px] text-ink-soft">
                            {p.stay
                              ? `${petsText(p.stay.pets)}, ${stayLabel(p.stay.checkIn, p.stay.checkOut, "night")}`
                              : p.invoiceNumber !== null
                                ? `Invoice ${invoiceNo(p.invoiceNumber)}`
                                : "Not tied to a stay"}
                          </span>
                        </span>
                        <span className="shrink-0 text-[12.5px] text-ink-soft tabular-nums">
                          {p.leftPaise < p.amountPaise
                            ? `${formatInr(p.leftPaise)} left`
                            : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div>
            <Label
              htmlFor="ref-amount"
              hint={
                kind === "refund" && payment
                  ? `Up to ${formatInr(payment.leftPaise)}`
                  : undefined
              }
            >
              Amount
            </Label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
                ₹
              </span>
              <input
                id="ref-amount"
                inputMode="decimal"
                aria-invalid={over || undefined}
                className={cn(field, "pl-8 tabular-nums")}
                placeholder="0"
                value={amount}
                onChange={(e) =>
                  setAmount(e.target.value.replace(/[^\d.,]/g, ""))
                }
                autoComplete="off"
              />
            </div>
          </div>

          {kind === "refund" && (
            <div>
              <p className="mb-2.5 text-[13px] font-semibold text-ink">
                Paid back by
              </p>
              <Choice
                label="Paid back by"
                value={method}
                options={METHODS}
                onChange={setMethod}
              />
            </div>
          )}

          <div>
            <Label htmlFor="ref-reason">Reason</Label>
            <input
              id="ref-reason"
              className={field}
              placeholder={
                kind === "refund"
                  ? "Left a day early"
                  : "Groom cancelled, kept for next visit"
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              autoComplete="off"
            />
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Date</p>
            <Popover open={dayOpen} onOpenChange={setDayOpen}>
              <PopoverTrigger
                aria-label="Date"
                className={cn(
                  field,
                  "flex cursor-pointer items-center text-left",
                )}
              >
                {date === today()
                  ? "Today"
                  : date === addDays(today(), -1)
                    ? "Yesterday"
                    : shortDay(date)}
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
                  selected={toDate(date)}
                  onSelect={(d) => {
                    if (d) setDate(toIso(d));
                    setDayOpen(false);
                  }}
                  defaultMonth={toDate(date)}
                  disabled={{ after: toDate(today()) }}
                  showOutsideDays={false}
                  className="bg-transparent"
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </div>

      <div className="border-t border-line px-6 py-4">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <span
            className={cn(
              "text-[13px]",
              over ? "text-terracotta" : "text-ink-soft",
            )}
          >
            {over && payment
              ? `Only ${formatInr(payment.leftPaise)} is left on that payment`
              : kind === "refund"
                ? "Going back"
                : "Kept as credit"}
          </span>
          <span className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
            {formatInr(paise)}
          </span>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onDone} className={quiet}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={!ready || saving}
            className={cn(primary, "min-w-32")}
          >
            {saving
              ? "Saving"
              : kind === "refund"
                ? "Save refund"
                : "Save credit note"}
          </button>
        </div>
      </div>
    </form>
  );
}
