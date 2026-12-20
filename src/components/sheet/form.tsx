"use client";

// The admission / clinical examination sheet, laid out like the paper one.
// The pet parent's page and the team's page both use it; each side only gets
// to change its own part, and every change shows on the other side live.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { EXAM_KEYS } from "@/convex/lib/exam";
import { cn } from "@/lib/utils";
import { shortDay, today } from "@/lib/day";
import { ageText } from "@/components/app/customers/shared";
import { field, formatPhone } from "@/components/app/kit";

// What both sides get. The team's copy has a little more (the link key), which
// the form never needs.
type Raw = NonNullable<FunctionReturnType<typeof api.sheets.byToken>>;
export type SheetView = Omit<Raw, "sheet"> & {
  sheet: Omit<Raw["sheet"], "editedBy"> & { editedBy?: string };
};
type Sheet = SheetView["sheet"];
export type SheetPatch = Partial<
  Omit<
    Sheet,
    | "_id"
    | "_creationTime"
    | "bookingId"
    | "petId"
    | "recordNo"
    | "parentSentAt"
    | "signedBy"
    | "signedByName"
    | "signedAt"
    | "editedBy"
    | "editedAt"
  >
>;
type ExamKey = (typeof EXAM_KEYS)[number];
type Mark = "N" | "A" | "NE";

const EXAM_LABEL: Record<ExamKey, string> = {
  general: "General appearance",
  skin: "Skin and coat",
  musculoskeletal: "Muscles, bones and gait",
  circulatory: "Circulatory",
  genitourinary: "Genitourinary",
  lymphatic: "Lymphatic",
  respiratory: "Respiratory",
  digestive: "Digestive and mouth",
  eyes: "Eyes",
  ears: "Ears",
  nervous: "Nervous",
  hydration: "Hydration and gums",
};

const area = cn(
  field,
  "h-auto min-h-[88px] resize-none py-2.5 leading-relaxed",
);

/**
 * The whole sheet. `who` decides which parts can be typed in: the pet parent
 * gets the pet's details and the intake, the team gets everything.
 */
