"use client";

import { useMutation } from "convex/react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { shortDay } from "@/lib/day";
import { cn } from "@/lib/utils";
import { timeLabel, type Lead } from "./shared";
import { useMe } from "../me";

/** Tick or cross a visit request, with an Undo. Used here and on the calendar. */
export function useVisitDecision() {
  const approve = useMutation(api.enquiries.approveVisit);
  const reject = useMutation(api.enquiries.rejectVisit);
  const reopen = useMutation(api.enquiries.reopenVisit);
  return async (e: Lead, yes: boolean) => {
    const date = e.visitDate!;
    const time = e.visitTime!;
    // Toasts name the pet if we know it, else the person.
    const who = e.petName || e.name;
    const undo = () =>
      void reopen({ id: e._id, visitDate: date, visitTime: time });
    try {
      if (yes) {
        await approve({ id: e._id });
        toast(
          `${who}'s visit confirmed for ${shortDay(date)}, ${timeLabel(time)}`,
          {
            action: { label: "Undo", onClick: undo },
          },
        );
      } else {
        await reject({ id: e._id });
        toast(`${who}'s visit turned down. ${e.name} stays in Leads.`, {
          action: { label: "Undo", onClick: undo },
        });
      }
    } catch (err) {
      toast.error(errorText(err));
    }
  };
}

/** The red cross and green tick. */
export function DecideButtons({
  label,
  onDecide,
  small,
}: {
  label: string;
  onDecide: (yes: boolean) => void;
  small?: boolean;
}) {
  const admin = useMe().access === "admin";
  const size = small ? "size-8" : "size-10";
  const icon = small ? "size-4" : "size-[18px]";
  // Only owners tick or cross a visit.
  if (!admin) return null;
  return (
    <div className="flex shrink-0 gap-2">
      <button
        type="button"
        onClick={() => onDecide(false)}
        aria-label={`Turn down ${label}'s visit`}
        title="Turn down"
        className={cn(
          size,
          "grid cursor-pointer place-items-center rounded-full border border-[#e5484d]/30 bg-[#e5484d]/10 text-[#ff6369] transition-colors hover:bg-[#e5484d]/20 active:scale-95",
        )}
      >
        <X className={icon} strokeWidth={2.6} />
      </button>
      <button
        type="button"
        onClick={() => onDecide(true)}
        aria-label={`Confirm ${label}'s visit`}
        title="Confirm"
        className={cn(
          size,
          "grid cursor-pointer place-items-center rounded-full border border-lawn/35 bg-lawn/15 text-[#6fd16a] transition-colors hover:bg-lawn/25 active:scale-95",
        )}
      >
        <Check className={icon} strokeWidth={2.6} />
      </button>
    </div>
  );
}
