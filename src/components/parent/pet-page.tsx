"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowLeft, Phone } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { diffDays, stayLabel, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { timeLabel } from "@/components/app/enquiries/shared";
import { Feed } from "./feed";
import { Heading, PetFace, Shimmer, ageText, fullDate } from "./bits";

/** One pet: who they are, how they eat, their shots and their stays with us. */
export function PetPage() {
  const { id } = useParams<{ id: string }>();
  const [now] = useState(today);
  const data = useQuery(api.parent.pet, { petId: id, date: now });

  const back = (
    <Link
      href="/pet"
      className="-ml-2 inline-flex h-10 items-center gap-1.5 rounded-xl px-2 text-[14px] font-medium text-ink-soft transition-colors hover:text-ink"
    >
      <ArrowLeft className="size-4" />
      All pets
    </Link>
  );

  if (data === undefined) {
    return (
      <main className="mt-4">
        {back}
        <div className="mt-5 flex items-center gap-4">
          <Shimmer className="size-16 rounded-full" />
          <Shimmer className="h-8 w-40 rounded-lg" />
        </div>
        <Shimmer className="mt-8 h-48" />
      </main>
    );
  }
  if (data === null) {
    return (
      <main className="mt-4">
        {back}
        <p className="mt-8 text-[16px] leading-relaxed text-ink-soft">
          We couldn&rsquo;t find this pet. Head back and pick them from your
          list.
        </p>
      </main>
    );
  }

  const { pet } = data;
  const line = [
    pet.breed,
    pet.birthDate && ageText(pet.birthDate, now),
    pet.sex && (pet.sex === "male" ? "Boy" : "Girl"),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <main className="mt-4">
      {back}
      <div className="mt-5 flex items-center gap-4">
        <PetFace name={pet.name} species={pet.species} size={64} />
        <div className="min-w-0">
          <h1 className="truncate font-heading text-[30px] leading-[1.1] font-semibold tracking-[-0.03em] text-ink">
            {pet.name}
          </h1>
          {line && <p className="mt-1 text-[15px] text-ink-soft">{line}</p>}
        </div>
      </div>

      <section className="mt-9">
        <Heading>About {pet.name}</Heading>
        <dl className="divide-y divide-line rounded-[22px] border border-line bg-surface px-4">
          <Row label="Born">{pet.birthDate && fullDate(pet.birthDate)}</Row>
          <Row label="Weight">
            {pet.weightKg !== undefined && `${pet.weightKg} kg`}
          </Row>
          <Row label="Neutered">
            {pet.neutered === undefined
              ? undefined
              : pet.neutered
                ? "Yes"
                : "No"}
          </Row>
          <Row label="Food">{pet.feeding}</Row>
          <Row label="Medicines">{pet.medication}</Row>
          <Row label="Allergies">{pet.allergies}</Row>
          <Row label="Dewormed">
            {pet.dewormedOn && fullDate(pet.dewormedOn)}
          </Row>
          <Row label="Tick and flea">
            {pet.tickTreatedOn && fullDate(pet.tickTreatedOn)}
          </Row>
          <Row label="Vet">
            {pet.vetName || pet.vetPhone ? (
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {pet.vetName}
                {pet.vetPhone && (
                  <a
                    href={`tel:${pet.vetPhone}`}
                    className="inline-flex items-center gap-1 text-pillar-ink tabular-nums"
                  >
                    <Phone className="size-3.5" />
                    {pet.vetPhone}
                  </a>
                )}
              </span>
            ) : undefined}
          </Row>
        </dl>
        <p className="mt-2.5 text-[13px] leading-relaxed text-ink-soft">
          Something changed? Tell us at drop-off or on WhatsApp and we&rsquo;ll
          update it.
        </p>
      </section>

      <section className="mt-10">
        <Heading>Vaccinations</Heading>
        {data.shots.length === 0 && data.booked.length === 0 ? (
          <p className="text-[15px] leading-relaxed text-ink-soft">
            We don&rsquo;t have any shots on file yet. Bring the vaccination
            card next time and we&rsquo;ll add them.
          </p>
        ) : (
          <ul className="grid gap-2">
            {data.booked.map((b) => (
              <li
                key={b._id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-sunflower/50 bg-sunflower/10 px-4 py-3"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium text-ink">
                    {b.vaccine}
                  </span>
                  <span className="block text-[13px] text-ink-soft">
                    Booked with our vet
                  </span>
                </span>
                <span className="shrink-0 text-right text-[13.5px] text-ink tabular-nums">
                  {fullDate(b.date)}
                  <span className="block text-[12.5px] text-ink-soft">
                    {timeLabel(b.time)}
                  </span>
                </span>
              </li>
            ))}
            {data.shots.map((s) => {
              const left =
                s.dueOn && !s.done ? diffDays(now, s.dueOn) : undefined;
              const late = left !== undefined && left < 0;
              const soon = left !== undefined && left >= 0 && left <= 30;
              return (
                <li
                  key={s._id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium text-ink">
                      {s.vaccine}
                    </span>
                    <span className="block text-[13px] text-ink-soft">
                      {s.givenOn
                        ? `Given ${fullDate(s.givenOn)}`
                        : "Not given yet"}
                    </span>
                  </span>
                  {s.dueOn && !s.done && (
                    <span
                      className={cn(
                        "shrink-0 text-right text-[13.5px] tabular-nums",
                        late
                          ? "text-[#ff6369]"
                          : soon
                            ? "text-sunflower"
                            : "text-ink",
                      )}
                    >
                      {late
                        ? "Overdue"
                        : left === 0
                          ? "Due today"
                          : soon
                            ? "Due soon"
                            : "Next due"}
                      <span className="block text-[12.5px]">
                        {fullDate(s.dueOn)}
                      </span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <Heading>Stays with us</Heading>
        {data.stays.length === 0 ? (
          <p className="text-[15px] leading-relaxed text-ink-soft">{`No stays yet. We'd love to have ${pet.name} over.`}</p>
        ) : (
          <ul className="divide-y divide-line rounded-[22px] border border-line bg-surface px-4">
            {data.stays.map((s) => (
              <li
                key={s._id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium text-ink">
                    {s.service}
                  </span>
                  <span className="block text-[13px] text-ink-soft">
                    {stayLabel(s.checkIn, s.checkOut, s.unit)}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold",
                    s.status === "checked_in"
                      ? "bg-lawn/15 text-[#8fd08b]"
                      : s.status === "booked"
                        ? "bg-pillar/15 text-pillar-ink"
                        : "bg-surface-2 text-ink-soft",
                  )}
                >
                  {s.status === "checked_in"
                    ? "Here now"
                    : s.status === "booked"
                      ? "Coming up"
                      : "Went home"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Feed
        petId={pet._id as Id<"pets">}
        title={`Updates about ${pet.name}`}
        empty={`No updates about ${pet.name} yet. They'll show up here during a stay.`}
      />
    </main>
  );
}

function Row({ label, children }: { label: string; children?: ReactNode }) {
  const empty =
    children === undefined ||
    children === null ||
    children === "" ||
    children === false;
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-3 py-3">
      <dt className="text-[14px] text-ink-soft">{label}</dt>
      <dd
        className={cn(
          "min-w-0 text-[14.5px] break-words whitespace-pre-line",
          empty ? "text-ink-soft/60" : "text-ink",
        )}
      >
        {empty ? "Not noted" : children}
      </dd>
    </div>
  );
}
