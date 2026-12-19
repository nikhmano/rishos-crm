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
    const pinch = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    window.addEventListener("wheel", wheel, opts);
    window.addEventListener("keydown", keys, true);
    window.addEventListener("touchmove", pinch, opts);
    // Safari's own pinch events.
    window.addEventListener("gesturestart", stop, opts);
    window.addEventListener("gesturechange", stop, opts);
    return () => {
      window.removeEventListener("wheel", wheel, opts);
      window.removeEventListener("keydown", keys, true);
      window.removeEventListener("touchmove", pinch, opts);
      window.removeEventListener("gesturestart", stop, opts);
      window.removeEventListener("gesturechange", stop, opts);
    };
  }, []);
  return null;
}
