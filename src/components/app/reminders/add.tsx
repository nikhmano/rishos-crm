"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { relativeDay } from "@/lib/day";
import { button, field, formatPhone } from "../kit";

type Type = "vaccine" | "birthday" | "deworming" | "grooming";
const TYPES: { value: Type; label: string }[] = [
  { value: "birthday", label: "Birthday" },
  { value: "deworming", label: "Deworming" },
  { value: "vaccine", label: "Vaccine" },
  { value: "grooming", label: "Grooming" },
];

/** A quiet label over a field. */
function Ask({
  children,
  hint,
  htmlFor,
}: {
  children: ReactNode;
  hint?: string;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-2 flex items-baseline gap-2 text-[13.5px] font-medium text-ink-soft"
    >
      {children}
      {hint && (
        <span className="ml-auto -rotate-2 font-hand text-[19px] leading-none font-normal text-ink-soft">
          {hint}
        </span>
      )}
    </label>
  );
}

type Pet = { id: Id<"pets">; name: string; owner: string; phone: string };

/** The button on top of Reminders, and the form it opens. */
export function AddReminder({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  // Whether anything has been typed, so closing can ask first.
  const dirty = useRef(false);
  const [asking, setAsking] = useState(false);
  const close = () => {
    dirty.current = false;
    setAsking(false);
    setOpen(false);
  };
  // Cancel, the cross, Escape or a click outside all come through here.
  const tryClose = () => (dirty.current ? setAsking(true) : close());
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={button.primary}
      >
        <Plus className="size-4" strokeWidth={2.25} /> Add custom reminder
      </button>
      <Sheet open={open} onOpenChange={(v) => (v ? setOpen(true) : tryClose())}>
        <SheetContent className="w-full gap-0 overflow-hidden border-line bg-app p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]">
          {open && (
            <Form
              today={today}
              onDirty={(d) => {
                dirty.current = d;
              }}
              onCancel={tryClose}
              onDone={close}
            />
          )}
        </SheetContent>
      </Sheet>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-sm">
          <DialogHeader className="mb-5">
            <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
              Close without saving?
            </DialogTitle>
            <DialogDescription className="text-[14px] text-ink-soft">
              What you typed for this reminder will be lost.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAsking(false)}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[14px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              Keep writing
            </button>
            <button
              type="button"
              onClick={close}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-[#e5484d] px-3.5 text-[14px] font-semibold text-white hover:bg-[#e5484d]/90"
            >
              Close it
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Form({
  today,
  onDirty,
  onCancel,
  onDone,
}: {
  today: string;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const add = useMutation(api.reminders.addCustom);
  const [what, setWhat] = useState("");
  const [date, setDate] = useState("");
  const [pet, setPet] = useState<Pet | null>(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState<Type | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  const found = useQuery(
    api.reminders.pets,
    !pet && q.trim().length >= 2 ? { q } : "skip",
  );
  const ok = what.trim().length >= 2 && !!date;
  const typed = !!(
    what.trim() ||
    date ||
    pet ||
    q.trim() ||
    type ||
    note.trim()
  );
  useEffect(() => onDirty(typed), [typed, onDirty]);

  const save = async () => {
    setTried(true);
    if (!ok || busy) return;
    setBusy(true);
    try {
      await add({
        what,
        date,
        petId: pet?.id,
        type: type ?? undefined,
        note: note || undefined,
      });
      toast.success("Reminder added");
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setBusy(false);
    }
  };

  return (
    <form
      className="flex h-full flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="border-b border-line px-6 pt-6 pb-5">
        <SheetTitle className="font-heading text-[28px] leading-[1.1] font-semibold tracking-[-0.03em] text-ink">
          What should the CRM <span className="text-sunflower">remember</span>?
        </SheetTitle>
        <SheetDescription className="mt-2 -rotate-1 font-hand text-[22px] leading-none text-ink-soft">
          {date
            ? `it'll bring it up ${relativeDay(date, today).toLowerCase()}${pet ? `, for ${pet.name}` : ""}`
            : "anything the CRM would not think of by itself"}
        </SheetDescription>
      </div>

      <div className="grid flex-1 content-start gap-6 overflow-y-auto px-6 py-7">
        <div>
          <Ask htmlFor="cr-what">Title</Ask>
          <input
            id="cr-what"
            autoFocus
            value={what}
            maxLength={80}
            onChange={(e) => setWhat(e.target.value)}
            placeholder="Tick treatment, call about the pool party"
            aria-invalid={tried && what.trim().length < 2}
            className="w-full border-b border-line bg-transparent pb-2 font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink outline-none placeholder:font-normal placeholder:text-[#55555c] focus:border-sunflower aria-invalid:border-terracotta"
          />
        </div>

        <div>
          <Ask htmlFor="cr-date">Deadline</Ask>
          <input
            id="cr-date"
            type="date"
            min={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            onClick={(e) => e.currentTarget.showPicker?.()}
            aria-invalid={tried && !date}
            className={cn(field, "cursor-pointer [color-scheme:dark]")}
          />
        </div>

        <div>
          <Ask htmlFor="cr-pet">Pet, optional</Ask>
          {pet ? (
            <div className="flex h-11 items-center gap-3 rounded-xl border border-sunflower/50 bg-sunflower/[0.06] pr-1.5 pl-3.5">
              <span className="min-w-0 flex-1 truncate text-[15px] text-ink">
                <span className="font-medium">{pet.name}</span>
                <span className="text-ink-soft">
                  , {pet.owner}
                  {pet.phone && `, ${formatPhone(pet.phone)}`}
                </span>
              </span>
              <button
                type="button"
                aria-label="Pick another pet"
                onClick={() => setPet(null)}
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-soft hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <>
              <input
                id="cr-pet"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by the pet's name"
                autoComplete="off"
                className={field}
              />
              {q.trim().length >= 2 && found && (
                <ul className="mt-2 overflow-hidden rounded-xl border border-line">
                  {found.length === 0 && (
                    <li className="px-3.5 py-3 text-[13.5px] text-ink-soft">
                      No pet by that name.
                    </li>
                  )}
                  {found.map((p) => (
                    <li
                      key={p.id}
                      className="border-b border-line last:border-0"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPet(p);
                          setQ("");
                        }}
                        className="flex w-full cursor-pointer items-baseline gap-2 px-3.5 py-2.5 text-left hover:bg-surface"
                      >
                        <span className="text-[15px] font-medium text-ink">
                          {p.name}
                        </span>
                        <span className="min-w-0 truncate text-[13.5px] text-ink-soft">
                          {p.owner}
                          {p.phone && `, ${formatPhone(p.phone)}`}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <div>
          <Ask>Kind, optional</Ask>
          <div className="flex flex-wrap gap-2">
            {TYPES.map((t) => {
              const on = type === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setType(on ? null : t.value)}
                  className={cn(
                    "h-9 cursor-pointer rounded-full border px-3.5 text-[13.5px] font-medium",
                    on
                      ? "border-sunflower bg-sunflower text-black"
                      : "border-line text-ink-soft hover:text-ink",
                  )}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <Ask htmlFor="cr-note">Note, optional</Ask>
          <textarea
            id="cr-note"
            value={note}
            maxLength={300}
            rows={2}
            onChange={(e) => setNote(e.target.value)}
            className={cn(field, "h-auto resize-none py-2.5 leading-snug")}
          />
        </div>
      </div>

      <div className="flex gap-3 border-t border-line px-6 py-4">
        <button
          type="button"
          onClick={onCancel}
          className={cn(button.secondary, "h-11 flex-1")}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className={cn(button.primary, "h-11 flex-1")}
        >
          Add reminder
        </button>
      </div>
    </form>
  );
}
