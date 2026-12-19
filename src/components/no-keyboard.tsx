"use client";

import { useEffect } from "react";

// Inputs that take typed text. Everything else (buttons, links, menus, tabs,
// checkboxes) is worked by tap or click only.
const NOT_TEXT = ["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"];
const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !NOT_TEXT.includes(el.type)));

/**
 * The CRM is not run from the keyboard. Keys only type into text fields; Tab
 * never moves between things, and Enter, Space, Escape and the arrows do
 * nothing anywhere else. Browser shortcuts (with Cmd or Ctrl) are left alone.
 */
export function NoKeyboard() {
  useEffect(() => {
    const block = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) return;
      if (e.key === "Tab" || !typing(e.target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", block, true);
    return () => window.removeEventListener("keydown", block, true);
  }, []);
  return null;
}
