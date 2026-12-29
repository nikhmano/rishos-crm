"use client";

import { Cat, Dog, PawPrint, Plane } from "lucide-react";
import { motion } from "motion/react";
import { dayMonth, diffDays, shortDay } from "@/lib/day";
import { cn } from "@/lib/utils";
import { timeLabel } from "../app/enquiries/shared";
import type { Draft, DraftPet } from "./draft";

// The airport side of the booking form: the pet's passport, a stamp for
// every shot, a boarding pass to check, and a visa for each visit.

const INK = "#a8401f"; // stamp ink, a darker terracotta
const MONTHS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");

const list = (names: string[]) =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The row of letters at the foot of a passport, padded out with "<". */
const zone = (text: string, length: number) =>
  (text.toUpperCase().replace(/[^A-Z0-9]+/g, "<") + "<".repeat(length)).slice(
    0,
    length,
  );

/** The pet's passport page. Fills itself in as the form is typed. */
export function Passport({ pet: p, photo }: { pet: DraftPet; photo?: string }) {
  const name = p.name.trim();
  const Face = p.species === "cat" ? Cat : p.species === "dog" ? Dog : PawPrint;
  const born = p.birthDate
    ? `${dayMonth(p.birthDate)} ${p.birthDate.slice(0, 4)}`
    : "";
  const rows = [
    ["Type", p.species === "cat" ? "Meow" : p.species === "dog" ? "Whoof" : ""],
    ["Sex", p.sex === "male" ? "Boy" : p.sex === "female" ? "Girl" : ""],
    ["Breed", p.breed],
    ["Born", born],
  ];
  return (
    <div
      aria-hidden
      className="-mt-2 overflow-hidden rounded-[20px] border-2 border-[#171717] bg-white"
    >
      <div className="flex items-center justify-between bg-[#171717] px-4 py-2.5 text-sunflower">
        <span className="font-heading text-[13px] font-semibold tracking-[0.14em] uppercase">
          Paw Lounge passport
        </span>
        <PawPrint className="size-4.5" strokeWidth={2.2} />
      </div>
      <div className="grid grid-cols-[84px_1fr] gap-4 px-4 pt-4 pb-3.5">
        <div className="grid h-[104px] place-items-center overflow-hidden rounded-[12px] border-2 border-[#171717] bg-sunflower/30">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" className="size-full object-cover" />
          ) : (
            <Face className="size-9 text-ink/70" strokeWidth={1.7} />
          )}
        </div>
        <dl className="grid min-w-0 grid-cols-2 content-start gap-x-3 gap-y-2">
          <div className="col-span-2 min-w-0">
            <dt className="text-[10.5px] tracking-[0.08em] text-ink-soft uppercase">
              Name
            </dt>
            <dd
              className={cn(
                "truncate font-heading text-[22px] leading-[1.15] font-semibold tracking-[-0.02em]",
                name ? "text-ink" : "text-ink/25",
              )}
            >
              {name || "Ur floof"}
            </dd>
          </div>
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[10.5px] tracking-[0.08em] text-ink-soft uppercase">
                {label}
              </dt>
              <dd
                className={cn(
                  "truncate text-[14.5px] font-semibold",
                  value ? "text-ink" : "text-ink/25",
                )}
              >
                {value || "..."}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="overflow-hidden border-t border-dashed border-[#b9b29c] px-4 py-2 font-mono text-[10.5px] leading-[1.55] tracking-[0.1em] whitespace-nowrap text-ink/60">
        {`P<RPL${zone(name, 12)}<<${zone(p.breed, 12)}`}
        <br />
        {`${zone(p.birthDate?.replaceAll("-", "").slice(2) ?? "", 6)}${
          p.sex === "male" ? "M" : p.sex === "female" ? "F" : "<"
        }${zone(p.species ?? "", 3)}<<PAWLOUNGE<<<<<<<<<`}
      </p>
    </div>
  );
}

