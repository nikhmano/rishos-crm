"use client";

import { useRef, useState } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import type { DateRange } from "react-day-picker";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { addDays, dayMonth, greeting, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer } from "./kit";
import { Odometer } from "./odometer";
import { useMe } from "./me";

type Board = FunctionReturnType<typeof api.today.board>;
type Stay = Board["here"][number];

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
const rupees = (paise: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(
    Math.round(paise / 100),
  );

/** Menus open by unrolling from the top edge, and roll back up when they close. */
const unroll =
  "origin-top data-open:animate-[menu-unroll_280ms_cubic-bezier(0.16,1,0.3,1)]! data-closed:animate-[menu-roll-up_160ms_ease-in_forwards]!";

/** One thin bar split into parts. Shows an empty track when there's nothing yet. */
function SplitBar({
  parts,
}: {
  parts: { value: number; color: string; label: string }[];
}) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div
      className="flex h-2 w-full gap-[3px] overflow-hidden rounded-full bg-surface-2"
      aria-hidden
    >
      {total > 0 &&
        parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span
              key={p.label}
              className="h-full rounded-full transition-[flex-grow] duration-700 ease-out"
              style={{
                flexGrow: p.value,
                flexBasis: 0,
                backgroundColor: p.color,
              }}
            />
          ))}
    </div>
  );
}

const Swatch = ({ color }: { color: string }) => (
  <span
    className="inline-block size-2 shrink-0 rounded-[2px]"
    style={{ backgroundColor: color }}
  />
);

/* ------------------------------------------------------------------ */
/* Home                                                                */
/* ------------------------------------------------------------------ */

export function Home() {
  const me = useMe();
  const date = today();

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-10 pb-20 duration-500 sm:px-8 lg:pt-16">
      <h1 className="font-heading text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[34px]">
        {greeting()}, {me.name}
      </h1>

      {me.access === "admin" && <Earnings date={date} />}
      <Today date={date} spaced={me.access === "admin"} />
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Earnings (admins only)                                              */
/* ------------------------------------------------------------------ */

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week", label: "Last 7 days" },
  { value: "month", label: "This month" },
  { value: "30", label: "Last 30 days" },
  { value: "lifetime", label: "Lifetime" },
  { value: "custom", label: "Custom" },
] as const;
type Period = (typeof PERIODS)[number]["value"];
type Range = { from: string; to: string };

/** The lounge opened after this, so it safely covers every stay ever. */
const LIFETIME_FROM = "2020-01-01";

function rangeFor(period: Period, date: string, custom: Range): Range {
  switch (period) {
    case "today":
      return { from: date, to: date };
    case "week":
      return { from: addDays(date, -6), to: date };
    case "month":
      return { from: `${date.slice(0, 8)}01`, to: date };
    case "30":
      return { from: addDays(date, -29), to: date };
    case "lifetime":
      return { from: LIFETIME_FROM, to: date };
    case "custom":
      return custom;
  }
}

// "YYYY-MM-DD" <-> a local Date, for the calendar.
const toDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// Show last month and this month, never a month that hasn't happened yet.
const monthBefore = (d: Date) => new Date(d.getFullYear(), d.getMonth() - 1, 1);

const DOG = "#f2c230";
/** What a hidden amount shows: the same number of wheels whatever the figure, so its size isn't given away. */
const MASK = "••••";
const CAT = "#e6e6ea";

