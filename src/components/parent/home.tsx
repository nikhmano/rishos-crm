"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, ChevronRight, MessageCircle, Syringe } from "lucide-react";
import { api } from "@/convex/_generated/api";
import {
  clockTime,
  dayMonth,
  diffDays,
  greeting,
  relativeDay,
  shortDay,
  today,
} from "@/lib/day";
import { cn } from "@/lib/utils";
import { Feed } from "./feed";
import { Heading, PetFace, Shimmer, ageText, joinNames } from "./bits";

type Home = FunctionReturnType<typeof api.parent.home>;
type Pet = Home["pets"][number];

/** The parent's home: their pets, today's care for anyone staying, and the feed. */
export function ParentHome() {
  const [now] = useState(today);
  const [hello] = useState(() => greeting());
  const data = useQuery(api.parent.home, { date: now });

  if (data === undefined) {
    return (
      <main className="mt-8 grid gap-3">
        <Shimmer className="h-9 w-56 rounded-lg" />
        <Shimmer className="mt-4 h-20" />
        <Shimmer className="h-40" />
      </main>
    );
  }

  const staying = data.pets.filter((p) => p.stay);
  const line =
    staying.length > 0
      ? `${joinNames(staying.map((p) => p.name))} ${staying.length > 1 ? "are" : "is"} with us today.`
      : data.pets.length > 0
        ? "Here's everything about your pets in one place."
        : "We'll add your pets here once they're on our books.";

  return (
    <main className="mt-8">
      <h1 className="font-heading text-[30px] leading-[1.1] font-semibold tracking-[-0.03em] text-ink">
        {`${hello}, ${data.firstName}`}
      </h1>
      <p className="mt-2 text-[16px] leading-relaxed text-ink-soft">{line}</p>

      {data.pets.length > 0 && (
        <ul className="mt-7 grid gap-2.5">
          {data.pets.map((p) => (
            <li key={p._id}>
              <PetRow pet={p} now={now} />
            </li>
          ))}
        </ul>
      )}

      <Link
        href="/pet/chat"
        className="mt-4 flex items-center gap-3.5 rounded-[22px] bg-[#f2c230] p-4 text-[#1d1a10] transition-colors hover:bg-[#e9b923]"
      >
        <MessageCircle className="size-6 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[16.5px] font-semibold">
            Chat with the team
          </span>
          <span className="block text-[13.5px] opacity-75">
            Ask anything, see every photo and note.
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0" aria-hidden />
      </Link>

      {staying.map((p) => (
        <TodayCare key={p._id} pet={p} solo={data.pets.length === 1} />
      ))}

      <Feed
        title="Updates"
        showPets={data.pets.length > 1}
        empty={
          staying.length > 0
            ? `Nothing yet today. The team sends photos and notes through the day, and they'll show up here the moment they do.`
            : "When your pet stays with us, the team's photos, videos and notes will land here."
        }
      />
    </main>
  );
}

function PetRow({ pet, now }: { pet: Pet; now: string }) {
  const facts = [pet.breed, pet.birthDate && ageText(pet.birthDate, now)]
    .filter(Boolean)
    .join(", ");
  return (
    <Link
      href={`/pet/${pet._id}`}
      className="flex items-center gap-3.5 rounded-[22px] border border-line bg-surface p-3.5 pr-3 transition-colors hover:bg-surface-2/60 active:bg-surface-2"
    >
      <PetFace name={pet.name} species={pet.species} size={52} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[17px] font-semibold text-ink">
          {pet.name}
        </p>
        {pet.stay ? (
          <p className="mt-0.5 flex items-center gap-1.5 text-[13.5px] text-ink-soft">
            <span
              className="size-2 shrink-0 rounded-full bg-lawn"
              aria-hidden
            />
            <span className="truncate">
              {pet.stay.checkOut <= now
                ? "Staying with us, going home today"
                : `Staying with us till ${relativeDay(pet.stay.checkOut, now).replace("Tomorrow", "tomorrow")}`}
            </span>
          </p>
        ) : pet.nextStay ? (
          <p className="mt-0.5 truncate text-[13.5px] text-ink-soft">{`Coming to stay ${shortDay(pet.nextStay.checkIn)}`}</p>
        ) : (
          facts && (
            <p className="mt-0.5 truncate text-[13.5px] text-ink-soft">
              {facts}
            </p>
          )
        )}
        {pet.shotDue && <ShotLine shot={pet.shotDue} now={now} />}
      </div>
      <ChevronRight className="size-5 shrink-0 text-ink-soft" aria-hidden />
    </Link>
  );
}

/** "Rabies shot due in 5 days", in amber, or "overdue" in terracotta. */
function ShotLine({
  shot,
  now,
}: {
  shot: { vaccine: string; dueOn: string };
  now: string;
}) {
  const left = diffDays(now, shot.dueOn);
  const text =
    left < 0
      ? `${shot.vaccine} shot overdue since ${dayMonth(shot.dueOn)}`
      : left === 0
        ? `${shot.vaccine} shot due today`
        : left === 1
          ? `${shot.vaccine} shot due tomorrow`
          : `${shot.vaccine} shot due ${dayMonth(shot.dueOn)}`;
  return (
    <p
      className={cn(
        "mt-1 flex items-center gap-1.5 text-[13px] font-medium",
        left < 0 ? "text-[#ff6369]" : "text-sunflower",
      )}
    >
      <Syringe className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{text}</span>
    </p>
  );
}

/** Meals, walks and meds for today, ticked live as the team does them. */
function TodayCare({ pet, solo }: { pet: Pet; solo: boolean }) {
  const done = pet.care.filter((c) => c.doneAt).length;
  return (
    <section className="mt-10">
      <Heading
        aside={
          <span className="text-[13px] text-ink-soft tabular-nums">{`${done} of ${pet.care.length}`}</span>
        }
      >
        {solo ? "Today" : `${pet.name}'s day`}
      </Heading>
      <ul className="grid grid-cols-2 gap-2">
        {pet.care.map((c) => (
          <li
            key={c.key}
            className={cn(
              "flex items-center gap-2.5 rounded-2xl border px-3 py-3 transition-colors duration-500",
              c.doneAt ? "border-lawn/30 bg-lawn/10" : "border-line bg-surface",
            )}
          >
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full transition-colors duration-500",
                c.doneAt
                  ? "bg-lawn text-white"
                  : "border border-line bg-surface-2",
              )}
              aria-hidden
            >
              {c.doneAt && <Check className="size-3.5" strokeWidth={3} />}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-medium text-ink">
                {c.label}
              </span>
              <span className="block text-[12px] text-ink-soft tabular-nums">
                {c.doneAt ? clockTime(c.doneAt) : "Not yet"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
