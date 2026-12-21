"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { MediaAskDialog } from "./media-ask";

/**
 * 45 minutes after someone checks a pet in, asks them (on whatever screen
 * they're on) for a settled-in photo for the parent. Sending one, or any
 * update to that parent, or Not now, stops it asking.
 */
export function SettlePrompt() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 60_000) * 60_000);
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);
  const due = useQuery(api.stayAlerts.settleDue, now ? { now } : "skip");
  const close = useMutation(api.stayAlerts.settleClose);
  const next = due?.[0];

  return (
    <MediaAskDialog
      ask={
        next
          ? {
              bookingId: next.bookingId,
              petId: next.petIds[0],
              petIds: next.petIds,
              petName: next.petName,
              date: next.date,
              slot: "Settled in",
              kind: "photo",
            }
          : null
      }
      title={next ? `How is ${next.petName} settling in?` : undefined}
      description={
        next
          ? `${next.petName} came in 45 minutes ago. Take a quick photo and it goes to the parent, so they know all is well.`
          : undefined
      }
      onClose={() => {
        if (next) void close({ bookingId: next.bookingId });
      }}
    />
  );
}
