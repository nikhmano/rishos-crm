"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import type { DateRange } from "react-day-picker";
import { Cat, Dog, Eye, EyeOff, FileDown } from "lucide-react";
import { outline } from "./enquiries/shared";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Moving } from "@/components/still";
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

import { MonthReport } from "./month-report";
import { ParentMix } from "./parent-mix";
import { VisitApprovals } from "./visit-approvals";
import { RequestsWaiting } from "./requests/waiting";
import { Scribble } from "./scribble";
import { HeaderTools } from "./header-tools";
import { PetLink } from "@/components/app/pet-link";
import { PageHeader, PageTitle } from "@/components/app/page-header";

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
  // Money shows on every visit; the eye hides it when someone's looking over.
  const [shown, setShown] = useState(true);
  // The days picked under Money collected: Download PDF reports on those.
  const router = useRouter();
  const [pdfRange, setPdfRange] = useState<{
    from: string;
    to: string;
    label: string;
  } | null>(null);
  // The wheels roll for the eye button and when the period changes. Opening
  // the screen or a live update just shows the new figure in place.
  const [rolling, setRolling] = useState(false);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toggleShown = () => {
    clearTimeout(settle.current);
    setRolling(true);
    setShown((v) => !v);
    // Long enough for the last wheel to stop.
    settle.current = setTimeout(() => setRolling(false), 1800);
  };

  return (
    <main className="mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 sm:px-8 lg:pt-8">
      <PageHeader className="flex items-center justify-between gap-4">
        <div data-soft className="min-w-0">
          <PageTitle>
            {greeting()}, {me.name}
          </PageTitle>
        </div>
        {me.access === "admin" && (
          <div className="flex shrink-0 items-center gap-2 print:hidden">
            <HeaderTools />
            {/* Opens the full business report for the days picked below,
                every screen in the sidebar, ready to save as a PDF. */}
            <button
              type="button"
              data-soft
              onClick={() => {
                const r = pdfRange ?? { from: date, to: date, label: "" };
                const q = new URLSearchParams(r).toString();
                router.push(`/reports/full?${q}`);
              }}
              className={cn(outline, "shrink-0 gap-2")}
            >
              <FileDown className="size-4" />
              <span className="max-sm:hidden">Download PDF</span>
            </button>
          </div>
        )}
      </PageHeader>

      {/* Wide screens: money on the left, today's flow on the right. */}
      <div
        className={cn(
          me.access === "admin" &&
            "lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-14",
        )}
      >
        {me.access === "admin" ? (
          <>
            {/* Both columns run to the same bottom line on wide screens. */}
            <div className="lg:flex lg:flex-col">
              <Earnings
                date={date}
                shown={shown}
                rolling={rolling}
                toggleShown={toggleShown}
                onRange={setPdfRange}
              />
              <div className="lg:flex-1" />
              <RequestsWaiting className="mt-14 max-w-[680px] sm:mt-20" />
              <VisitApprovals className="mt-14 max-w-[680px] sm:mt-20" />
            </div>
            <Today date={date} spaced />
          </>
        ) : (
          <>
            <Today date={date} spaced={false} />
          </>
        )}
      </div>

      {me.access === "admin" && (
        <MonthReport
          date={date}
          shown={shown}
          rolling={rolling}
          onShow={toggleShown}
        />
      )}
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
const CAT = "#e6e6ea";

function Earnings({
  date,
  shown,
  rolling,
  toggleShown,
  onRange,
}: {
  date: string;
  shown: boolean;
  rolling: boolean;
  toggleShown: () => void;
  onRange: (r: { from: string; to: string; label: string }) => void;
}) {
  const [period, setPeriod] = useState<Period>("month");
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
  const periodLabel = PERIODS.find((p) => p.value === period)?.label ?? "";
  useEffect(() => {
    onRange({ from: range.from, to: range.to, label: periodLabel });
  }, [onRange, range.from, range.to, periodLabel]);
  const fresh = useQuery(api.earnings.total, range);
  // While a new period loads, keep the last figures on screen instead of
  // flashing a placeholder, so nothing jumps when the filter changes.
  const [last, setLast] = useState(fresh);
  if (fresh !== undefined && fresh !== last) setLast(fresh);
  const earnings = fresh ?? last;

  // Picking a new period spins the wheels to the new figures once they arrive,
  // then they go back to showing live updates in place.
  const [spinning, setSpinning] = useState(false);
  useEffect(() => {
    if (!spinning || fresh === undefined) return;
    const t = setTimeout(() => setSpinning(false), 1800);
    return () => clearTimeout(t);
  }, [spinning, fresh]);
  const roll = rolling || (spinning && fresh !== undefined);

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
    setSpinning(true);
    setPicking(false);
  };
  const rangeText =
    period === "lifetime"
      ? "All time"
      : range.from === range.to
        ? dayMonth(range.from)
        : `${dayMonth(range.from)} – ${dayMonth(range.to)}`;

  return (
    <section aria-labelledby="earnings" className="mt-6 sm:mt-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h2 id="earnings" className="text-[14px] font-medium text-ink-soft">
            Money collected
          </h2>
          <button
            type="button"
            onClick={toggleShown}
            aria-pressed={shown}
            aria-label={shown ? "Hide amounts" : "Show amounts"}
            title={shown ? "Hide amounts" : "Show amounts"}
            className="grid size-8 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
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
              if (v !== period) setSpinning(true);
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
          {/* The top padding keeps room for the note while hidden too, so revealing moves nothing. */}
          <div className="mt-3 pt-16 sm:pt-9">
            {shown ? (
              <p className="relative inline-block font-heading text-[64px] leading-none font-semibold tracking-[-0.045em] text-ink tabular-nums sm:text-[84px]">
                <span className="mr-1 align-[0.32em] text-[0.42em] font-medium tracking-normal text-ink-soft">
                  ₹
                </span>
                <Odometer
                  moving
                  still={!roll}
                  value={rupees(earnings.totalPaise)}
                  label={`₹${rupees(earnings.totalPaise)}`}
                />
                <HandNote
                  late={roll}
                  text={
                    earnings.refundsPaise > 0
                      ? `₹${rupees(earnings.receivedPaise)} received, ₹${rupees(earnings.refundsPaise)} refunded`
                      : `paid for ${plural(earnings.pets, "pet", "pets")}`
                  }
                />
              </p>
            ) : (
              // Same height as the figure, so nothing below moves when it's revealed.
              // Its letters rise in only after the eye hides the money.
              <Moving>
                <HiddenNote />
              </Moving>
            )}
          </div>

          <PetTree
            shown={shown}
            still={!roll}
            pets={earnings.pets}
            branches={[
              {
                key: "dogs",
                label: plural(earnings.dogs, "dog", "dogs"),
                paise: earnings.dogsPaise,
                color: DOG,
                show: earnings.dogs > 0 || earnings.dogsPaise > 0,
              },
              {
                key: "cats",
                label: plural(earnings.cats, "cat", "cats"),
                paise: earnings.catsPaise,
                color: CAT,
                show: earnings.cats > 0 || earnings.catsPaise > 0,
              },
              {
                key: "other",
                label: "Packs and advances",
                paise: earnings.otherPaise,
                color: "#6b6b73",
                show: earnings.otherPaise > 0,
                loose: true,
              },
            ]}
          />

          <RevenueGraph
            from={range.from === LIFETIME_FROM ? undefined : range.from}
            to={range.to}
            byDay={earnings.byDay}
            shown={shown}
          />
        </>
      )}
    </section>
  );
}