/** An ink stamp for every shot on record. They land as the dates go in. */
export function Stamps({
  who,
  pokes,
}: {
  who: string;
  pokes: (readonly [string, string | undefined])[];
}) {
  const done = pokes.filter(([, d]) => d).length;
  return (
    <div className="-mt-2 rounded-[20px] border-2 border-[#171717] bg-sunflower/25 px-4 py-4 sm:px-5">
      <div className="flex items-end justify-between gap-3">
        <p className="font-heading text-[18px] font-semibold tracking-[-0.01em]">
          Stamps
        </p>
        <p className="font-hand text-[21px] leading-none font-semibold text-[#171717]">
          {done === pokes.length
            ? "Bravest floof in India!"
            : done === 0
              ? "No stamps yet"
              : `${done} of ${pokes.length}, keep going`}
        </p>
      </div>
      <ul className="mt-3.5 flex flex-wrap gap-2.5">
        {pokes.map(([name, on], i) => (
          <motion.li
            key={name}
            initial={false}
            animate={{
              scale: on ? [1.5, 0.92, 1] : 1,
              rotate: on ? (i % 2 ? 7 : -8) : 0,
            }}
            transition={{ duration: 0.3 }}
            style={on ? { color: INK, borderColor: INK } : undefined}
            className={cn(
              "grid size-16 place-items-center rounded-full border-2 text-center",
              on
                ? "bg-[#fffdf6]/60 outline-1 outline-offset-[-5px] outline-current outline-dashed"
                : "border-dashed border-[#b9b29c] text-[#7d7660]",
            )}
          >
            <span
              className={cn(
                "px-1.5 leading-[1.15] font-bold uppercase",
                // A long word has to fit across the stamp.
                name.length > 8 && !name.includes(" ")
                  ? "text-[7px] tracking-normal"
                  : "text-[8.5px] tracking-[0.03em]",
              )}
            >
              {name}
              {on && (
                <span className="mt-0.5 block border-t border-current pt-0.5 font-mono text-[8px]">
                  {`${on.slice(8)} ${MONTHS[Number(on.slice(5, 7)) - 1]} ${on.slice(2, 4)}`}
                </span>
              )}
            </span>
          </motion.li>
        ))}
      </ul>
      <p className="sr-only">
        {done} of {pokes.length} shots added for {who}
      </p>
    </div>
  );
}

/** Every visit they asked for is a visa. */
function visas(d: Draft) {
  if (d.kind !== "visit") return [];
  const { boarding: b, daycare: c, pool: s } = d.want;
  const who = (pets: number[]) =>
    list(pets.map((i) => d.pets[i]?.name.trim() ?? "").filter(Boolean));
  const out: { name: string; who: string; when: string; first: string }[] = [];
  if (b && b.from && b.to) {
    const nights = diffDays(b.from, b.to);
    out.push({
      name: "Boarding visa",
      who: who(b.pets),
      when: `${shortDay(b.from)} to ${shortDay(b.to)}, ${nights} ${nights === 1 ? "night" : "nights"}`,
      first: b.from,
    });
  }
  if (c && c.dates.length > 0) {
    const days = [...c.dates].sort();
    out.push({
      name: "Day care visa",
      who: who(c.pets),
      when:
        days.length === 1
          ? shortDay(days[0])
          : `${days.length} days, from ${shortDay(days[0])}`,
      first: days[0],
    });
  }
  if (s && s.date)
    out.push({
      name: "Pool visa",
      who: who(s.pets),
      when: s.time
        ? `${shortDay(s.date)}, ${timeLabel(s.time)}`
        : shortDay(s.date),
      first: s.date,
    });
  return out;
}

