"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useMe } from "@/components/app/me";

// Small things each person's browser remembers about where they were, so the
// CRM opens where they left it: the last page, and the pill picked on a page.
// Kept on this device only, one set per team member.

const listeners = new Set<() => void>();
const listen = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private windows can refuse. Nothing is lost but the memory.
  }
  for (const fn of listeners) fn();
};

export const lastPageKey = (staffId: string) => `rpl:last:${staffId}`;

/** The page this person was on last, with its address bar extras, or null. */
export function lastPage(staffId: string): string | null {
  const at = read(lastPageKey(staffId));
  // Only ever a path inside the app.
  return at && /^\/[a-z]/.test(at) && !at.startsWith("//") ? at : null;
}
export const rememberPage = (staffId: string, at: string) =>
  write(lastPageKey(staffId), at);

/**
 * A choice that stays picked: like useState, but it is still there after
 * leaving the page, closing the app or signing out and in again.
 */
export function useKept<T extends string>(
  name: string,
  first: T,
  allowed: readonly T[],
): [T, (v: T) => void] {
  const key = `rpl:kept:${useMe().id}:${name}`;
  const saved = useSyncExternalStore(
    listen,
    () => read(key),
    () => null,
  );
  const value = allowed.find((a) => a === saved) ?? first;
  const set = useCallback((v: T) => write(key, v), [key]);
  return [value, set];
}
