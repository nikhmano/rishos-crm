"use client";

import { useQuery } from "convex/react";
import { Check, Minus, Plus, Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  offerBlocked,
  offerLine,
  offerSummary,
  type OfferRule,
} from "@/convex/lib/offers";
import {
  OFFERS,
  PRICE_LIST,
  SIZES,
  isSized,
  priceLines,
  type OfferId,
  type PriceItem,
  type Size,
} from "@/convex/lib/prices";
import { discountLine } from "@/convex/lib/discount";
import { today } from "@/lib/day";
import { formatInr, parseRupees } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Choice, field } from "../kit";
import { useMe } from "../me";

export type Bill = {
  qty: Record<string, number>; // item id -> how many; absent means not picked
  size?: Size;
  /** The dogs on the booking, when there are two or more: each gets its own
   *  size, and a groom is priced per dog. */
  dogs?: string[];
  sizes?: Record<string, Size>; // dog name -> size, only once tapped
  /** Sized item id -> the dogs getting it. Absent means all of them. */
  forDogs?: Record<string, string[]>;
  offer?: OfferId;
  /** A saved offer from Offers, with the owner's tags when it was picked. */
  saved?: { rule: OfferRule; tags: string[] };
  stay: boolean;
  stayAmount: string; // rupees, as typed
  other: string; // rupees, as typed
  /** Money off typed in by an admin: a percent, or rupees. */
  off?: { kind: "percent" | "amount"; text: string };
};

export const emptyBill = (
  stayRupees?: number,
  size?: Size,
  dogs?: string[],
): Bill => ({
  qty: {},
  size,
  dogs: dogs && dogs.length > 1 ? dogs : undefined,
  sizes: {},
  forDogs: {},
  stay: stayRupees !== undefined && stayRupees > 0,
  stayAmount: stayRupees ? String(stayRupees) : "",
  other: "",
});

/** The bill as the server wants it, and its total, or why it can't be paid. */
export function billFor(b: Bill, hasStay: boolean) {
  const args = {
    items: Object.entries(b.qty).flatMap(([id, qty]) => {
      const item = PRICE_LIST.flatMap((g) => g.items).find((i) => i.id === id);
      // Two or more dogs: a groom is one line per dog, at that dog's size.
      if (b.dogs && item && isSized(item))
        return (b.forDogs?.[id] ?? b.dogs).map((pet) => ({
          id,
          qty,
          pet,
          size: b.sizes?.[pet],
        }));
      return [{ id, qty }];
    }),
    size: b.size,
    offer: b.offer,
    offerId: b.saved?.rule._id as Id<"offers"> | undefined,
    stayPaise: hasStay && b.stay ? (parseRupees(b.stayAmount) ?? 0) : undefined,
    customPaise: parseRupees(b.other) || undefined,
    discount: discountOf(b),
  };
  try {
    let { lines, totalPaise } = priceLines(args);
    if (b.saved) {
      const line = offerLine(b.saved.rule, lines, {
        today: today(),
        tags: b.saved.tags,
      });
      lines = [...lines, line];
      totalPaise += line.amountPaise;
    }
    if (args.discount) {
      const line = discountLine(args.discount, totalPaise);
      lines = [...lines, line];
      totalPaise += line.amountPaise;
    }
    return { args, lines, totalPaise, problem: null as string | null };
  } catch (err) {
    return {
      args,
      lines: [],
      totalPaise: 0,
      problem: err instanceof Error ? err.message : "Check the bill.",
    };
  }
}

/** The typed discount as the server wants it: whole percent, or paise. */
function discountOf(b: Bill) {
  if (!b.off || b.off.text === "") return undefined;
  if (b.off.kind === "percent") {
    const n = Number(b.off.text);
    return Number.isFinite(n) && n > 0
      ? { kind: "percent" as const, value: Math.round(n) }
      : undefined;
  }
  const paise = parseRupees(b.off.text);
  return paise ? { kind: "amount" as const, value: paise } : undefined;
}

