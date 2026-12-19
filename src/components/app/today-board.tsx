"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { OptimisticUpdate } from "convex/browser";
import {
  Check,
  MessageSquarePlus,
  Phone,
  Pill,
  TriangleAlert,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { clockTime, diffDays, relativeDay, stayLabel } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { CareNoteDialog } from "./care-note";
import { Panel, PetMark, button, formatPhone } from "./kit";
import { useMe } from "./me";
import { PetNames as LinkedPetNames } from "@/components/app/pet-link";

type Board = FunctionReturnType<typeof api.today.board>;
type Stay = Board["here"][number];
type Log = Board["logs"][number];
type Round = {
  kind: "meal" | "walk" | "medication";
  slot: "am" | "pm";
  label: string;
};

/** The fixed daily rounds for a pet. Meds only when the pet has medication listed. */
function roundsFor(pet: Doc<"pets">, unit: "night" | "day"): Round[] {
  if (unit === "day") {
    const r: Round[] = [
      { kind: "meal", slot: "am", label: "Meal" },
      { kind: "walk", slot: "am", label: "Walk" },
    ];
    if (pet.medication)
      r.push({ kind: "medication", slot: "am", label: "Meds" });
    return r;
  }
  const r: Round[] = [
    { kind: "meal", slot: "am", label: "Breakfast" },
    { kind: "walk", slot: "am", label: "Morning walk" },
    { kind: "meal", slot: "pm", label: "Dinner" },
    { kind: "walk", slot: "pm", label: "Evening walk" },
  ];
  if (pet.medication) {
    r.splice(1, 0, { kind: "medication", slot: "am", label: "Morning meds" });
    r.push({ kind: "medication", slot: "pm", label: "Evening meds" });
  }
  return r;
}

function PetNames({ stay }: { stay: Stay }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex -space-x-2">
        {stay.pets.slice(0, 3).map((p) => (
          <span key={p._id} className="rounded-full ring-2 ring-surface">
            <PetMark
              name={p.name}
              species={p.species}
              breed={p.breed}
              size={36}
            />
          </span>
        ))}
      </div>
      <div className="min-w-0">
        <p className="truncate text-[15px] font-semibold text-ink">
          <LinkedPetNames pets={stay.pets} />
        </p>
        <p className="truncate text-[13px] text-ink-soft">
          {stay.customer.name}
        </p>
      </div>
    </div>
  );
}

