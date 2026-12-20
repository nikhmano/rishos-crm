"use client";

import { createContext, use, useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import { motion } from "motion/react";
import { Moving } from "@/components/still";
import { cn } from "@/lib/utils";
import { outline } from "./enquiries/shared";

export type RefreshTools = {
  /** Refresh in place: fresh data and the page drawn again (money spins). */
  refresh: () => void;
  /** A Refresh button is on screen; returns its goodbye. */
  register: () => () => void;
};

/** Given by the app shell. */
export const RefreshPage = createContext<RefreshTools>({
  refresh: () => {},
  register: () => () => {},
});

/** A small round-arrow button that refreshes the page in place. */
export function RefreshButton() {
  const { refresh, register } = use(RefreshPage);
  const [turns, setTurns] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(register, [register]);

  return (
    <span data-soft className="relative shrink-0">
      <button
        type="button"
        aria-label="Refresh"
        title="Refresh"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setTurns((t) => t + 1);
        }}
        className={cn(outline, "relative size-9 px-0 disabled:opacity-100")}
      >
        <Moving>
          <motion.span
            className="grid place-items-center"
            animate={{ rotate: turns * 360 }}
            transition={{ duration: 0.55, ease: [0.4, 0, 0.2, 1] }}
            // The page starts over once the arrow has gone round.
            onAnimationComplete={() => {
              if (!busy) return;
              setBusy(false);
              refresh();
            }}
          >
            <RotateCw className="size-4" />
          </motion.span>
        </Moving>
      </button>
    </span>
  );
}
