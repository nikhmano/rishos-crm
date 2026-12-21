"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Search } from "lucide-react";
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
import { addDays, dayMonth, shortDay, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Choice, PetMark, field, formatPhone } from "../kit";
import { primary, quiet, toDate, toIso, unroll } from "../enquiries/shared";
import { METHODS, type Method } from "../payments/record";
import { packLine, speciesText, type Pack } from "./shared";

type Owner = FunctionReturnType<typeof api.customers.search>[number];
type PayChoice = Method | "later";

const PAY_OPTIONS: { value: PayChoice; label: string }[] = [
  ...METHODS,
  { value: "later", label: "Not paid yet" },
];

/** Sell a pack to one pet, and take the money in the same go. */
export function SellPack({
  packs,
  onDone,
}: {
  packs: Pack[];
  onDone: () => void;
}) {
  const sell = useMutation(api.packs.sell);
  const remove = useMutation(api.packs.remove);

  const [packId, setPackId] = useState<Id<"packs"> | undefined>(packs[0]?._id);
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState<Owner | null>(null);
  const [petId, setPetId] = useState<Id<"pets"> | undefined>();
  const [startsOn, setStartsOn] = useState(today);
  const [dayOpen, setDayOpen] = useState(false);
  const [pay, setPay] = useState<PayChoice>("upi");
  const [every, setEvery] = useState<"once" | "month">("once");
  const [saving, setSaving] = useState(false);

  const results = useQuery(api.customers.search, owner ? "skip" : { q });
  const pack = packs.find((p) => p._id === packId);
  const fits = (species: string) => !pack?.species || pack.species === species;
  const pet = owner?.pets.find((p) => p._id === petId);
  const ready =
    pack !== undefined &&
    owner !== null &&
    pet !== undefined &&
    fits(pet.species);

  const pickOwner = (c: Owner) => {
    setOwner(c);
    const ok = c.pets.filter((p) => fits(p.species));
    setPetId(ok.length === 1 ? ok[0]._id : undefined);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !pack || !owner || !pet) return;
    setSaving(true);
    try {
      const saleId = await sell({
        packId: pack._id,
        customerId: owner._id,
        petId: pet._id,
        startsOn,
        pay: pay === "later" ? undefined : { method: pay },
        monthly: every === "month" || undefined,
      });
      toast(
        every === "month"
          ? `${pet.name} is on a monthly ${pack.name}`
          : `${pack.name} sold for ${pet.name}`,
        {
          action: {
            label: "Undo",
            onClick: () =>
              void remove({ saleId }).catch((err) =>
                toast.error(errorText(err)),
              ),
          },
        },
      );
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  const nextMonth = addMonthsIso(startsOn, 1);
  const ends = pack
    ? every === "month"
      ? addDays(nextMonth, -1)
      : addDays(startsOn, pack.validDays - 1)
    : undefined;

  return (
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          Sell a pack
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          Paid up front, used a day at a time.
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Pack</p>
            <div role="radiogroup" aria-label="Pack" className="grid gap-2">
              {packs.map((p) => (
                <button
                  key={p._id}
                  type="button"
                  role="radio"
                  aria-checked={packId === p._id}
                  onClick={() => {
                    setPackId(p._id);
                    if (pet && p.species && pet.species !== p.species)
                      setPetId(undefined);
                  }}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                    packId === p._id
                      ? "border-sunflower/70 bg-sunflower/[0.08]"
                      : "border-line bg-surface hover:bg-surface-2",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-medium text-ink">
                      {p.name}
                    </span>
                    <span className="block truncate text-[12.5px] text-ink-soft">
                      {packLine(p)}. {speciesText(p.species)}
                    </span>
                  </span>
                  <span className="shrink-0 text-[14px] font-semibold text-ink tabular-nums">
                    {p.pricePaise !== undefined ? formatInr(p.pricePaise) : ""}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">For</p>
            {owner ? (
              <div className="grid gap-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-medium text-ink">
                      {owner.name}
                    </span>
                    <span className="block truncate text-[12.5px] text-ink-soft tabular-nums">
                      {formatPhone(owner.phone)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOwner(null);
                      setPetId(undefined);
                    }}
                    className="h-8 shrink-0 cursor-pointer rounded-lg px-2.5 text-[13px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
                  >
                    Change
                  </button>
                </div>
                {owner.pets.length === 0 ? (
                  <p className="text-[13.5px] text-ink-soft">
                    No pets saved for {owner.name} yet.
                  </p>
                ) : (
                  <div
                    role="radiogroup"
                    aria-label="Pet"
                    className="flex flex-wrap gap-2"
                  >
                    {owner.pets.map((p) => {
                      const ok = fits(p.species);
                      return (
                        <button
                          key={p._id}
                          type="button"
                          role="radio"
                          aria-checked={petId === p._id}
                          disabled={!ok}
                          title={
                            ok
                              ? undefined
                              : `${pack?.name} is only for ${pack?.species}s`
                          }
                          onClick={() => setPetId(p._id)}
                          className={cn(
                            "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border pr-4 pl-2 text-[14px] font-medium transition-colors disabled:cursor-default disabled:opacity-40",
                            petId === p._id
                              ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
                              : "border-line bg-surface text-ink hover:bg-surface-2",
                          )}
                        >
                          <PetMark
                            name={p.name}
                            species={p.species}
                            size={26}
                          />
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid gap-2">
                <label className="relative">
                  <span className="sr-only">Find an owner</span>
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft" />
                  <input
                    className={cn(field, "pl-10")}
                    placeholder="Owner's name, phone or pet's name"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    autoComplete="off"
                  />
                </label>
                <ul className="grid gap-1">
                  {(q.trim() === "" ? [] : (results ?? []))
                    .slice(0, 6)
                    .map((c) => (
                      <li key={c._id}>
                        <button
                          type="button"
                          onClick={() => pickOwner(c)}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-[14.5px] text-ink">
                              {c.name}
                            </span>
                            <span className="block truncate text-[12.5px] text-ink-soft">
                              {c.pets.map((p) => p.name).join(", ") ||
                                "No pets yet"}
                            </span>
                          </span>
                          <span className="shrink-0 text-[12.5px] text-ink-soft tabular-nums">
                            {formatPhone(c.phone)}
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
                {results !== undefined && results.length === 0 && (
                  <p className="px-3 py-2 text-[13.5px] text-ink-soft">
                    Nobody saved by that name or number. Add them in Customers
                    first.
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">
              How often
            </p>
            <Choice
              label="How often"
              value={every}
              options={[
                { value: "once", label: "One time" },
                { value: "month", label: "Every month" },
              ]}
              onChange={setEvery}
            />
            {every === "month" && pack && (
              <p className="mt-2 text-[13px] text-ink-soft">
                {pack.sessions} days of {pack.service.toLowerCase()} each month.
                A new month starts on the {ordinal(startsOn)}, to be paid then.
                Stop it any time.
              </p>
            )}
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Starts</p>
            <Popover open={dayOpen} onOpenChange={setDayOpen}>
              <PopoverTrigger
                aria-label="Starts"
                className={cn(
                  field,
                  "flex cursor-pointer items-center text-left",
                )}
              >
                {startsOn === today() ? "Today" : shortDay(startsOn)}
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
                  selected={toDate(startsOn)}
                  onSelect={(d) => {
                    if (d) setStartsOn(toIso(d));
                    setDayOpen(false);
                  }}
                  defaultMonth={toDate(startsOn)}
                  showOutsideDays={false}
                  className="bg-transparent"
                />
              </PopoverContent>
            </Popover>
            {ends && (
              <p className="mt-2 text-[13px] text-ink-soft">
                Good until {dayMonth(ends)}.
              </p>
            )}
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Paid by</p>
            <Choice
              label="Paid by"
              value={pay}
              options={PAY_OPTIONS}
              onChange={setPay}
            />
            {pay === "later" && (
              <p className="mt-2 text-[13px] text-ink-soft">
                Record the money in Payments when it comes in.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-line px-6 py-4">
        {pack?.pricePaise !== undefined && (
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-ink-soft">
              {pay === "later" ? "To be paid" : "Taking now"}
            </span>
            <span className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
              {formatInr(pack.pricePaise)}
            </span>
          </div>
        )}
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
              : every === "month"
                ? "Start monthly plan"
                : "Sell pack"}
          </button>
        </div>
      </div>
    </form>
  );
}

/** Same day next month; the 31st becomes the month's last day. */
function addMonthsIso(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last)))
    .toISOString()
    .slice(0, 10);
}

/** "2026-12-03" -> "3rd". */
function ordinal(iso: string): string {
  const d = Number(iso.slice(8, 10));
  const tail =
    d % 10 === 1 && d !== 11
      ? "st"
      : d % 10 === 2 && d !== 12
        ? "nd"
        : d % 10 === 3 && d !== 13
          ? "rd"
          : "th";
  return `${d}${tail}`;
}
