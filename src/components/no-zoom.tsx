"use client";

import { useEffect } from "react";

/**
 * The page stays at its own size: no pinch zoom, no double-tap zoom, and no
 * Ctrl or Cmd with + / - / 0 or the scroll wheel. The viewport tag asks for
 * the same, but iPhone Safari ignores it, so this backs it up.
 */
export function NoZoom() {
  useEffect(() => {
    const opts = { passive: false, capture: true } as const;
    const stop = (e: Event) => e.preventDefault();
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    };
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ["+", "=", "-", "_", "0"].includes(e.key))
        e.preventDefault();
    };
    window.addEventListener("wheel", wheel, opts);
    window.addEventListener("keydown", keys, true);
    // Pinch on phones is stopped by touch-action in globals.css. No touchmove
    // listener here: a blocking one makes the phone wait on every scroll.
    // Safari's own pinch events (these fire only on a pinch, never a scroll).
    window.addEventListener("gesturestart", stop, opts);
    window.addEventListener("gesturechange", stop, opts);
    return () => {
      window.removeEventListener("wheel", wheel, opts);
      window.removeEventListener("keydown", keys, true);
      window.removeEventListener("gesturestart", stop, opts);
      window.removeEventListener("gesturechange", stop, opts);
    };
  }, []);
  return null;
}
