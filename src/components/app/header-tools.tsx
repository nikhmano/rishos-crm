"use client";

import { useMe } from "./me";
import { QuickActions } from "./quick-actions";
import { RefreshButton } from "./refresh";

/** Refresh and New booking: the same two buttons in every page's header. */
export function HeaderTools() {
  if (useMe().access !== "admin") return null;
  return (
    <>
      <RefreshButton />
      <QuickActions />
    </>
  );
}
