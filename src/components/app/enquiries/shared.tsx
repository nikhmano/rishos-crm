"use client";

import { Ants, NEXT, keepFocus, scrollToNext } from "../next-ring";
import {
  createContext,
  use,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import type { DateRange } from "react-day-picker";
import { CalendarDays, Phone } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { dayMonth, diffDays, relativeDay, shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Choice, Label, field } from "../kit";
import { BreedPicker } from "@/components/breed-picker";

/** "today", "yesterday" or "on Sat, 12 Dec". */
function askedWhen(ms: number) {
  const rel = relativeDay(dayOf(ms));
  return ["Today", "Tomorrow", "Yesterday"].includes(rel)
    ? rel.toLowerCase()
    : `on ${rel}`;
}

/* ------------------------------------------------------------------ */
/* Shared words and helpers                                            */
/* ------------------------------------------------------------------ */

type Board = FunctionReturnType<typeof api.enquiries.board>;
export type Lead = Board["new"][number];
export type Stage = keyof Board;
export type Source = Lead["source"];

export const STAGES: { value: Stage; label: string }[] = [
  { value: "new", label: "New" },
  { value: "visited", label: "Visited" },
  { value: "follow_up", label: "Follow up" },
  { value: "lost", label: "Lost" },
];
// Old leads saved as Booked read as New.
export const stageLabel = (s: Stage) =>
  STAGES.find((x) => x.value === s)?.label ?? "New";

/** One colour per stage, used for dots, chips and calendar blocks. */
export const STAGE_COLOR: Record<Stage, string> = {
  new: "#f2c230",
  visited: "#4fae4a",
  follow_up: "#f59e5b",
  lost: "#6b6b73",
};

// Where leads hear about us. The picker offers these seven.
export const SOURCES: { value: Source; label: string }[] = [
  { value: "website", label: "Website" },
  { value: "booking_form", label: "Booking form" },
  { value: "google_search", label: "Google Search" },
  { value: "meta_ads", label: "Meta Ads" },
  { value: "instagram_bio", label: "Instagram Bio" },
  { value: "google_business", label: "Google My Business" },
  { value: "walk_in", label: "Walk In" },
  { value: "referral", label: "Referral" },
];
// What New enquiry offers: the leads typed in by hand. The rest come in
// by themselves (website, ads).
const DESK_SOURCES: { value: Source; label: string }[] = [
  { value: "walk_in", label: "Walk In" },
  { value: "google_business", label: "Google My Business" },
];
// Older choices: still shown on leads saved with them, never offered.
const OLD_SOURCES: { value: Source; label: string }[] = [
  { value: "call", label: "Call" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "instagram", label: "Instagram" },
  { value: "google", label: "Google" },
  { value: "other", label: "Other" },
];
export const sourceLabel = (s: Source) =>
  [...SOURCES, ...OLD_SOURCES].find((x) => x.value === s)?.label ?? s;

const LOST_REASONS = [
  "Price",
  "Dates full",
  "Went elsewhere",
  "No reply",
  "Other",
];

export const primary =
  "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl whitespace-nowrap bg-sunflower px-4 text-[14px] font-semibold text-black transition-colors hover:bg-[#f5cd4f] active:translate-y-px disabled:cursor-default disabled:opacity-40";
export const quiet =
  "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl whitespace-nowrap px-4 text-[14px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink";
export const outline =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-line px-3 text-[13.5px] font-medium text-ink transition-colors hover:bg-surface-2 disabled:cursor-default disabled:opacity-40";
export const unroll =
  "origin-top data-open:animate-[menu-unroll_280ms_cubic-bezier(0.16,1,0.3,1)]! data-closed:animate-[menu-roll-up_160ms_ease-in_forwards]!";

/** IST calendar day of a timestamp. */
export const dayOf = (ms: number) => today(new Date(ms));

/** "14:30" → "2:30 pm". */
export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0
    ? `${h12} ${suffix}`
    : `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function datesText(from?: string, to?: string): string | undefined {
  if (!from) return undefined;
  if (!to || to === from) return dayMonth(from);
  return `${dayMonth(from)} – ${dayMonth(to)}`;
}

export function petLine(
  e: Pick<Lead, "petName" | "species" | "breed">,
): string | undefined {
  const kind =
    e.breed ||
    (e.species === "dog" ? "Dog" : e.species === "cat" ? "Cat" : undefined);
  if (e.petName && kind) return `${e.petName}, ${kind}`;
  return e.petName || kind;
}

export function StageChip({ stage }: { stage: Stage }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-surface-2 px-2 text-[12.5px] font-medium text-ink">
      <span
        className="size-1.5 rounded-full"
        style={{ backgroundColor: STAGE_COLOR[stage] }}
      />
      {stageLabel(stage)}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* The side panel both screens open                                    */
/* ------------------------------------------------------------------ */

export type Prefill = { visitDate?: string; visitTime?: string };
type Panel =
  { kind: "new"; prefill?: Prefill } | { kind: "lead"; id: Id<"enquiries"> };

const PanelContext = createContext<{
  openNew: (prefill?: Prefill) => void;
  openLead: (id: Id<"enquiries">) => void;
} | null>(null);

export function useLeadPanel() {
  const ctx = use(PanelContext);
  if (!ctx) throw new Error("useLeadPanel() outside EnquiriesPanel");
  return ctx;
}

export function EnquiriesPanel({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Kept after closing, so the content doesn't vanish while the panel slides out.
  const [panel, setPanel] = useState<Panel | null>(null);
  const [opened, setOpened] = useState(0);
  const show = (p: Panel) => {
    setPanel(p);
    setOpened((n) => n + 1);
    setOpen(true);
  };
  const close = () => setOpen(false);

  return (
    <PanelContext
      value={{
        openNew: (prefill) => show({ kind: "new", prefill }),
        openLead: (id) => show({ kind: "lead", id }),
      }}
    >
      {children}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[480px]"
        >
          {panel?.kind === "new" ? (
            <LeadForm
              key={`new${opened}`}
              prefill={panel.prefill}
              onDone={close}
            />
          ) : panel?.kind === "lead" ? (
            <LeadDetails
              key={`${panel.id}${opened}`}
              id={panel.id}
              onDone={close}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </PanelContext>
  );
}

function LeadDetails({
  id,
  onDone,
}: {
  id: Id<"enquiries">;
  onDone: () => void;
}) {
  const e = useQuery(api.enquiries.get, { id });
  const move = useMutation(api.enquiries.setStage);
  const remove = useMutation(api.enquiries.remove);
  const [losing, setLosing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (e === undefined) return null;
  if (e === null)
    return (
      <div className="p-6">
        <SheetTitle className="text-[16px] text-ink">
          This lead was deleted.
        </SheetTitle>
      </div>
    );

  const setStage = async (stage: Stage, lostReason?: string) => {
    try {
      await move({ id, stage, lostReason });
      setLosing(false);
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <LeadForm
      e={e}
      onDone={onDone}
      top={
        <div className="grid gap-5 border-b border-line px-6 pb-6">
          <div className="flex gap-2">
            <a href={`tel:+91${e.phone}`} className={outline}>
              <Phone className="size-3.5" />
              Call
            </a>
            <a
              href={`https://wa.me/91${e.phone}`}
              target="_blank"
              rel="noreferrer"
              className={outline}
            >
              WhatsApp
            </a>
            {/* Opens Add booking with what they told us already in it. */}
            <Link
              href={`/bookings?book=${id}`}
              className={cn(primary, "ml-auto h-9 rounded-lg")}
            >
              Book a stay
            </Link>
          </div>
          <div>
            <Label>Stage</Label>
            <div
              role="radiogroup"
              aria-label="Stage"
              className="grid grid-cols-4 rounded-xl border border-line p-1"
            >
              {STAGES.map((s) => {
                const on = (losing ? "lost" : e.stage) === s.value;
                return (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() =>
                      s.value === "lost" ? setLosing(true) : setStage(s.value)
                    }
                    className={cn(
                      "h-9 cursor-pointer rounded-lg text-[13.5px] font-medium transition-colors",
                      on
                        ? "bg-surface-2 text-ink"
                        : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
            {(losing || e.stage === "lost") && (
              <div className="mt-3">
                <p className="mb-2 text-[13px] text-ink-soft">
                  Why was it lost?
                </p>
                <Choice
                  label="Reason"
                  value={e.lostReason}
                  options={LOST_REASONS.map((r) => ({ value: r, label: r }))}
                  onChange={(r) => setStage("lost", r)}
                />
              </div>
            )}
          </div>
        </div>
      }
      bottom={
        <button
          type="button"
          onClick={async () => {
            if (!confirmDelete) return setConfirmDelete(true);
            try {
              await remove({ id });
              onDone();
              toast(`${e.name} deleted`);
            } catch (err) {
              toast.error(errorText(err));
            }
          }}
          onBlur={() => setConfirmDelete(false)}
          className={cn(
            quiet,
            "mr-auto px-3",
            confirmDelete && "text-terracotta hover:text-terracotta",
          )}
        >
          {confirmDelete ? "Tap again to delete" : "Delete"}
        </button>
      }
    />
  );
}

type Form = {
  name: string;
  phone: string;
  petName: string;
  species?: "dog" | "cat";
  breed: string;
  serviceId?: Id<"services">;
  from?: string;
  to?: string;
  visitDate?: string;
  visitTime?: string;
  source?: Source;
  note: string;
};

export function LeadForm({
  e,
  prefill,
  onDone,
  top,
  bottom,
  inline = false,
}: {
  e?: Lead;
  prefill?: Prefill;
  onDone: () => void;
  top?: ReactNode;
  bottom?: ReactNode;
  /** Shown in a drop-down instead of the side panel: plain headings. */
  inline?: boolean;
}) {
  const Title = inline ? "h2" : SheetTitle;
  const Description = inline ? "p" : SheetDescription;
  const services = useQuery(api.services.list);
  const create = useMutation(api.enquiries.create);
  const update = useMutation(api.enquiries.update);
  const [f, setF] = useState<Form>(() => ({
    name: e?.name ?? "",
    phone: e?.phone ?? "",
    petName: e?.petName ?? "",
    species:
      e?.species === "dog" || e?.species === "cat" ? e.species : undefined,
    breed: e?.breed ?? "",
    serviceId: e?.serviceId,
    from: e?.from,
    to: e?.to,
    // Nothing picked for them: the team says when the visit is or was.
    visitDate: e ? e.visitDate : prefill?.visitDate,
    visitTime: e ? e.visitTime : prefill?.visitTime,
    source: e?.source,
    note: e?.note ?? "",
  }));
  const [saving, setSaving] = useState(false);
  // Have they been to see the place yet? Yes: when they came. No: when
  // they're coming.
  const [visited, setVisited] = useState<boolean | undefined>(() =>
    e
      ? e.stage === "visited" || (e.visitDate ? e.visitDate < today() : false)
      : prefill?.visitDate
        ? false
        : undefined,
  );
  // After Yes: were they here just now, or on an earlier day? Earlier
  // asks for the day and time; Now fills them in.
  const [when, setWhen] = useState<"now" | "earlier" | undefined>(
    e ? "earlier" : undefined,
  );
  const pickVisited = (yes: boolean) => {
    if (yes === visited) return;
    setVisited(yes);
    setWhen(undefined);
    setF((x) => ({ ...x, visitDate: undefined, visitTime: undefined }));
  };
  const pickWhen = (w: "now" | "earlier") => {
    if (w === when) return;
    setWhen(w);
    setF((x) =>
      w === "now"
        ? { ...x, visitDate: today(), visitTime: nowSlot() }
        : { ...x, visitDate: undefined, visitTime: undefined },
    );
  };
  const [petTyping, setPetTyping] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setF((x) => ({ ...x, [k]: v }));
  // The time is optional, but not without a day.
  const visitHalf = Boolean(f.visitTime) && !f.visitDate;
  const ready =
    f.name.trim() !== "" &&
    f.phone.replace(/\D/g, "").length >= 7 &&
    f.source !== undefined &&
    !visitHalf &&
    // New enquiries say whether they came, and when.
    (e !== undefined || (visited !== undefined && Boolean(f.visitDate))) &&
    f.species !== undefined &&
    f.breed.trim() !== "" &&
    f.petName.trim() !== "";
  // Service and dates are optional.

  // The dotted ring sits on the one thing to fill in next, top to bottom,
  // and the form scrolls it to the middle (same as Add booking).
  // Only on a new one; editing an old enquiry isn't nagged.
  const next = e
    ? null
    : // Both parent boxes share one ring, until the phone has 10 digits.
      !f.name.trim() || f.phone.replace(/\D/g, "").length < 10
      ? "parent"
      : visited === undefined
        ? "visited"
        : visited && when === undefined
          ? "when"
          : !f.visitDate
            ? "visit"
            : !f.species
              ? "species"
              : !f.breed.trim()
                ? "breed"
                : // Stays on the pet's name while it's being typed.
                  !f.petName.trim() || petTyping
                  ? "pet"
                  : null; // After the pet's name: no more rings.
  useEffect(() => {
    if (!next) return;
    return scrollToNext();
  }, [next]);
  const ring = (k: typeof next) => (next === k ? NEXT : undefined);
  const ants = (k: typeof next) => (next === k ? <Ants /> : null);

  const save = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!ready || !f.source) return;
    setSaving(true);
    const args = {
      name: f.name,
      phone: f.phone,
      petName: f.petName || undefined,
      species: f.species,
      breed: f.breed || undefined,
      serviceId: f.serviceId,
      from: f.from,
      to: f.to,
      visitDate: f.visitDate,
      visitTime: f.visitTime,
      source: f.source,
      note: f.note || undefined,
    };
    try {
      if (e) {
        await update({ id: e._id, ...args });
        toast("Saved");
      } else {
        await create({ ...args, visited: visited || undefined });
        toast(
          f.visitDate && !visited
            ? `${f.name.trim()} is coming ${relativeDay(f.visitDate).toLowerCase()}${f.visitTime ? `, ${timeLabel(f.visitTime)}` : ""}`
            : `${f.name.trim()} added`,
        );
      }
      onDone();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={save}
      onMouseDown={keepFocus}
      // Tab hops between the typing boxes (the CRM blocks it elsewhere).
      data-tab-boxes
      className="flex h-full min-h-0 flex-col"
    >
      <div className="px-6 pt-7 pb-6">
        <Title className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          {e ? e.name : "New enquiry"}
        </Title>
        <Description className="mt-1 text-[13.5px] text-ink-soft">
          {e
            ? `Asked ${askedWhen(e.askedAt ?? e._creationTime)}, via ${sourceLabel(e.source)}`
            : "Someone asked about a stay. Save who, which pet and when."}
        </Description>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {top}
        <div className="grid gap-7 px-6 py-6">
          <Group title="Parent">
            <div className={cn("grid gap-4 sm:grid-cols-2", ring("parent"))}>
              {ants("parent")}
              <div>
                <Label htmlFor="lead-name">Parent&rsquo;s name</Label>
                <input
                  id="lead-name"
                  className={field}
                  value={f.name}
                  onChange={(x) => set("name", x.target.value)}
                  autoComplete="off"
                  autoFocus={!e}
                />
              </div>
              <div>
                <Label htmlFor="lead-phone">Parent&rsquo;s phone</Label>
                <input
                  id="lead-phone"
                  className={cn(field, "tabular-nums")}
                  value={f.phone}
                  // Digits only, and never more than 10. A pasted
                  // +91 or 0 in front is dropped.
                  onChange={(x) => {
                    let d = x.target.value.replace(/\D/g, "");
                    if (d.length > 10) d = d.replace(/^(91|0)/, "");
                    set("phone", d.slice(0, 10));
                  }}
                  inputMode="numeric"
                  autoComplete="off"
                />
              </div>
            </div>
          </Group>

          <Group title="Visit">
            <div className="grid gap-7">
              <div className={ring("visited")}>
                {ants("visited")}
                <p className="mb-2 text-[13.5px] font-medium text-ink">
                  Have they visited?
                </p>
                <Choice
                  label="Have they visited?"
                  value={
                    visited === undefined ? undefined : visited ? "yes" : "no"
                  }
                  options={[
                    { value: "yes", label: "Yes" },
                    { value: "no", label: "No" },
                  ]}
                  onChange={(v) => pickVisited(v === "yes")}
                />
              </div>
              {visited && (
                <div className={ring("when")}>
                  {ants("when")}
                  <p className="mb-2 text-[13.5px] font-medium text-ink">
                    When did they visit?
                  </p>
                  <Choice
                    label="When did they visit?"
                    value={when}
                    options={[
                      { value: "now", label: "Now" },
                      { value: "earlier", label: "Previously" },
                    ]}
                    onChange={pickWhen}
                  />
                </div>
              )}
              {(visited === false || when === "earlier") && (
                <div className={ring("visit")}>
                  {ants("visit")}
                  <p className="mb-2 text-[13.5px] font-medium text-ink">
                    {visited ? "Which day and time?" : "When will they visit?"}
                  </p>
                  <VisitField
                    date={f.visitDate}
                    time={f.visitTime}
                    clearable={false}
                    timeOptional
                    notBefore={visited ? undefined : today()}
                    notAfter={visited ? today() : undefined}
                    onChange={(visitDate, visitTime) =>
                      setF((x) => ({ ...x, visitDate, visitTime }))
                    }
                  />
                </div>
              )}
            </div>
          </Group>

          <Group title="Pet">
            <div className="grid gap-4">
              <div className={ring("species")}>
                {ants("species")}
                <Choice
                  label="Dog or cat"
                  value={f.species}
                  options={[
                    { value: "dog", label: "Dog" },
                    { value: "cat", label: "Cat" },
                  ]}
                  // A dog breed makes no sense on a cat, so switching clears it.
                  onChange={(v) =>
                    setF((x) => ({
                      ...x,
                      species: v,
                      breed: v === x.species ? x.breed : "",
                    }))
                  }
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className={ring("breed")}>
                  {ants("breed")}
                  <Label htmlFor="lead-breed">Breed</Label>
                  <BreedPicker
                    id="lead-breed"
                    species={f.species}
                    value={f.breed}
                    onChange={(breed) => set("breed", breed)}
                  />
                </div>
                <div className={ring("pet")}>
                  {ants("pet")}
                  <Label htmlFor="lead-pet">Pet&rsquo;s name</Label>
                  <input
                    id="lead-pet"
                    className={field}
                    value={f.petName}
                    onChange={(x) => set("petName", x.target.value)}
                    onFocus={() => setPetTyping(true)}
                    onBlur={() => setPetTyping(false)}
                    autoComplete="off"
                  />
                </div>
              </div>
            </div>
          </Group>

          <Group title="Service they're interested in">
            <div className="grid gap-4">
              {services && services.length > 0 && (
                <div>
                  <p className="mb-2 text-[12.5px] text-ink-soft">
                    Optional. Tap again to clear.
                  </p>
                  <Choice
                    label="Service"
                    value={f.serviceId}
                    options={services.map((s) => ({
                      value: s._id,
                      label: s.name,
                    }))}
                    onChange={(v) =>
                      set("serviceId", v === f.serviceId ? undefined : v)
                    }
                  />
                </div>
              )}
              <div>
                <DatesField
                  from={f.from}
                  to={f.to}
                  label="When they want to start"
                  onChange={(from, to) => setF((x) => ({ ...x, from, to }))}
                />
              </div>
            </div>
          </Group>

          <Group title="Where did they come from?">
            <div>
              <Choice
                label="Source"
                value={f.source}
                // Only the two typed in at the desk. Website, ads and the rest
                // arrive by themselves. An old lead keeps its own source.
                options={[
                  ...DESK_SOURCES,
                  ...[...SOURCES, ...OLD_SOURCES].filter(
                    (x) =>
                      x.value === f.source &&
                      !DESK_SOURCES.some((d) => d.value === x.value),
                  ),
                ]}
                onChange={(v) => set("source", v)}
              />
            </div>
          </Group>

          <div>
            <Label htmlFor="lead-note" hint="Optional">
              Note
            </Label>
            <textarea
              id="lead-note"
              className={cn(field, "h-auto min-h-24 py-3 leading-relaxed")}
              value={f.note}
              onChange={(x) => set("note", x.target.value)}
              placeholder="Anything they asked or need"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
        {bottom}
        <button data-cancel type="button" onClick={onDone} className={quiet}>
          Cancel
        </button>
        <button type="submit" disabled={!ready || saving} className={primary}>
          {e ? "Save" : "Add enquiry"}
        </button>
      </div>
    </form>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-3 text-[13px] font-medium text-ink-soft">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

/* ------------------------------------------------------------------ */
/* Date and time pickers                                               */
/* ------------------------------------------------------------------ */

export const toDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Every 15 minutes the lounge takes visitors, 8 am to 9 pm. */
/** The time in India now, to the nearest quarter hour, as HH:MM. */
function nowSlot(): string {
  const d = new Date(Date.now() + 330 * 60_000);
  const mins =
    (Math.round((d.getUTCHours() * 60 + d.getUTCMinutes()) / 15) * 15) %
    (24 * 60);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

const SLOTS = Array.from({ length: (21 - 8) * 4 + 1 }, (_, i) => {
  const mins = 8 * 60 + i * 15;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
});

/** Day and time of the visit, side by side, like a calendar event. */
export function VisitField({
  date,
  time,
  onChange,
  notBefore,
  notAfter,
  clearable = true,
  timeOptional = false,
}: {
  date?: string;
  time?: string;
  onChange: (date?: string, time?: string) => void;
  /** Earliest day that can be picked, "YYYY-MM-DD". */
  notBefore?: string;
  /** Latest day that can be picked, "YYYY-MM-DD". */
  notAfter?: string;
  /** Say so in the empty time box. */
  timeOptional?: boolean;
  /** Show "No visit" to take the visit off. */
  clearable?: boolean;
}) {
  const [dayOpen, setDayOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);

  return (
    <div className="grid gap-2">
      <div
        className={cn(
          "grid gap-3",
          timeOptional ? "grid-cols-[1fr_11.5rem]" : "grid-cols-[1fr_9rem]",
        )}
      >
        <Popover open={dayOpen} onOpenChange={setDayOpen}>
          <PopoverTrigger
            aria-label="Visit day"
            className={cn(
              field,
              "flex cursor-pointer items-center text-left",
              !date && "text-[#6b6b73]",
            )}
          >
            {date ? shortDay(date) : "Day"}
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className={cn("w-auto border border-line bg-surface p-3", unroll)}
          >
            <Calendar
              mode="single"
              selected={date ? toDate(date) : undefined}
              onSelect={(d) => {
                if (d) onChange(toIso(d), time);
                setDayOpen(false);
              }}
              defaultMonth={date ? toDate(date) : undefined}
              disabled={[
                ...(notBefore ? [{ before: toDate(notBefore) }] : []),
                ...(notAfter ? [{ after: toDate(notAfter) }] : []),
              ]}
              showOutsideDays={false}
              className="bg-transparent"
            />
          </PopoverContent>
        </Popover>
        <Popover open={timeOpen} onOpenChange={setTimeOpen}>
          <PopoverTrigger
            aria-label="Visit time"
            className={cn(
              field,
              "flex cursor-pointer items-center text-left tabular-nums",
              !time && "text-[#6b6b73]",
            )}
          >
            {time ? timeLabel(time) : timeOptional ? "Time (optional)" : "Time"}
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className={cn(
              "max-h-72 w-36 overflow-y-auto border border-line bg-surface p-1",
              unroll,
            )}
          >
            {SLOTS.map((s) => (
              <button
                key={s}
                type="button"
                ref={(el) => {
                  if (el && s === (time ?? "10:00"))
                    el.scrollIntoView({ block: "center" });
                }}
                onClick={() => {
                  onChange(date, s);
                  setTimeOpen(false);
                }}
                className={cn(
                  "flex h-9 w-full cursor-pointer items-center rounded-md px-3 text-[14px] tabular-nums transition-colors hover:bg-surface-2",
                  s === time
                    ? "bg-surface-2 font-semibold text-ink"
                    : "text-ink-soft",
                )}
              >
                {timeLabel(s)}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      </div>
      {clearable && (date || time) && (
        <button
          type="button"
          onClick={() => onChange(undefined, undefined)}
          className="w-fit cursor-pointer text-[13px] text-ink-soft hover:text-ink"
        >
          No visit
        </button>
      )}
    </div>
  );
}

/**
 * The stay dates they asked about. Two clicks: the first sets the start, the
 * range follows the pointer, the second sets the end.
 */
const chip =
  "h-10 cursor-pointer rounded-xl border px-4 text-[14px] font-medium transition-colors";
const chipOn = "border-sunflower/70 bg-sunflower/[0.08] text-sunflower";
const chipOff = "border-line bg-surface text-ink hover:bg-surface-2";

export function DatesField({
  from,
  to,
  onChange,
  notBefore,
  label = "Dates",
  placeholder = "Pick the dates they asked about",
  optional = true,
  quick,
}: {
  /** Shortcut days (Today, Tomorrow) on one row with a Custom button that
   *  opens the calendar, instead of one big field. */
  quick?: { label: string; day: string; onPick: () => void }[];
  from?: string;
  to?: string;
  onChange: (from?: string, to?: string) => void;
  notBefore?: string;
  label?: string;
  placeholder?: string;
  optional?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Which of Today, Tomorrow or Custom was used last: only that one lights
  // up, even when custom dates happen to start today or tomorrow.
  const [via, setVia] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<Date | null>(null);
  const [hover, setHover] = useState<Date | null>(null);
  const span = (a: Date, b: Date): DateRange =>
    a <= b ? { from: a, to: b } : { from: b, to: a };
  const selected: DateRange | undefined =
    anchor && hover
      ? span(anchor, hover)
      : from
        ? { from: toDate(from), to: toDate(to ?? from) }
        : undefined;

  const pick = (day: Date) => {
    if (!anchor) {
      setAnchor(day);
      setHover(day);
      return;
    }
    const r = span(anchor, day);
    setVia("custom");
    onChange(toIso(r.from!), toIso(r.to!));
    setAnchor(null);
    setOpen(false);
  };

  const nights = from && to ? diffDays(from, to) : 0;
  // Nothing clicked yet (dates came in already set): go by the start day.
  const lit =
    via ??
    quick?.find((c) => c.day === from)?.label ??
    (from ? "custom" : null);
  const text = from
    ? `${datesText(from, to)}${nights > 0 ? `, ${nights} ${nights === 1 ? "night" : "nights"}` : ""}`
    : undefined;

  return (
    <div>
      <Label hint={optional ? "Optional" : undefined}>{label}</Label>
      <Popover
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          setAnchor(null);
        }}
      >
        {quick ? (
          <div className="flex flex-wrap items-center gap-2">
            {quick.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => {
                  setVia(c.label);
                  c.onPick();
                }}
                className={cn(chip, from && lit === c.label ? chipOn : chipOff)}
              >
                {c.label}
              </button>
            ))}
            <PopoverTrigger
              className={cn(
                chip,
                "inline-flex items-center gap-2",
                from && lit === "custom" ? chipOn : chipOff,
              )}
            >
              <CalendarDays className="size-4" />
              {from && lit === "custom" ? text : "Custom"}
            </PopoverTrigger>
          </div>
        ) : (
          <PopoverTrigger
            className={cn(
              field,
              "flex cursor-pointer items-center text-left",
              !text && "text-[#6b6b73]",
            )}
          >
            {text ?? placeholder}
          </PopoverTrigger>
        )}
        <PopoverContent
          align="start"
          className={cn("w-auto border border-line bg-surface p-3", unroll)}
        >
          <Calendar
            mode="range"
            selected={selected}
            onSelect={(_, day) => pick(day)}
            onDayMouseEnter={(day, mods) => {
              if (anchor && !mods.disabled) setHover(day);
            }}
            defaultMonth={from ? toDate(from) : undefined}
            disabled={notBefore ? { before: toDate(notBefore) } : undefined}
            showOutsideDays={false}
            className="bg-transparent"
          />
          <div className="mt-2 flex items-center gap-2 border-t border-line pt-3">
            <p className="mr-auto text-[13px] text-ink-soft">
              {anchor ? "Now tap the last day" : "Tap the first day"}
            </p>
            {from && !anchor && (
              <button
                type="button"
                onClick={() => {
                  onChange(undefined, undefined);
                  setVia(null);
                  setOpen(false);
                }}
                className="h-9 cursor-pointer rounded-lg px-3 text-[13.5px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              disabled={!anchor && !from}
              onClick={() => {
                // One day tapped and OK pressed: that day alone.
                if (anchor) pick(anchor);
                else setOpen(false);
              }}
              className="h-9 cursor-pointer rounded-lg bg-sunflower px-4 text-[13.5px] font-semibold text-[#171717] disabled:cursor-default disabled:opacity-40"
            >
              OK
            </button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
