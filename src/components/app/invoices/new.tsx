"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Label, field } from "../kit";
import { primary, quiet } from "../enquiries/shared";
import { BillPicker, billFor, emptyBill, type Bill } from "../payments/bill";
import { CustomerPick, type Customer } from "./customer-pick";

/** A stand-alone invoice: things from the price list for one pet parent. */
export function NewInvoice({
  onDone,
  inline = false,
}: {
  onDone: (id?: Id<"invoices">) => void;
  /** Shown in a drop-down instead of the side panel: plain headings. */
  inline?: boolean;
}) {
  const Title = inline ? "h2" : SheetTitle;
  const Description = inline ? "p" : SheetDescription;
  const create = useMutation(api.invoices.create);
  const [customer, setCustomer] = useState<Customer | undefined>();
  const [petIds, setPetIds] = useState<Id<"pets">[]>([]);
  const [bill, setBill] = useState<Bill>(emptyBill());
  const [menuQ, setMenuQ] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const choose = (c: Customer | undefined) => {
    setCustomer(c);
    const pets = c?.pets ?? [];
    setPetIds(pets.length === 1 ? [pets[0]._id] : []);
    // The dog size is left for them to tap.
    setBill(emptyBill());
  };

  const pets = (customer?.pets ?? []).filter((p) => petIds.includes(p._id));
  const species = new Set<string>(
    (pets.length ? pets : (customer?.pets ?? [])).map((p) => p.species),
  );
  const total = billFor(bill, false);
  const ready =
    customer !== undefined && total.problem === null && total.totalPaise > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !customer) return;
    setSaving(true);
    try {
      const { items, size, offer, offerId, customPaise, discount } =
        total.args;
      const id = await create({
        customerId: customer._id,
        petIds,
        bill: { items, size, offer, offerId, customPaise, discount },
        note: note.trim() || undefined,
      });
      toast(`Draft invoice for ${customer.name} saved`);
      onDone(id);
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <Title className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          New invoice
        </Title>
        <Description className="mt-1 text-[13.5px] text-ink-soft">
          For grooming, training, shots or anything else off the price list.
          Stays get theirs from the Due list.
        </Description>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Bill to</p>
            <CustomerPick value={customer} onChange={choose} />
          </div>

          {customer && customer.pets.length > 0 && (
            <div>
              <p className="mb-2.5 text-[13px] font-semibold text-ink">Pets</p>
              <div className="flex flex-wrap gap-2">
                {customer.pets.map((p) => {
                  const on = petIds.includes(p._id);
                  return (
                    <button
                      key={p._id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setPetIds((ids) =>
                          on ? ids.filter((x) => x !== p._id) : [...ids, p._id],
                        )
                      }
                      className={cn(
                        "h-10 cursor-pointer rounded-xl border px-4 text-[14px] font-medium transition-colors",
                        on
                          ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
                          : "border-line bg-surface text-ink hover:bg-surface-2",
                      )}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {customer && (
            <>
              <BillPicker
                bill={bill}
                onChange={setBill}
                species={species}
                duePaise={null}
                search={menuQ}
                onSearch={setMenuQ}
              />
              <div>
                <Label htmlFor="inv-note" hint="Optional">
                  Note
                </Label>
                <textarea
                  id="inv-note"
                  className={cn(field, "h-auto min-h-20 py-3")}
                  placeholder="Shows on the invoice"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="border-t border-line px-6 py-4">
        {customer && (
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-ink-soft">
              {total.problem ??
                (total.lines.length === 0
                  ? "Tick something above"
                  : `${total.lines.length} ${total.lines.length === 1 ? "line" : "lines"}`)}
            </span>
            <span className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
              {formatInr(total.totalPaise)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-end gap-2">
          <button
            data-cancel
            type="button"
            onClick={() => onDone()}
            className={quiet}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!ready || saving}
            className={cn(primary, "min-w-32")}
          >
            {saving ? "Saving" : "Save draft"}
          </button>
        </div>
      </div>
    </form>
  );
}
