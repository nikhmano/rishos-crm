"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Cat, Dog } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SCHEDULE } from "@/convex/lib/schedule";
import { cn } from "@/lib/utils";
import { Moving } from "@/components/still";
import { DrawnTick } from "../enquiries/decided";
import { PetLink } from "@/components/app/pet-link";

type Board = FunctionReturnType<typeof api.rooms.board>;
type Stay = Board["stays"][number];

// Minutes after midnight in India, to light up the slot that's on now.
function nowIst() {
  const d = new Date(Date.now() + 330 * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * The day's schedule as a sheet: a row per pet in the lounge, a column per
 * slot. Staff tick each one off as it's done.
 */
export function Manage({
  data,
  date,
  onOpen,
}: {
  data: Board | undefined;
  date: string;
  onOpen: (key: string) => void;
}) {
  const checks = useQuery(api.checks.day, { date });
  const toggle = useMutation(api.checks.toggle);
  // Boxes ticked on this visit: their tick draws itself; older ones sit still.
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());

  if (!data || !checks)
    return <div className="mt-10 h-[420px] rounded-xl bg-surface-2/60" />;

  const pets = data.stays
    .filter(
      (s) =>
        s.status === "checked_in" && s.checkIn <= date && s.checkOut >= date,
    )
    .sort((a, b) => a.petName.localeCompare(b.petName));
  const roomName = new Map(data.rooms.map((r) => [r._id, r.name]));

  const done = new Map(checks.map((c) => [`${c.petId}:${c.task}`, c]));
  const now = nowIst();
  // The slot that's on now: the last one that has started.
  const current = [...SCHEDULE].reverse().find((t) => t.at <= now)?.key;

  const tick = (s: Stay, task: string) => {
    const k = `${s.petId}:${task}`;
    setFresh((f) => {
      const next = new Set(f);
      if (done.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
    return toggle({
      bookingId: s.bookingId as Id<"bookings">,
      petId: s.petId as Id<"pets">,
      date,
      task,
    }).catch((e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Couldn't save that."),
    );
  };

  if (pets.length === 0)
    return (
      <p className="mt-10 rounded-xl border border-line px-5 py-10 text-center text-[14.5px] text-ink-soft">
        No pets checked in today. Pets show here once they&apos;re checked in.
      </p>
    );

  return (
    <section aria-label="Today's schedule" className="mt-10">
      <div className="max-h-[calc(100dvh-240px)] min-h-[320px] overflow-auto overscroll-contain rounded-xl border border-line">
        <table className="w-max min-w-full border-separate border-spacing-0 text-[13.5px]">
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-30 min-w-[180px] border-r border-b border-line bg-app px-4 py-3 text-left font-medium text-ink-soft">
                Pet
              </th>
              {SCHEDULE.map((t) => (
                <th
                  key={t.key}
                  title={t.detail}
                  className={cn(
                    "sticky top-0 z-20 w-[112px] min-w-[112px] border-b border-line bg-app px-2.5 py-3 text-center align-top font-normal",
                    t.key === current && "bg-[#181404]",
                  )}
                >
                  <span
                    className={cn(
                      "block text-[12px] font-semibold tabular-nums",
                      t.key === current ? "text-sunflower" : "text-ink-soft",
                    )}
                  >
                    {t.time}
                  </span>
                  <span className="mt-1 block leading-snug text-ink">
                    {t.title}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pets.map((s) => {
              const Icon = s.species === "cat" ? Cat : Dog;
              return (
                <tr key={s.key}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-r border-b border-line bg-app px-4 py-2.5 text-left font-normal"
                  >
                    <button
                      type="button"
                      onClick={() => onOpen(s.key)}
                      className="flex w-full cursor-pointer items-center gap-2 text-left"
                    >
                      <Icon
                        aria-hidden
                        className="size-4 shrink-0 text-ink-soft"
                        strokeWidth={1.75}
                      />
                      <span className="min-w-0">
                        <PetLink
                          petId={s.petId}
                          className="block truncate font-semibold text-ink"
                        >
                          {s.petName}
                        </PetLink>
                        <span className="block truncate text-[12px] text-ink-soft">
                          {s.roomId ? roomName.get(s.roomId) : "No kennel yet"}
                        </span>
                      </span>
                    </button>
                  </th>
                  {SCHEDULE.map((t) => {
                    const c = done.get(`${s.petId}:${t.key}`);
                    return (
                      <td
                        key={t.key}
                        className={cn(
                          "border-b border-line px-2.5 py-2.5",
                          t.key === current && "bg-[#181404]",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => void tick(s, t.key)}
                          aria-pressed={!!c}
                          aria-label={`${t.title} for ${s.petName}`}
                          title={c ? `Done by ${c.staffName}` : t.detail}
                          className={cn(
                            "mx-auto grid size-8 cursor-pointer place-items-center rounded-lg",
                            c
                              ? "border-0"
                              : "border border-line hover:border-ink-soft/60",
                          )}
                        >
                          {c && (
                            <Moving>
                              <DrawnTick
                                fresh={fresh.has(`${s.petId}:${t.key}`)}
                                className="size-8"
                              />
                            </Moving>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky bottom-0 left-0 z-30 border-t border-r border-line bg-app px-4 py-3 text-[12.5px] text-ink-soft">
                Done
              </td>
              {SCHEDULE.map((t) => {
                const n = pets.filter((s) =>
                  done.has(`${s.petId}:${t.key}`),
                ).length;
                return (
                  <td
                    key={t.key}
                    className={cn(
                      "sticky bottom-0 z-20 border-t border-line bg-app px-2.5 py-3 text-center text-[12.5px] tabular-nums",
                      n === pets.length ? "text-lawn" : "text-ink-soft",
                      t.key === current && "bg-[#181404]",
                    )}
                  >
                    {n}/{pets.length}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-3 text-[13px] text-ink-soft">
        Tick each slot as it&apos;s done. The yellow column is the one on now.
      </p>
    </section>
  );
}
