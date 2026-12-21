"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Moving } from "@/components/still";
import { useTapped } from "@/lib/use-tapped";
import { cn } from "@/lib/utils";

/**
 * Filter chips in a rounded bar with the yellow pill that slides to the
 * one picked. The pill sits still on page load and only slides after a tap.
 */
export function PillFilter<T extends string>({
  items,
  value,
  onChange,
  id,
  label,
  className,
}: {
  items: { value: T; label: string; extra?: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  /** Unique per page, so pills on different bars never jump between them. */
  id: string;
  label: string;
  className?: string;
}) {
  const { slide, tap } = useTapped();
  return (
    <Moving>
      <div
        role="radiogroup"
        aria-label={label}
        className={cn(
          "flex w-fit max-w-full flex-wrap gap-1 rounded-full border border-line bg-surface/50 p-1",
          className,
        )}
      >
        {items.map((it) => {
          const on = it.value === value;
          return (
            <button
              key={it.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                tap();
                onChange(it.value);
              }}
              className={cn(
                "relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap",
                on ? "text-black" : "text-ink-soft hover:text-ink",
              )}
            >
              {on && (
                <motion.span
                  layoutId={id}
                  transition={slide}
                  className="absolute inset-0 rounded-full bg-sunflower"
                />
              )}
              <span className="relative">{it.label}</span>
              {it.extra !== undefined && it.extra !== "" && (
                <span
                  className={cn(
                    "relative tabular-nums",
                    on ? "text-black/60" : "text-ink-soft",
                  )}
                >
                  {it.extra}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Moving>
  );
}