function Earnings({ date }: { date: string }) {
  const [period, setPeriod] = useState<Period>("month");
  // Money starts hidden on every visit; whoever is looking chooses to reveal it.
  const [shown, setShown] = useState(false);
  // The wheels roll only for the eye button. Opening the screen, changing the
  // period or a live update just shows the new figure in place.
  const [rolling, setRolling] = useState(false);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toggleShown = () => {
    clearTimeout(settle.current);
    setRolling(true);
    setShown((v) => !v);
    // Long enough for the last wheel to stop.
    settle.current = setTimeout(() => setRolling(false), 1800);
  };
  const [custom, setCustom] = useState<Range>({
    from: addDays(date, -6),
    to: date,
  });
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  // Picking is two clicks: the first sets the start, then the range follows the
  // pointer until the second click sets the end.
  const [anchor, setAnchor] = useState<Date | null>(null);
  const [hover, setHover] = useState<Date | null>(null);
  const span = (a: Date, b: Date): DateRange =>
    a <= b ? { from: a, to: b } : { from: b, to: a };
  const pickDay = (day: Date) => {
    if (!anchor) {
      setAnchor(day);
      setHover(day);
      setDraft({ from: day, to: day });
    } else {
      setDraft(span(anchor, day));
      setAnchor(null);
    }
  };
  const shownRange = anchor && hover ? span(anchor, hover) : draft;
  const range = rangeFor(period, date, custom);
  const fresh = useQuery(api.earnings.total, range);
  // While a new period loads, keep the last figures on screen instead of
  // flashing a placeholder, so nothing jumps when the filter changes.
  const [last, setLast] = useState(fresh);
  if (fresh !== undefined && fresh !== last) setLast(fresh);
  const earnings = fresh ?? last;

  const openPicker = () => {
    setDraft({
      from: toDate(
        range.from === LIFETIME_FROM ? addDays(date, -6) : range.from,
      ),
      to: toDate(range.to),
    });
    setAnchor(null);
    setHover(null);
    setPicking(true);
  };
  const applyPicker = () => {
    if (!draft?.from) return;
    setCustom({ from: toIso(draft.from), to: toIso(draft.to ?? draft.from) });
    setPeriod("custom");
    setPicking(false);
  };
  const rangeText =
    period === "lifetime"
      ? "All time"
      : range.from === range.to
        ? dayMonth(range.from)
        : `${dayMonth(range.from)} – ${dayMonth(range.to)}`;

  return (
    <section aria-labelledby="earnings" className="mt-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h2 id="earnings" className="text-[14px] font-medium text-ink-soft">
            Earnings
          </h2>
          <button
            type="button"
            onClick={toggleShown}
            aria-pressed={shown}
            aria-label={shown ? "Hide amounts" : "Show amounts"}
            title={shown ? "Hide amounts" : "Show amounts"}
            className="grid size-8 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-sunflower/60 focus-visible:outline-none"
          >
            {shown ? (
              <EyeOff className="size-[17px]" />
            ) : (
              <Eye className="size-[17px]" />
            )}
          </button>
        </div>
        <div className="flex items-center gap-1">
          <Popover open={picking} onOpenChange={setPicking}>
            <PopoverTrigger
              onClick={openPicker}
              className="h-9 min-w-[8.75rem] cursor-pointer rounded-lg px-2.5 text-right text-[13.5px] text-ink-soft tabular-nums transition-colors hover:bg-surface-2 hover:text-ink"
            >
              {rangeText}
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className={cn("w-auto border border-line bg-surface p-3", unroll)}
            >
              <Calendar
                mode="range"
                selected={shownRange}
                onSelect={(_, day) => pickDay(day)}
                onDayMouseEnter={(day, mods) => {
                  if (anchor && !mods.disabled) setHover(day);
                }}
                defaultMonth={monthBefore(
                  draft?.to ?? draft?.from ?? toDate(date),
                )}
                endMonth={toDate(date)}
                numberOfMonths={2}
                // Each month shows only its own days, so no date appears twice.
                showOutsideDays={false}
                disabled={{ after: toDate(date) }}
                className="bg-transparent"
              />
              <div className="mt-2 flex justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => setPicking(false)}
                  className="h-9 cursor-pointer rounded-lg px-3 text-[13.5px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={applyPicker}
                  disabled={!draft?.from || anchor !== null}
                  className="h-9 cursor-pointer rounded-lg bg-sunflower px-3.5 text-[13.5px] font-semibold text-black hover:bg-[#f5cd4f] disabled:cursor-default disabled:opacity-40"
                >
                  Apply
                </button>
              </div>
            </PopoverContent>
          </Popover>
          <Select
            items={PERIODS}
            value={period}
            onValueChange={(v) => {
              if (!v) return;
              setPeriod(v as Period);
            }}
          >
            <SelectTrigger
              aria-label="Period"
              className="h-9 w-[8.5rem] justify-between gap-1.5 rounded-lg border-0 bg-transparent px-2.5 text-[13.5px] font-medium text-ink shadow-none hover:bg-surface-2 dark:bg-transparent dark:hover:bg-surface-2"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              align="end"
              alignItemWithTrigger={false}
              className={cn("min-w-44 border border-line bg-surface", unroll)}
            >
              {/* No "Custom" item: clicking the dates opens the calendar. Its label still shows once a range is applied. */}
              {PERIODS.filter((p) => p.value !== "custom").map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {earnings === undefined ? (
        <div className="mt-4 grid gap-6">
          <Shimmer className="h-[72px] w-64 rounded-xl" />
          <Shimmer className="h-2 rounded-full" />
        </div>
      ) : (
        <>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="font-heading text-[64px] leading-none font-semibold tracking-[-0.045em] text-ink tabular-nums sm:text-[84px]">
              <span className="mr-1 align-[0.32em] text-[0.42em] font-medium tracking-normal text-ink-soft">
                ₹
              </span>
              <Odometer
                still={!rolling}
                value={shown ? rupees(earnings.totalPaise) : MASK}
                label={
                  shown ? `₹${rupees(earnings.totalPaise)}` : "Amount hidden"
                }
              />
            </span>
            <span className="text-[15px] text-ink-soft">
              from {plural(earnings.pets, "pet", "pets")}
            </span>
          </p>

          <div className="mt-8">
            <SplitBar
              parts={[
                // Hidden: the bar stays an empty track, so the split gives nothing away.
                {
                  label: "Dogs",
                  value: shown ? earnings.dogsPaise : 0,
                  color: DOG,
                },
                {
                  label: "Cats",
                  value: shown ? earnings.catsPaise : 0,
                  color: CAT,
                },
                {
                  label: "Other",
                  value: shown ? earnings.otherPaise : 0,
                  color: "#6b6b73",
                },
              ]}
            />
            <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3 text-[14px]">
              <Share
                still={!rolling}
                shown={shown}
                color={DOG}
                label="Dogs"
                paise={earnings.dogsPaise}
                who={plural(earnings.dogs, "dog", "dogs")}
              />
              <Share
                still={!rolling}
                shown={shown}
                color={CAT}
                label="Cats"
                paise={earnings.catsPaise}
                who={plural(earnings.cats, "cat", "cats")}
              />
              {earnings.otherPaise > 0 && (
                <Share
                  still={!rolling}
                  shown={shown}
                  color="#6b6b73"
                  label="Other"
                  paise={earnings.otherPaise}
                  who={plural(earnings.otherPets, "pet", "pets")}
                />
              )}
            </dl>
          </div>
        </>
      )}
    </section>
  );
}

function Share({
  still,
  shown,
  color,
  label,
  paise,
  who,
}: {
  still: boolean;
  shown: boolean;
  color: string;
  label: string;
  paise: number;
  who: string;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <Swatch color={color} />
      <dt className="text-ink-soft">{label}</dt>
      <dd className="font-semibold text-ink tabular-nums">
        ₹
        <Odometer
          still={still}
          value={shown ? rupees(paise) : MASK}
          label={shown ? `₹${rupees(paise)}` : "hidden"}
        />
      </dd>
      <dd className="text-ink-soft">from {who}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Today                                                               */
/* ------------------------------------------------------------------ */

const COMING = "#f2c230";
const STAYING = "#e6e6ea";
const GOING = "#6b6b73";

type Row = { stay: Stay; status: "coming" | "going" | "staying" | "gone" };

function Today({ date, spaced }: { date: string; spaced: boolean }) {
  const board = useQuery(api.today.board, { date });

  const rows: Row[] = board
    ? [
        ...board.arriving.map((stay) => ({ stay, status: "coming" as const })),
        ...board.here
          .filter((b) => b.checkOut <= date)
          .map((stay) => ({ stay, status: "going" as const })),
        ...board.here
          .filter((b) => b.checkOut > date)
          .map((stay) => ({ stay, status: "staying" as const })),
        ...board.wentHome.map((stay) => ({ stay, status: "gone" as const })),
      ]
    : [];
  const count = (...s: Row["status"][]) =>
    rows
      .filter((r) => s.includes(r.status))
      .reduce((n, r) => n + r.stay.pets.length, 0);
  const coming = count("coming");
  const staying = count("staying");
  const going = count("going", "gone");
  const total = coming + staying + going;

  return (
    <section
      aria-labelledby="today"
      className={cn(spaced ? "mt-16 border-t border-line pt-12" : "mt-14")}
    >
      <h2 id="today" className="text-[14px] font-medium text-ink-soft">
        Today
      </h2>

      {board === undefined ? (
        <div className="mt-5 grid gap-6">
          <Shimmer className="h-[84px] rounded-xl" />
          <Shimmer className="h-2 rounded-full" />
        </div>
      ) : (
        <>
          <dl className="mt-5 grid grid-cols-2 gap-y-8 sm:grid-cols-4">
            <Stat label="Pets today" value={total} />
            <Stat label="Coming" value={coming} color={COMING} />
            <Stat label="Staying" value={staying} color={STAYING} />
            <Stat label="Going home" value={going} color={GOING} />
          </dl>

          <div className="mt-8">
            <SplitBar
              parts={[
                { label: "Coming", value: coming, color: COMING },
                { label: "Staying", value: staying, color: STAYING },
                { label: "Going", value: going, color: GOING },
              ]}
            />
          </div>
        </>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color?: string;
}) {
  return (
    // Label comes first for screen readers; the number sits on top visually.
    <div className="flex flex-col-reverse justify-end gap-2.5 border-line sm:border-l sm:pl-6 sm:first:border-l-0 sm:first:pl-0">
      <dt className="flex items-center gap-2 text-[14px] text-ink-soft">
        {color && <Swatch color={color} />}
        {label}
      </dt>
      <dd className="font-heading text-[44px] leading-none font-semibold tracking-[-0.04em] text-ink tabular-nums sm:text-[52px]">
        {value}
      </dd>
    </div>
  );
}
