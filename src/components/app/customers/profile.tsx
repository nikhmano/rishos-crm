"use client";

import { DeleteHold } from "../delete-hold";
import { petCode } from "@/convex/lib/petId";
import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import Link from "next/link";
import {
  CalendarDays,
  Cat,
  Dog,
  HeartHandshake,
  MessageCircle,
  PawPrint,
  Phone,
  Plus,
  Syringe,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { BreedPicker } from "@/components/breed-picker";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { stayLabel, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import {
  Choice,
  Label,
  PetMark,
  Shimmer,
  StatusPill,
  field,
  formatPhone,
} from "../kit";
import { useMe } from "../me";
import { outline, quiet } from "../enquiries/shared";
import {
  DayField,
  Fact,
  Section,
  ageText,
  area,
  dateText,
  small,
  smallPrimary,
  speciesWord,
  vaccineSummary,
} from "./shared";
import { AppLink } from "./app-link";
import { History } from "./history";
import { TagEditor } from "./tags";
import { Vaccines } from "./vaccines";

type Pet = Doc<"pets">;

/** The pet's saved fields, in the shape pets.update takes. */
function petArgs(p: Pet) {
  return {
    petId: p._id,
    name: p.name,
    species: p.species,
    breed: p.breed,
    sex: p.sex,
    birthDate: p.birthDate,
    weightKg: p.weightKg,
    neutered: p.neutered,
    vaccinated: p.vaccinated,
    vaccinationNotes: p.vaccinationNotes,
    feeding: p.feeding,
    diet: p.diet,
    medication: p.medication,
    medicalNotes: p.medicalNotes,
    allergies: p.allergies,
    dewormedOn: p.dewormedOn,
    tickTreatedOn: p.tickTreatedOn,
    behaviourNotes: p.behaviourNotes,
    vetName: p.vetName,
    vetPhone: p.vetPhone,
  };
}

/** Edit and Save for one section. Holds a draft only while editing. */
function useEditor<T>(make: () => T, save: (d: T) => Promise<void>) {
  const [draft, setDraft] = useState<T | null>(null);
  const [saving, setSaving] = useState(false);
  return {
    draft,
    set: (patch: Partial<T>) => setDraft((d) => (d ? { ...d, ...patch } : d)),
    action: draft ? (
      <>
        <button type="button" onClick={() => setDraft(null)} className={small}>
          Cancel
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await save(draft);
              setDraft(null);
            } catch (err) {
              toast.error(errorText(err));
            }
            setSaving(false);
          }}
          className={smallPrimary}
        >
          Save
        </button>
      </>
    ) : (
      <button type="button" onClick={() => setDraft(make())} className={small}>
        Edit
      </button>
    ),
  };
}

