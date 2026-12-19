import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 767px)";

const subscribe = (on: () => void) => {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", on);
  return () => mq.removeEventListener("change", on);
};

/** True on phone-width screens, the same break the bottom tab bar uses. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
