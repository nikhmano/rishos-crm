"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { AnimatePresence, motion } from "motion/react";
import { Moving } from "@/components/still";
import { DecidedMark, useDecided } from "./decided";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { relativeDay, shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { RescheduleButton } from "./reschedule";
import { timeLabel, useLeadPanel, type Lead } from "./shared";
import { useMe } from "../me";

/**
 * Visit requests from the public form. A tick puts the visit on the calendar;
 * a cross takes the visit away and leaves the person in Leads.
 */
export function Approvals() {
  const admin = useMe().access === "admin";
  const router = useRouter();
  // Staff see the calendar; approving is for owners.
  useEffect(() => {
    if (!admin) router.replace("/enquiries/visits");
  }, [admin, router]);
  const rows = useQuery(api.enquiries.approvals, admin ? {} : "skip");
  const sorted = (rows ?? []).toSorted((a, b) =>
    `${a.visitDate} ${a.visitTime}`.localeCompare(
      `${b.visitDate} ${b.visitTime}`,
    ),
  );

  return (
    <section aria-label="Approvals" className="mt-10">
      <div className="flex min-h-10 items-center">
        <p className="text-[14px] text-ink-soft">
          Visits booked on the website. Tick to confirm, cross to turn down.
        </p>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-line">
        {rows === undefined ? (
          <div className="grid gap-3 p-4">
            <Shimmer className="h-12 rounded-lg" />
            <Shimmer className="h-12 rounded-lg" />
          </div>
        ) : sorted.length === 0 ? (
          <p className="px-6 py-16 text-center text-[15px] text-ink-soft">
            Nothing to approve. New visit requests will show up here.
          </p>
        ) : (
          <Moving>
            <ul className="divide-y divide-line">
              <AnimatePresence initial={false}>
                {sorted.map((e) => (
                  <Request key={e._id} e={e} />
                ))}
              </AnimatePresence>
            </ul>
          </Moving>
        )}
      </div>
    </section>
  );
}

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

function Request({ e }: { e: Lead }) {
  const { openLead } = useLeadPanel();
  const decideVisit = useVisitDecision();
  const date = e.visitDate!;
  const time = e.visitTime!;
  const pet =
    e.petName ||
    (e.species === "dog" ? "Dog" : e.species === "cat" ? "Cat" : "Pet");
  const isPast = date < today();
  // The tick or cross draws itself first, then the decision is saved.
  const { going, decide: flourish } = useDecided((_, yes) => {
    void decideVisit(e, yes);
  });
  const decide = (yes: boolean) => flourish(e._id, yes);

  return (
    <motion.li
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
      className="relative flex items-center gap-4 overflow-hidden px-5 py-4 sm:px-6"
    >
      {e._id in going && <DecidedMark yes={going[e._id]} />}
      <button
        type="button"
        onClick={() => openLead(e._id)}
        className="grid min-w-0 flex-1 cursor-pointer grid-cols-1 items-center gap-x-6 gap-y-0.5 text-left sm:grid-cols-[minmax(0,1fr)_10rem_7rem]"
      >
        <span className="min-w-0">
          <span className="block truncate text-[16px] font-semibold text-ink">
            {pet}
          </span>
          <span className="block truncate text-[13px] text-ink-soft">
            {e.name}
          </span>
        </span>
        <span className="text-[14.5px] text-ink">
          {relativeDay(date) === shortDay(date)
            ? shortDay(date)
            : `${relativeDay(date)}, ${shortDay(date).split(", ").pop()}`}
          {isPast && (
            <span className="ml-2 text-[12.5px] text-terracotta">passed</span>
          )}
          {e.visitMovedAt && (
            <span className="ml-2 text-[12.5px] text-sunflower">
              waiting on their reply
            </span>
          )}
        </span>
        <span className="text-[14.5px] text-ink tabular-nums">
          {timeLabel(time)}
        </span>
      </button>
      <RescheduleButton e={e} />
      <DecideButtons label={pet} onDecide={decide} />
    </motion.li>
  );
}