export function SheetForm({
  data,
  who,
  onSave,
}: {
  data: SheetView;
  who: "team" | "parent";
  onSave: (patch: SheetPatch) => Promise<unknown>;
}) {
  const s = data.sheet;
  const locked = Boolean(s.signedAt);
  const team = who === "team" && !locked;
  const parent = (who === "parent" && data.parentCanEdit) || team;
  const save = (patch: SheetPatch) => void onSave(patch);

  const examFilled = EXAM_KEYS.some((k) => s.exam?.[k]);
  const vitalsFilled = [
    s.temperature,
    s.heartRate,
    s.respiration,
    s.crt,
    s.mmColour,
    s.bcs,
    s.overallStatus,
    s.action,
  ].some((x) => x?.trim());
  const showClinical = who === "team" || examFilled || vitalsFilled;

  return (
    <div className="grid gap-12">
      <Section title="Pet and stay">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
          <Fact label="Record no.">{s.recordNo}</Fact>
          <Fact label="Date">{shortDay(today(new Date(s._creationTime)))}</Fact>
          <Slot label="Time">
            {team ? (
              <Live
                value={s.time}
                type="time"
                label="Time"
                onSave={(time) => save({ time })}
              />
            ) : (
              <Plain>{s.time}</Plain>
            )}
          </Slot>

          <Fact label="Pet name">{data.pet.name}</Fact>
          <Fact label="Species">
            {data.pet.species === "dog"
              ? "Dog"
              : data.pet.species === "cat"
                ? "Cat"
                : "Other"}
          </Fact>
          <Fact label="Breed">{data.pet.breed}</Fact>

          <Slot label="Age">
            {data.pet.birthDate ? (
              <Plain>{ageText(data.pet.birthDate)}</Plain>
            ) : parent ? (
              <Live
                value={s.age}
                label="Age"
                placeholder="2 years"
                onSave={(age) => save({ age })}
              />
            ) : (
              <Plain>{s.age}</Plain>
            )}
          </Slot>
          <Slot label="Sex">
            <Pills
              label="Sex"
              disabled={!parent}
              value={s.sex}
              options={[
                { value: "male", label: "Male" },
                { value: "female", label: "Female" },
              ]}
              onChange={(sex) => save({ sex })}
            />
          </Slot>
          <Slot label="Neutered">
            <Pills
              label="Neutered"
              disabled={!parent}
              value={
                s.neutered === undefined ? undefined : s.neutered ? "yes" : "no"
              }
              options={[
                { value: "yes", label: "Yes" },
                { value: "no", label: "No" },
              ]}
              onChange={(v) => save({ neutered: v === "yes" })}
            />
          </Slot>

          <Slot label="Colour">
            {parent ? (
              <Live
                value={s.colour}
                label="Colour"
                placeholder="Golden"
                onSave={(colour) => save({ colour })}
              />
            ) : (
              <Plain>{s.colour}</Plain>
            )}
          </Slot>
          <Fact label="Owner">{data.owner.name}</Fact>
          <Fact label="Phone">{formatPhone(data.owner.phone)}</Fact>

          <Fact label="Boarding dates">
            {data.stay.checkIn === data.stay.checkOut
              ? shortDay(data.stay.checkIn)
              : `${shortDay(data.stay.checkIn)} to ${shortDay(data.stay.checkOut)}`}
          </Fact>
          <Fact label={data.pet.species === "cat" ? "Room" : "Kennel"}>
            {data.kennel}
          </Fact>
          <Fact label="Service">{data.stay.service}</Fact>

          <Slot label="Address" wide>
            {parent ? (
              <Live
                value={s.address}
                label="Address"
                placeholder="House, street, area"
                onSave={(address) => save({ address })}
              />
            ) : (
              <Plain>{s.address}</Plain>
            )}
          </Slot>
        </div>
      </Section>

      <Section title="History and intake">
        <div className="grid gap-5 sm:grid-cols-2">
          <Text
            label="Reason for boarding, and for how long"
            value={s.reason}
            on={parent}
            placeholder="Family trip to Goa, 5 nights"
            onSave={(reason) => save({ reason })}
          />
          <Text
            label="Usual diet and feeding times"
            value={s.diet}
            on={parent}
            placeholder="Royal Canin, 1 cup at 8 am and 7 pm"
            onSave={(diet) => save({ diet })}
          />
          <Text
            label="Behaviour problems or medical concerns"
            value={s.concerns}
            on={parent}
            placeholder="Scared of loud noises. Takes meds for skin."
            onSave={(concerns) => save({ concerns })}
          />
          <Text
            label="Owner's special instructions"
            value={s.instructions}
            on={parent}
            placeholder="Give his toy at night. No chicken."
            onSave={(instructions) => save({ instructions })}
          />
        </div>
        <Products
          rows={s.products ?? []}
          on={parent}
          onSave={(products) => save({ products })}
        />
      </Section>

      {showClinical ? (
        <>
          <Section
            title="Clinical examination"
            hint="N normal, A abnormal, NE not examined"
          >
            {who === "team" && !locked && (
              <div className="mb-6">
                <Pills
                  label="Sheet type"
                  value={s.kind}
                  options={[
                    { value: "admission", label: "Admission" },
                    { value: "exam", label: "General clinical examination" },
                  ]}
                  onChange={(kind) => save({ kind })}
                />
              </div>
            )}
            <div className="grid gap-x-10 sm:grid-cols-2">
              {EXAM_KEYS.map((k) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-4 border-b border-line py-2.5"
                >
                  <span className="text-[14.5px] text-ink">
                    {EXAM_LABEL[k]}
                  </span>
                  <MarkPick
                    name={EXAM_LABEL[k]}
                    value={s.exam?.[k]}
                    disabled={!team}
                    onChange={(m) =>
                      save({ exam: { [k]: m } as SheetPatch["exam"] })
                    }
                  />
                </div>
              ))}
            </div>
          </Section>

          <Section title="Vital parameters">
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
              <Slot label="Temperature">
                <div className="flex gap-2">
                  <Live
                    value={s.temperature}
                    label="Temperature"
                    inputMode="decimal"
                    disabled={!team}
                    unit={s.tempUnit === "F" ? "°F" : "°C"}
                    onSave={(temperature) => save({ temperature })}
                  />
                  {team && (
                    <button
                      type="button"
                      onClick={() =>
                        save({ tempUnit: s.tempUnit === "F" ? "C" : "F" })
                      }
                      className="h-11 shrink-0 cursor-pointer rounded-xl border border-line px-3 text-[13px] font-medium text-ink-soft hover:text-ink"
                    >
                      {s.tempUnit === "F" ? "Use °C" : "Use °F"}
                    </button>
                  )}
                </div>
              </Slot>
              <Slot label="Heart rate">
                <Live
                  value={s.heartRate}
                  label="Heart rate"
                  inputMode="numeric"
                  unit="bpm"
                  disabled={!team}
                  onSave={(heartRate) => save({ heartRate })}
                />
              </Slot>
              <Slot label="Respiration">
                <Live
                  value={s.respiration}
                  label="Respiration"
                  inputMode="numeric"
                  unit="/min"
                  disabled={!team}
                  onSave={(respiration) => save({ respiration })}
                />
              </Slot>
              <Slot label="CRT">
                <Live
                  value={s.crt}
                  label="CRT"
                  inputMode="decimal"
                  unit="sec"
                  disabled={!team}
                  onSave={(crt) => save({ crt })}
                />
              </Slot>
              <Slot label="Gum colour">
                <Live
                  value={s.mmColour}
                  label="Gum colour"
                  placeholder="Pink"
                  disabled={!team}
                  onSave={(mmColour) => save({ mmColour })}
                />
              </Slot>
              <Slot label="Body condition">
                <Live
                  value={s.bcs}
                  label="Body condition score"
                  inputMode="numeric"
                  unit="/ 9"
                  disabled={!team}
                  onSave={(bcs) => save({ bcs })}
                />
              </Slot>
            </div>
          </Section>

          <Section title="Assessment and action">
            <div className="grid gap-5 sm:grid-cols-2">
              <Text
                label="Overall status"
                value={s.overallStatus}
                on={team}
                placeholder="Healthy, fit to board"
                onSave={(overallStatus) => save({ overallStatus })}
              />
              <Text
                label="Medication given (drug, dose, route, time)"
                value={s.action}
                on={team}
                placeholder="None"
                onSave={(action) => save({ action })}
              />
            </div>
          </Section>
        </>
      ) : (
        <p className="border-t border-line pt-6 text-[14.5px] text-ink-soft">
          Our team checks {data.pet.name} over on arrival and fills in the rest
          here.
        </p>
      )}
    </div>
  );
}