/** The boarding pass on the check page: who flies, when, on which visas. */
export function Pass({ d }: { d: Draft }) {
  const all = visas(d);
  if (all.length === 0) return null;
  const first = all.map((v) => v.first).sort()[0];
  return (
    <div className="mb-10 overflow-hidden rounded-[20px] border-2 border-[#171717] bg-white">
      <div className="flex items-center justify-between bg-[#171717] px-4 py-2.5 text-sunflower">
        <span className="font-heading text-[13px] font-semibold tracking-[0.14em] uppercase">
          Boarding pass
        </span>
        <PawPrint className="size-4.5" strokeWidth={2.2} />
      </div>
      <div className="px-4 pt-4 pb-4">
        <div className="flex items-center gap-3">
          <p className="font-heading text-[30px] leading-none font-semibold tracking-[-0.02em] text-ink">
            Sofa
          </p>
          <span className="flex flex-1 items-center gap-2">
            <span className="flex-1 border-t-2 border-dashed border-[#b9b29c]" />
            <Plane className="size-5 shrink-0 rotate-45 text-ink" />
            <span className="flex-1 border-t-2 border-dashed border-[#b9b29c]" />
          </span>
          <p className="font-heading text-[30px] leading-none font-semibold tracking-[-0.02em] text-ink">
            Lounge
          </p>
        </div>
        <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 text-[15px]">
          <div className="min-w-0">
            <dt className="text-[10.5px] tracking-[0.08em] text-ink-soft uppercase">
              Passenger
            </dt>
            <dd className="truncate font-semibold text-ink">
              {list(d.pets.map((p) => p.name.trim()).filter(Boolean))}
            </dd>
          </div>
          <div className="text-right">
            <dt className="text-[10.5px] tracking-[0.08em] text-ink-soft uppercase">
              Takes off
            </dt>
            <dd className="font-semibold text-ink">{shortDay(first)}</dd>
          </div>
        </dl>
      </div>
      <ul className="grid gap-2 border-t-2 border-dashed border-[#171717] bg-sunflower/20 px-4 py-3.5">
        {all.map((v) => (
          <li key={v.name} className="text-[14.5px] leading-snug text-ink">
            <span className="font-semibold">{v.name}</span>
            <span className="text-ink/75">
              {v.who ? `, ${v.who}: ` : ": "}
              {v.when}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** After sending: one visa per visit, each waiting for the call. */
export function Visas({ sent, still }: { sent: Draft; still: boolean }) {
  const all = visas(sent);
  const rows =
    all.length > 0
      ? all.map((v) => ({ ...v, stamp: "Pending" }))
      : [
          {
            name: "Passport",
            who: list(sent.pets.map((p) => p.name.trim()).filter(Boolean)),
            when: "On file wif us",
            stamp: "Issued",
          },
        ];
  return (
    <ul className="mt-7 grid gap-3">
      {rows.map((v, i) => (
        <li
          key={v.name}
          className="flex items-center justify-between gap-4 rounded-[18px] border-2 border-[#171717] bg-white px-4 py-3.5"
        >
          <div className="min-w-0">
            <p className="font-heading text-[17px] leading-tight font-semibold tracking-[-0.01em] text-ink">
              {v.name}
            </p>
            <p className="mt-0.5 text-[14px] leading-snug text-ink-soft">
              {[v.who, v.when].filter(Boolean).join(", ")}
            </p>
          </div>
          <motion.span
            initial={still ? false : { scale: 2, opacity: 0, rotate: 0 }}
            animate={{ scale: 1, opacity: 1, rotate: i % 2 ? 5 : -6 }}
            transition={{ duration: 0.25, delay: 0.35 + i * 0.18 }}
            style={{
              color: v.stamp === "Issued" ? "#2f8a2b" : INK,
              borderColor: "currentColor",
            }}
            className="shrink-0 rounded-[8px] border-2 px-2.5 py-1 text-[11.5px] font-bold tracking-[0.12em] uppercase"
          >
            {v.stamp}
          </motion.span>
        </li>
      ))}
    </ul>
  );
}
