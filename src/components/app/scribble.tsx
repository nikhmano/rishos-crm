import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A handwritten aside, like the note next to the money on Home. */
export function Scribble({
  children,
  className,
  tone = "soft",
  tilt = -2,
}: {
  children: ReactNode;
  className?: string;
  /** Soft grey, or brand yellow for the one note that matters most. */
  tone?: "soft" | "sun" | "ink";
  /** Degrees; a little crooked reads as written by hand. */
  tilt?: number;
  /** Kept so existing callers still compile; notes no longer animate. */
  delay?: number;
}) {
  return (
    <span
      className={cn(
        "inline-block font-hand leading-[1] font-medium tracking-normal whitespace-nowrap",
        tone === "sun"
          ? "text-sunflower"
          : tone === "ink"
            ? "text-ink"
            : "text-ink-soft",
        className ?? "text-[24px]",
      )}
      style={{ rotate: `${tilt}deg` }}
    >
      {children}
    </span>
  );
}