// ---------- Pieces ----------

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <h2 className="font-heading text-[17px] font-semibold tracking-[-0.01em] text-ink">
          {title}
        </h2>
        {hint && <span className="text-[12.5px] text-ink-soft">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function Slot({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2 sm:col-span-3")}>
      <p className="mb-1.5 text-[12.5px] text-ink-soft">{label}</p>
      {children}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Slot label={label}>
      <Plain>{children}</Plain>
    </Slot>
  );
}

function Plain({ children }: { children: ReactNode }) {
  const empty = children === undefined || children === null || children === "";
  return (
    <p
      className={cn(
        "text-[15px] leading-snug",
        empty ? "text-ink-soft/60" : "text-ink",
      )}
    >
      {empty ? "Not added" : children}
    </p>
  );
}

/**
 * A text box that saves as you type. While you're in it, what you type wins;
 * once you leave, it follows whatever the other side last saved.
 */
function useLive(value: string | undefined, onSave: (v: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = (v: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (v !== (value ?? "")) onSave(v);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return {
    value: draft ?? value ?? "",
    onFocus: () => setDraft(value ?? ""),
    onChange: (v: string) => {
      setDraft(v);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        onSave(v);
      }, 600);
    },
    onBlur: () => {
      if (draft !== null) flush(draft);
      setDraft(null);
    },
  };
}

function Live({
  value,
  label,
  onSave,
  placeholder,
  unit,
  type = "text",
  inputMode,
  disabled,
}: {
  value: string | undefined;
  label: string;
  onSave: (v: string) => void;
  placeholder?: string;
  unit?: string;
  type?: "text" | "time";
  inputMode?: "decimal" | "numeric";
  disabled?: boolean;
}) {
  const live = useLive(value, onSave);
  if (disabled) {
    return (
      <Plain>
        {value?.trim() ? (unit ? `${value} ${unit}` : value) : undefined}
      </Plain>
    );
  }
  return (
    <div className="relative min-w-0 flex-1">
      <input
        type={type}
        aria-label={label}
        value={live.value}
        placeholder={placeholder}
        inputMode={inputMode}
        maxLength={type === "time" ? undefined : 60}
        onFocus={live.onFocus}
        onChange={(e) => live.onChange(e.target.value)}
        onBlur={live.onBlur}
        className={cn(
          field,
          unit && "pr-14",
          type === "time" && "[color-scheme:dark]",
        )}
      />
      {unit && (
        <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[13px] text-ink-soft">
          {unit}
        </span>
      )}
    </div>
  );
}

function Text({
  label,
  value,
  on,
  placeholder,
  onSave,
}: {
  label: string;
  value: string | undefined;
  on: boolean;
  placeholder: string;
  onSave: (v: string) => void;
}) {
  const live = useLive(value, onSave);
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[12.5px] text-ink-soft">{label}</p>
      {on ? (
        <textarea
          aria-label={label}
          value={live.value}
          placeholder={placeholder}
          maxLength={1500}
          rows={3}
          onFocus={live.onFocus}
          onChange={(e) => live.onChange(e.target.value)}
          onBlur={live.onBlur}
          className={area}
        />
      ) : (
        <p
          className={cn(
            "text-[15px] leading-relaxed whitespace-pre-line",
            value?.trim() ? "text-ink" : "text-ink-soft/60",
          )}
        >
          {value?.trim() || "Not added"}
        </p>
      )}
    </div>
  );
}