/** Someone arriving (check in) or leaving (check out). */
export function MoveCard({
  stay,
  kind,
  date,
}: {
  stay: Stay;
  kind: "in" | "out";
  date: string;
}) {
  const checkIn = useMutation(api.bookings.checkIn);
  const undo = useMutation(api.bookings.undoCheckIn);
  const checkOut = useMutation(api.bookings.checkOut);
  const [busy, setBusy] = useState(false);
  const late =
    kind === "in"
      ? diffDays(stay.checkIn, date)
      : diffDays(stay.checkOut, date);
  const names = stay.pets.map((p) => p.name).join(" & ");

  async function go() {
    setBusy(true);
    try {
      if (kind === "in") {
        await checkIn({ bookingId: stay._id });
        toast.success(`${names} checked in`, {
          action: {
            label: "Undo",
            onClick: () => void undo({ bookingId: stay._id }),
          },
        });
      } else {
        await checkOut({ bookingId: stay._id });
        toast.success(`${names} checked out`);
      }
    } catch (err) {
      toast.error(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Panel className="p-4">
      <Link
        href={`/bookings/${stay._id}`}
        className="block rounded-lg outline-none"
      >
        <PetNames stay={stay} />
        <p className="mt-3 text-[13px] text-ink-soft">
          {stay.service.name},{" "}
          {stayLabel(stay.checkIn, stay.checkOut, stay.service.unit)}
        </p>
        {late > 0 && (
          <p className="mt-1 text-[13px] font-medium text-terracotta">
            {kind === "in"
              ? `Was due ${relativeDay(stay.checkIn, date).toLowerCase()}`
              : `Was due out ${relativeDay(stay.checkOut, date).toLowerCase()}`}
          </p>
        )}
        {kind === "out" && stay.totalPaise !== undefined && (
          <p className="mt-1 text-[13px] font-medium text-ink">
            Bill {formatInr(stay.totalPaise)}
          </p>
        )}
      </Link>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={go}
          disabled={busy}
          className={cn(kind === "in" ? button.primary : button.go, "flex-1")}
        >
          {kind === "in" ? "Check in" : "Check out"}
        </button>
        {stay.customer.phone && (
          <a
            href={`tel:${stay.customer.phone}`}
            className={button.secondary}
            aria-label={`Call ${stay.customer.name}, ${formatPhone(stay.customer.phone)}`}
          >
            <Phone className="size-4" />
          </a>
        )}
      </div>
    </Panel>
  );
}

/** Shows a tick the moment it's tapped; Convex confirms a beat later. */
function tickInstantly(me: {
  id: string;
  name: string;
}): OptimisticUpdate<FunctionArgs<typeof api.care.toggle>> {
  return (store, args) => {
    const current = store.getQuery(api.today.board, { date: args.date });
    if (!current) return;
    const hit = current.logs.find(
      (l) =>
        l.bookingId === args.bookingId &&
        l.petId === args.petId &&
        l.kind === args.kind &&
        l.slot === args.slot,
    );
    const now = Date.now();
    const next = hit
      ? current.logs.filter((l) => l !== hit)
      : [
          ...current.logs,
          {
            _id: `optimistic-${now}` as Id<"careLogs">,
            _creationTime: now,
            ...args,
            staffId: me.id,
            staffName: me.name,
          },
        ];
    store.setQuery(
      api.today.board,
      { date: args.date },
      { ...current, logs: next },
    );
  };
}

export function CareCard({
  stay,
  pet,
  logs,
  date,
}: {
  stay: Stay;
  pet: Doc<"pets">;
  logs: Log[];
  date: string;
}) {
  const me = useMe();
  const [noteOpen, setNoteOpen] = useState(false);
  const toggle = useMutation(api.care.toggle).withOptimisticUpdate(
    tickInstantly(me),
  );

  const mine = logs.filter(
    (l) => l.bookingId === stay._id && l.petId === pet._id,
  );
  const notes = mine.filter((l) => l.kind === "note" || l.kind === "incident");
  const rounds = roundsFor(pet, stay.service.unit);
  const done = rounds.filter((r) =>
    mine.some((l) => l.kind === r.kind && l.slot === r.slot),
  ).length;

  return (
    <Panel className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <PetMark
          name={pet.name}
          species={pet.species}
          breed={pet.breed}
          size={44}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <Link
              href={`/customers/${pet._id}`}
              className="truncate text-[16px] font-semibold text-ink hover:underline"
            >
              {pet.name}
              {pet.breed && (
                <span className="font-normal text-ink-soft">, {pet.breed}</span>
              )}
            </Link>
            <span
              className={cn(
                "shrink-0 text-[12.5px] font-semibold tabular-nums",
                done === rounds.length ? "text-lawn" : "text-ink-soft",
              )}
            >
              {done}/{rounds.length}
            </span>
          </div>
          <p className="text-[13px] text-ink-soft">
            {stay.customer.name},{" "}
            {stay.checkOut <= date
              ? "going home today"
              : `until ${relativeDay(stay.checkOut, date)}`}
          </p>
        </div>
      </div>

      {(pet.feeding || pet.medication || pet.behaviourNotes) && (
        <dl className="mt-3 grid gap-1.5 text-[13.5px]">
          {pet.feeding && (
            <div className="flex gap-2">
              <dt className="shrink-0 pt-0.5 text-ink-soft">
                <UtensilsCrossed className="size-3.5" aria-label="Food" />
              </dt>
              <dd className="text-ink">{pet.feeding}</dd>
            </div>
          )}
          {pet.medication && (
            <div className="flex gap-2">
              <dt className="shrink-0 pt-0.5 text-terracotta">
                <Pill className="size-3.5" aria-label="Medication" />
              </dt>
              <dd className="font-medium text-terracotta">{pet.medication}</dd>
            </div>
          )}
          {pet.behaviourNotes && (
            <div className="flex gap-2">
              <dt className="shrink-0 pt-0.5 text-ink-soft">
                <TriangleAlert className="size-3.5" aria-label="Behaviour" />
              </dt>
              <dd className="text-ink">{pet.behaviourNotes}</dd>
            </div>
          )}
        </dl>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {rounds.map((r) => {
          const log = mine.find((l) => l.kind === r.kind && l.slot === r.slot);
          return (
            <button
              key={`${r.kind}-${r.slot}`}
              type="button"
              aria-pressed={Boolean(log)}
              onClick={() =>
                void toggle({
                  bookingId: stay._id,
                  petId: pet._id,
                  date,
                  kind: r.kind,
                  slot: r.slot,
                }).catch((err) => toast.error(errorText(err)))
              }
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors",
                log
                  ? "border-lawn/30 bg-lawn/10"
                  : "border-line bg-surface hover:border-[#2c2c30] hover:bg-surface-2",
              )}
            >
              <span
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors",
                  log ? "border-lawn bg-lawn text-white" : "border-[#2c2c30]",
                )}
              >
                {log && <Check className="size-3" strokeWidth={3.5} />}
              </span>
              <span className="min-w-0">
                <span
                  className={cn(
                    "block truncate text-[13.5px] font-medium",
                    log ? "text-[#8fd08a]" : "text-ink",
                  )}
                >
                  {r.label}
                </span>
                {log && (
                  <span className="block truncate text-[11.5px] text-[#8fd08a]">
                    {log.staffName}, {clockTime(log._creationTime)}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {notes.length > 0 && (
        <ul className="mt-4 grid gap-2">
          {notes.map((n) => (
            <li
              key={n._id}
              className={cn(
                "rounded-xl px-3 py-2 text-[13.5px]",
                n.kind === "incident"
                  ? "bg-terracotta/8 text-[#f0a184]"
                  : "bg-app text-ink",
              )}
            >
              {n.kind === "incident" && (
                <span className="font-semibold">Incident. </span>
              )}
              {n.note}
              <span className="ml-1.5 text-[12px] text-ink-soft">
                {n.staffName}, {clockTime(n._creationTime)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setNoteOpen(true)}
        className={cn(button.quiet, "mt-3 -ml-2.5")}
      >
        <MessageSquarePlus className="size-4" />
        Add update
      </button>
      <CareNoteDialog
        open={noteOpen}
        onOpenChange={setNoteOpen}
        bookingId={stay._id}
        pet={pet}
        date={date}
      />
    </Panel>
  );
}
