"use client";

import { useEffect } from "react";

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  t.closest("input, textarea, [contenteditable='true']") !== null;

// Kennel-board bars are dragged between kennels. That drag carries only an id.
const boardDrag = (e: Event) =>
  e.type === "dragstart" &&
  e.target instanceof HTMLElement &&
  e.target.closest("[data-drag]") !== null;

/**
 * Blocks copy, cut, drag and the right-click menu everywhere except inside a
 * typing box. Pairs with `user-select: none` in globals.css. Owner's rule:
 * nothing in the app is copyable until he says otherwise.
 */
export function NoCopy() {
  useEffect(() => {
    const block = (e: Event) => {
      if (!typing(e.target) && !boardDrag(e)) e.preventDefault();
    };
    const events = ["copy", "cut", "dragstart", "contextmenu"] as const;
    for (const name of events) document.addEventListener(name, block);
    return () => {
      for (const name of events) document.removeEventListener(name, block);
    };
  }, []);
  return null;
}
