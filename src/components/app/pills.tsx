"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Box = { x: number; y: number; width: number; height: number };

// The pill is three pieces: two round ends and a middle that stretches.
// That way a slide to a wider or narrower choice is transforms only, which
// the browser runs off the main thread, so it stays smooth while the page
// below is busy swapping its cards.
const MID = 100;
const shapes = (b: Box) => {
  const r = b.height / 2;
  return [
    `translate(${b.x}px, ${b.y}px)`,
    `translate(${b.x + r - 1}px, ${b.y}px) scaleX(${Math.max(b.width - 2 * r + 2, 0) / MID})`,
    `translate(${b.x + b.width - r}px, ${b.y}px)`,
  ];
};

/**
 * A row of choices with a yellow pill that slides to the one picked.
 */
export function Pills<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const parts = useRef<(HTMLSpanElement | null)[]>([]);
  const [box, setBox] = useState<Box | null>(null);
  // Sits still when the page opens; slides only once someone picks.
  const slide = useRef(false);
  const at = useRef("");
  // The counts change the buttons' widths, so they are part of what to watch.
  const shape = options.map((o) => `${o.label}${o.count ?? ""}`).join("|");

  useLayoutEffect(() => {
    const place = () => {
      const el = wrap.current?.querySelector<HTMLElement>(
        '[aria-checked="true"]',
      );
      if (!el) return;
      const next = {
        x: el.offsetLeft,
        y: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      };
      const to = shapes(next);
      // Same place as before (the size watcher also calls this): leave it be.
      if (to.join() === at.current) return;
      at.current = to.join();
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      parts.current.forEach((part, i) => {
        if (!part) return;
        // Where it is right now, even if it was still on its way somewhere.
        const from = getComputedStyle(part).transform;
        part.getAnimations().forEach((a) => a.cancel());
        part.style.transform = to[i];
        if (slide.current && !calm && from !== "none")
          part.animate([{ transform: from }, { transform: to[i] }], {
            duration: 320,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          });
      });
      slide.current = false;
      setBox(next);
    };
    place();
    const ro = new ResizeObserver(place);
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [value, shape]);

  const h = box?.height ?? 32;
  const piece =
    "pointer-events-none absolute top-0 left-0 bg-sunflower will-change-transform";

  return (
    <div
      ref={wrap}
      role="radiogroup"
      aria-label={label}
      className={cn(
        "relative flex w-fit flex-wrap gap-1 rounded-full border border-white/10 bg-white/[0.06] p-1",
        className,
      )}
    >
      <span
        aria-hidden
        ref={(el) => {
          parts.current[0] = el;
        }}
        className={piece}
        style={{
          width: h / 2,
          height: h,
          borderRadius: `${h}px 0 0 ${h}px`,
          opacity: box ? 1 : 0,
        }}
      />
      <span
        aria-hidden
        ref={(el) => {
          parts.current[1] = el;
        }}
        className={piece}
        style={{
          width: MID,
          height: h,
          transformOrigin: "0 0",
          opacity: box ? 1 : 0,
        }}
      />
      <span
        aria-hidden
        ref={(el) => {
          parts.current[2] = el;
        }}
        className={piece}
        style={{
          width: h / 2,
          height: h,
          borderRadius: `0 ${h}px ${h}px 0`,
          opacity: box ? 1 : 0,
        }}
      />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              slide.current = true;
              onChange(o.value);
            }}
            className={cn(
              "relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap",
              on ? "text-black" : "text-ink-soft hover:text-ink",
            )}
          >
            {o.label}
            {o.count !== undefined && (
              <span
                className={cn(
                  "min-w-[1ch] tabular-nums",
                  on ? "text-black/60" : "text-ink-soft",
                )}
              >
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
