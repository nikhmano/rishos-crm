"use client";

import { Moon, Sun, Waves } from "lucide-react";
import {
  PLANS,
  POOL_TIMES,
  STAY_TIMES,
  type Problems,
  type Want,
} from "@/convex/lib/bookingForm";
import { Calendar } from "@/components/ui/calendar";
import { addDays } from "@/lib/day";
import { cn } from "@/lib/utils";
import { DatesField, toDate, toIso } from "../app/enquiries/shared";
import type { DraftPet } from "./draft";
import { Field, Pick, Section, Tick, TimeBox, Wrong, chip } from "./parts";

const petName = (p: DraftPet, i: number) => p.name.trim() || `Pet ${i + 1}`;

export function StayFields({
  pets,
  want: w,
  now,
  bad,
  set,
}: {
  pets: DraftPet[];
  want: Want;
  now: string;
  bad: Problems;
  set: (w: Want) => void;
}) {
  const all = pets.map((_, i) => i);
  const dogs = all.filter((i) => pets[i].species === "dog");
  const { boarding: b, daycare: c, pool: s } = w;

  const cards = [
    {
      key: "boarding" as const,
      label: "Boarding visa",
      text: "A sleepova wif us",
      Icon: Moon,
      start: (): Want => ({
        ...w,
        boarding: {
          pets: all,
          from: "",
          to: "",
          inTime: "",
          outTime: "",
          pickup: false,
        },
      }),
    },
    {
      key: "daycare" as const,
      label: "Day care visa",
      text: "Skool, but wif naps",
      Icon: Sun,
      start: (): Want => ({
        ...w,
        daycare: {
          pets: all,
          dates: [],
          time: "",
          plan: "full",
          pickup: false,
        },
      }),
    },
    ...(dogs.length > 0
      ? [
          {
            key: "pool" as const,
            label: "Pool visa",
            text: "Splish, shake, repeet. Doggos only",
            Icon: Waves,
            start: (): Want => ({
              ...w,
              pool: { pets: dogs, date: "", time: "" },
            }),
          },
        ]
      : []),
  ];

  return (
    <div className="grid gap-11">
      <div data-bad={bad.want ? "" : undefined}>
        <div className="grid gap-3 sm:grid-cols-2">
          {cards.map(({ key, label, text, Icon, start }) => {
            const on = w[key] !== undefined;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => set(on ? { ...w, [key]: undefined } : start())}
                className={cn(
                  "flex h-20 cursor-pointer items-center gap-4 rounded-[20px] border-2 px-5 text-left transition-colors active:translate-y-px",
                  on
                    ? "border-[#171717] bg-sunflower"
                    : "border-line bg-surface hover:border-[#171717]",
                )}
              >
                <Icon className="size-6 shrink-0 text-ink" strokeWidth={1.9} />
                <span>
                  <span className="block text-[16px] font-semibold text-ink">
                    {label}
                  </span>
                  <span className="block text-[13.5px] text-ink/75">
                    {text}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <Wrong text={bad.want} />
      </div>

      {b && (
        <Section title="Boarding visa">
          <Who
            pets={pets}
            from={all}
            value={b.pets}
            error={bad["boarding.pets"]}
            onChange={(x) => set({ ...w, boarding: { ...b, pets: x } })}
          />
          <div data-bad={bad["boarding.dates"] ? "" : undefined}>
            <DatesField
              label="First and last day"
              placeholder="Pick the dates"
              optional={false}
              notBefore={now}
              from={b.from || undefined}
              to={b.to || undefined}
              onChange={(from, to) =>
                set({
                  ...w,
                  boarding: {
                    ...b,
                    from: from ?? "",
                    // The same day twice still means one night.
                    to: from && to === from ? addDays(from, 1) : (to ?? ""),
                  },
                })
              }
            />
            <Wrong text={bad["boarding.dates"]} />
          </div>
          <div className="grid grid-cols-2 items-start gap-4">
            <TimeBox
              id="b-in"
              label="Drop-off time"
              times={STAY_TIMES}
              value={b.inTime}
              error={bad["boarding.inTime"]}
              onChange={(inTime) => set({ ...w, boarding: { ...b, inTime } })}
            />
            <TimeBox
              id="b-out"
              label="Pick-up time"
              times={STAY_TIMES}
              value={b.outTime}
              error={bad["boarding.outTime"]}
              onChange={(outTime) => set({ ...w, boarding: { ...b, outTime } })}
            />
          </div>
          <Tick
            on={b.pickup}
            onChange={(pickup) => set({ ...w, boarding: { ...b, pickup } })}
          >
            Come and pick up from my home
          </Tick>
          <p className="text-[13.5px] text-ink-soft">
            We&rsquo;ll pick the room and tell you when we confirm.
          </p>
        </Section>
      )}

      {c && (
        <Section title="Day care visa">
          <Who
            pets={pets}
            from={all}
            value={c.pets}
            error={bad["daycare.pets"]}
            onChange={(x) => set({ ...w, daycare: { ...c, pets: x } })}
          />
          <Pick
            label="How long?"
            value={c.plan}
            options={PLANS}
            onChange={(plan) => plan && set({ ...w, daycare: { ...c, plan } })}
          />
          <Field
            label="Which days?"
            hint={
              c.dates.length > 0
                ? `${c.dates.length} ${c.dates.length === 1 ? "day" : "days"} picked`
                : "Pick as many as you like"
            }
            error={bad["daycare.dates"]}
          >
            <div className="w-fit max-w-full rounded-xl border border-line bg-surface p-2">
              <Calendar
                mode="multiple"
                selected={c.dates.map(toDate)}
                onSelect={(days) =>
                  set({
                    ...w,
                    daycare: { ...c, dates: (days ?? []).map(toIso).sort() },
                  })
                }
                disabled={{ before: toDate(now) }}
                showOutsideDays={false}
                className="bg-transparent [--cell-size:2.5rem]"
              />
            </div>
          </Field>
          <TimeBox
            id="c-in"
            label="Drop-off time"
            times={STAY_TIMES}
            value={c.time}
            error={bad["daycare.time"]}
            onChange={(time) => set({ ...w, daycare: { ...c, time } })}
          />
          <Tick
            on={c.pickup}
            onChange={(pickup) => set({ ...w, daycare: { ...c, pickup } })}
          >
            Come and pick up from my home
          </Tick>
        </Section>
      )}

      {s && (
        <Section title="Pool visa">
          <Who
            pets={pets}
            from={dogs}
            value={s.pets}
            error={bad["pool.pets"]}
            onChange={(x) => set({ ...w, pool: { ...s, pets: x } })}
          />
          <div className="grid grid-cols-2 items-start gap-4">
            <Field id="s-day" label="Day" error={bad["pool.date"]}>
              <input
                id="s-day"
                type="date"
                min={now}
                max={addDays(now, 365)}
                value={s.date}
                onChange={(e) =>
                  set({ ...w, pool: { ...s, date: e.target.value } })
                }
                aria-invalid={bad["pool.date"] ? true : undefined}
                className="h-11 w-full appearance-none rounded-xl border border-line bg-surface px-3.5 text-[15px] text-ink outline-none focus:border-sunflower/70 focus:ring-3 focus:ring-sunflower/15 aria-invalid:border-terracotta"
              />
            </Field>
            <TimeBox
              id="s-time"
              label="Time"
              times={POOL_TIMES}
              value={s.time}
              error={bad["pool.time"]}
              onChange={(time) => set({ ...w, pool: { ...s, time } })}
            />
          </div>
        </Section>
      )}
    </div>
  );
}

/** Which pets this is for. Only asked when there's more than one. */
function Who({
  pets,
  from,
  value,
  error,
  onChange,
}: {
  pets: DraftPet[];
  from: number[];
  value: number[];
  error?: string;
  onChange: (v: number[]) => void;
}) {
  if (from.length < 2 && !error) return null;
  return (
    <Field label="Who's coming?" error={error}>
      <div className="flex flex-wrap gap-2">
        {from.map((i) => {
          const on = value.includes(i);
          return (
            <button
              key={pets[i].key}
              type="button"
              aria-pressed={on}
              onClick={() =>
                onChange(
                  on
                    ? value.filter((x) => x !== i)
                    : [...value, i].sort((a, z) => a - z),
                )
              }
              className={chip(on)}
            >
              {petName(pets[i], i)}
            </button>
          );
        })}
      </div>
    </Field>
  );
}