/** One pet's profile: owner, details, health, care and stays. */
export function PetProfile({
  petId,
  onSwitch,
  onAddPet,
  onClose,
}: {
  petId: Id<"pets">;
  onSwitch: (id: Id<"pets">) => void;
  onAddPet: (owner: { id: Id<"customers">; name: string }) => void;
  onClose: () => void;
}) {
  const data = useQuery(api.pets.profile, { petId });

  if (data === undefined) {
    return (
      <div className="grid gap-4 px-6 pt-7">
        <SheetTitle className="sr-only">Loading</SheetTitle>
        <div className="flex items-center gap-4">
          <Shimmer className="size-14 rounded-full" />
          <div className="grid flex-1 gap-2">
            <Shimmer className="h-6 w-40 rounded-md" />
            <Shimmer className="h-4 w-56 rounded-md" />
          </div>
        </div>
        <Shimmer className="mt-6 h-40" />
      </div>
    );
  }
  if (data === null) {
    return (
      <div className="p-6">
        <SheetTitle className="text-[16px] text-ink">
          This pet was removed.
        </SheetTitle>
      </div>
    );
  }

  const { pet, owner } = data;
  const line = [
    pet.breed,
    speciesWord(pet.species),
    pet.birthDate && ageText(pet.birthDate),
    pet.sex && (pet.sex === "male" ? "Male" : "Female"),
  ]
    .filter(Boolean)
    .join(", ");
  const base = today();
  const kept = data.stays.filter((s) => s.status !== "cancelled");
  const here = kept.find((s) => s.status === "checked_in");
  const coming = kept
    .filter((s) => s.status === "booked" && s.checkIn >= base)
    .at(-1);
  const last = kept.find(
    (s) => s.status === "checked_out" || s.status === "checked_in",
  );
  // Days spent with us, counting each night (or a single day visit).
  const days = kept
    .filter((s) => s.status !== "booked")
    .reduce(
      (n, s) =>
        n +
        Math.max(
          1,
          Math.round((+new Date(s.checkOut) - +new Date(s.checkIn)) / 864e5),
        ),
      0,
    );
  const shots = vaccineSummary(
    data.vaccinations.map((v) => ({ vaccine: v.vaccine, dueOn: v.dueOn })),
    base,
  );
  const cat = pet.species === "cat";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* A warm glow behind the pet, its tags as pills, and the numbers
          that matter at a glance. */}
      <div className="relative overflow-hidden px-6 pt-8 pb-6">
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute -top-24 -left-16 size-72 rounded-full blur-3xl",
            cat ? "bg-[#6cc4d8]/20" : "bg-sunflower/20",
          )}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -top-20 right-0 size-56 rounded-full bg-terracotta/10 blur-3xl"
        />
        <div className="relative flex items-center gap-5">
          <span
            className={cn(
              "shrink-0 rounded-full p-[3px]",
              cat
                ? "bg-gradient-to-br from-[#6cc4d8] to-[#6cc4d8]/30"
                : "bg-gradient-to-br from-sunflower to-terracotta",
            )}
          >
            <span className="block rounded-full bg-app p-[3px]">
              <PetMark
                name={pet.name}
                species={pet.species}
                breed={pet.breed}
                size={84}
              />
            </span>
          </span>
          <div className="min-w-0">
            <span className="inline-flex h-6 items-center rounded-full bg-sunflower/14 px-2.5 text-[12px] font-semibold tracking-[0.04em] text-sunflower tabular-nums">
              {pet.num ? petCode(pet.num) : "No Pet ID"}
            </span>
            <SheetTitle className="mt-1.5 truncate font-heading text-[27px] leading-tight font-semibold tracking-[-0.02em] text-ink">
              {pet.name}
            </SheetTitle>
            <SheetDescription className="sr-only">{line}</SheetDescription>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span
                className={cn(
                  "inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium",
                  cat
                    ? "bg-[#6cc4d8]/14 text-[#6cc4d8]"
                    : "bg-sunflower/12 text-sunflower",
                )}
              >
                {cat ? (
                  <Cat className="size-3.5" strokeWidth={1.75} />
                ) : (
                  <Dog className="size-3.5" strokeWidth={1.75} />
                )}
                {speciesWord(pet.species)}
              </span>
              {[
                pet.breed,
                pet.birthDate && ageText(pet.birthDate),
                pet.sex && (pet.sex === "male" ? "Male" : "Female"),
              ]
                .filter(Boolean)
                .map((t) => (
                  <span
                    key={String(t)}
                    className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2.5 text-[12px] text-ink"
                  >
                    {t}
                  </span>
                ))}
              {here && (
                <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-lawn/14 px-2.5 text-[12px] font-medium text-lawn">
                  <span className="size-1.5 rounded-full bg-lawn" />
                  With us now
                </span>
              )}
              {!here && coming && (
                <span className="inline-flex h-6 items-center rounded-full bg-sunflower/12 px-2.5 text-[12px] font-medium text-sunflower">
                  Coming {dateText(coming.checkIn)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Four numbers, no boxes, thin dividers between. */}
        <dl className="relative mt-6 grid grid-cols-4 divide-x divide-line rounded-2xl border border-line bg-surface/60 py-3.5">
          {[
            { label: "Stays", value: String(kept.length) },
            { label: "Days with us", value: String(days) },
            {
              label: "Last visit",
              value: last ? dateText(last.checkIn) : "None yet",
            },
            {
              label: "Vaccines",
              value:
                shots.tone === "valid"
                  ? "Up to date"
                  : shots.tone === "none"
                    ? "None saved"
                    : shots.tone === "soon"
                      ? "Due soon"
                      : "Overdue",
              tone:
                shots.tone === "valid"
                  ? "text-lawn"
                  : shots.tone === "soon"
                    ? "text-sunflower"
                    : shots.tone === "overdue"
                      ? "text-terracotta"
                      : "text-ink-soft",
            },
          ].map((x) => (
            <div key={x.label} className="min-w-0 px-3 text-center">
              <dt className="text-[11.5px] text-ink-soft">{x.label}</dt>
              <dd
                className={cn(
                  "mt-1 truncate text-[15px] font-semibold tabular-nums",
                  x.tone ?? "text-ink",
                )}
              >
                {x.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <Owner
          key={`owner${owner._id}`}
          owner={owner}
          petName={pet.name}
          others={data.others}
          // Chats live in Updates, for families with a pet staying now.
          chat={data.stays.some((s) => s.status === "checked_in")}
          onSwitch={onSwitch}
          onAddPet={() => onAddPet({ id: owner._id, name: owner.name })}
        />
        <Details key={`d${pet._id}`} pet={pet} />
        <Health key={`h${pet._id}`} pet={pet} shots={data.vaccinations} />
        <Care key={`c${pet._id}`} pet={pet} />
        <Stays stays={data.stays} />
        <History key={`hist${pet._id}`} petId={pet._id} />
        <Archive pet={pet} onDone={onClose} />
        <div className="border-t border-line px-6 py-6">
          <DeleteHold
            customerId={owner._id}
            label={owner.name}
            onDeleted={onClose}
          />
          <p className="mt-2 text-[12.5px] text-ink-soft/70">
            Deletes {owner.name}, every pet, stay, payment and invoice of
            theirs.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Owner({
  owner,
  petName,
  others,
  chat,
  onSwitch,
  onAddPet,
}: {
  owner: Doc<"customers">;
  chat: boolean;
  petName: string;
  others: {
    _id: Id<"pets">;
    name: string;
    species: Pet["species"];
    breed?: string;
  }[];
  onSwitch: (id: Id<"pets">) => void;
  onAddPet: () => void;
}) {
  const update = useMutation(api.customers.update);
  const ed = useEditor(
    () => ({
      name: owner.name,
      phone: owner.phone,
      altPhone: owner.altPhone ?? "",
      email: owner.email ?? "",
      address: owner.address ?? "",
      notes: owner.notes ?? "",
    }),
    async (d) => {
      await update({ customerId: owner._id, ...d });
      toast("Saved");
    },
  );
  const d = ed.draft;

  return (
    <Section title="Parent" icon={UserRound} action={ed.action}>
      {d ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Name"
            value={d.name}
            onChange={(name) => ed.set({ name })}
          />
          <Input
            label="Phone"
            value={d.phone}
            onChange={(phone) => ed.set({ phone })}
            tel
          />
          <Input
            label="Other phone"
            value={d.altPhone}
            onChange={(altPhone) => ed.set({ altPhone })}
            tel
          />
          <Input
            label="Email"
            value={d.email}
            onChange={(email) => ed.set({ email })}
          />
          <div className="sm:col-span-2">
            <Input
              label="Address"
              value={d.address}
              onChange={(address) => ed.set({ address })}
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="owner-notes">Notes</Label>
            <textarea
              id="owner-notes"
              className={area}
              value={d.notes}
              onChange={(e) => ed.set({ notes: e.target.value })}
            />
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[16px] font-semibold text-ink">{owner.name}</p>
              <p className="mt-0.5 text-[14px] text-ink-soft tabular-nums">
                {formatPhone(owner.phone)}
                {owner.altPhone && `, ${formatPhone(owner.altPhone)}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {chat && (
                <Link href={`/updates?chat=${owner._id}`} className={outline}>
                  <MessageCircle className="size-3.5" />
                  Chat
                </Link>
              )}
              <a href={`tel:+91${owner.phone}`} className={outline}>
                <Phone className="size-3.5" />
                Call
              </a>
              <a
                href={`https://wa.me/91${owner.phone}`}
                target="_blank"
                rel="noreferrer"
                className={outline}
              >
                WhatsApp
              </a>
            </div>
          </div>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <Fact label="Email">{owner.email}</Fact>
            <Fact label="Address">{owner.address}</Fact>
            {owner.notes && (
              <Fact label="Notes" wide>
                {owner.notes}
              </Fact>
            )}
          </div>
        </>
      )}

      <div className="mt-6">
        <TagEditor customerId={owner._id} tags={owner.tags ?? []} />
      </div>

      <div className="mt-6">
        <AppLink
          customerId={owner._id}
          name={owner.name}
          phone={owner.phone}
          pets={[petName, ...others.map((p) => p.name)]}
        />
      </div>

      <div className="mt-6">
        <p className="mb-2.5 text-[12.5px] text-ink-soft">
          {others.length > 0 ? "Other pets" : "Pets"}
        </p>
        <div className="flex flex-wrap gap-2">
          {others.map((p) => (
            <button
              key={p._id}
              type="button"
              onClick={() => onSwitch(p._id)}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-line pr-3.5 pl-1.5 text-[13.5px] font-medium text-ink transition-colors hover:bg-surface-2"
            >
              <PetMark
                name={p.name}
                species={p.species}
                breed={p.breed}
                size={24}
              />
              {p.name}
            </button>
          ))}
          <button
            type="button"
            onClick={onAddPet}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-line px-3.5 text-[13.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Plus className="size-3.5" strokeWidth={2.4} />
            Add pet
          </button>
        </div>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function Details({ pet }: { pet: Pet }) {
  const update = useMutation(api.pets.update);
  const ed = useEditor(
    () => ({
      name: pet.name,
      breed: pet.breed ?? "",
      sex: pet.sex,
      birthDate: pet.birthDate,
      weight: pet.weightKg !== undefined ? String(pet.weightKg) : "",
      neutered: pet.neutered,
      vetName: pet.vetName ?? "",
      vetPhone: pet.vetPhone ?? "",
    }),
    async (d) => {
      const w = d.weight.trim() ? Number(d.weight) : undefined;
      if (w !== undefined && !Number.isFinite(w)) {
        throw new ConvexError("Weight should be a number.");
      }
      await update({
        ...petArgs(pet),
        name: d.name,
        breed: d.breed && d.breed !== "Not sure" ? d.breed : undefined,
        sex: d.sex,
        birthDate: d.birthDate,
        weightKg: w,
        neutered: d.neutered,
        vetName: d.vetName,
        vetPhone: d.vetPhone,
      });
      toast("Saved");
    },
  );
  const d = ed.draft;

  return (
    <Section title="Details" icon={PawPrint} action={ed.action}>
      {d ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Name"
            value={d.name}
            onChange={(name) => ed.set({ name })}
          />
          <div>
            <Label htmlFor="pet-breed">Breed</Label>
            <BreedPicker
              id="pet-breed"
              species={pet.species}
              value={d.breed}
              onChange={(breed) => ed.set({ breed })}
            />
          </div>
          <div>
            <Label>Sex</Label>
            <Choice
              label="Sex"
              value={d.sex}
              options={[
                { value: "male", label: "Male" },
                { value: "female", label: "Female" },
              ]}
              onChange={(sex) => ed.set({ sex })}
            />
          </div>
          <div>
            <Label>Neutered</Label>
            <Choice
              label="Neutered"
              value={
                d.neutered === undefined ? undefined : d.neutered ? "yes" : "no"
              }
              options={[
                { value: "yes", label: "Yes" },
                { value: "no", label: "No" },
              ]}
              onChange={(v) => ed.set({ neutered: v === "yes" })}
            />
          </div>
          <div>
            <Label htmlFor="pet-bday">Birthday</Label>
            <DayField
              id="pet-bday"
              value={d.birthDate}
              onChange={(birthDate) => ed.set({ birthDate })}
              notAfter={today()}
              years
            />
          </div>
          <Input
            label="Weight in kg"
            value={d.weight}
            onChange={(weight) =>
              ed.set({ weight: weight.replace(/[^\d.]/g, "") })
            }
            decimal
          />
          <Input
            label="Vet"
            value={d.vetName}
            onChange={(vetName) => ed.set({ vetName })}
          />
          <Input
            label="Vet's phone"
            value={d.vetPhone}
            onChange={(vetPhone) => ed.set({ vetPhone })}
            tel
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <Fact label="Breed">{pet.breed}</Fact>
          <Fact label="Sex">
            {pet.sex && (pet.sex === "male" ? "Male" : "Female")}
          </Fact>
          <Fact label="Birthday">
            {pet.birthDate &&
              `${dateText(pet.birthDate)}, ${ageText(pet.birthDate)}`}
          </Fact>
          <Fact label="Weight">
            {pet.weightKg !== undefined && `${pet.weightKg} kg`}
          </Fact>
          <Fact label="Neutered">
            {pet.neutered === undefined
              ? undefined
              : pet.neutered
                ? "Yes"
                : "No"}
          </Fact>
          <Fact label="Vet">
            {(pet.vetName || pet.vetPhone) &&
              [pet.vetName, pet.vetPhone && formatPhone(pet.vetPhone)]
                .filter(Boolean)
                .join(", ")}
          </Fact>
        </div>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function Health({ pet, shots }: { pet: Pet; shots: Doc<"vaccinations">[] }) {
  const update = useMutation(api.pets.update);
  const ed = useEditor(
    () => ({
      dewormedOn: pet.dewormedOn,
      tickTreatedOn: pet.tickTreatedOn,
      allergies: pet.allergies ?? "",
      medicalNotes: pet.medicalNotes ?? "",
    }),
    async (d) => {
      await update({ ...petArgs(pet), ...d });
      toast("Saved");
    },
  );
  const d = ed.draft;

  return (
    <Section
      title="Health"
      icon={Syringe}
      tone="bg-lawn/12 text-lawn"
      action={ed.action}
    >
      <Vaccines petId={pet._id} species={pet.species} shots={shots} />
      <div className="mt-7 border-t border-line pt-6">
        {d ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="pet-deworm">Last dewormed</Label>
              <DayField
                id="pet-deworm"
                value={d.dewormedOn}
                onChange={(dewormedOn) => ed.set({ dewormedOn })}
                notAfter={today()}
              />
            </div>
            <div>
              <Label htmlFor="pet-tick">Last tick treatment</Label>
              <DayField
                id="pet-tick"
                value={d.tickTreatedOn}
                onChange={(tickTreatedOn) => ed.set({ tickTreatedOn })}
                notAfter={today()}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="pet-allergies">Allergies</Label>
              <textarea
                id="pet-allergies"
                className={area}
                value={d.allergies}
                onChange={(e) => ed.set({ allergies: e.target.value })}
                placeholder="Chicken, grass, a medicine"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="pet-medical">Medical notes</Label>
              <textarea
                id="pet-medical"
                className={area}
                value={d.medicalNotes}
                onChange={(e) => ed.set({ medicalNotes: e.target.value })}
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            <Fact label="Last dewormed">
              {pet.dewormedOn && dateText(pet.dewormedOn)}
            </Fact>
            <Fact label="Last tick treatment">
              {pet.tickTreatedOn && dateText(pet.tickTreatedOn)}
            </Fact>
            <Fact label="Allergies" wide>
              {pet.allergies}
            </Fact>
            <Fact label="Medical notes" wide>
              {pet.medicalNotes}
            </Fact>
          </div>
        )}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function Care({ pet }: { pet: Pet }) {
  const update = useMutation(api.pets.update);
  const ed = useEditor(
    () => ({
      feeding: pet.feeding ?? "",
      medication: pet.medication ?? "",
      behaviourNotes: pet.behaviourNotes ?? "",
      diet: pet.diet,
    }),
    async (d) => {
      await update({ ...petArgs(pet), ...d });
      toast("Saved");
    },
  );
  const d = ed.draft;
  const fields = [
    { key: "feeding", label: "Feeding", hint: "What, how much and when" },
    { key: "medication", label: "Medication", hint: "Given during a stay" },
    {
      key: "behaviourNotes",
      label: "Behaviour",
      hint: "With people, dogs, cats",
    },
  ] as const;

  return (
    <Section
      title="Care"
      icon={HeartHandshake}
      tone="bg-terracotta/12 text-terracotta"
      action={ed.action}
    >
      <div className="grid gap-5">
        {d ? (
          <div>
            <Label htmlFor="pet-diet">Food type</Label>
            <Choice
              label="Food type"
              value={d.diet}
              options={[
                { value: "veg", label: "Veg" },
                { value: "nonveg", label: "Non-veg" },
              ]}
              onChange={(diet) => ed.set({ diet })}
            />
          </div>
        ) : (
          <Fact label="Food type">
            {pet.diet === "veg"
              ? "Veg"
              : pet.diet === "nonveg"
                ? "Non-veg"
                : undefined}
          </Fact>
        )}
        {fields.map((f) =>
          d ? (
            <div key={f.key}>
              <Label htmlFor={`pet-${f.key}`} hint={f.hint}>
                {f.label}
              </Label>
              <textarea
                id={`pet-${f.key}`}
                className={area}
                value={d[f.key]}
                onChange={(e) => ed.set({ [f.key]: e.target.value })}
              />
            </div>
          ) : (
            <Fact key={f.key} label={f.label}>
              {pet[f.key]}
            </Fact>
          ),
        )}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */

type Stay = NonNullable<
  FunctionReturnType<typeof api.pets.profile>
>["stays"][number];

function Stays({ stays }: { stays: Stay[] }) {
  const me = useMe();
  const isAdmin = me.access === "admin";
  return (
    <Section
      title="Stays"
      icon={CalendarDays}
      tone="bg-[#6cc4d8]/14 text-[#6cc4d8]"
    >
      {stays.length === 0 ? (
        <p className="text-[14px] text-ink-soft/60">No stays yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {stays.map((s) => (
            <li key={s._id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14.5px] font-medium text-ink">
                  {s.service}
                  {s.pets > 1 && (
                    <span className="font-normal text-ink-soft">
                      {" "}
                      with {s.pets - 1} more
                    </span>
                  )}
                </p>
                <p className="mt-0.5 truncate text-[12.5px] text-ink-soft tabular-nums">
                  {stayLabel(s.checkIn, s.checkOut, s.unit)}
                </p>
              </div>
              {isAdmin && s.totalPaise !== undefined && (
                <span className="shrink-0 text-[13.5px] text-ink-soft tabular-nums">
                  {formatInr(s.totalPaise)}
                </span>
              )}
              <StatusPill status={s.status} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function Archive({ pet, onDone }: { pet: Pet; onDone: () => void }) {
  const archive = useMutation(api.pets.archive);
  const [sure, setSure] = useState(false);
  if (pet.archived) return null;
  return (
    <div className="border-t border-line px-6 py-6">
      <button
        type="button"
        onClick={async () => {
          if (!sure) return setSure(true);
          try {
            await archive({ petId: pet._id });
            toast(`${pet.name} archived`);
            onDone();
          } catch (err) {
            toast.error(errorText(err));
            setSure(false);
          }
        }}
        onBlur={() => setSure(false)}
        className={cn(
          quiet,
          "-ml-4",
          sure && "text-terracotta hover:text-terracotta",
        )}
      >
        {sure ? "Tap again to archive" : `Archive ${pet.name}`}
      </button>
      <p className="mt-1 text-[12.5px] text-ink-soft/70">
        For a pet that passed away or was rehomed. Old stays are kept.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Input({
  label,
  value,
  onChange,
  tel,
  decimal,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  tel?: boolean;
  decimal?: boolean;
}): ReactNode {
  const id = `f-${label.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <input
        id={id}
        className={cn(field, (tel || decimal) && "tabular-nums")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={tel ? "tel" : decimal ? "decimal" : undefined}
        autoComplete="off"
      />
    </div>
  );
}
