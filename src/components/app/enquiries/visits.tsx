"use client";

import { usePhone } from "@/lib/use-phone";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { addDays, relativeDay, shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import {
  STAGE_COLOR,
  outline,
  timeLabel,
  toDate,
  useLeadPanel,
  type Lead,
} from "./shared";
import { DecideButtons, useVisitDecision } from "./approvals";

/** The whole day, scrolled to where it matters, like Google Calendar. */
const START = 0;
const END = 24;
const ROW = 96; // px per hour: a half-hour visit fits its name and time
const VISIT_MIN = 30; // every visit is shown as half an hour

type View = "list" | "week" | "day";
const VIEWS: View[] = ["list", "day", "week"];
/** How far ahead the list looks. */
const LIST_DAYS = 90;

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const hhmm = (mins: number) =>
  `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/** Monday of the week a day falls in. */
function monday(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((dow + 6) % 7));
}

/** Minutes since midnight in India, right now. */
function nowMinutes(): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  })
    .format(new Date())
    .split(":")
    .map(Number);
  return h * 60 + m;
}

function title(days: string[]): string {
  const month = (iso: string) =>
    toDate(iso).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const a = month(days[0]);
  const b = month(days[days.length - 1]);
  return a === b
    ? a
    : `${toDate(days[0]).toLocaleDateString("en-IN", { month: "short" })} – ${toDate(days[days.length - 1]).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}`;
}

export function Visits() {
  const { openNew } = useLeadPanel();
  const [picked, setView] = useState<View>("week");
  // A phone shows one day at a time and scrolls as a page, never sideways.
  const phone = usePhone();
  const view: View = phone && picked === "week" ? "day" : picked;
  const list = view === "list";
  const [anchor, setAnchor] = useState(today);
  const [now, setNow] = useState(() => ({ day: today(), mins: nowMinutes() }));
  useEffect(() => {
    const t = setInterval(
      () => setNow({ day: today(), mins: nowMinutes() }),
      60_000,
    );
    return () => clearInterval(t);
  }, []);

  const days =
    view === "week"
      ? Array.from({ length: 7 }, (_, i) => addDays(monday(anchor), i))
      : [anchor];
  const visits = useQuery(
    api.enquiries.visits,
    list
      ? { from: now.day, to: addDays(now.day, LIST_DAYS) }
      : { from: days[0], to: days[days.length - 1] },
  );
  const step = view === "week" ? 7 : 1;
  const hours = Array.from({ length: END - START }, (_, i) => START + i);
  const todayIndex = days.indexOf(now.day);
  const nowTop = ((now.mins - START * 60) / 60) * ROW;

  // Open scrolled to now when today is on screen, else to the start of the
  // working day.
  const body = useRef<HTMLDivElement>(null);
  const showsToday = todayIndex !== -1;

  // The calendar takes exactly the room left in the window, so the page itself
  // never scrolls. Only the hours scroll, inside the card.
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const fit = () => {
      if (window.matchMedia("(max-width: 767px)").matches) {
        el.style.height = "";
        return;
      }
      const top = el.getBoundingClientRect().top + window.scrollY;
      const below =
        document.documentElement.scrollHeight -
        (el.getBoundingClientRect().bottom + window.scrollY);
      el.style.height = `${Math.max(320, window.innerHeight - top - below)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [view, phone]);

  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const target = showsToday
      ? nowTop - el.clientHeight / 3
      : (8 - START) * ROW;
    el.scrollTop = Math.max(0, target);
    // Only when the view or week changes, not every minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showsToday, view, phone, days[0]]);

  return (
    <section aria-label="Visits" className="mt-10">
      {/* Toolbar: same height as the Leads one, so switching doesn't jump. */}
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        {list ? (
          <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ink">
            Coming up
          </h2>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAnchor(today())}
              className={outline}
            >
              Today
            </button>
            <button
              type="button"
              aria-label={view === "week" ? "Previous week" : "Previous day"}
              onClick={() => setAnchor((d) => addDays(d, -step))}
              className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <ChevronLeft className="size-[18px]" />
            </button>
            <button
              type="button"
              aria-label={view === "week" ? "Next week" : "Next day"}
              onClick={() => setAnchor((d) => addDays(d, step))}
              className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <ChevronRight className="size-[18px]" />
            </button>
            <h2 className="ml-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">
              {title(days)}
            </h2>
          </div>
        )}
        <div
          role="radiogroup"
          aria-label="View"
          className="flex rounded-xl border border-line p-1"
        >
          {VIEWS.filter((v) => !(phone && v === "week")).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              onClick={() => setView(v)}
              className={cn(
                "h-8 cursor-pointer rounded-lg px-3.5 text-[13.5px] font-medium capitalize transition-colors",
                view === v
                  ? "bg-surface-2 text-ink"
                  : "text-ink-soft hover:text-ink",
              )}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {list ? (
        <VisitList visits={visits} today={now.day} nowMins={now.mins} />
      ) : (
        <>
          {/* Calendar */}
          <div className="isolate mt-5 rounded-2xl border border-line md:overflow-x-auto">
            <div className={cn(view === "week" && "min-w-[820px]")}>
              {/* Day headers */}
              {/* Same gutter as the scrolling body below, so the columns line up. */}
              <div
                className="grid overflow-y-hidden border-b border-line [scrollbar-gutter:stable]"
                style={{
                  gridTemplateColumns: `64px repeat(${days.length}, minmax(0, 1fr))`,
                }}
              >
                <div />
                {days.map((d) => {
                  const isToday = d === now.day;
                  const date = toDate(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setAnchor(d);
                        setView("day");
                      }}
                      className="flex cursor-pointer flex-col items-center gap-1 border-l border-line py-3 transition-colors hover:bg-surface"
                    >
                      <span
                        className={cn(
                          "text-[11.5px] font-medium tracking-[0.06em] uppercase",
                          isToday ? "text-sunflower" : "text-ink-soft",
                        )}
                      >
                        {date.toLocaleDateString("en-IN", { weekday: "short" })}
                      </span>
                      <span
                        className={cn(
                          "grid size-9 place-items-center rounded-full font-heading text-[20px] font-semibold tabular-nums",
                          isToday ? "bg-sunflower text-black" : "text-ink",
                        )}
                      >
                        {date.getDate()}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Time grid, scrolling inside the card */}
              <div
                ref={body}
                className="md:overflow-y-auto md:[scrollbar-gutter:stable]"
              >
                <div
                  className="relative grid"
                  style={{
                    gridTemplateColumns: `64px repeat(${days.length}, minmax(0, 1fr))`,
                    height: (END - START) * ROW,
                  }}
                >
                  {/* Hour labels */}
                  <div className="relative">
                    {hours.map((h, i) =>
                      i === 0 ? null : (
                        <span
                          key={h}
                          className="absolute right-3 -translate-y-1/2 text-[11.5px] text-ink-soft tabular-nums"
                          style={{ top: i * ROW }}
                        >
                          {timeLabel(hhmm(h * 60))}
                        </span>
                      ),
                    )}
                  </div>
                  {/* Hour lines across every day */}
                  <div className="pointer-events-none absolute inset-y-0 right-0 left-16">
                    {hours.map((h, i) =>
                      i === 0 ? null : (
                        <div
                          key={h}
                          className="absolute inset-x-0 border-t border-line"
                          style={{ top: i * ROW }}
                        />
                      ),
                    )}
                  </div>

                  {days.map((d) => (
                    <DayColumn
                      key={d}
                      day={d}
                      visits={(visits ?? []).filter((v) => v.visitDate === d)}
                      nowMins={d === now.day ? now.mins : undefined}
                      isPast={d < now.day}
                      onEmpty={(mins) =>
                        openNew({ visitDate: d, visitTime: hhmm(mins) })
                      }
                    />
                  ))}

                  {/* Now: one line across the week, the time in the gutter, a dot on today. */}
                  {showsToday && (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 z-20"
                      style={{ top: nowTop }}
                    >
                      <span className="absolute right-[calc(100%-60px)] -translate-y-1/2 rounded-full bg-terracotta px-1.5 py-px text-[10.5px] font-semibold text-white tabular-nums">
                        {timeLabel(hhmm(now.mins))}
                      </span>
                      {/* Only across today's column, like Google Calendar. */}
                      <div
                        className="absolute h-0.5 -translate-y-1/2 bg-terracotta"
                        style={{
                          left: `calc(64px + (100% - 64px) * ${todayIndex} / ${days.length})`,
                          width: `calc((100% - 64px) / ${days.length})`,
                        }}
                      />
                      <div
                        className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-terracotta"
                        style={{
                          left: `calc(64px + (100% - 64px) * ${todayIndex} / ${days.length})`,
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
          <p className="mt-3 text-[13px] text-ink-soft">
            Click an empty slot to book a visit there.
          </p>
        </>
      )}
    </section>
  );
}

type Placed = { e: Lead; start: number; lane: number; lanes: number };

/** Puts overlapping visits side by side, like a calendar app does. */
function place(visits: Lead[]): Placed[] {
  const sorted = visits
    .filter((e) => e.visitTime)
    .map((e) => ({ e, start: minutesOf(e.visitTime!) }))
    .sort((a, b) => a.start - b.start);
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    for (const p of cluster) p.lanes = laneEnds.length;
    out.push(...cluster);
    cluster = [];
    laneEnds = [];
  };
  for (const { e, start } of sorted) {
    if (start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = start + VISIT_MIN;
    clusterEnd = Math.max(clusterEnd, start + VISIT_MIN);
    cluster.push({ e, start, lane, lanes: 1 });
  }
  flush();
  return out;
}

function DayColumn({
  day,
  visits,
  nowMins,
  isPast,
  onEmpty,
}: {
  day: string;
  visits: Lead[];
  nowMins?: number;
  isPast: boolean;
  onEmpty: (mins: number) => void;
}) {
  const { openLead } = useLeadPanel();
  const decide = useVisitDecision();
  const placed = place(visits);
  const top = (mins: number) => ((mins - START * 60) / 60) * ROW;
  const blockH = (VISIT_MIN / 60) * ROW - 2;

  // Hovering a request waiting for approval shows a tick and a cross under it.
  // A short delay lets the pointer travel from the block to the card.
  const [hover, setHover] = useState<string | null>(null);
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = (id: string) => {
    clearTimeout(leave.current);
    setHover(id);
  };
  const hide = () => {
    clearTimeout(leave.current);
    leave.current = setTimeout(() => setHover(null), 160);
  };
  useEffect(() => () => clearTimeout(leave.current), []);
  // Gone the moment it's approved anywhere, even on another screen.
  const hovered = placed.find(
    (p) => p.e._id === hover && p.e.visitStatus === "pending",
  );

  return (
    <div
      role="presentation"
      aria-label={day}
      onClick={(ev) => {
        if (ev.target !== ev.currentTarget) return;
        const y = ev.clientY - ev.currentTarget.getBoundingClientRect().top;
        const mins = START * 60 + Math.floor(((y / ROW) * 60) / 15) * 15;
        onEmpty(Math.min(mins, END * 60 - 15));
      }}
      className={cn(
        "relative cursor-pointer border-l border-line transition-colors hover:bg-white/[0.015]",
        isPast && "bg-white/[0.01]",
      )}
    >
      {placed.map(({ e, start, lane, lanes }) => {
        const color = STAGE_COLOR[e.stage];
        // Like Google Calendar: waiting for a tick is an outline, approved is filled.
        const pending = e.visitStatus === "pending";
        // Dark text on the light stage colours, light text on grey.
        const onFill = e.stage === "lost" ? "#f2f2f4" : "#0b0b0c";
        const missed =
          e.stage === "new" &&
          (isPast || (nowMins !== undefined && start + VISIT_MIN < nowMins));
        return (
          <button
            key={e._id}
            type="button"
            onClick={() => openLead(e._id)}
            onMouseEnter={pending ? () => show(e._id) : undefined}
            onMouseLeave={pending ? hide : undefined}
            onFocus={pending ? () => show(e._id) : undefined}
            className={cn(
              "absolute z-10 flex cursor-pointer flex-col justify-center gap-0.5 overflow-hidden rounded-md px-2.5 text-left leading-[1.25] transition-[filter] hover:brightness-125",
              e.stage === "lost" && "line-through opacity-60",
              missed && "opacity-60",
            )}
            style={{
              top: top(start) + 1,
              height: (VISIT_MIN / 60) * ROW - 2,
              left: `calc(${(lane / lanes) * 100}% + 3px)`,
              width: `calc(${100 / lanes}% - 6px)`,
              // Pending sits on the page colour so the grid lines don't show through.
              backgroundColor: pending ? "#000" : color,
              boxShadow: pending ? `inset 0 0 0 1.5px ${color}` : undefined,
              color: pending ? color : onFill,
            }}
          >
            <span className="truncate text-[12.5px] font-semibold">
              {e.name}
            </span>
            <span className="truncate text-[11.5px] opacity-75">
              {[timeLabel(e.visitTime!), e.petName].filter(Boolean).join(", ")}
            </span>
          </button>
        );
      })}

      {hovered && (
        <div
          role="dialog"
          aria-label={`Approve ${hovered.e.name}'s visit`}
          onMouseEnter={() => show(hovered.e._id)}
          onMouseLeave={hide}
          className="animate-in fade-in zoom-in-95 absolute inset-x-1 z-30 flex cursor-default flex-col gap-2.5 rounded-xl border border-line bg-surface-2 p-3 shadow-[0_12px_32px_rgba(0,0,0,0.6)] duration-150"
          style={
            // Opens above the block near the bottom of the day, else below it.
            top(hovered.start) > (END - START) * ROW - 140
              ? { bottom: (END - START) * ROW - top(hovered.start) + 4 }
              : { top: top(hovered.start) + blockH + 5 }
          }
        >
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[13px] font-semibold text-ink">
              {hovered.e.petName || hovered.e.name}
            </p>
            <p className="truncate text-[12px] text-ink-soft">
              {timeLabel(hovered.e.visitTime!)}
              {hovered.e.petName ? `, ${hovered.e.name}` : ""}
            </p>
          </div>
          <DecideButtons
            small
            label={hovered.e.petName || hovered.e.name}
            onDecide={(yes) => {
              setHover(null);
              void decide(hovered.e, yes);
            }}
          />
        </div>
      )}
    </div>
  );
}

/** Every visit from today on, a day at a time, soonest first. */
function VisitList({
  visits,
  today,
  nowMins,
}: {
  visits: Lead[] | undefined;
  today: string;
  nowMins: number;
}) {
  const { openLead } = useLeadPanel();
  const decide = useVisitDecision();

  if (visits === undefined)
    return (
      <div className="mt-5 grid gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 rounded-xl bg-surface" />
        ))}
      </div>
    );

  const sorted = visits
    .filter((e) => e.visitDate && e.visitTime)
    .sort((a, b) =>
      `${a.visitDate} ${a.visitTime}`.localeCompare(
        `${b.visitDate} ${b.visitTime}`,
      ),
    );
  if (sorted.length === 0)
    return (
      <p className="mt-8 text-[14px] text-ink-soft">
        No visits booked from today on.
      </p>
    );

  const days: { date: string; rows: Lead[] }[] = [];
  for (const e of sorted) {
    const last = days[days.length - 1];
    if (last && last.date === e.visitDate) last.rows.push(e);
    else days.push({ date: e.visitDate!, rows: [e] });
  }

  return (
    <div className="mt-6 grid gap-8">
      {days.map((d) => (
        <section key={d.date} aria-label={shortDay(d.date)}>
          <h3 className="pb-1 text-[13px] font-medium text-ink-soft">
            {relativeDay(d.date, today) === shortDay(d.date)
              ? shortDay(d.date)
              : `${relativeDay(d.date, today)}, ${shortDay(d.date)}`}
          </h3>
          <ul>
            {d.rows.map((e) => {
              const pending = e.visitStatus === "pending";
              const gone =
                d.date === today &&
                minutesOf(e.visitTime!) + VISIT_MIN < nowMins;
              return (
                <li
                  key={e._id}
                  className={cn(
                    "flex items-center gap-4 border-b border-line py-3.5 last:border-b-0",
                    (gone || e.stage === "lost") && "opacity-60",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => openLead(e._id)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 text-left sm:gap-6"
                  >
                    <span className="w-16 shrink-0 text-[14.5px] font-semibold text-ink tabular-nums">
                      {timeLabel(e.visitTime!)}
                    </span>
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: STAGE_COLOR[e.stage] }}
                    />
                    <span className="min-w-0">
                      <span
                        className={cn(
                          "block text-[15px] font-medium text-ink",
                          e.stage === "lost" && "line-through",
                        )}
                      >
                        {e.name}
                      </span>
                      <span className="block text-[13.5px] text-ink-soft">
                        {[e.petName, e.breed].filter(Boolean).join(", ") ||
                          "Pet not given"}
                      </span>
                    </span>
                  </button>
                  {pending ? (
                    <>
                      <span className="text-[13px] text-sunflower max-sm:hidden">
                        {e.visitMovedAt
                          ? "Waiting on their reply"
                          : "Waiting for a tick"}
                      </span>
                      <DecideButtons
                        small
                        label={e.petName || e.name}
                        onDecide={(yes) => void decide(e, yes)}
                      />
                    </>
                  ) : (
                    <span className="shrink-0 text-[13px] text-ink-soft">
                      {e.stage === "lost" ? "Called off" : "Confirmed"}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
