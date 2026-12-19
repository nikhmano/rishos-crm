"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, MessageCircle, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { relativeDay, shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { SectionSwitch } from "../section-switch";
import { outline, timeLabel } from "../enquiries/shared";
import { PetLink } from "@/components/app/pet-link";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type Visit = FunctionReturnType<typeof api.vaccineVisits.list>[number];

/** Vaccinations booked with the vet: today, coming up, and the last month. */
export function Vaccinations() {
  const [now] = useState(today);
  const rows = useQuery(api.vaccineVisits.list, { today: now });

  const sorted = [...(rows ?? [])].sort((a, b) =>
    `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`),
  );
  const todays = sorted.filter((r) => r.date === now);
  const ahead = sorted.filter((r) => r.date > now);
  const earlier = sorted.filter((r) => r.date < now).reverse();

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
          <PageTitle>Meds</PageTitle>
          <SectionSwitch group="meds" />
        </div>
      </PageHeader>

      {rows === undefined ? (
        <div className="mt-10 grid gap-3">
          {[0, 1, 2].map((i) => (
            <Shimmer key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <div className="mt-16 max-w-[44ch]">
          <p className="text-[17px] font-semibold text-ink">Nothing booked</p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-ink-soft">
            Book a shot for a pet or a lead with a day and time. When it&rsquo;s
            given, the pet&rsquo;s record and next due date update on their own.
          </p>
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-12">
          <Group title="Today" rows={todays} now={now} empty="Nothing today." />
          <Group
            title="Coming up"
            rows={ahead}
            now={now}
            byDay
            empty="Nothing booked ahead."
          />
          {earlier.length > 0 && (
            <Group title="Earlier" rows={earlier} now={now} byDay />
          )}
        </div>
      )}
    </main>
  );
}

function Group({
  title,
  rows,
  now,
  byDay,
  empty,
}: {
  title: string;
  rows: Visit[];
  now: string;
  byDay?: boolean;
  empty?: string;
}) {
  const days: { date: string; rows: Visit[] }[] = [];
  for (const r of rows) {
    const last = days[days.length - 1];
    if (last && last.date === r.date) last.rows.push(r);
    else days.push({ date: r.date, rows: [r] });
  }
  return (
    <section aria-label={title}>
      <h2 className="mb-2 flex items-baseline gap-2 text-[17px] font-semibold tracking-[-0.01em] text-ink">
        {title}
        <span className="text-[13.5px] font-medium text-ink-soft tabular-nums">
          {rows.length}
        </span>
      </h2>
      {rows.length === 0 && empty && (
        <p className="py-3 text-[14px] text-ink-soft">{empty}</p>
      )}
      {days.map((d) => (
        <div key={d.date} className="mt-4 first:mt-0">
          {byDay && (
            <p className="pt-2 pb-1 text-[13px] font-medium text-ink-soft">
              {relativeDay(d.date, now) === shortDay(d.date)
                ? shortDay(d.date)
                : `${relativeDay(d.date, now)}, ${shortDay(d.date)}`}
            </p>
          )}
          <ul>
            {d.rows.map((r) => (
              <Row key={r._id} r={r} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Row({ r }: { r: Visit }) {
  const given = useMutation(api.vaccineVisits.given);
  const reopen = useMutation(api.vaccineVisits.reopen);
  const cancel = useMutation(api.vaccineVisits.cancel);

  const run = async (
    fn: () => Promise<unknown>,
    done?: string,
    undo?: () => Promise<unknown>,
  ) => {
    try {
      await fn();
      if (done)
        toast(
          done,
          undo
            ? {
                action: {
                  label: "Undo",
                  onClick: () =>
                    void undo().catch((e) => toast.error(errorText(e))),
                },
              }
            : undefined,
        );
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const first = r.owner.split(" ")[0];
  const msg = `Hi ${first}, a reminder from Risho's Paw Lounge: ${r.pet}'s ${r.vaccine} vaccination is on ${shortDay(r.date)} at ${timeLabel(r.time)}. See you then!`;
  const wa = r.phone
    ? `https://wa.me/91${r.phone}?text=${encodeURIComponent(msg)}`
    : undefined;
  const off = r.status === "cancelled";

  return (
    <li className="flex min-h-[68px] items-center gap-3 border-b border-line py-3 last:border-0 sm:gap-4">
      <span
        className={cn(
          "w-16 shrink-0 text-[14px] font-semibold tabular-nums",
          off ? "text-ink-soft line-through" : "text-ink",
        )}
      >
        {timeLabel(r.time)}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-[14.5px] font-medium",
            off ? "text-ink-soft line-through" : "text-ink",
          )}
        >
          <PetLink petId={r.petId}>{r.pet}</PetLink>
        </p>
        <p className="mt-0.5 truncate text-[13px] text-ink-soft">
          <span className="text-ink">{r.vaccine}</span>, {r.owner}
          {r.kind === "lead" && <span className="text-sunflower">, lead</span>}
          {r.note && <span>, {r.note}</span>}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {r.status === "booked" && (
          <>
            {wa && (
              <a
                href={wa}
                target="_blank"
                rel="noreferrer"
                aria-label={`Remind ${first} on WhatsApp`}
                className={outline}
              >
                <MessageCircle className="size-3.5" />
                <span className="hidden sm:inline">Remind</span>
              </a>
            )}
            <button
              type="button"
              onClick={() =>
                void run(
                  () => given({ id: r._id }),
                  `${r.pet}'s ${r.vaccine} marked given`,
                  () => reopen({ id: r._id }),
                )
              }
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13.5px] font-medium text-ink-soft transition-colors hover:bg-lawn/12 hover:text-lawn"
            >
              <Check className="size-3.5" />
              Given
            </button>
            <button
              type="button"
              aria-label="Cancel booking"
              onClick={() =>
                void run(
                  () => cancel({ id: r._id }),
                  "Booking cancelled",
                  () => reopen({ id: r._id }),
                )
              }
              className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-terracotta"
            >
              <X className="size-4" />
            </button>
          </>
        )}
        {r.status === "given" && (
          <span className="inline-flex h-6 items-center rounded-full bg-lawn/15 px-2.5 text-[12px] font-semibold text-lawn">
            Given
          </span>
        )}
        {r.status !== "booked" && (
          <button
            type="button"
            aria-label={r.status === "given" ? "Undo given" : "Book it again"}
            onClick={() => void run(() => reopen({ id: r._id }))}
            className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <RotateCcw className="size-4" />
          </button>
        )}
      </div>
    </li>
  );
}
