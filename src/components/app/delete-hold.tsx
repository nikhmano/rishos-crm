"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { Moving } from "@/components/still";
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
import { useMe } from "./me";

const HOLD_MS = 1200;

const rupees = (paise: number) =>
  `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * Delete for a booking or a customer. Admins only. Hold the button until it
 * fills, then a second box asks before anything goes.
 */
export function DeleteHold({
  bookingId,
  customerId,
  label,
  onDeleted,
  className,
}: {
  bookingId?: Id<"bookings">;
  customerId?: Id<"customers">;
  label: string;
  onDeleted?: () => void;
  className?: string;
}) {
  const me = useMe();
  const [asking, setAsking] = useState(false);
  const [holding, setHolding] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const summary = useQuery(
    api.removals.preview,
    asking ? { bookingId, customerId } : "skip",
  );
  const deleteBooking = useMutation(api.removals.deleteBooking);
  const deleteCustomer = useMutation(api.removals.deleteCustomer);

  if (me.access !== "admin") return null;

  const start = () => {
    if (busy) return;
    setHolding(true);
    timer.current = setTimeout(() => {
      setHolding(false);
      setAsking(true);
    }, HOLD_MS);
  };
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };

  const go = async () => {
    setBusy(true);
    try {
      if (bookingId) await deleteBooking({ bookingId });
      else if (customerId) await deleteCustomer({ customerId });
      toast(`${label} deleted`);
      setAsking(false);
      onDeleted?.();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const goes = summary
    ? [
        customerId && summary.pets > 0 && count(summary.pets, "pet"),
        customerId &&
          summary.bookings > 0 &&
          count(summary.bookings, "booking"),
        summary.payments > 0 &&
          `${count(summary.payments, "payment")} (${rupees(summary.paidPaise)})`,
        summary.invoices > 0 && count(summary.invoices, "invoice"),
      ].filter(Boolean)
    : [];

  return (
    <>
      <button
        type="button"
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
        disabled={busy}
        aria-label={`Hold to delete ${label}`}
        className={cn(
          "relative inline-flex h-9 cursor-pointer touch-none items-center justify-center gap-1.5 overflow-hidden rounded-lg border border-terracotta/40 px-3 text-[13.5px] font-medium text-terracotta select-none hover:bg-terracotta/10 disabled:opacity-40",
          className,
        )}
      >
        {/* Red fills the box from the left while it's held. Runs through
            Motion, since staff screens switch CSS transitions off. */}
        <Moving>
          <motion.span
            aria-hidden
            className="absolute inset-y-0 left-0 bg-terracotta"
            initial={false}
            animate={{ width: holding ? "100%" : "0%" }}
            transition={
              holding
                ? { duration: HOLD_MS / 1000, ease: "linear" }
                : { duration: 0.15 }
            }
          />
        </Moving>
        <Trash2 className={cn("relative size-4", holding && "text-white")} />
        <span className={cn("relative", holding && "text-white")}>
          {holding ? "Keep holding" : "Hold to delete"}
        </span>
      </button>

      <Dialog open={asking} onOpenChange={(o) => !busy && setAsking(o)}>
        <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-md">
          <DialogHeader className="mb-5">
            <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
              Do you want to delete? This can&rsquo;t be undone
            </DialogTitle>
            <DialogDescription className="text-[14px] text-ink-soft">
              {label} will be deleted for good
              {goes.length > 0 ? `, along with ${goes.join(", ")}.` : "."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAsking(false)}
              disabled={busy}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[14px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void go()}
              disabled={busy || summary === undefined}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-terracotta px-3.5 text-[14px] font-semibold text-white hover:bg-terracotta/90 disabled:opacity-40"
            >
              Delete
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
