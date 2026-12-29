"use client";

import Link from "next/link";
import { Scribble } from "./scribble";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { relativeDay, shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer } from "./kit";
import { DecideButtons, useVisitDecision } from "./enquiries/approvals";
import { AnimatePresence, motion } from "motion/react";
import { Moving } from "@/components/still";
import { DecidedMark, useDecided } from "./enquiries/decided";
import { RescheduleButton } from "./enquiries/reschedule";
import { timeLabel } from "./enquiries/shared";

/** Visit requests from the website waiting for a tick or a cross, on Home. */
/** Rows shown before the box starts to scroll. */
const SHOWN = 4;

export function VisitApprovals({ className }: { className?: string }) {
  const rows = useQuery(api.enquiries.approvals);
  const decideVisit = useVisitDecision();
  // The tick or cross draws itself first, then the decision is saved.
  const { going, decide: flourish } = useDecided((id, yes) => {
    const e = rows?.find((r) => r._id === id);
    if (e) void decideVisit(e, yes);
  });
  const sorted = (rows ?? []).toSorted((a, b) =>
    `${a.visitDate} ${a.visitTime}`.localeCompare(
      `${b.visitDate} ${b.visitTime}`,
    ),
  );

  return (
    <section
      aria-labelledby="visit-approvals"
      className={cn(
        // Left out of the downloaded PDF.
        "overflow-hidden rounded-[22px] border border-white/10 bg-white/[0.05] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl print:hidden",
        className,
      )}
    >
      <div className="flex min-h-16 items-center justify-between gap-3 border-b border-line px-6 sm:px-8">
        <h2
          id="visit-approvals"
          className="flex items-center text-[17px] text-ink-soft"
        >
          Visits approval
          {sorted.length > 0 && (
            <span className="ml-2 inline-grid h-5 min-w-5 place-items-center rounded-full bg-sunflower px-1.5 align-middle text-[12px] leading-none font-semibold text-black tabular-nums">
              {sorted.length}
            </span>
          )}
        </h2>
        {sorted.length > 0 && (
          <Link
            href="/enquiries/visits"
            className="text-[14px] text-ink-soft hover:text-ink"
          >
            See all
          </Link>
        )}
      </div>

      {/* Four visits show in full. Only from the fifth on does the box scroll;
          until then the wheel scrolls the page as usual. */}
      <div
        className={cn(sorted.length > SHOWN && "max-h-[272px] overflow-y-auto")}
      >
        {rows === undefined ? (
          <div className="grid gap-3 p-4">
            <Shimmer className="h-10 rounded-lg" />
            <Shimmer className="h-10 rounded-lg" />
          </div>
        ) : sorted.length === 0 ? (
          <div className="px-6 py-9 sm:px-8">
            <Scribble tone="sun" className="text-[26px]" tilt={-2}>
              all clear, nobody waiting :)
            </Scribble>
            <p className="mt-3 text-[14px] text-ink-soft">
              Visits booked on the website show up here.
            </p>
          </div>
        ) : (
          <Moving>
            <ul className="divide-y divide-line">
              <AnimatePresence initial={false}>
                {sorted.map((e) => {
                  const date = e.visitDate!;
                  const pet =
                    e.petName ||
                    (e.species === "dog"
                      ? "Dog"
                      : e.species === "cat"
                        ? "Cat"
                        : "Pet");
                  const day =
                    relativeDay(date) === shortDay(date)
                      ? shortDay(date)
                      : `${relativeDay(date)}, ${shortDay(date).split(", ").pop()}`;
                  return (
                    <motion.li
                      key={e._id}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
                      className="relative flex h-[68px] items-center gap-3 overflow-hidden px-4"
                    >
                      {e._id in going && <DecidedMark yes={going[e._id]} />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold text-ink">
                          {pet}
                          <span className="ml-2 font-normal text-ink-soft">
                            {e.name}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[13.5px] text-ink-soft">
                          {day}, {timeLabel(e.visitTime!)}
                          {date < today() && (
                            <span className="ml-2 text-terracotta">passed</span>
                          )}
                          {e.visitMovedAt && (
                            <span className="ml-2 text-sunflower">
                              waiting on their reply
                            </span>
                          )}
                        </p>
                      </div>
                      <RescheduleButton e={e} small />
                      <DecideButtons
                        small
                        label={pet}
                        onDecide={(yes) => flourish(e._id, yes)}
                      />
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          </Moving>
        )}
      </div>
    </section>
  );
}
