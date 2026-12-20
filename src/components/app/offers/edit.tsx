"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { offerSummary } from "@/convex/lib/offers";
import { PRICE_LIST } from "@/convex/lib/prices";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { shortDay } from "@/lib/day";
import { parseRupees } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Choice, Label, field } from "../kit";
import { primary, quiet, toDate, toIso, unroll } from "../enquiries/shared";
import { KINDS, type Draft } from "./shared";

const num = (s: string) => (s.trim() === "" ? undefined : Number(s));

/** Add or change one offer. */
export function OfferPanel({
  start,
  focusTag,
  onDone,
}: {
  start: Draft;
  focusTag?: boolean;
  onDone: () => void;
}) {
  const create = useMutation(api.offers.create);
  const update = useMutation(api.offers.update);
  const remove = useMutation(api.offers.remove);
  const knownTags = useQuery(api.customers.allTags);

  const [d, setD] = useState<Draft>(start);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));

  const args = {
    name: d.name.trim(),
    kind: d.kind,
    percent: d.kind === "percent" ? num(d.percent) : undefined,
    flatPaise: d.kind === "flat" ? parseRupees(d.flat) : undefined,
    itemId: d.itemId || undefined,
    buy: d.kind === "buy_get" ? num(d.buy) : undefined,
    get: d.kind === "buy_get" ? num(d.get) : undefined,
    tag: d.tag.trim().toLowerCase() || undefined,
    validFrom: d.validFrom || undefined,
    validTo: d.validTo || undefined,
  };
  const problem = !args.name
    ? "Give the offer a name."
    : d.kind === "percent" &&
        !(
          Number.isInteger(args.percent) &&
          args.percent! >= 1 &&
          args.percent! <= 100
        )
      ? "Pick a percent from 1 to 100."
      : d.kind === "flat" && !((args.flatPaise ?? 0) > 0)
        ? "Enter an amount above zero."
        : d.kind === "buy_get" && !args.itemId
          ? "Pick the item for buy and get."
          : d.kind === "buy_get" &&
              !(
                Number.isInteger(args.buy) &&
                args.buy! >= 1 &&
                Number.isInteger(args.get) &&
                args.get! >= 1
              )
            ? "Buy and get both need to be at least 1."
            : args.validFrom && args.validTo && args.validTo < args.validFrom
              ? "The offer can't end before it starts."
              : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (problem) return;
    setSaving(true);
    try {
      if (d.id) await update({ id: d.id, ...args });
      else await create(args);
      toast(`${args.name} saved`);
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  const drop = async () => {
    if (!d.id) return;
    try {
      await remove({ id: d.id });
      toast(`${args.name || "Offer"} removed`);
      onDone();
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const tagIdeas = (knownTags ?? []).filter((t) => t !== args.tag).slice(0, 8);

  return (
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          {d.id ? "Edit offer" : "Add offer"}
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          The desk picks it on the bill when someone pays.
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          <div>
            <Label htmlFor="offer-name">Name</Label>
            <input
              id="offer-name"
              autoFocus={!focusTag}
              className={field}
              placeholder="Diwali week, Regulars"
              value={d.name}
              onChange={(e) => set({ name: e.target.value })}
              maxLength={60}
              autoComplete="off"
            />
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Kind</p>
            <Choice
              label="Kind"
              value={d.kind}
              options={KINDS}
              onChange={(kind) => set({ kind })}
            />
          </div>

          {d.kind === "percent" && (
            <div>
              <Label htmlFor="offer-pct">Percent off</Label>
              <div className="relative">
                <input
                  id="offer-pct"
                  inputMode="numeric"
                  className={cn(field, "pr-9 tabular-nums")}
                  value={d.percent}
                  onChange={(e) =>
                    set({
                      percent: e.target.value.replace(/\D/g, "").slice(0, 3),
                    })
                  }
                  autoComplete="off"
                />
                <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
                  %
                </span>
              </div>
            </div>
          )}

          {d.kind === "flat" && (
            <div>
              <Label htmlFor="offer-flat">Amount off</Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
                  ₹
                </span>
                <input
                  id="offer-flat"
                  inputMode="decimal"
                  className={cn(field, "pl-8 tabular-nums")}
                  placeholder="200"
                  value={d.flat}
                  onChange={(e) =>
                    set({ flat: e.target.value.replace(/[^\d.]/g, "") })
                  }
                  autoComplete="off"
                />
              </div>
            </div>
          )}

          {d.kind === "buy_get" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="offer-buy">Buy</Label>
                <input
                  id="offer-buy"
                  inputMode="numeric"
                  className={cn(field, "tabular-nums")}
                  value={d.buy}
                  onChange={(e) =>
                    set({ buy: e.target.value.replace(/\D/g, "").slice(0, 2) })
                  }
                  autoComplete="off"
                />
              </div>
              <div>
                <Label htmlFor="offer-get">Get free</Label>
                <input
                  id="offer-get"
                  inputMode="numeric"
                  className={cn(field, "tabular-nums")}
                  value={d.get}
                  onChange={(e) =>
                    set({ get: e.target.value.replace(/\D/g, "").slice(0, 2) })
                  }
                  autoComplete="off"
                />
              </div>
            </div>
          )}

          <div>
            <Label
              htmlFor="offer-item"
              hint={d.kind === "buy_get" ? undefined : "Optional"}
            >
              {d.kind === "buy_get" ? "On" : "Only on"}
            </Label>
            <select
              id="offer-item"
              className={cn(field, "cursor-pointer appearance-none bg-surface")}
              value={d.itemId}
              onChange={(e) => set({ itemId: e.target.value })}
            >
              <option value="">
                {d.kind === "buy_get" ? "Pick an item" : "Anything on the bill"}
              </option>
              {PRICE_LIST.map((g) => (
                <optgroup key={g.id} label={g.name}>
                  {g.items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="offer-tag" hint="Optional">
              Only for owners tagged
            </Label>
            <input
              id="offer-tag"
              autoFocus={focusTag}
              className={field}
              placeholder="Everyone"
              value={d.tag}
              onChange={(e) => set({ tag: e.target.value })}
              maxLength={30}
              autoComplete="off"
            />
            {tagIdeas.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {tagIdeas.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => set({ tag: t })}
                    className="inline-flex h-7 cursor-pointer items-center rounded-full border border-line px-2.5 text-[12.5px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-2 text-[12.5px] text-ink-soft">
              Tag owners on their profile in Customers.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <DayPick
              label="Starts"
              empty="Now"
              value={d.validFrom}
              onChange={(validFrom) => set({ validFrom })}
            />
            <DayPick
              label="Ends"
              empty="No end"
              value={d.validTo}
              onChange={(validTo) => set({ validTo })}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-line px-6 py-4">
        {d.id && (
          <button
            type="button"
            onClick={drop}
            className="inline-flex h-10 cursor-pointer items-center rounded-xl px-3 text-[14px] font-medium text-terracotta transition-colors hover:bg-terracotta/10"
          >
            Remove
          </button>
        )}
        <p className="min-w-0 flex-1 truncate text-right text-[13px] text-ink-soft">
          {problem ?? offerSummary(args)}
        </p>
        <button type="button" onClick={onDone} className={quiet}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={!!problem || saving}
          className={cn(primary, "min-w-24")}
        >
          {saving ? "Saving" : "Save"}
        </button>
      </div>
    </form>
  );
}

function DayPick({
  label,
  empty,
  value,
  onChange,
}: {
  label: string;
  empty: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <p className="mb-1.5 text-[13.5px] font-medium text-ink">{label}</p>
      <div className="relative">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            aria-label={label}
            className={cn(
              field,
              "flex cursor-pointer items-center pr-9 text-left",
              !value && "text-ink-soft",
            )}
          >
            {value ? shortDay(value) : empty}
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className={cn("w-auto border border-line bg-surface p-3", unroll)}
          >
            <Calendar
              mode="single"
              selected={value ? toDate(value) : undefined}
              onSelect={(day) => {
                if (day) onChange(toIso(day));
                setOpen(false);
              }}
              defaultMonth={value ? toDate(value) : undefined}
              showOutsideDays={false}
              className="bg-transparent"
            />
          </PopoverContent>
        </Popover>
        {value && (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            onClick={() => onChange("")}
            className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-ink-soft hover:bg-surface-2 hover:text-ink"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