/**
 * A note scribbled above the total. The words are written in left to right,
 * then an arrow draws itself from them down onto the end of the number.
 * `late` waits for the number's wheels to finish spinning.
 */
function HandNote({ text, late }: { text: string; late: boolean }) {
  // Shown as is: no writing in, no arrow drawing itself.
  const reduce = true;
  void late;
  const start = 0;
  const write = Math.min(1.4, 0.35 + text.length * 0.03);
  const draw = (delay: number, duration: number) =>
    reduce
      ? { duration: 0 }
      : { delay, duration, ease: [0.65, 0, 0.35, 1] as const };
  const stroke = (d: string, delay: number, duration: number) => (
    <motion.path
      d={d}
      // A round-capped line of zero length still paints a dot, so each
      // stroke stays invisible until the moment it starts drawing.
      initial={reduce ? false : { pathLength: 0, opacity: 0 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={
        reduce
          ? { duration: 0 }
          : { ...draw(delay, duration), opacity: { delay, duration: 0.01 } }
      }
    />
  );
  const arrow = (
    className: string,
    box: string,
    line: string,
    head: string,
  ) => (
    <svg
      viewBox={box}
      className={cn("absolute text-sunflower", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {stroke(line, start + write, 0.45)}
      {stroke(head, start + write + 0.4, 0.2)}
    </svg>
  );
  return (
    // Wide screens: above and just past the figure's end, the arrow leaving the
    // start of the words and curling down-left onto the last digits.
    // Phones have no room there, so the words sit above the figure, ending at
    // its last digit, and the arrow curls down from their end instead.
    <span className="absolute right-3 bottom-full mb-2 w-max max-w-[13rem] -rotate-3 text-right font-hand text-[22px] leading-[0.95] font-medium tracking-normal text-ink-soft sm:right-auto sm:left-full sm:ml-12 sm:max-w-none sm:text-left sm:text-[26px]">
      <motion.span
        className="block"
        // The clip runs a little past the box so Caveat's loops aren't cut off.
        initial={
          reduce ? false : { clipPath: "inset(-0.4em 100% -0.4em -0.4em)" }
        }
        animate={{ clipPath: "inset(-0.4em -0.4em -0.4em -0.4em)" }}
        transition={draw(start, write)}
      >
        {text}
      </motion.span>
      {arrow(
        "top-1 left-full ml-0.5 h-11 w-11 sm:hidden",
        "0 0 50 50",
        "M4 8 C 30 2, 44 20, 22 44",
        "M22 33 L 22 44 L 33 42",
      )}
      {/* Leaves the first word sideways, swings down, and ends on the side of the last digit. */}
      {arrow(
        "top-0.5 right-full mr-1 hidden h-[62px] w-11 sm:block",
        "0 0 50 70",
        "M48 12 C 22 12, 30 58, 4 58",
        "M12 51 L 4 58 L 12 65",
      )}
    </span>
  );
}

const NOTE = "oops, money is hidden :)";

/**
 * Shown in place of the total while money is hidden. Each letter rolls in on
 * its own wheel, like the money odometer, settling left to right. The face
 * lands last, in yellow, and gives a small wink.
 */
function HiddenNote() {
  const reduce = useReducedMotion();
  // The face ":)" rolls as one piece.
  const chars = [...NOTE.slice(0, -2), NOTE.slice(-2)];
  return (
    // Same height as the figure, so nothing below moves when it's revealed.
    <span className="flex h-16 items-center font-heading text-[28px] font-semibold tracking-[-0.02em] whitespace-pre text-ink-soft sm:h-[84px] sm:text-[36px]">
      <span className="sr-only">{NOTE}</span>
      <span aria-hidden>
        {chars.map((ch, i) =>
          ch === " " ? (
            <span key={i}> </span>
          ) : (
            <LetterWheel
              key={i}
              ch={ch}
              order={i}
              face={i === chars.length - 1}
              last={chars.length}
              still={!!reduce}
            />
          ),
        )}
      </span>
    </span>
  );
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** One letter of the note on a spinning wheel that stops on it. */
function LetterWheel({
  ch,
  order,
  face,
  last,
  still,
}: {
  ch: string;
  order: number;
  face: boolean;
  last: number;
  still: boolean;
}) {
  // A few letters roll past before this one, picked the same way every time.
  const spin = 5 + (order % 3);
  const strip = [
    ...Array.from({ length: spin }, (_, j) =>
      face ? ":(" : LETTERS[(order * 7 + j * 11 + 3) % LETTERS.length],
    ),
    ch,
  ];
  const settle = 0.55 + order * 0.035;
  const ease = [0.22, 0.9, 0.32, 1.06] as const;
  return (
    <motion.span
      className={cn(
        "relative inline-block overflow-hidden align-bottom leading-[1.15em]",
        face && "text-sunflower",
      )}
      animate={face && !still ? { rotate: [0, 0, -14, 6, 0] } : { rotate: 0 }}
      transition={{ delay: 0.55 + last * 0.035 + 0.15, duration: 0.7 }}
    >
      {/* The real letter holds the wheel's width; the strip rolls over it. */}
      <span className="invisible">{ch}</span>
      <motion.span
        className="absolute inset-x-0 top-0 flex flex-col items-center"
        initial={still ? false : { y: "0em", filter: "blur(0px)" }}
        animate={{
          y: `${-spin * 1.15}em`,
          filter: still
            ? "blur(0px)"
            : ["blur(0px)", "blur(2.5px)", "blur(0px)"],
        }}
        transition={
          still
            ? { duration: 0 }
            : {
                y: { duration: settle, ease },
                filter: { duration: settle, times: [0, 0.3, 0.85] },
              }
        }
      >
        {strip.map((g, j) => (
          <span key={j} className="block h-[1.15em]">
            {g}
          </span>
        ))}
      </motion.span>
    </motion.span>
  );
}

type Branch = {
  key: string;
  label: string;
  paise: number;
  color: string;
  show: boolean;
  /** Money not tied to a dog or a cat: drawn with a dashed line and box. */
  loose?: boolean;
};

/**
 * Where the money came from, drawn as a split: one box for all the pets on
 * the left, and a curved line out to a box for each kind on the right.
 */
function PetTree({
  pets,
  branches,
  shown,
  still,
}: {
  pets: number;
  branches: Branch[];
  shown: boolean;
  still: boolean;
}) {
  const reduce = useReducedMotion();
  const live = branches.filter((b) => b.show);
  if (live.length === 0) return null;
  // Each box on the right takes an equal share of the height, so its middle
  // sits at (i + 0.5) / n of the way down. The lines end there.
  const mid = (i: number) => ((i + 0.5) / live.length) * 100;

  return (
    <div className="mt-6 grid max-w-[680px] sm:mt-10 grid-cols-[auto_minmax(56px,1fr)_minmax(0,auto)] items-center">
      <div className="rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3 backdrop-blur-xl sm:px-5 sm:py-4">
        <p className="font-heading text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums sm:text-[34px]">
          <Odometer value={String(pets)} label={String(pets)} delay={0.15} />
        </p>
        <p className="mt-1.5 text-[13px] text-ink-soft">
          {pets === 1 ? "pet paid for" : "pets paid for"}
        </p>
      </div>

      {/* The lines are laid over this cell, which takes the height of the boxes
          on the right, so each line ends exactly at the middle of its box. */}
      <div className="relative self-stretch">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          fill="none"
          aria-hidden
        >
          {live.map((b, i) => (
            <path
              key={b.key}
              // Leaves the pets box flat, bends, and arrives flat at its box.
              d={`M0 50 C 45 50, 50 ${mid(i)}, 100 ${mid(i)}`}
              stroke={b.color}
              strokeOpacity={b.loose ? 0.7 : 0.45}
              strokeWidth={1.5}
              strokeDasharray={b.loose ? "5 5" : undefined}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {/* Dots flowing out from the pets box along each line. SVG's own
              animation, so the app's no-CSS-motion rule leaves it running. */}
          {live.map((b, i) => (
            <path
              key={`${b.key}-flow`}
              d={`M0 50 C 45 50, 50 ${mid(i)}, 100 ${mid(i)}`}
              stroke={
                b.loose ? "#a8a8b0" : b.color === DOG ? "#ffe48a" : "#ffffff"
              }
              strokeWidth={3.5}
              strokeDasharray="0.1 26"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            >
              {!reduce && (
                <animate
                  attributeName="stroke-dashoffset"
                  from="0"
                  to="-26.1"
                  dur="1.4s"
                  repeatCount="indefinite"
                />
              )}
            </path>
          ))}
        </svg>
      </div>

      <ul className="grid auto-rows-fr">
        {live.map((b, i) => (
          <motion.li
            key={b.key}
            className="py-1.5"
            initial={reduce ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{
              delay: 0.75 + i * 0.15,
              duration: 0.45,
              ease: [0.16, 1, 0.3, 1],
            }}
          >
            <div
              className={cn(
                "flex h-full items-center gap-3 rounded-xl border bg-white/[0.05] px-3.5 py-2.5 backdrop-blur-xl sm:px-4",
                b.loose ? "border-dashed border-white/20" : "border-white/10",
              )}
            >
              <span
                className="h-7 w-1 shrink-0 rounded-full"
                style={{ backgroundColor: b.color }}
              />
              <div className="min-w-0">
                <p className="truncate text-[13px] text-ink-soft">{b.label}</p>
                {/* The amount's line is always there, so hiding it moves nothing. */}
                {shown ? (
                  <p className="mt-0.5 font-semibold text-ink tabular-nums">
                    ₹
                    <Odometer
                      moving
                      still={still}
                      value={rupees(b.paise)}
                      label={`₹${rupees(b.paise)}`}
                    />
                  </p>
                ) : (
                  <p aria-hidden className="invisible mt-0.5 font-semibold">
                    ₹0
                  </p>
                )}
              </div>
            </div>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Today                                                               */
/* ------------------------------------------------------------------ */

const COMING = "#f2c230";
const STAYING = "#e6e6ea";
const GOING = "#6b6b73";

type Row = {
  stay: Stay;
  status: "coming" | "going" | "staying" | "gone" | "late";
};

function Today({ date, spaced }: { date: string; spaced: boolean }) {
  const board = useQuery(api.today.board, { date });

  const rows: Row[] = board
    ? [
        ...board.arriving.map((stay) => ({
          stay,
          status: stay.checkIn < date ? ("late" as const) : ("coming" as const),
        })),
        // Stays that should have ended before today are not today's numbers.
        ...board.here
          .filter((b) => b.checkOut < date)
          .map((stay) => ({ stay, status: "late" as const })),
        ...board.here
          .filter((b) => b.checkOut === date)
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
  // Pets of one kind in the stays with these statuses.
  const kind = (species: "dog" | "cat", ...s: Row["status"][]) =>
    rows
      .filter((r) => s.includes(r.status))
      .reduce(
        (n, r) => n + r.stay.pets.filter((p) => p.species === species).length,
        0,
      );
  // The pets behind a box, for when it's opened.
  const who = (...s: Row["status"][]): PetLine[] =>
    rows
      .filter((r) => s.includes(r.status))
      .flatMap((r) =>
        r.stay.pets.map((p) => ({
          key: `${r.stay._id}-${p._id}`,
          stayId: r.stay._id,
          petId: p._id,
          name: p.name,
          species: p.species,
          owner: r.stay.customer.name,
          when:
            r.status === "coming"
              ? "arriving"
              : r.status === "staying"
                ? `till ${dayLabel(r.stay.checkOut)}`
                : r.status === "gone"
                  ? "went home"
                  : "going home",
        })),
      );
  const coming = count("coming");
  const staying = count("staying");
  const going = count("going", "gone");
  const total = coming + staying + going;
  const today: Row["status"][] = ["coming", "staying", "going", "gone"];
  const stages: StageProps[] = [
    {
      label: "Pets today",
      pets: who(...today),
      count: total,
      dogs: kind("dog", ...today),
      cats: kind("cat", ...today),
    },
    {
      label: "Coming",
      pets: who("coming"),
      count: coming,
      dogs: kind("dog", "coming"),
      cats: kind("cat", "coming"),
      color: COMING,
    },
    {
      label: "Staying",
      pets: who("staying"),
      count: staying,
      dogs: kind("dog", "staying"),
      cats: kind("cat", "staying"),
      color: STAYING,
    },
    {
      label: "Going home",
      pets: who("going", "gone"),
      count: going,
      dogs: kind("dog", "going", "gone"),
      cats: kind("cat", "going", "gone"),
      color: GOING,
    },
  ];

  return (
    <section
      aria-labelledby="today"
      className={cn(
        spaced
          ? "mt-10 border-t border-line pt-8 sm:mt-16 sm:pt-12 lg:mt-14 lg:flex lg:flex-col lg:border-t-0 lg:pt-0"
          : "mt-14",
      )}
    >
      <h2 id="today" className="text-[14px] font-medium text-ink-soft">
        Today
      </h2>

      {board === undefined ? (
        <Shimmer className="mt-5 h-[392px] max-w-[360px] rounded-xl" />
      ) : (
        <>
          {/* All of today's pets on top, splitting into where each one is. */}
          <div className="mt-5 max-w-[360px]">
            <Stage {...stages[0]} />
            <ol className="pl-12">
              {stages.slice(1).map((st, i, all) => (
                <li key={st.label} className="relative pt-3">
                  {/* The trunk runs on past every branch but the last. */}
                  {i < all.length - 1 && (
                    <span
                      aria-hidden
                      className="absolute top-0 -bottom-px left-[-1.5rem] border-l border-[#55555a]"
                    />
                  )}
                  <span
                    aria-hidden
                    className="absolute top-0 left-[-1.5rem] h-[59px] w-6 rounded-bl-xl border-b border-l border-[#55555a]"
                  />
                  <Stage {...st} />
                </li>
              ))}
            </ol>
          </div>

          <div className="lg:flex-1" />
          <ParentMix date={date} />
        </>
      )}
    </section>
  );
}

type PetLine = {
  key: string;
  stayId: string;
  petId: string;
  name: string;
  species: string;
  owner: string;
  when: string;
};

const dayLabel = (d: string) =>
  `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

type StageProps = {
  label: string;
  pets: PetLine[];
  count: number;
  dogs: number;
  cats: number;
  color?: string;
};

/** One step of the day: the pet count on the left, dogs and cats stacked on the right. */
function Stage({ label, count, dogs, cats, color, pets }: StageProps) {
  // Tap the box to see which pets these are.
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05] backdrop-blur-xl">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={pets.length === 0}
        aria-expanded={open}
        className="grid w-full grid-cols-[minmax(0,1fr)_116px] text-left enabled:cursor-pointer enabled:hover:bg-surface-2/40"
      >
        <div className="px-4 py-3.5">
          <p className="font-heading text-[36px] leading-none font-semibold tracking-[-0.04em] text-ink tabular-nums">
            {count}
          </p>
          <p className="mt-2 flex items-center gap-2 text-[14px] text-ink-soft">
            {color && <Swatch color={color} />}
            {label}
          </p>
        </div>
        <div className="grid grid-rows-2 divide-y divide-line border-l border-line text-[14px]">
          <div className="flex items-center gap-1.5 px-3">
            <Dog
              aria-hidden
              className="size-4 shrink-0 text-ink-soft"
              strokeWidth={1.75}
            />
            <span className="font-semibold text-ink tabular-nums">{dogs}</span>
            <span className="text-ink-soft">{dogs === 1 ? "dog" : "dogs"}</span>
          </div>
          <div className="flex items-center gap-1.5 px-3">
            <Cat
              aria-hidden
              className="size-4 shrink-0 text-ink-soft"
              strokeWidth={1.75}
            />
            <span className="font-semibold text-ink tabular-nums">{cats}</span>
            <span className="text-ink-soft">{cats === 1 ? "cat" : "cats"}</span>
          </div>
        </div>
      </button>
      {/* The list drops open from under the box: the box grows smoothly and
          the pets slide in one after another. Closing folds it back up. */}
      <Moving>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="pets"
              className="overflow-hidden"
              initial={reduce ? false : { height: 0 }}
              animate={{ height: "auto" }}
              exit={{ height: 0 }}
              transition={
                reduce
                  ? { duration: 0 }
                  : { duration: 0.34, ease: [0.16, 1, 0.3, 1] }
              }
            >
              <ul className="divide-y divide-line border-t border-line">
                {pets.map((p, i) => {
                  const Icon = p.species === "cat" ? Cat : Dog;
                  return (
                    <motion.li
                      key={p.key}
                      initial={reduce ? false : { opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reduce
                          ? { duration: 0 }
                          : {
                              delay: 0.04 + Math.min(i, 10) * 0.03,
                              duration: 0.28,
                              ease: [0.16, 1, 0.3, 1],
                            }
                      }
                    >
                      <Link
                        href={`/bookings/${p.stayId}`}
                        className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/40"
                      >
                        <Icon
                          aria-hidden
                          className="size-4 shrink-0 text-ink-soft"
                          strokeWidth={1.75}
                        />
                        <span className="min-w-0 flex-1 truncate text-[14px]">
                          <PetLink
                            petId={p.petId}
                            className="font-semibold text-ink"
                          >
                            {p.name}
                          </PetLink>
                          <span className="ml-2 text-ink-soft">{p.owner}</span>
                        </span>
                        <span className="shrink-0 text-[12.5px] text-ink-soft">
                          {p.when}
                        </span>
                      </Link>
                    </motion.li>
                  );
                })}
              </ul>
            </motion.div>
          )}
        </AnimatePresence>
      </Moving>
    </div>
  );
}

/* ------------------------------------------------------------------ */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const dayMs = 86_400_000;
const isoOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Pointing at the trend shows that day's money: a thin line down through the
 * graph, a dot on the curve, and the date and amount above it.
 */
const glide = { type: "spring", stiffness: 420, damping: 36 } as const;

function GraphHover({
  points,
  shown,
}: {
  points: { label: string; paise: number; top: number }[];
  shown: boolean;
}) {
  const [at, setAt] = useState<number | null>(null);
  const n = points.length;
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setAt(Math.round(f * (n - 1)));
  };
  const p = at === null ? null : points[at];
  const left = at === null ? 0 : (at / (n - 1)) * 100;
  return (
    <div
      className="absolute inset-0 cursor-crosshair"
      onPointerMove={pick}
      onPointerDown={pick}
      onPointerLeave={() => setAt(null)}
    >
      {/* Everything glides to the day under the pointer, and the amount
          rolls to its new figure on the money wheels. */}
      <Moving>
        <AnimatePresence>
          {p && (
            <motion.div
              key="hover"
              className="pointer-events-none absolute inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <motion.span
                aria-hidden
                className="absolute top-0 bottom-0 border-l border-white/25"
                initial={false}
                animate={{ left: `${left}%` }}
                transition={glide}
              />
              <motion.span
                aria-hidden
                className="absolute size-2.5 rounded-full border-2 border-app bg-sunflower"
                style={{ x: "-50%", y: "-50%" }}
                initial={false}
                animate={{ left: `${left}%`, top: `${p.top * 100}%` }}
                transition={glide}
              />
              <motion.span
                className="absolute rounded-lg border border-white/10 bg-[#141a22]/80 px-2.5 py-1.5 backdrop-blur-xl text-[12.5px] whitespace-nowrap tabular-nums"
                style={{ y: "-100%" }}
                initial={false}
                animate={{
                  left: `${left}%`,
                  top: `calc(${p.top * 100}% - 10px)`,
                  x: left < 12 ? "0%" : left > 88 ? "-100%" : "-50%",
                }}
                transition={glide}
              >
                <span className="text-ink-soft">{p.label}</span>
                {shown && (
                  <span className="ml-2 font-semibold text-ink">
                    ₹
                    <Odometer
                      moving
                      quiet
                      value={rupees(p.paise)}
                      label={`₹${rupees(p.paise)}`}
                    />
                  </span>
                )}
              </motion.span>
            </motion.div>
          )}
        </AnimatePresence>
      </Moving>
    </div>
  );
}

/**
 * Money in over the picked range: one point a day, or a month for long
 * ranges. The shape always shows; amounts only when they're revealed.
 */
function RevenueGraph({
  from,
  to,
  byDay,
  shown,
}: {
  from?: string;
  to: string;
  byDay: { date: string; paise: number }[];
  shown: boolean;
}) {
  const start = from ?? byDay[0]?.date;
  if (!start) return null;
  const t0 = Date.parse(`${start}T00:00:00Z`);
  const t1 = Date.parse(`${to}T00:00:00Z`);
  const days = Math.round((t1 - t0) / dayMs) + 1;
  if (days < 2) return null;

  // Daily up to two months; past that, one point a month.
  const monthly = days > 62;
  const key = (d: string) => (monthly ? d.slice(0, 7) : d);
  const sums = new Map<string, number>();
  for (const d of byDay)
    sums.set(key(d.date), (sums.get(key(d.date)) ?? 0) + d.paise);
  const keys: string[] = [];
  for (let t = t0; t <= t1; t += dayMs) {
    const k = key(isoOf(t));
    if (keys[keys.length - 1] !== k) keys.push(k);
  }
  const pts = keys.map((k) => ({ k, paise: Math.max(0, sums.get(k) ?? 0) }));
  if (pts.length < 2) return null;

  const top = Math.max(1, ...pts.map((p) => p.paise));
  const total = pts.reduce((n, p) => n + p.paise, 0);
  const best = pts.reduce((a, b) => (b.paise > a.paise ? b : a));
  const label = (k: string) =>
    monthly
      ? `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`
      : `${Number(k.slice(8))} ${MONTHS[Number(k.slice(5, 7)) - 1]}`;

  const W = 600;
  const H = 140;
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (p: number) => H - (p / top) * (H - 8);
  // A soft curve through the points that never overshoots below zero.
  const xy = pts.map((p, i) => [x(i), y(p.paise)] as const);
  const line = xy
    .map(([px, py], i) => {
      if (i === 0) return `M${px.toFixed(1)} ${py.toFixed(1)}`;
      const [qx, qy] = xy[i - 1];
      const mx = ((qx + px) / 2).toFixed(1);
      return `C${mx} ${qy.toFixed(1)}, ${mx} ${py.toFixed(1)}, ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(" ");
  const every = Math.ceil(pts.length / 6);

  return (
    <div className="mt-12 max-w-[680px] rounded-[22px] border border-white/10 bg-white/[0.05] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl px-5 pt-6 pb-5 sm:mt-16 sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h3 className="text-[17px] text-ink-soft">Revenue trend</h3>
        <Scribble tone="sun" className="text-[24px]" tilt={-3}>
          best {monthly ? "month" : "day"} was {label(best.k)}
          {shown && `, ₹${rupees(best.paise)}`}
        </Scribble>
      </div>
      {shown && (
        <Scribble className="mt-1 text-[21px]" tilt={-1} delay={0.5}>
          about ₹{rupees(Math.round(total / pts.length))} a{" "}
          {monthly ? "month" : "day"} on average
        </Scribble>
      )}

      <div className="relative mt-6 h-[180px]">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          aria-hidden
        >
          <defs>
            <linearGradient id="revenue-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#f2c230" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#f2c230" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.5, 1].map((g) => (
            <line
              key={g}
              x1="0"
              x2={W}
              y1={H - g * (H - 8)}
              y2={H - g * (H - 8)}
              className="stroke-line"
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <line
            x1="0"
            x2={W}
            y1={H}
            y2={H}
            className="stroke-line"
            vectorEffect="non-scaling-stroke"
          />
          <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="url(#revenue-fill)" />
          <path
            d={line}
            fill="none"
            stroke="#f2c230"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <GraphHover
          points={pts.map((p) => ({
            label: label(p.k),
            paise: p.paise,
            top: y(p.paise) / H,
          }))}
          shown={shown}
        />
      </div>

      <div className="relative mt-2 h-4 text-[11.5px] text-ink-soft tabular-nums">
        {pts.map((p, i) =>
          (i % every === 0 && pts.length - 1 - i >= every * 0.75) ||
          i === pts.length - 1 ? (
            <span
              key={p.k}
              className={cn(
                "absolute whitespace-nowrap",
                i === 0
                  ? "left-0"
                  : i === pts.length - 1
                    ? "right-0"
                    : "-translate-x-1/2",
              )}
              style={
                i === 0 || i === pts.length - 1
                  ? undefined
                  : { left: `${(i / (pts.length - 1)) * 100}%` }
              }
            >
              {label(p.k)}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
