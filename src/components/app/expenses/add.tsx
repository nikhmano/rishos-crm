"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { addDays, shortDay, today } from "@/lib/day";
import { formatInr, parseRupees } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Choice, Label, field } from "../kit";
import { primary, quiet, toDate, toIso, unroll } from "../enquiries/shared";
import { METHODS, type Method } from "../payments/record";
import { CATEGORIES, type Category } from "./shared";

/** Note down money spent. */
export function AddExpense({ onDone }: { onDone: () => void }) {
  const add = useMutation(api.expenses.add);
  const remove = useMutation(api.expenses.remove);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category | undefined>();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("upi");
  const [date, setDate] = useState(today);
  const [dayOpen, setDayOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const paise = parseRupees(amount);
  const ready =
    title.trim() !== "" && category !== undefined && (paise ?? 0) > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !category || !paise) return;
    setSaving(true);
    try {
      const id = await add({
        title: title.trim(),
        category,
        amountPaise: paise,
        method,
        date,
        note: note.trim() || undefined,
      });
      toast(`${formatInr(paise)} for ${title.trim()} saved`, {
        action: { label: "Undo", onClick: () => void remove({ id }) },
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
          Add expense
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          Money that went out of the lounge.
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          <div>
            <Label htmlFor="exp-title">What for</Label>
            <input
              id="exp-title"
              autoFocus
              className={field}
              placeholder="Dog food, 20 kg"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              autoComplete="off"
            />
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">
              Category
            </p>
            <Choice
              label="Category"
              value={category}
              options={CATEGORIES}
              onChange={setCategory}
            />
          </div>

          <div>
            <Label htmlFor="exp-amount">Amount</Label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
                ₹
              </span>
              <input
                id="exp-amount"
                inputMode="decimal"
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

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Paid by</p>
            <Choice
              label="Paid by"
              value={method}
              options={METHODS}
              onChange={setMethod}
            />
          </div>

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

          <div>
            <Label htmlFor="exp-note" hint="Optional">
              Note
            </Label>
            <textarea
              id="exp-note"
              className={cn(field, "h-auto min-h-20 py-3")}
              placeholder="Shop, bill number, anything to remember"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
        <button type="button" onClick={onDone} className={quiet}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={!ready || saving}
          className={cn(primary, "min-w-32")}
        >
          {saving ? "Saving" : "Save expense"}
        </button>
      </div>
    </form>
  );
}
