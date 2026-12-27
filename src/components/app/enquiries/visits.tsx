"use client";

import { useTapped } from "@/lib/use-tapped";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { AnimatePresence, motion } from "motion/react";
import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock3,
  Hourglass,
} from "lucide-react";
import { Stats, type Stat } from "../stats";
import { api } from "@/convex/_generated/api";
import { addDays, relativeDay, shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Moving } from "@/components/still";
import { Shimmer } from "../kit";
import { useMe } from "../me";
import { DecideButtons, useVisitDecision } from "./approvals";
import { DecidedMark, useDecided } from "./decided";
import { RescheduleButton } from "./reschedule";
import { primary, timeLabel, toDate, useLeadPanel, type Lead } from "./shared";

/** Monday of the week a day falls in. */
function monday(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((dow + 6) % 7));
}

const byTime = (a: Lead, b: Lead) =>
  `${a.visitDate} ${a.visitTime}`.localeCompare(
    `${b.visitDate} ${b.visitTime}`,
  );

/**
 * Visits: who is coming on the picked day, in the middle. Owners also get a
 * small panel on the right with the website's requests to tick or cross.
 */
export function Visits() {
  const admin = useMe().access === "admin";
  const [day, setDay] = useState(today);
  // Which way the list slides when the day changes.
  const [dir, setDir] = useState(1);
  const { slide, tap } = useTapped();
  const pick = (d: string) => {
    tap();
    setDir(d > day ? 1 : -1);
    setDay(d);
  };

  const week = Array.from({ length: 7 }, (_, i) => addDays(monday(day), i));
  const visits = useQuery(api.enquiries.visits, {
    from: week[0],
    to: week[6],
  });
  const now = today();
  const onDay = (visits ?? [])
    .filter((e) => e.visitDate === day && e.visitTime)
    .sort(byTime);
  const count = (d: string) =>
    (visits ?? []).filter((e) => e.visitDate === d && e.stage !== "lost")
      .length;

  const requests = useQuery(api.enquiries.approvals, admin ? {} : "skip");
  const live = (visits ?? []).filter((e) => e.stage !== "lost");
  const stats: Stat[] = [
    {
      label: "Today",
      value: live.filter((e) => e.visitDate === now).length,
      hint: "Visits booked",
      icon: CalendarDays,
    },
    {
      label: "This week",
      value: live.length,
      hint: `${shortDay(week[0]).split(", ").pop()} to ${shortDay(week[6]).split(", ").pop()}`,
      icon: CalendarRange,
      tone: "#6cc4d8",
      bars: week.map((d) => ({
        label: shortDay(d),
        n: live.filter((e) => e.visitDate === d).length,
      })),
    },
    {
      label: "Confirmed",
      value: live.filter((e) => e.visitStatus !== "pending").length,
      hint: "This week",
      icon: CircleCheck,
      tone: "#4fae4a",
    },
    admin
      ? {
          label: "To approve",
          value: requests?.length ?? 0,
          hint: "From the website",
          icon: Hourglass,
          tone: "#f59e5b",
        }
      : {
          label: "Called off",
          value: (visits ?? []).length - live.length,
          hint: "This week",
          icon: CircleX,
          tone: "#a1a1aa",
        },
  ];

  const heading = relativeDay(day, now);
  const full = toDate(day).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <Moving>
      <Stats stats={stats} loading={visits === undefined} />
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Visits on the day" className="min-w-0">
          {/* Week strip: tap a day, or step a week either way. */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => pick(addDays(day, -7))}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              <ChevronLeft className="size-[18px]" />
            </button>
            <div className="grid flex-1 grid-cols-7 gap-1.5">
              {week.map((d) => {
                const on = d === day;
                const n = count(d);
                const date = toDate(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => pick(d)}
                    aria-pressed={on}
                    aria-label={`${shortDay(d)}, ${n} ${n === 1 ? "visit" : "visits"}`}
                    className={cn(
                      "relative grid h-16 cursor-pointer place-items-center content-center gap-0.5 rounded-2xl",
                      !on && "hover:bg-surface",
                    )}
                  >
                    {on && (
                      <motion.span
                        layoutId="visit-day"
                        transition={slide}
                        className="absolute inset-0 rounded-2xl bg-sunflower"
                      />
                    )}
                    <span
                      className={cn(
                        "relative text-[11.5px] font-medium",
                        on ? "text-black/70" : "text-ink-soft",
                      )}
                    >
                      {date.toLocaleDateString("en-IN", { weekday: "short" })}
                    </span>
                    <span
                      className={cn(
                        "relative text-[17px] font-semibold tabular-nums",
                        on ? "text-black" : "text-ink",
                        d === now && !on && "text-sunflower",
                      )}
                    >
                      {date.getDate()}
                    </span>
                    <span
                      aria-hidden
                      className={cn(
                        "relative h-1.5 w-1.5 rounded-full",
                        n === 0
                          ? "bg-transparent"
                          : on
                            ? "bg-black/60"
                            : "bg-sunflower",
                      )}
                    />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              aria-label="Next week"
              onClick={() => pick(addDays(day, 7))}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              <ChevronRight className="size-[18px]" />
            </button>
          </div>

          <div className="mt-7 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-[24px] font-semibold tracking-[-0.02em] text-ink">
                {heading === shortDay(day) ? full : heading}
              </h2>
              <p className="mt-0.5 text-[13.5px] text-ink-soft">
                {heading === shortDay(day) ? "" : `${full}, `}
                {visits === undefined
                  ? "loading"
                  : onDay.length === 0
                    ? "nobody booked"
                    : `${onDay.length} ${onDay.length === 1 ? "visit" : "visits"}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <AnimatePresence initial={false}>
                {day !== now && (
                  <motion.button
                    key="today"
                    type="button"
                    onClick={() => pick(now)}
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={{ type: "spring", stiffness: 420, damping: 30 }}
                    className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-sunflower px-4 text-[13.5px] font-semibold text-black hover:brightness-110"
                  >
                    {day > now ? (
                      <ChevronLeft className="size-4" strokeWidth={2.4} />
                    ) : null}
                    Today
                    {day < now ? (
                      <ChevronRight className="size-4" strokeWidth={2.4} />
                    ) : null}
                  </motion.button>
                )}
              </AnimatePresence>
              <label className="relative flex h-9 cursor-pointer items-center gap-2 rounded-full border border-line px-3.5 text-[13.5px] text-ink-soft hover:text-ink">
                <CalendarDays className="size-4" />
                Pick a date
                <input
                  type="date"
                  value={day}
                  onChange={(e) => e.target.value && pick(e.target.value)}
                  aria-label="Pick a date"
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>
            </div>
          </div>

          <div className="relative mt-4 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false} custom={dir}>
              <motion.div
                key={day}
                custom={dir}
                initial={{ opacity: 0, x: dir * 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: dir * -40 }}
                transition={{ type: "spring", stiffness: 380, damping: 36 }}
              >
                {visits === undefined ? (
                  <div className="grid gap-2">
                    {[0, 1, 2].map((i) => (
                      <Shimmer key={i} className="h-[72px] rounded-2xl" />
                    ))}
                  </div>
                ) : onDay.length === 0 ? (
                  <div className="grid place-items-center rounded-2xl border border-dashed border-line px-6 py-16 text-center">
                    <span className="mb-3 grid size-12 place-items-center rounded-full bg-sunflower/10 text-sunflower">
                      <CalendarDays className="size-5" strokeWidth={1.6} />
                    </span>
                    <p className="text-[15px] font-medium text-ink">
                      No visits {day === now ? "today" : "this day"}
                    </p>
                    <p className="mt-1 text-[13.5px] text-ink-soft">
                      Pick another day from the strip above.
                    </p>
                  </div>
                ) : (
                  <ul className="grid gap-2">
                    {onDay.map((e, i) => (
                      <VisitRow key={e._id} e={e} i={i} now={now} />
                    ))}
                  </ul>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        {admin && <Requests onPick={pick} />}
      </div>
    </Moving>
  );
}

/** One visit on the day: time, pet, parent, and whether it's on. */
function VisitRow({ e, i, now }: { e: Lead; i: number; now: string }) {
  const { openLead } = useLeadPanel();
  const waiting = e.visitStatus === "pending";
  const off = e.stage === "lost";
  const [h, m] = e.visitTime!.split(":").map(Number);
  // Grey out visits whose half hour is over.
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const check = () => {
      if (e.visitDate !== now) return setGone(e.visitDate! < now);
      const t = new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Kolkata",
      })
        .format(new Date())
        .split(":")
        .map(Number);
      setGone(t[0] * 60 + t[1] > h * 60 + m + 30);
    };
    check();
    const id = setInterval(check, 60_000);
    return () => clearInterval(id);
  }, [e.visitDate, now, h, m]);

  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        delay: i * 0.04,
        type: "spring",
        stiffness: 380,
        damping: 30,
      }}
      className="flex items-center rounded-2xl bg-surface"
    >
      <button
        type="button"
        onClick={() => openLead(e._id)}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-4 rounded-2xl px-5 py-4 text-left transition-colors hover:bg-surface-2",
          (gone || off) && "opacity-55",
        )}
      >
        <span className="w-[68px] shrink-0">
          <span className="block text-[16px] font-semibold text-ink tabular-nums">
            {timeLabel(e.visitTime!)}
          </span>
        </span>
        <span
          aria-hidden
          className={cn(
            "h-10 w-[3px] shrink-0 rounded-full",
            off ? "bg-line" : waiting ? "bg-sunflower/50" : "bg-sunflower",
          )}
        />
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate text-[15.5px] font-semibold text-ink",
              off && "line-through",
            )}
          >
            {e.petName ||
              (e.species === "dog"
                ? "Dog"
                : e.species === "cat"
                  ? "Cat"
                  : "Pet")}
            {e.breed && (
              <span className="font-normal text-ink-soft">, {e.breed}</span>
            )}
          </span>
          <span className="block truncate text-[13.5px] text-ink-soft">
            {e.name}
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium",
            off
              ? "bg-surface-2 text-ink-soft"
              : waiting
                ? "bg-sunflower/10 text-sunflower"
                : "bg-lawn/15 text-[#6fd16a]",
          )}
        >
          {off
            ? "Called off"
            : waiting
              ? "Waiting"
              : gone
                ? "Done"
                : "Confirmed"}
        </span>
      </button>
      {!off && !waiting && (
        // Add booking opens with what they told us already filled in.
        <Link
          href={`/bookings?book=${e._id}`}
          className={cn(primary, "mr-4 h-9 px-3.5 text-[13.5px]")}
        >
          Book<span className="max-sm:hidden">a stay</span>
        </Link>
      )}
    </motion.li>
  );
}

/** The website's visit requests, waiting for a tick or a cross. Owners only. */
function Requests({ onPick }: { onPick: (day: string) => void }) {
  const rows = useQuery(api.enquiries.approvals);
  const decideVisit = useVisitDecision();
  const { openLead } = useLeadPanel();
  // The tick or cross draws itself first, then the decision is saved.
  const { going, decide } = useDecided((id, yes) => {
    const e = rows?.find((r) => r._id === id);
    if (e) void decideVisit(e, yes);
  });
  const sorted = (rows ?? []).toSorted(byTime);
  const now = today();

  return (
    <aside
      aria-labelledby="visit-requests"
      className="rounded-3xl border border-line lg:sticky lg:top-6"
    >
      <div className="flex items-center gap-2 px-5 pt-5 pb-3">
        <h2 id="visit-requests" className="text-[15px] font-semibold text-ink">
          To approve
        </h2>
        {sorted.length > 0 && (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-sunflower px-1.5 text-[11.5px] font-semibold text-black tabular-nums">
            {sorted.length}
          </span>
        )}
      </div>
      {rows === undefined ? (
        <div className="grid gap-2 px-5 pb-5">
          <Shimmer className="h-14 rounded-xl" />
          <Shimmer className="h-14 rounded-xl" />
        </div>
      ) : sorted.length === 0 ? (
        <p className="px-5 pb-6 text-[13.5px] text-ink-soft">
          All caught up. New requests from the website land here.
        </p>
      ) : (
        <ul className="max-h-[calc(100dvh-14rem)] overflow-y-auto px-2 pb-2">
          <AnimatePresence initial={false}>
            {sorted.map((e) => {
              const date = e.visitDate!;
              const rel = relativeDay(date, now);
              return (
                <motion.li
                  key={e._id}
                  layout="position"
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
                  className="relative overflow-hidden rounded-2xl"
                >
                  {e._id in going && <DecidedMark yes={going[e._id]} />}
                  <div className="flex items-center gap-3 px-3 py-3 hover:bg-surface">
                    <button
                      type="button"
                      onClick={() => openLead(e._id)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <span className="block truncate text-[14.5px] font-semibold text-ink">
                        {e.petName || e.name}
                      </span>
                      <span className="block truncate text-[12.5px] text-ink-soft">
                        {e.petName ? `${e.name}, ` : ""}
                        {e.visitMovedAt ? "waiting on their reply" : ""}
                      </span>
                    </button>
                    <DecideButtons
                      small
                      label={e.petName || e.name}
                      onDecide={(yes) => decide(e._id, yes)}
                    />
                  </div>
                  <div className="-mt-1.5 flex items-center gap-1 px-3 pb-3">
                    <button
                      type="button"
                      onClick={() => onPick(date)}
                      title="Show this day"
                      className={cn(
                        "flex h-7 cursor-pointer items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-[12px] text-ink hover:brightness-125",
                        date < now && "text-terracotta",
                      )}
                    >
                      <Clock3 className="size-3.5" />
                      {rel === shortDay(date) ? shortDay(date) : rel},{" "}
                      {timeLabel(e.visitTime!)}
                    </button>
                    <RescheduleButton e={e} />
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </aside>
  );
}
