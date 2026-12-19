"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { relativeDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { SectionSwitch } from "../section-switch";
import { PetLink } from "@/components/app/pet-link";
import { PageHeader, PageTitle } from "@/components/app/page-header";

const time = (ms: number) =>
  new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(ms);

function homeDay(iso: string, base: string) {
  const rel = relativeDay(iso, base);
  return ["Today", "Tomorrow", "Yesterday"].includes(rel)
    ? rel.toLowerCase()
    : `on ${rel}`;
}

/** Every pet on medicine today, and whether the morning and evening doses are given. */
export function Meds() {
  const [date] = useState(today);
  const rows = useQuery(api.meds.today, { date });
  const toggle = useMutation(api.care.toggle);
  const left = rows?.reduce((n, r) => n + (r.am ? 0 : 1) + (r.pm ? 0 : 1), 0);

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
          <PageTitle>Meds</PageTitle>
          <SectionSwitch group="meds" />
        </div>
        {rows && rows.length > 0 && (
          <p className="pb-1 text-[14px] text-ink-soft tabular-nums">
            {left === 0
              ? "Every dose given today."
              : `${left} ${left === 1 ? "dose" : "doses"} left today`}
          </p>
        )}
      </PageHeader>

      {rows === undefined ? (
        <div className="mt-10 grid gap-3">
          <Shimmer className="h-24 rounded-xl" />
          <Shimmer className="h-24 rounded-xl" />
        </div>
      ) : rows.length === 0 ? (
        <p className="mt-10 text-[15px] text-ink-soft">
          No pet staying with us is on medicine. Medicine added to a pet&rsquo;s
          profile shows up here.
        </p>
      ) : (
        <ul className="mt-10 divide-y divide-line border-y border-line">
          {rows.map((r) => (
            <li
              key={`${r.bookingId}-${r.petId}`}
              className="grid gap-4 py-5 md:grid-cols-[1fr_auto] md:items-center"
            >
              <div className="min-w-0">
                <p className="text-[16px] font-semibold text-ink">
                  <PetLink petId={r.petId}>{r.pet}</PetLink>
                  <span className="ml-2 text-[14px] font-normal text-ink-soft">
                    {r.owner}, goes home {homeDay(r.goesHome, date)}
                  </span>
                </p>
                <p className="mt-1.5 text-[15px] text-ink">{r.medication}</p>
                {r.notes && (
                  <p className="mt-1 text-[14px] text-ink-soft">{r.notes}</p>
                )}
              </div>
              <div className="flex gap-2">
                {(["am", "pm"] as const).map((slot) => {
                  const done = r[slot];
                  return (
                    <button
                      key={slot}
                      type="button"
                      aria-pressed={!!done}
                      onClick={() =>
                        void toggle({
                          bookingId: r.bookingId,
                          petId: r.petId,
                          date,
                          kind: "medication",
                          slot,
                        }).catch((err) => toast.error(errorText(err)))
                      }
                      className={cn(
                        "flex h-14 w-36 cursor-pointer flex-col items-start justify-center rounded-xl border px-3.5 text-left transition-colors active:scale-[0.98]",
                        done
                          ? "border-sunflower/40 bg-sunflower/10"
                          : "border-line hover:bg-surface-2",
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-[14px] font-medium text-ink">
                        {done && (
                          <Check
                            className="size-4 text-sunflower"
                            strokeWidth={2.6}
                          />
                        )}
                        {slot === "am" ? "Morning dose" : "Evening dose"}
                      </span>
                      <span className="text-[12.5px] text-ink-soft">
                        {done
                          ? `${done.by}, ${time(done.at)}`
                          : "Not given yet"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
