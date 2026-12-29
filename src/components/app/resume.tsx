"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { lastPage, rememberPage } from "@/lib/kept";
import { openerFor } from "@/lib/staff";
import { useMe } from "./me";

const OPENED = "rpl:opened";

/**
 * Opens the CRM where this person left it. Every page they visit is noted;
 * the first time the app opens in a tab on Home, it goes back to that page.
 */
function Watch() {
  const me = useMe();
  const router = useRouter();
  const path = usePathname();
  const query = useSearchParams().toString();
  const at = query ? `${path}?${query}` : path;
  const started = useRef(false);

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      let fresh = false;
      try {
        fresh = !sessionStorage.getItem(OPENED);
        sessionStorage.setItem(OPENED, "1");
      } catch {
        // No memory in this window: stay on the page that opened.
      }
      // Some people always start on one page, even if they never logged out.
      const opener = openerFor(me);
      if (fresh && opener) {
        if (path !== opener) router.replace(opener);
        return;
      }
      const last = lastPage(me.id);
      if (fresh && path === "/home" && last && last !== at) {
        router.replace(last);
        return;
      }
    }
    rememberPage(me.id, at);
  }, [at, path, me, router]);
  return null;
}

export function Resume() {
  return (
    <Suspense fallback={null}>
      <Watch />
    </Suspense>
  );
}
