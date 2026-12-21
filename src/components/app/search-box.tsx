"use client";

import { useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Sparkles } from "lucide-react";
import { Moving } from "@/components/still";
import { cn } from "@/lib/utils";

/**
 * The search box from Customers, used on every list. Small until clicked,
 * then it opens wider with a glowing gradient ring.
 */
export function SearchBox({
  value,
  onChange,
  label,
  hint,
  ai,
  panel,
  onFocusChange,
  narrow = 210,
  wide = 360,
  full,
  left,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  /** Read out by screen readers. */
  label: string;
  /** Placeholder once it's open. */
  hint: string;
  /** The little AI badge, for searches that understand sentences. */
  ai?: boolean;
  /** Floats under the box, e.g. search ideas. */
  panel?: ReactNode;
  onFocusChange?: (focused: boolean) => void;
  narrow?: number;
  wide?: number;
  /** Takes the whole width it's given instead of growing. */
  full?: boolean;
  /**
   * Opens from its left edge (Customers, where it has its own line). By
   * default it keeps its full open width reserved and grows leftwards into
   * it, so nothing beside it ever moves.
   */
  left?: boolean;
  className?: string;
}) {
  const [focused, setFocused] = useState(false);
  const open = focused || value !== "";
  const focus = (on: boolean) => {
    setFocused(on);
    onFocusChange?.(on);
  };

  return (
    <div
      className={cn(
        "relative h-10",
        full ? "w-full" : left ? "w-fit" : "flex max-w-full justify-end",
        className,
      )}
      style={full || left ? undefined : { width: wide }}
    >
      <Moving>
        <motion.label
          initial={false}
          animate={full ? undefined : { width: open ? wide : narrow }}
          transition={{ type: "spring", stiffness: 320, damping: 30 }}
          className={cn(
            "relative block max-w-[calc(100vw-2rem)] rounded-full p-px transition-shadow",
            open
              ? "bg-gradient-to-r from-sunflower via-[#f59e5b] to-terracotta shadow-[0_0_32px_-6px_rgba(242,194,48,0.65)]"
              : "bg-line",
          )}
        >
          <span className="sr-only">{label}</span>
          <Sparkles
            className={cn(
              "pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2",
              open ? "text-sunflower" : "text-ink-soft",
            )}
          />
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => focus(true)}
            onBlur={() => focus(false)}
            placeholder={open ? hint : "Search"}
            className={cn(
              "h-10 w-full rounded-full bg-app pl-10 text-[13.5px] text-ink outline-none placeholder:text-[#7a7a82]",
              ai ? "pr-14" : "pr-4",
            )}
          />
          {ai && (
            <span
              aria-hidden
              className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-gradient-to-r from-sunflower to-terracotta px-2 py-0.5 text-[10.5px] font-bold tracking-wide text-black"
            >
              AI
            </span>
          )}
        </motion.label>
      </Moving>
      {panel}
    </div>
  );
}
