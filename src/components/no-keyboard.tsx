"use client";

import { useEffect } from "react";

// Inputs that take typed text. Everything else (buttons, links, menus, tabs,
// checkboxes) is worked by tap or click only.
const NOT_TEXT = [
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "range",
  "color",
  "file",
];
const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !NOT_TEXT.includes(el.type)));

/** Tab inside a data-tab-boxes form: focus the next (or previous) typing box. */
function hop(e: KeyboardEvent): boolean {
  const form =
    e.target instanceof HTMLElement
      ? e.target.closest<HTMLElement>("[data-tab-boxes]")
      : null;
  if (!form) return false;
  e.preventDefault();
  e.stopImmediatePropagation();
  const boxes = [
    ...form.querySelectorAll<HTMLElement>("input, textarea"),
  ].filter(
    (el) =>
      typing(el) &&
      !(el as HTMLInputElement).disabled &&
      el.offsetParent !== null,
  );
  if (boxes.length === 0) return true;
  const at = boxes.indexOf(e.target as HTMLElement);
  const next =
    at === -1 ? 0 : (at + (e.shiftKey ? -1 : 1) + boxes.length) % boxes.length;
  boxes[next].focus();
  return true;
}

/**
 * The CRM is not run from the keyboard. Keys only type into text fields; Tab
 * never moves between things, and Enter, Space, Escape and the arrows do
 * nothing anywhere else. Browser shortcuts (with Cmd or Ctrl) are left alone.
 */
export function NoKeyboard() {
  useEffect(() => {
    const block = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) return;
      // The one exception: forms marked data-tab-boxes let Tab (and Shift+Tab)
      // hop between their typing boxes. Only boxes: buttons are still skipped.
      if (e.key === "Tab" && hop(e)) return;
      // The PIN pad takes numbers (and Backspace) from the keyboard.
      if (
        /^[0-9]$|^Backspace$/.test(e.key) &&
        !e.altKey &&
        document.querySelector("[data-pin-keys]")
      )
        return;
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
