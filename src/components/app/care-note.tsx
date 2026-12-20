"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorText } from "@/lib/convex-error";
import { cn } from "@/lib/utils";
import { button, field } from "./kit";

/** Write an update about one pet. Incidents are flagged red everywhere they show. */
export function CareNoteDialog({
  open,
  onOpenChange,
  bookingId,
  pet,
  date,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookingId: Id<"bookings">;
  pet: { _id: Id<"pets">; name: string };
  date: string;
}) {
  const save = useMutation(api.care.note);
  const [text, setText] = useState("");
  const [incident, setIncident] = useState(false);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await save({
        bookingId,
        petId: pet._id,
        date,
        kind: incident ? "incident" : "note",
        note: text,
      });
      toast.success(
        incident
          ? `Incident saved for ${pet.name}`
          : `Note saved for ${pet.name}`,
      );
      setText("");
      setIncident(false);
      onOpenChange(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-md">
        <DialogHeader className="mb-4">
          <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
            Update on {pet.name}
          </DialogTitle>
          <DialogDescription className="text-[14px] text-ink-soft">
            Anything the next shift or the owner should know.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <textarea
            autoFocus
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            maxLength={2000}
            className={cn(field, "h-auto py-3 leading-relaxed")}
            placeholder="What happened?"
            aria-label="Update"
          />
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 has-checked:border-terracotta/40 has-checked:bg-terracotta/5">
            <input
              type="checkbox"
              checked={incident}
              onChange={(e) => setIncident(e.target.checked)}
              className="mt-0.5 size-4 accent-[#e2734f]"
            />
            <span>
              <span className="block text-[14px] font-medium text-ink">
                This is an incident
              </span>
              <span className="block text-[13px] text-ink-soft">
                Injury, fight, vomiting, escape attempt. Admins will see it
                flagged.
              </span>
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={button.secondary}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={button.primary}
              disabled={saving || !text.trim()}
            >
              {saving ? "Saving" : "Save update"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