const priceText = (i: PriceItem, size?: Size, qty = 1) => {
  if (typeof i.price === "number") return formatInr(i.price * 100 * qty);
  if (size) return formatInr(i.price[size] * 100 * qty);
  const low = Math.min(...Object.values(i.price));
  return `from ${formatInr(low * 100)}`;
};

/**
 * Tick what the pet is paying for. Prices come from the lounge's menu, so
 * the total works itself out.
 */
export function BillPicker({
  bill,
  onChange,
  species,
  duePaise,
  search,
  onSearch,
  bookingId,
}: {
  bill: Bill;
  onChange: (b: Bill) => void;
  species: Set<string>;
  duePaise: number | null; // null: not a booking, or no price on the stay
  search: string;
  onSearch: (q: string) => void;
  /** The booking being paid for, so offers tied to the owner's tags show up. */
  bookingId?: Id<"bookings">;
}) {
  const t = search.trim().toLowerCase();
  const fits = (i: PriceItem) =>
    !i.species || species.size === 0 || species.has(i.species);
  const picked = new Set(Object.keys(bill.qty));
  // Nothing listed until they type: then the matches show. What's already
  // ticked always stays in view.
  const groups = PRICE_LIST.map((g) => ({
    ...g,
    items: g.items.filter(
      (i) =>
        fits(i) &&
        (picked.has(i.id) ||
          (t !== "" &&
            (i.name.toLowerCase().includes(t) ||
              g.name.toLowerCase().includes(t) ||
              (i.note ?? "").toLowerCase().includes(t)))),
    ),
  })).filter((g) => g.items.length > 0);

  const needsSize = PRICE_LIST.some((g) =>
    g.items.some((i) => isSized(i) && fits(i)),
  );
  const groomingPicked = PRICE_LIST.some(
    (g) => g.grooming && g.items.some((i) => picked.has(i.id)),
  );

  const toggle = (i: PriceItem) => {
    const qty = { ...bill.qty };
    if (qty[i.id]) delete qty[i.id];
    else qty[i.id] = i.minQty ?? 1;
    onChange({
      ...bill,
      qty,
      // An offer only makes sense with grooming on the bill.
      offer: PRICE_LIST.some(
        (g) => g.grooming && g.items.some((x) => qty[x.id]),
      )
        ? bill.offer
        : undefined,
    });
  };
  const setQty = (i: PriceItem, n: number) =>
    onChange({
      ...bill,
      qty: { ...bill.qty, [i.id]: Math.max(i.minQty ?? 1, Math.min(99, n)) },
    });

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
      {duePaise !== null && duePaise > 0 && (
        <div>
          <p className="mb-2.5 text-[13px] font-semibold text-ink">Stay</p>
          <div
            className={cn(
              "flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors",
              bill.stay ? "border-sunflower/50 bg-sunflower/6" : "border-line",
            )}
          >
            <Tick
              on={bill.stay}
              label="Stay bill"
              onClick={() => onChange({ ...bill, stay: !bill.stay })}
            />
            <button
              type="button"
              onClick={() => onChange({ ...bill, stay: !bill.stay })}
              className="min-w-0 flex-1 cursor-pointer text-left"
            >
              <span className="block text-[14.5px] text-ink">Stay bill</span>
              <span className="block text-[12.5px] text-ink-soft">
                {formatInr(duePaise)} left to pay
              </span>
            </button>
            {bill.stay && (
              <div className="relative w-28 shrink-0">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[14px] text-ink-soft">
                  ₹
                </span>
                <input
                  aria-label="Stay amount"
                  className={cn(
                    field,
                    "h-9 pl-7 text-right text-[14px] tabular-nums",
                  )}
                  inputMode="decimal"
                  value={bill.stayAmount}
                  onChange={(e) =>
                    onChange({
                      ...bill,
                      stayAmount: e.target.value.replace(/[^\d.]/g, ""),
                    })
                  }
                  autoComplete="off"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {needsSize && bill.dogs && (
        <div className="grid gap-3">
          <p className="text-[13px] font-semibold text-ink">
            Dog size{" "}
            <span className="font-normal text-ink-soft">
              for grooming prices
            </span>
          </p>
          {bill.dogs.map((d) => (
            <div key={d} className="flex flex-wrap items-center gap-3">
              <span className="w-28 truncate text-[14px] text-ink">{d}</span>
              <Choice
                label={`${d}'s size`}
                value={bill.sizes?.[d]}
                options={SIZES}
                onChange={(size) =>
                  onChange({ ...bill, sizes: { ...bill.sizes, [d]: size } })
                }
              />
            </div>
          ))}
        </div>
      )}

      {needsSize && !bill.dogs && (
        <div>
          <p className="mb-2.5 text-[13px] font-semibold text-ink">
            Dog size{" "}
            <span className="font-normal text-ink-soft">
              {bill.size
                ? SIZES.find((s) => s.value === bill.size)!.hint
                : "for grooming prices"}
            </span>
          </p>
          <Choice
            label="Dog size"
            value={bill.size}
            options={SIZES}
            onChange={(size) => onChange({ ...bill, size })}
          />
        </div>
      )}

      <div>
        <p className="mb-2.5 text-[13px] font-semibold text-ink">What for</p>
        <label className="relative mb-2 block">
          <span className="sr-only">Find a service</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft" />
          <input
            className={cn(field, "h-10 pl-10 text-[14px]")}
            placeholder="Daycare, grooming, swim, vaccine"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            autoComplete="off"
          />
        </label>
        {groups.length === 0 ? (
          t !== "" && (
            <p className="px-1 py-2 text-[13.5px] text-ink-soft">
              Nothing on the menu matches that.
            </p>
          )
        ) : (
          <div className="grid gap-4">
            {groups.map((g) => (
              <div key={g.id}>
                <p className="px-1 pb-1 text-[12px] font-medium text-ink-soft">
                  {g.name}
                </p>
                <ul className="grid">
                  {g.items.map((i) => {
                    const on = picked.has(i.id);
                    const qty = bill.qty[i.id] ?? i.minQty ?? 1;
                    return (
                      <li
                        key={i.id}
                        className={cn(
                          "flex items-center gap-3 rounded-xl px-1.5 py-1.5 transition-colors",
                          on ? "bg-sunflower/6" : "hover:bg-surface-2",
                        )}
                      >
                        <Tick
                          on={on}
                          label={i.name}
                          onClick={() => toggle(i)}
                        />
                        <button
                          type="button"
                          onClick={() => toggle(i)}
                          className="min-w-0 flex-1 cursor-pointer py-0.5 text-left"
                        >
                          <span className="block truncate text-[14px] text-ink">
                            {i.name}
                          </span>
                          {i.note && (
                            <span className="block truncate text-[12px] text-ink-soft">
                              {i.note}
                            </span>
                          )}
                        </button>
                        {/* Which dogs get it, when there's more than one. */}
                        {on && bill.dogs && isSized(i) && (
                          <span className="flex shrink-0 gap-1">
                            {bill.dogs.map((d) => {
                              const list = bill.forDogs?.[i.id] ?? bill.dogs!;
                              const has = list.includes(d);
                              return (
                                <button
                                  key={d}
                                  type="button"
                                  aria-pressed={has}
                                  onClick={() => {
                                    const nextList = has
                                      ? list.filter((x) => x !== d)
                                      : [...list, d];
                                    if (nextList.length === 0) return;
                                    onChange({
                                      ...bill,
                                      forDogs: {
                                        ...bill.forDogs,
                                        [i.id]: nextList,
                                      },
                                    });
                                  }}
                                  className={cn(
                                    "h-7 cursor-pointer rounded-lg border px-2 text-[12px] font-medium transition-colors",
                                    has
                                      ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
                                      : "border-line text-ink-soft hover:bg-surface-2",
                                  )}
                                >
                                  {d}
                                </button>
                              );
                            })}
                          </span>
                        )}
                        {on && (
                          <Stepper
                            name={i.name}
                            value={qty}
                            min={i.minQty ?? 1}
                            unit={i.per}
                            onChange={(n) => setQty(i, n)}
                          />
                        )}
                        <span
                          className={cn(
                            "w-24 shrink-0 pr-1.5 text-right text-[13.5px] tabular-nums",
                            on ? "font-medium text-ink" : "text-ink-soft",
                          )}
                        >
                          {priceText(i, bill.size, on ? qty : 1)}
                          {i.per && !on && (
                            <span className="text-[12px]"> /{i.per}</span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {groomingPicked && (
        <div>
          <p className="mb-2.5 text-[13px] font-semibold text-ink">
            Offer <span className="font-normal text-ink-soft">on grooming</span>
          </p>
          <div role="radiogroup" aria-label="Offer" className="grid gap-1.5">
            {OFFERS.map((o) => {
              const on = bill.offer === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() =>
                    onChange({ ...bill, offer: on ? undefined : o.id })
                  }
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                    on
                      ? "border-sunflower/60 bg-sunflower/8"
                      : "border-line hover:bg-surface-2",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block text-[14px] text-ink">{o.name}</span>
                    <span className="block text-[12px] text-ink-soft">
                      {o.note}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 text-[13.5px] font-medium",
                      on ? "text-sunflower" : "text-ink-soft",
                    )}
                  >
                    {o.percent}% off
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <SavedOffers
        bill={bill}
        onChange={onChange}
        bookingId={bookingId}
        hasStay={duePaise !== null && duePaise > 0}
      />

      <DiscountBox bill={bill} onChange={onChange} />

      <div>
        <p className="mb-2.5 text-[13px] font-semibold text-ink">
          Anything else{" "}
          <span className="font-normal text-ink-soft">Optional</span>
        </p>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
            ₹
          </span>
          <input
            aria-label="Other amount"
            className={cn(field, "pl-8 tabular-nums")}
            inputMode="decimal"
            placeholder="Not on the menu"
            value={bill.other}
            onChange={(e) =>
              onChange({
                ...bill,
                other: e.target.value.replace(/[^\d.]/g, ""),
              })
            }
            autoComplete="off"
          />
        </div>
      </div>
    </div>
  );
}

const ITEM_NAME = new Map(
  PRICE_LIST.flatMap((g) => g.items.map((i) => [i.id, i.name])),
);

/** Offers set up in Offers. One per bill, on top of any grooming offer. */
function SavedOffers({
  bill,
  onChange,
  bookingId,
  hasStay,
}: {
  bill: Bill;
  onChange: (b: Bill) => void;
  bookingId?: Id<"bookings">;
  hasStay: boolean;
}) {
  const offers = useQuery(api.offers.active);
  const tags = useQuery(
    api.offers.tagsForBooking,
    bookingId ? { bookingId } : "skip",
  );
  if (!offers || offers.length === 0) return null;

  const at = { today: today(), tags: tags ?? [] };
  // What the bill comes to before this offer; empty if it doesn't add up yet.
  const lines = billFor({ ...bill, saved: undefined }, hasStay).lines;
  const chosen = bill.saved?.rule._id;

  return (
    <div>
      <p className="mb-2.5 text-[13px] font-semibold text-ink">
        Offers <span className="font-normal text-ink-soft">One per bill</span>
      </p>
      <div role="radiogroup" aria-label="Offers" className="grid gap-1.5">
        {offers.map((o) => {
          const on = chosen === o._id;
          let off: number | null = null;
          let why = offerBlocked(o, at);
          if (!why) {
            try {
              off = -offerLine(o, lines, at).amountPaise;
            } catch (err) {
              why =
                err instanceof Error ? err.message : "Doesn't fit this bill.";
            }
          }
          const usable = why === null;
          const about = [
            offerSummary(o),
            o.itemId && ITEM_NAME.get(o.itemId),
            o.tag && `for "${o.tag}"`,
          ]
            .filter(Boolean)
            .join(", ");
          return (
            <button
              key={o._id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={!usable && !on}
              disabled={!usable && !on}
              onClick={() =>
                onChange({
                  ...bill,
                  saved: on ? undefined : { rule: o, tags: tags ?? [] },
                })
              }
              className={cn(
                "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:cursor-default",
                on
                  ? "border-sunflower/60 bg-sunflower/8"
                  : usable
                    ? "border-line hover:bg-surface-2"
                    : "border-line opacity-55",
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-[14px] text-ink">
                  {o.name}
                </span>
                <span className="block text-[12px] text-ink-soft">
                  {why ?? about}
                </span>
              </span>
              <span
                className={cn(
                  "shrink-0 text-[13.5px] font-medium tabular-nums",
                  on ? "text-sunflower" : "text-ink-soft",
                )}
              >
                {off !== null ? `−${formatInr(off)}` : offerSummary(o)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Tick({
  on,
  label,
  onClick,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid size-5 shrink-0 cursor-pointer place-items-center rounded-md border transition-colors",
        on
          ? "border-sunflower bg-sunflower text-black"
          : "border-[#3a4150] hover:border-ink-soft",
      )}
    >
      {on && <Check className="size-3.5" strokeWidth={3} />}
    </button>
  );
}

/** How many. Shown on anything ticked, so two baths or three swims is one line. */
function Stepper({
  name,
  value,
  min,
  unit,
  onChange,
}: {
  name: string;
  value: number;
  min: number;
  unit?: string;
  onChange: (n: number) => void;
}) {
  const btn =
    "grid size-7 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-default disabled:opacity-30";
  return (
    <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-line">
      <button
        type="button"
        aria-label={`One less ${name}`}
        className={btn}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus className="size-3.5" />
      </button>
      <span
        aria-live="polite"
        className={cn(
          "text-center text-[13px] text-ink tabular-nums",
          unit ? "min-w-14" : "min-w-6",
        )}
      >
        {value}
        {unit && ` ${unit}${value === 1 ? "" : "s"}`}
      </span>
      <button
        type="button"
        aria-label={`One more ${name}`}
        className={btn}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

/** Admins can take money off the bill: a percent, or a rupee amount. */
function DiscountBox({
  bill,
  onChange,
}: {
  bill: Bill;
  onChange: (b: Bill) => void;
}) {
  const me = useMe();
  if (me.access !== "admin") return null;
  const kind = bill.off?.kind ?? "percent";
  const text = bill.off?.text ?? "";
  return (
    <div>
      <p className="mb-2.5 text-[13px] font-semibold text-ink">
        Discount <span className="font-normal text-ink-soft">Optional</span>
      </p>
      <div className="flex gap-2">
        <Choice
          label="Discount as"
          value={kind}
          options={[
            { value: "percent", label: "% off" },
            { value: "amount", label: "₹ off" },
          ]}
          onChange={(k) => onChange({ ...bill, off: { kind: k, text: "" } })}
        />
        <div className="relative flex-1">
          <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
            {kind === "percent" ? "%" : "₹"}
          </span>
          <input
            aria-label={kind === "percent" ? "Percent off" : "Rupees off"}
            className={cn(field, "pl-8 tabular-nums")}
            inputMode={kind === "percent" ? "numeric" : "decimal"}
            placeholder={kind === "percent" ? "10" : "200"}
            value={text}
            onChange={(e) =>
              onChange({
                ...bill,
                off: {
                  kind,
                  text:
                    kind === "percent"
                      ? e.target.value.replace(/\D/g, "").slice(0, 3)
                      : e.target.value.replace(/[^\d.]/g, ""),
                },
              })
            }
            autoComplete="off"
          />
        </div>
      </div>
    </div>
  );
}
