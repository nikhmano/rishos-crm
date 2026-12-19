"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Label, field } from "../kit";
import {
  DayField,
  addYear,
  dateText,
  latestShots,
  shotState,
  small,
  smallPrimary,
  vaccinesFor,
} from "./shared";

const PILL = {
  valid: { label: "Valid", tone: "bg-lawn/15 text-lawn" },
  soon: { label: "Due soon", tone: "bg-sunflower/15 text-sunflower" },
  overdue: { label: "Overdue", tone: "bg-terracotta/15 text-terracotta" },
  renewed: { label: "Renewed", tone: "bg-surface-2 text-ink-soft" },
} as const;

/** The shots list inside Health, with the small form to add one. */
export function Vaccines({
  petId,
  species,
  shots,
}: {
  petId: Id<"pets">;
  species: "dog" | "cat" | "other";
  shots: Doc<"vaccinations">[];
}) {
  const add = useMutation(api.vaccinations.add);
  const remove = useMutation(api.vaccinations.remove);
  const [adding, setAdding] = useState(false);

  const base = today();
  const current = new Set(latestShots(shots).map((s) => s._id));

  const drop = async (s: Doc<"vaccinations">) => {
    try {
      await remove({ id: s._id });
      toast(`${s.vaccine} removed`, {
        action: {
          label: "Undo",
          onClick: () =>
            void add({
              petId,
              vaccine: s.vaccine,
              givenOn: s.givenOn,
              dueOn: s.dueOn,
              note: s.note,
            }).catch((err) => toast.error(errorText(err))),
        },
      });
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <div>
      <div className="mb-3 flex h-8 items-center justify-between">
        <p className="text-[12.5px] text-ink-soft">Vaccines</p>
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className={small}>
            <Plus className="size-3.5" strokeWidth={2.4} />
            Add vaccine
          </button>
        )}
      </div>

      {shots.length === 0 && !adding && (
        <p className="text-[14px] text-ink-soft/60">No vaccines saved yet.</p>
      )}

      {shots.length > 0 && (
        <ul className="divide-y divide-line">
          {shots.map((s) => {
            const state = current.has(s._id)
              ? shotState(s.dueOn, base)
              : "renewed";
            const pill = PILL[state];
            return (
              <li key={s._id} className="group flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14.5px] font-medium text-ink">
                    {s.vaccine}
                  </p>
                  <p className="mt-0.5 truncate text-[12.5px] text-ink-soft tabular-nums">
                    {[
                      s.givenOn && `Given ${dateText(s.givenOn, base)}`,
                      s.dueOn && `due ${dateText(s.dueOn, base)}`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                    {s.note ? `. ${s.note}` : ""}
                  </p>
                </div>
                <span
                  className={cn(
                    "inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap",
                    pill.tone,
                  )}
                >
                  {pill.label}
                </span>
                <button
                  type="button"
                  onClick={() => void drop(s)}
                  aria-label={`Remove ${s.vaccine}`}
                  className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-soft opacity-60 transition-[opacity,color,background-color] group-hover:opacity-100 hover:bg-surface-2 hover:text-ink"
                >
                  <X className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {adding && (
        <AddShot
          petId={petId}
          species={species}
          onDone={() => setAdding(false)}
        />
      )}
    </div>
  );
}

function AddShot({
  petId,
  species,
  onDone,
}: {
  petId: Id<"pets">;
  species: "dog" | "cat" | "other";
  onDone: () => void;
}) {
  const add = useMutation(api.vaccinations.add);
  const [vaccine, setVaccine] = useState<string | undefined>();
  const [other, setOther] = useState("");
  const [givenOn, setGivenOn] = useState<string | undefined>(today);
  const [dueOn, setDueOn] = useState<string | undefined>(() => addYear(today()));
  // Due follows given until someone picks it themselves.
  const [dueTouched, setDueTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  const name = vaccine === "Other" ? other.trim() : vaccine;
  const ready = Boolean(name) && Boolean(givenOn || dueOn);

  const save = async () => {
    if (!ready || !name) return;
    setSaving(true);
    try {
      await add({ petId, vaccine: name, givenOn, dueOn });
      toast(`${name} added`);
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 grid gap-5 border-t border-line pt-5">
      <div>
        <Label>Vaccine</Label>
        <div role="radiogroup" aria-label="Vaccine" className="flex flex-wrap gap-2">
          {[...vaccinesFor(species), "Other"].map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={vaccine === v}
              onClick={() => setVaccine(v)}
              className={cn(
                "h-9 cursor-pointer rounded-lg border px-3 text-[13.5px] font-medium transition-colors",
                vaccine === v
                  ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
                  : "border-line bg-surface text-ink hover:bg-surface-2",
              )}
            >
              {v}
            </button>
          ))}
        </div>
        {vaccine === "Other" && (
          <input
            autoFocus
            className={cn(field, "mt-3")}
            placeholder="Vaccine name"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            maxLength={60}
            autoComplete="off"
          />
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="shot-given">Given on</Label>
          <DayField
            id="shot-given"
            value={givenOn}
            onChange={(d) => {
              setGivenOn(d);
              if (!dueTouched) setDueOn(d ? addYear(d) : undefined);
            }}
            notAfter={today()}
          />
        </div>
        <div>
          <Label htmlFor="shot-due">Next due</Label>
          <DayField
            id="shot-due"
            value={dueOn}
            onChange={(d) => {
              setDueOn(d);
              setDueTouched(true);
            }}
          />
        </div>
      </div>
      <div className="flex justify-end gap-1">
        <button type="button" onClick={onDone} className={small}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={!ready || saving}
          className={smallPrimary}
        >
          Save vaccine
        </button>
      </div>
    </div>
  );
}
