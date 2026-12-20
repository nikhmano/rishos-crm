"use client";

import { motion } from "motion/react";

/*
 * The yellow dotted ring that sits on whatever a form needs filled in next,
 * and the quick scroll that brings it to the middle. Used by Add booking and
 * New enquiry. Mark the part with NEXT (or FILL / RING) and drop <Ants /> in.
 */

// Padding pulled back out with a negative margin: the dotted ring gets room
// around the text without anything on the form moving.
export const NEXT = "is-next relative -m-2.5 rounded-2xl p-2.5";
/** The same, inside the Discount and Partial payment boxes. */
export const FILL = "is-next relative -m-2.5 rounded-2xl p-2.5";
/** For something that's already a box (the nights, an amount). */
export const RING = "relative";

/**
 * Scrolls the form so the part marked "is-next" sits in the middle of the
 * box. It waits a moment, so a box that's still growing open has its size.
 */
// Where the ring was last, so only the box just filled lets go of the cursor.
let lastRing: HTMLElement | null = null;

export function scrollToNext() {
  let frame = 0;
  const id = setTimeout(() => {
    const el = document.querySelector<HTMLElement>(".is-next");
    // A box to type in gets the cursor, so typing goes straight there.
    const typing = el?.querySelector<HTMLInputElement>(
      'input:not([type="hidden"]):not([readonly]), textarea',
    );
    const now = document.activeElement;
    if (typing && !el!.contains(now)) typing.focus({ preventScroll: true });
    // Nothing to type in the ring (Yes / No, Dog / Cat): the box just
    // filled lets go, so no more typing lands there.
    // Only the box the ring was just on: one clicked elsewhere is left be.
    else if (
      !typing &&
      now instanceof HTMLElement &&
      now.matches("input, textarea") &&
      !el?.contains(now) &&
      lastRing?.isConnected &&
      lastRing.contains(now)
    )
      now.blur();
    lastRing = el;
    let box = el?.parentElement ?? null;
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY))
      box = box.parentElement;
    if (!el || !box) return;
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const from = box.scrollTop;
    const to = Math.max(
      0,
      Math.min(
        box.scrollHeight - box.clientHeight,
        from + (a.top - b.top) - (b.height - a.height) / 2,
      ),
    );
    if (Math.abs(to - from) < 2) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      box.scrollTop = to;
      return;
    }
    // A quick glide, faster than the browser's own smooth scroll.
    const start = performance.now();
    const MS = 220;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / MS);
      box.scrollTop = from + (to - from) * (1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }, 120);
  return () => {
    clearTimeout(id);
    cancelAnimationFrame(frame);
  };
}

/**
 * The yellow dotted ring around what to fill in next. The dots keep
 * travelling round it, so the eye is pulled there.
 */
export function Ants({ out = 0 }: { out?: number }) {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute z-10 overflow-visible text-sunflower"
      style={{
        top: -out,
        left: -out,
        width: `calc(100% + ${out * 2}px)`,
        height: `calc(100% + ${out * 2}px)`,
      }}
    >
      <motion.rect
        x={1}
        y={1}
        rx={16}
        style={{ width: "calc(100% - 2px)", height: "calc(100% - 2px)" }}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeDasharray="1 7"
        animate={{ strokeDashoffset: [0, -16] }}
        transition={{ duration: 0.6, repeat: Infinity, ease: "linear" }}
      />
    </svg>
  );
}

/**
 * For a form's onMouseDown: a click on empty space (not on a field, button
 * or link) doesn't take the cursor out of the box being typed in.
 */
export function keepFocus(e: React.MouseEvent) {
  const t = e.target as HTMLElement;
  if (
    t.closest(
      "input, textarea, select, button, a, label, [role], [tabindex], [contenteditable]",
    )
  )
    return;
  e.preventDefault();
}
