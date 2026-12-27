"use client";

import { useState } from "react";
import { Cat, Dog, Medal, Plus, Syringe, X } from "lucide-react";
import { motion } from "motion/react";
import {
  TICK_WAYS,
  coreVaccine,
  slots,
  type Problems,
  MAX_BOOKLET,
} from "@/convex/lib/bookingForm";
import { BreedPicker } from "@/components/breed-picker";
import { cn } from "@/lib/utils";
import { field } from "../app/kit";
import { timeLabel } from "../app/enquiries/shared";
import type { DraftPet, PetPart } from "./draft";
import {
  Field,
  PastDay,
  PhotoBox,
  Pick,
  Section,
  TextBox,
  PhotosBox,
  Tick,
  chip,
  type Shot,
} from "./parts";

const MEAL_TIMES = slots(8, 21);

/** "2024-05-27" for a pet of about two years and seven months. */
function bornAbout(now: string, years: number, months: number) {
  const [y, m] = now.split("-").map(Number);
  const at = y * 12 + (m - 1) - years * 12 - months;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}-01`;
}

export function PetTabs({
  pets,
  at,
  bad,
  onPick,
  onRemove,
}: {
  pets: DraftPet[];
  at: number;
  bad: Problems;
  onPick: (i: number) => void;
  onRemove: (i: number) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {pets.length > 1 &&
        pets.map((p, i) => {
          const name = p.name.trim() || `Pet ${i + 1}`;
          return (
            <span key={p.key} className={cn(chip(i === at), "flex p-0")}>
              <button
                type="button"
                aria-pressed={i === at}
                onClick={() => onPick(i)}
                className="h-full max-w-[11rem] cursor-pointer truncate rounded-l-full pr-1.5 pl-4.5"
              >
                {name}
                {Object.keys(bad).some((k) => k.startsWith(`pet.${i}.`)) && (
                  <span className="ml-2 text-[13px] font-normal text-[#c4502e]">
                    not done
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label={`Remove ${name}`}
                title={`Remove ${name}`}
                onClick={() => {
                  if (window.confirm(`Remove ${name} from this form?`))
                    onRemove(i);
                }}
                className="grid h-full w-9 cursor-pointer place-items-center rounded-r-full text-ink/60 hover:text-[#c4502e]"
              >
                <X className="size-4" strokeWidth={2.4} />
              </button>
            </span>
          );
        })}
    </div>
  );
}

export function PetFields({
  pet: p,
  i,
  now,
  bad,
  set,
  photo,
  vaccine,
  onPhoto,
  onVaccine,
  onRemove,
  onAdd,
  part,
}: {
  pet: DraftPet;
  i: number;
  now: string;
  bad: Problems;
  set: (patch: Partial<DraftPet>) => void;
  photo?: Shot;
  vaccine: Shot[];
  onPhoto: (s?: Shot) => void;
  onVaccine: (s: Shot[]) => void;
  onRemove?: () => void;
  /** Left out once the form holds as many pets as it takes. */
  onAdd?: () => void;
  /** Which of the three pages to show. */
  part: PetPart;
}) {
  const who = p.name.trim() || "your fren";
  const err = (k: string) => bad[`pet.${i}.${k}`];
  const id = (k: string) => `p${i}-${k}`;
  // Not everyone knows the birthday: an age does as well.
  const [byAge, setByAge] = useState(false);
  const [age, setAge] = useState({ y: "", m: "" });
  const about = (next: { y: string; m: string }) => {
    setAge(next);
    const y = Number(next.y) || 0;
    const m = Number(next.m) || 0;
    set({ birthDate: y || m ? bornAbout(now, Math.min(y, 30), m) : undefined });
  };

  return (
    <div className="grid gap-11">
      {part === "pets" && (
        <>
          <Section title="The floof basics">
            <Field label="Whoof or meow?" error={err("species")}>
              <div role="group" className="grid grid-cols-2 gap-3">
                {(
                  [
                    { value: "dog", label: "Whoof", Icon: Dog },
                    { value: "cat", label: "Meow", Icon: Cat },
                  ] as const
                ).map(({ value, label, Icon }) => {
                  const on = p.species === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        // A dog breed can't stay on a cat.
                        set({
                          species: value,
                          breed: p.species === value ? p.breed : "",
                          kennelCoughOn: p.kennelCoughOn,
                        })
                      }
                      className={cn(
                        "flex h-16 cursor-pointer items-center gap-3 rounded-[20px] border-2 px-5 text-[17px] font-semibold text-ink transition-colors active:translate-y-px",
                        on
                          ? "border-[#171717] bg-sunflower"
                          : "border-line bg-surface hover:border-[#171717]",
                      )}
                    >
                      <Icon className="size-6" strokeWidth={1.9} />
                      {label}
                    </button>
                  );
                })}
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextBox
                id={id("name")}
                label="Name"
                value={p.name}
                onChange={(name) => set({ name })}
                error={err("name")}
                autoComplete="off"
              />
              <Field id={id("breed")} label="Breed" error={err("breed")}>
                <BreedPicker
                  id={id("breed")}
                  species={p.species}
                  value={p.breed}
                  onChange={(breed) => set({ breed })}
                  invalid={Boolean(err("breed"))}
                />
              </Field>
            </div>
            <Pick
              label="Boy or girl?"
              value={p.sex}
              onChange={(sex) => set({ sex })}
              error={err("sex")}
              options={[
                { value: "male", label: "Gud boi" },
                { value: "female", label: "Gud gurl" },
              ]}
            />
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <div>
                {byAge ? (
                  <Field label="Age, roughly" error={err("birthDate")}>
                    <div className="grid grid-cols-2 gap-2">
                      {(["y", "m"] as const).map((k) => (
                        <select
                          key={k}
                          aria-label={k === "y" ? "Years" : "Months"}
                          className={cn(field, "cursor-pointer")}
                          value={age[k]}
                          onChange={(e) =>
                            about({ ...age, [k]: e.target.value })
                          }
                        >
                          <option value="">
                            {k === "y" ? "Years" : "Months"}
                          </option>
                          {Array.from(
                            { length: k === "y" ? 26 : 12 },
                            (_, n) => (
                              <option key={n} value={n}>
                                {n} {k === "y" ? "yr" : "mo"}
                              </option>
                            ),
                          )}
                        </select>
                      ))}
                    </div>
                  </Field>
                ) : (
                  <PastDay
                    id={id("birth")}
                    label="Date of birth"
                    value={p.birthDate}
                    now={now}
                    onChange={(birthDate) => set({ birthDate })}
                    error={err("birthDate")}
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setByAge(!byAge);
                    setAge({ y: "", m: "" });
                    set({ birthDate: undefined });
                  }}
                  className="mt-1 h-9 cursor-pointer text-[13px] text-ink-soft underline underline-offset-4 hover:text-ink"
                >
                  {byAge ? "I know the date" : "I only know the age"}
                </button>
              </div>
              <TextBox
                id={id("weight")}
                label="Weight in kg"
                type="number"
                inputMode="decimal"
                value={p.weightKg === undefined ? "" : String(p.weightKg)}
                onChange={(v) =>
                  set({ weightKg: v === "" ? undefined : Number(v) })
                }
                error={err("weightKg")}
              />
            </div>
            <PhotoBox
              label={`A photo of ${who}`}
              value={photo}
              onChange={onPhoto}
              error={err("photo")}
            />
            <Tick
              on={p.photoConsent}
              onChange={(photoConsent) => set({ photoConsent })}
            >
              Make {who} famous: you can use photos and videos in your marketing
            </Tick>
          </Section>

          {onAdd && (
            <button
              type="button"
              onClick={onAdd}
              className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-dashed border-[#171717] text-[16px] font-semibold text-ink hover:bg-sunflower/30"
            >
              <Plus className="size-4.5" strokeWidth={2.4} /> Add sibling or
              fren?
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="-mt-4 h-11 w-fit cursor-pointer text-[14px] font-medium text-[#c4502e] underline-offset-4 hover:underline"
            >
              Take {who} off this form
            </button>
          )}
        </>
      )}
      {part === "shots" && (
        <>
          <Bravery
            who={who}
            pokes={[
              ["Rabies", p.rabiesOn],
              [coreVaccine(p.species ?? "dog"), p.coreOn],
              ...(p.species !== "cat"
                ? ([
                    ["Corona", p.coronaOn],
                    ["Kennel cough", p.kennelCoughOn],
                  ] as const)
                : []),
              ["Deworming", p.dewormedOn],
            ]}
          />
          <Section title="Pokes, the brave bit">
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <PastDay
                id={id("rabies")}
                label="Last rabies shot"
                value={p.rabiesOn}
                hint={p.rabiesOn ? "Brave floof" : undefined}
                now={now}
                onChange={(rabiesOn) => set({ rabiesOn })}
                error={err("rabiesOn")}
              />
              <PastDay
                id={id("core")}
                label={`Last ${coreVaccine(p.species ?? "dog")} shot`}
                value={p.coreOn}
                hint={p.coreOn ? "Brave floof" : undefined}
                now={now}
                onChange={(coreOn) => set({ coreOn })}
                error={err("coreOn")}
              />
              {p.species !== "cat" && (
                <>
                  <PastDay
                    id={id("corona")}
                    label="Last corona shot"
                    value={p.coronaOn}
                    hint={p.coronaOn ? "Brave floof" : undefined}
                    now={now}
                    onChange={(coronaOn) => set({ coronaOn })}
                    error={err("coronaOn")}
                  />
                  <PastDay
                    id={id("cough")}
                    label="Last kennel cough shot"
                    value={p.kennelCoughOn}
                    hint={p.kennelCoughOn ? "Brave floof" : undefined}
                    now={now}
                    onChange={(kennelCoughOn) => set({ kennelCoughOn })}
                    error={err("kennelCoughOn")}
                  />
                </>
              )}
              <PastDay
                id={id("worm")}
                label="Last deworming"
                value={p.dewormedOn}
                hint={p.dewormedOn ? "Brave floof" : undefined}
                now={now}
                onChange={(dewormedOn) => set({ dewormedOn })}
                error={err("dewormedOn")}
              />
            </div>
            <Pick
              label="Tick and flea armour"
              value={p.tick}
              onChange={(tick) => set({ tick })}
              error={err("tick")}
              options={TICK_WAYS.map((t) => ({
                value: t,
                label: t,
                rainbow: t === "None",
              }))}
            />
            <PhotosBox
              label="Photos of the vaccine booklet"
              max={MAX_BOOKLET}
              note={`The pages with the latest shots. Up to ${MAX_BOOKLET}.`}
              value={vaccine}
              onChange={onVaccine}
              error={err("vaccine")}
            />
            <Field
              id={id("allergies")}
              label="Anything that makes them itchy or sick?"
              error={err("allergies")}
            >
              <div className="mb-2.5 flex flex-wrap gap-2">
                {["None", "Chicken", "Dairy", "Wheat", "Eggs"].map((a) => {
                  const now = (p.allergies ?? "")
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean);
                  const on = now.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set({
                          allergies: on
                            ? now.filter((x) => x !== a).join(", ")
                            : a === "None"
                              ? "None"
                              : [...now.filter((x) => x !== "None"), a].join(
                                  ", ",
                                ),
                        })
                      }
                      className={chip(on, a === "None")}
                    >
                      {a === "None" ? "Nope, strong tummy" : a}
                    </button>
                  );
                })}
              </div>
              <input
                id={id("allergies")}
                className={field}
                value={p.allergies ?? ""}
                onChange={(e) => set({ allergies: e.target.value })}
                placeholder="Or type it here"
                maxLength={400}
                autoComplete="off"
                aria-invalid={err("allergies") ? true : undefined}
              />
            </Field>
            <Rows
              label="Medicines, only if they take any"
              add="Add a medicine"
              rows={p.meds}
              max={10}
              onAdd={() =>
                set({ meds: [...p.meds, { name: "", dose: "", time: "" }] })
              }
              onRemove={(n) => set({ meds: p.meds.filter((_, x) => x !== n) })}
              error={err("meds")}
            >
              {(m, n) => {
                const edit = (patch: Partial<typeof m>) =>
                  set({
                    meds: p.meds.map((x, k) =>
                      k === n ? { ...x, ...patch } : x,
                    ),
                  });
                return (
                  <>
                    <TextBox
                      id={id(`med${n}`)}
                      label="Medicine"
                      className="sm:col-span-2"
                      value={m.name}
                      onChange={(name) => edit({ name })}
                      autoComplete="off"
                      max={60}
                    />
                    <TextBox
                      id={id(`dose${n}`)}
                      label="How much"
                      placeholder="16 mg"
                      value={m.dose}
                      onChange={(dose) => edit({ dose })}
                      autoComplete="off"
                      max={40}
                    />
                    <TextBox
                      id={id(`when${n}`)}
                      label="When"
                      placeholder="After dinner"
                      value={m.time}
                      onChange={(time) => edit({ time })}
                      autoComplete="off"
                      max={40}
                    />
                  </>
                );
              }}
            </Rows>
          </Section>
        </>
      )}
      {part === "food" && (
        <>
          <Section title="Nom noms, the best bit">
            <Pick
              label={`What does ${who} eat?`}
              value={p.diet}
              onChange={(diet) => set({ diet })}
              error={err("diet")}
              options={[
                { value: "veg", label: "Veg" },
                { value: "egg", label: "Veg and eggs" },
                { value: "nonveg", label: "Non-veg" },
              ]}
            />
            <Rows
              label="Meals"
              add="Add a meal"
              rows={p.meals}
              max={6}
              onAdd={() =>
                set({ meals: [...p.meals, { food: "", time: "", qty: "" }] })
              }
              onRemove={(n) =>
                set({ meals: p.meals.filter((_, x) => x !== n) })
              }
              error={err("meals")}
            >
              {(m, n) => {
                const edit = (patch: Partial<typeof m>) =>
                  set({
                    meals: p.meals.map((x, k) =>
                      k === n ? { ...x, ...patch } : x,
                    ),
                  });
                return (
                  <>
                    <TextBox
                      id={id(`food${n}`)}
                      label="Food"
                      className="sm:col-span-2"
                      placeholder="Chicken and rice"
                      value={m.food}
                      onChange={(food) => edit({ food })}
                      autoComplete="off"
                      max={80}
                    />
                    <TextBox
                      id={id(`qty${n}`)}
                      label="How much"
                      placeholder="1 bowl"
                      value={m.qty}
                      onChange={(qty) => edit({ qty })}
                      autoComplete="off"
                      max={40}
                    />
                    <Field id={id(`mt${n}`)} label="Time">
                      <select
                        id={id(`mt${n}`)}
                        className={cn(field, "cursor-pointer")}
                        value={m.time}
                        onChange={(e) => edit({ time: e.target.value })}
                      >
                        <option value="">Any time</option>
                        {MEAL_TIMES.map((t) => (
                          <option key={t}>{timeLabel(t)}</option>
                        ))}
                      </select>
                    </Field>
                  </>
                );
              }}
            </Rows>
          </Section>
        </>
      )}
    </div>
  );
}

/** Medicines or meals: add as many as needed, each with its own boxes. */
function Rows<T>({
  label,
  add,
  rows,
  max,
  error,
  onAdd,
  onRemove,
  children,
}: {
  label: string;
  add: string;
  rows: T[];
  max: number;
  error?: string;
  onAdd: () => void;
  onRemove: (n: number) => void;
  children: (row: T, n: number) => React.ReactNode;
}) {
  return (
    <Field label={label} error={error}>
      <div className="grid gap-5">
        {rows.map((r, n) => (
          <div key={n} className="grid items-start gap-3 sm:grid-cols-2">
            {children(r, n)}
            <button
              type="button"
              onClick={() => onRemove(n)}
              className="inline-flex h-9 w-fit cursor-pointer items-center gap-1 text-[13px] text-ink-soft hover:text-ink"
            >
              <X className="size-3.5" /> Remove
            </button>
          </div>
        ))}
        {rows.length < max && (
          <button
            type="button"
            onClick={onAdd}
            className={cn(
              chip(false),
              "inline-flex w-fit items-center gap-1.5",
            )}
          >
            <Plus className="size-4" /> {add}
          </button>
        )}
      </div>
    </Field>
  );
}

/** A medal for every shot on record. Fills up as the dates go in. */
function Bravery({
  who,
  pokes,
}: {
  who: string;
  pokes: (readonly [string, string | undefined])[];
}) {
  const done = pokes.filter(([, d]) => d).length;
  const all = done === pokes.length;
  return (
    <div className="-mt-2 rounded-[20px] border-2 border-[#171717] bg-sunflower/25 px-4 py-4 sm:px-5">
      <div className="flex items-end justify-between gap-3">
        <p className="font-heading text-[18px] font-semibold tracking-[-0.01em]">
          Bravery medals
        </p>
        <p className="font-hand text-[21px] leading-none font-semibold text-[#171717]">
          {all
            ? "Bravest floof in India!"
            : done === 0
              ? "No tears yet"
              : `${done} of ${pokes.length}, keep going`}
        </p>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-3">
        {pokes.map(([name, on], i) => (
          <li key={name} className="flex w-[58px] flex-col items-center gap-1">
            <motion.span
              initial={false}
              animate={{
                scale: on ? [1, 1.25, 1] : 1,
                rotate: on ? (i % 2 ? 8 : -8) : 0,
              }}
              transition={{ duration: 0.35 }}
              className={cn(
                "grid size-11 place-items-center rounded-full border-2",
                on
                  ? "border-[#171717] bg-sunflower text-[#171717]"
                  : "border-dashed border-[#b9b29c] bg-[#fffdf6] text-[#b9b29c]",
              )}
            >
              {on ? (
                <Medal className="size-5.5" strokeWidth={2.2} />
              ) : (
                <Syringe className="size-5" strokeWidth={2} />
              )}
            </motion.span>
            <span className="text-center text-[11.5px] leading-tight text-ink/80">
              {name}
            </span>
          </li>
        ))}
      </ul>
      <p className="sr-only">
        {done} of {pokes.length} shots added for {who}
      </p>
    </div>
  );
}
