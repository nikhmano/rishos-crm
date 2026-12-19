"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { Check, Search } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { vaccineList } from "@/convex/lib/vaccines";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Choice, Label, field } from "../kit";
import { VisitField, primary, timeLabel, unroll } from "../enquiries/shared";

type For = "pet" | "lead";

/** Book a vaccination for a pet on file or for a lead. */
export function BookVaccination({ onDone }: { onDone: () => void }) {
  const add = useMutation(api.vaccineVisits.add);
  const choices = useQuery(api.vaccineVisits.choices);

  const [kind, setKind] = useState<For>("pet");
  const [petId, setPetId] = useState<Id<"pets"> | undefined>();
  const [leadId, setLeadId] = useState<Id<"enquiries"> | undefined>();
  const [search, setSearch] = useState("");
  const [vaccine, setVaccine] = useState<string | undefined>();
  const [date, setDate] = useState<string | undefined>();
  const [time, setTime] = useState<string | undefined>();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [now] = useState(today);

  const pet = choices?.pets.find((p) => p.id === petId);
  const lead = choices?.leads.find((l) => l.id === leadId);
  const species = kind === "pet" ? pet?.species : (lead?.species ?? undefined);
  const vaccines = vaccineList(species ?? undefined);
  const picked = kind === "pet" ? pet !== undefined : lead !== undefined;
  const ready = picked && Boolean(vaccine) && Boolean(date) && Boolean(time);

  const t = search.trim().toLowerCase();
  const digits = t.replace(/\D/g, "");
  const hit = (...xs: (string | null | undefined)[]) =>
    !t ||
    xs.some((x) => x?.toLowerCase().includes(t)) ||
    (digits.length >= 3 && xs.some((x) => x?.replace(/\D/g, "").includes(digits)));
  const petHits = (choices?.pets ?? []).filter((p) => hit(p.name, p.owner, p.phone, p.breed)).slice(0, 8);
  const leadHits = (choices?.leads ?? []).filter((l) => hit(l.name, l.pet, l.phone)).slice(0, 8);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!ready) return;
    setSaving(true);
    try {
      await add({
        petId: kind === "pet" ? petId : undefined,
        enquiryId: kind === "lead" ? leadId : undefined,
        vaccine: vaccine!,
        date: date!,
        time: time!,
        note: note.trim() || undefined,
      });
      const name = kind === "pet" ? pet!.name : lead!.pet || lead!.name;
      toast(`${name}'s ${vaccine} booked for ${shortDay(date!)}, ${timeLabel(time!)}`);
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          Book a vaccination
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          For a pet we know, or a lead who hasn&rsquo;t booked a stay yet.
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">For</p>
            <Choice
              label="For"
              value={kind}
              options={[
                { value: "pet", label: "A pet" },
                { value: "lead", label: "A lead" },
              ]}
              onChange={(k) => {
                setKind(k);
                setSearch("");
                setVaccine(undefined);
              }}
            />
          </div>

          <div>
            <Label htmlFor="vx-who">{kind === "pet" ? "Pet" : "Lead"}</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft" />
              <input
                id="vx-who"
                className={cn(field, "pl-10")}
                placeholder={kind === "pet" ? "Pet, owner or phone" : "Name, pet or phone"}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
            </div>
            <ul role="radiogroup" aria-label={kind === "pet" ? "Pet" : "Lead"} className="mt-2 grid gap-0.5">
              {choices === undefined ? (
                <li className="px-3 py-2 text-[13.5px] text-ink-soft">Loading...</li>
              ) : kind === "pet" ? (
                petHits.length === 0 ? (
                  <li className="px-3 py-2 text-[13.5px] text-ink-soft">No pet matches.</li>
                ) : (
                  petHits.map((p) => (
                    <Pick
                      key={p.id}
                      on={p.id === petId}
                      onPick={() => {
                        setPetId(p.id);
                        if (vaccine && !vaccineList(p.species).includes(vaccine)) setVaccine(undefined);
                      }}
                      title={p.name}
                      sub={[p.breed, p.owner].filter(Boolean).join(", ")}
                    />
                  ))
                )
              ) : leadHits.length === 0 ? (
                <li className="px-3 py-2 text-[13.5px] text-ink-soft">No open leads match.</li>
              ) : (
                leadHits.map((l) => (
                  <Pick
                    key={l.id}
                    on={l.id === leadId}
                    onPick={() => setLeadId(l.id)}
                    title={l.pet ? `${l.pet}, ${l.name}'s` : l.name}
                    sub={l.phone}
                  />
                ))
              )}
            </ul>
          </div>

          <div>
            <Label htmlFor="vx-vaccine">Vaccine</Label>
            <Select items={vaccines.map((v) => ({ value: v, label: v }))} value={vaccine ?? null} onValueChange={(v) => v && setVaccine(v)}>
              <SelectTrigger
                id="vx-vaccine"
                aria-label="Vaccine"
                className={cn(field, "w-full justify-between dark:bg-surface", !vaccine && "text-[#6b7590]")}
              >
                <SelectValue placeholder="Pick a vaccine" />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className={cn("max-h-72 border border-line bg-surface", unroll)}>
                {vaccines.map((v) => (
                  <SelectItem key={v} value={v}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-ink">Day and time</p>
            <VisitField
              date={date}
              time={time}
              notBefore={now}
              clearable={false}
              onChange={(d, tm) => {
                setDate(d);
                setTime(tm);
              }}
            />
          </div>

          <div>
            <Label htmlFor="vx-note" hint="Optional">
              Note
            </Label>
            <textarea
              id="vx-note"
              className={cn(field, "h-auto min-h-20 py-2.5")}
              placeholder="Second dose, bring the old card"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
            />
          </div>
        </div>
      </div>

      <div className="border-t border-line px-6 py-4">
        <button type="submit" disabled={!ready || saving} className={cn(primary, "w-full")}>
          {saving ? "Booking..." : "Book vaccination"}
        </button>
      </div>
    </form>
  );
}

function Pick({ on, onPick, title, sub }: { on: boolean; onPick: () => void; title: string; sub: string }) {
  return (
    <li>
      <button
        type="button"
        role="radio"
        aria-checked={on}
        onClick={onPick}
        className={cn(
          "flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors",
          on ? "bg-sunflower/12" : "hover:bg-surface",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium text-ink">{title}</span>
          {sub && <span className="block truncate text-[12.5px] text-ink-soft">{sub}</span>}
        </span>
        {on && <Check className="size-4 shrink-0 text-sunflower" />}
      </button>
    </li>
  );
}
