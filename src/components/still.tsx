"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";

// CSS transitions, keyframe animations (fades, pulses, spinners) and smooth
// scrolling, off for the whole page while a staff screen is open.
const NO_MOTION = `*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}`;

/**
 * Nothing on staff screens moves. Motion animations inside jump straight to
 * where they'd end, and the style (sent with the page, so nothing fades in
 * even for a moment) stops every CSS transition and animation. The one
 * exception is money figures, which spin in: see <Moving>.
 * The parent app doesn't render this and keeps its own.
 */
export function Still({ children }: { children: ReactNode }) {
  return (
    <MotionConfig skipAnimations>
      <style href="no-motion" precedence="high">
        {NO_MOTION}
      </style>
      {children}
    </MotionConfig>
  );
}

/** Lets the Motion animations inside run, within a <Still> screen. */
export function Moving({ children }: { children: ReactNode }) {
  return <MotionConfig skipAnimations={false}>{children}</MotionConfig>;
}