function Pills<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  if (disabled) {
    return <Plain>{options.find((o) => o.value === value)?.label}</Plain>;
  }
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-11 cursor-pointer rounded-xl border px-4 text-[14px] font-medium transition-colors",
            value === o.value
              ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
              : "border-line bg-surface text-ink hover:bg-surface-2",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const MARK_TONE: Record<Mark, string> = {
  N: "border-lawn/60 bg-lawn/15 text-lawn",
  A: "border-terracotta/60 bg-terracotta/15 text-terracotta",
  NE: "border-ink-soft/50 bg-surface-2 text-ink",
};

function MarkPick({
  name,
  value,
  onChange,
  disabled,
}: {
  name: string;
  value: Mark | undefined;
  onChange: (m: Mark) => void;
  disabled: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex shrink-0 gap-1.5">
      {(["N", "A", "NE"] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          aria-label={`${name}: ${m === "N" ? "normal" : m === "A" ? "abnormal" : "not examined"}`}
          disabled={disabled}
          onClick={() => onChange(m)}
          className={cn(
            "h-8 w-10 rounded-lg border text-[12.5px] font-semibold transition-colors",
            value === m ? MARK_TONE[m] : "border-line text-ink-soft",
            disabled ? "cursor-default" : "cursor-pointer hover:text-ink",
            disabled && value !== m && "opacity-40",
          )}
        >
          {m}
        </button>
      ))}
    </div>
  );
}

/** Deworming, tick and flea and other products, with the date given. */
function Products({
  rows,
  on,
  onSave,
}: {
  rows: { date: string; product: string }[];
  on: boolean;
  onSave: (rows: { date: string; product: string }[]) => void;
}) {
  const [draft, setDraft] = useState<
    { date: string; product: string }[] | null
  >(null);
  const list = draft ?? rows;
  const commit = (next: { date: string; product: string }[]) => {
    setDraft(null);
    onSave(next.filter((r) => r.product.trim() || r.date));
  };

  return (
    <div className="mt-6">
      <p className="mb-2 text-[12.5px] text-ink-soft">
        Deworming, tick and flea or other products, and when
      </p>
      {list.length === 0 && !on && <Plain>{undefined}</Plain>}
      <div className="grid gap-2">
        {list.map((r, i) =>
          on ? (
            <div key={i} className="flex gap-2">
              <input
                type="date"
                aria-label="Date given"
                value={r.date}
                max={today()}
                onChange={(e) => {
                  const next = list.map((x, j) =>
                    j === i ? { ...x, date: e.target.value } : x,
                  );
                  setDraft(next);
                }}
                onBlur={() => draft && commit(draft)}
                className={cn(field, "w-44 shrink-0 [color-scheme:dark]")}
              />
              <input
                aria-label="Product"
                value={r.product}
                maxLength={80}
                placeholder="Drontal, NexGard..."
                onChange={(e) => {
                  const next = list.map((x, j) =>
                    j === i ? { ...x, product: e.target.value } : x,
                  );
                  setDraft(next);
                }}
                onBlur={() => draft && commit(draft)}
                className={field}
              />
              <button
                type="button"
                aria-label="Remove this product"
                onClick={() => commit(list.filter((_, j) => j !== i))}
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-ink-soft hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <p key={i} className="text-[15px] text-ink">
              {r.product || "Product"}
              <span className="text-ink-soft">
                {r.date ? `, ${shortDay(r.date)}` : ""}
              </span>
            </p>
          ),
        )}
      </div>
      {on && list.length < 8 && (
        <button
          type="button"
          onClick={() => setDraft([...list, { date: "", product: "" }])}
          className="mt-2 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[13.5px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
        >
          <Plus className="size-4" />
          Add a product
        </button>
      )}
    </div>
  );
}

/** "Neha is filling this in" while the other side was typing in the last few seconds. */
export function useRecently(at: number | undefined, withinMs = 15000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!at) return;
    const id = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(id);
  }, [at]);
  return at !== undefined && now - at < withinMs;
}
