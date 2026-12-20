"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { relativeDay } from "@/lib/day";
import { staff } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { primary, quiet, timeLabel, unroll } from "../enquiries/shared";
import { Choice, Label, field } from "../kit";
import type { Stay } from "./shared";

const TIMES = Array.from({ length: (22 - 6) * 2 + 1 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

const trigger =
  "h-11 w-full justify-between rounded-xl border-line bg-surface px-3.5 text-[15px] text-ink dark:bg-surface";
const menu = cn("max-h-72 border border-line bg-surface", unroll);

function Pick({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(v) => v && onChange(v)}
    >
      <SelectTrigger aria-label={label} className={trigger}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className={menu}>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function AddTask({
  kind: start,
  date,
  stays,
  onDone,
}: {
  kind: "facility" | "pet";
  date: string;
  stays: Stay[];
  onDone: () => void;
}) {
  const create = useMutation(api.tasks.create);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"facility" | "pet">(start);
  const [pet, setPet] = useState("none");
  const [time, setTime] = useState("any");
  const [assignee, setAssignee] = useState("anyone");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const petOptions = [
    {
      value: "none",
      label: stays.length ? "No pet in particular" : "No pets here this day",
    },
    ...stays
      .filter((s) => s.status !== "checked_out")
      .flatMap((s) =>
        s.pets.map((p) => ({
          value: `${s._id}:${p._id}`,
          label: `${p.name}, ${s.customer.name}`,
        })),
      ),
  ];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const [bookingId, petId] =
      kind === "pet" && pet !== "none" ? pet.split(":") : [];
    try {
      await create({
        date,
        title,
        kind,
        bookingId: bookingId as Id<"bookings"> | undefined,
        petId: petId as Id<"pets"> | undefined,
        time: time === "any" ? undefined : time,
        assignee: assignee === "anyone" ? undefined : assignee,
        note: note || undefined,
      });
      toast.success("Task added");
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex h-full flex-col">
      <div className="border-b border-line px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[24px] leading-tight font-semibold tracking-[-0.02em] text-ink">
          Add task
        </SheetTitle>
        <SheetDescription className="mt-1 text-[14px] text-ink-soft">
          For {relativeDay(date).toLowerCase()}.
        </SheetDescription>
      </div>

      <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-6 py-6">
        <div>
          <Label htmlFor="task-title">What needs doing</Label>
          <input
            id="task-title"
            autoFocus
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Clean kennel 3"
            className={field}
          />
        </div>

        <div>
          <Label>Kind</Label>
          <Choice
            label="Kind"
            value={kind}
            onChange={setKind}
            options={[
              { value: "facility", label: "Facility" },
              { value: "pet", label: "Pet care" },
            ]}
          />
        </div>

        {kind === "pet" && (
          <div>
            <Label>Pet</Label>
            <Pick
              label="Pet"
              value={pet}
              options={petOptions}
              onChange={setPet}
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Time</Label>
            <Pick
              label="Time"
              value={time}
              onChange={setTime}
              options={[
                { value: "any", label: "Any time" },
                ...TIMES.map((t) => ({ value: t, label: timeLabel(t) })),
              ]}
            />
          </div>
          <div>
            <Label>Who</Label>
            <Pick
              label="Assigned to"
              value={assignee}
              onChange={setAssignee}
              options={[
                { value: "anyone", label: "Anyone" },
                ...staff.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          </div>
        </div>

        <div>
          <Label htmlFor="task-note" hint="Optional">
            Note
          </Label>
          <textarea
            id="task-note"
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={cn(field, "h-auto resize-none py-3 leading-relaxed")}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-line px-6 py-5">
        <button type="button" onClick={onDone} className={quiet}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !title.trim()}
          className={primary}
        >
          Add task
        </button>
      </div>
    </form>
  );
}
