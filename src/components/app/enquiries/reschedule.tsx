"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorText } from "@/lib/convex-error";
import { shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { VisitField, primary, quiet, timeLabel, type Lead } from "./shared";
import { useMe } from "../me";

/**
 * Offer a different visit time: pick a day and time, then WhatsApp opens with
 * the request ready to send. The visit waits for a tick until they say yes.
 */
export function RescheduleButton(props: { e: Lead; small?: boolean }) {
  // Moving a visit is part of deciding on it: owners only.
  if (useMe().access !== "admin") return null;
  return <Reschedule {...props} />;
}

function Reschedule({ e, small }: { e: Lead; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState<string | undefined>(e.visitDate);
  const [time, setTime] = useState<string | undefined>(e.visitTime);
  const [busy, setBusy] = useState(false);
  const move = useMutation(api.enquiries.rescheduleVisit);

  const pet = e.petName || "your pet";
  const first = e.name.trim().split(/\s+/)[0];
  const same = date === e.visitDate && time === e.visitTime;
  const message =
    date && time
      ? `Hi ${first}, this is Risho's Paw Lounge. Thanks for booking a visit for ${pet}. We can't make ${shortDay(e.visitDate!)}, ${timeLabel(e.visitTime!)}. Could you come on ${shortDay(date)} at ${timeLabel(time)} instead? Reply YES to confirm, or tell us a time that suits you.`
      : "";

  const send = async () => {
    if (!date || !time) return;
    // Opened before the await, so the phone doesn't treat it as a pop-up.
    const tab = window.open("", "_blank");
    setBusy(true);
    try {
      await move({ id: e._id, visitDate: date, visitTime: time });
      const wa = `https://wa.me/91${e.phone}?text=${encodeURIComponent(message)}`;
      if (tab) tab.location.href = wa;
      else window.location.href = wa;
      toast(`Asked ${first} to come ${shortDay(date)}, ${timeLabel(time)}`);
      setOpen(false);
    } catch (err) {
      tab?.close();
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDate(e.visitDate);
          setTime(e.visitTime);
          setOpen(true);
        }}
        aria-label={`Reschedule ${pet}'s visit`}
        title="Reschedule"
        className={cn(
          small ? "h-8 px-2.5 sm:px-3" : "h-10 px-4",
          "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line text-[13.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink",
        )}
      >
        <CalendarClock className="size-4" />
        <span className={cn(small && "max-sm:hidden")}>Reschedule</span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-md">
          <DialogHeader className="mb-5">
            <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
              Reschedule {e.petName || "the"} visit
            </DialogTitle>
            <DialogDescription className="text-[14px] text-ink-soft">
              {e.name} asked for {shortDay(e.visitDate!)},{" "}
              {timeLabel(e.visitTime!)}. Pick a time that works for you.
            </DialogDescription>
          </DialogHeader>

          <VisitField
            date={date}
            time={time}
            notBefore={today()}
            clearable={false}
            onChange={(d, t) => {
              setDate(d);
              setTime(t);
            }}
          />

          {message && !same && (
            <div className="mt-5 rounded-xl bg-surface-2 px-4 py-3">
              <p className="text-[12.5px] font-medium text-ink-soft">
                Goes to {e.name} on WhatsApp
              </p>
              <p className="mt-1.5 text-[14px] leading-relaxed text-ink">
                {message}
              </p>
            </div>
          )}

          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={quiet}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={send}
              disabled={!date || !time || same || busy}
              className={primary}
            >
              Send request
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
