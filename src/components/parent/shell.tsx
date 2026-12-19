"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Brand } from "@/components/brand";
import { Toaster } from "sonner";
import {
  GateFrame,
  InstallGate,
  isPhone,
  NotifyGate,
  ParentSignIn,
  canPush,
  isStandalone,
  useBrowser,
  useSavePush,
} from "./gate";

// Testing on a computer: lets the install step be skipped on this tab.
const SKIP_KEY = "parent-skip-install";

/**
 * Frame for every parent screen: the team app's dark look, the logo, and the
 * check that this phone has a working link.
 */
export function ParentShell({ children }: { children: ReactNode }) {
  const me = useQuery(api.parent.me);
  const seen = useMutation(api.parent.seen);
  const marked = useRef(false);
  const savePush = useSavePush();
  // Null on the server, so nothing flashes before the first look at this phone.
  const [skipped, setSkipped] = useState(false);
  const opened = useBrowser<boolean | null>(
    () =>
      isStandalone() ||
      // Only phones must install it; a computer can use the browser.
      !isPhone() ||
      (process.env.NODE_ENV === "development" &&
        sessionStorage.getItem(SKIP_KEY) === "1"),
    null,
  );
  const installed = opened === null ? null : opened || skipped;
  const skippedTest =
    process.env.NODE_ENV === "development" &&
    (skipped || opened === true) &&
    !isStandalone();
  // Pings must be on. Phones that can't do them at all are let through.
  const [turnedOn, setTurnedOn] = useState(false);
  const allowed = useBrowser<boolean | null>(
    () => !canPush() || Notification.permission === "granted",
    null,
  );
  // On this computer only, the same testing skip lets the app open without pings.
  const notified = allowed === null ? null : allowed || turnedOn || skippedTest;
  // Already allowed: make sure this phone is saved, since keys can change.
  useEffect(() => {
    if (me && allowed && canPush()) void savePush().catch(() => {});
  }, [me, allowed, savePush]);

  // Same dark look as the team's app.
  useEffect(() => {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  useEffect(() => {
    if (me && !marked.current) {
      marked.current = true;
      // Opened from the Home Screen, not a browser tab: the app is installed.
      const app =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      seen({ app }).catch(() => {});
    }
  }, [me, seen]);

  return (
    <div className="dark flex min-h-[100dvh] flex-1 flex-col bg-app text-ink">
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col px-5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
        <header className="flex h-12 items-center">
          <Link
            href="/pet"
            aria-label="Home"
            className="rounded-[14px] outline-none focus-visible:ring-2 focus-visible:ring-sunflower/60"
          >
            <Brand tone="light" />
          </Link>
        </header>
        {installed === null ? null : !installed ? (
          <GateFrame>
            <InstallGate
              onSkip={
                process.env.NODE_ENV === "development"
                  ? () => {
                      sessionStorage.setItem(SKIP_KEY, "1");
                      setSkipped(true);
                    }
                  : undefined
              }
            />
          </GateFrame>
        ) : me === undefined ? null : me === null ? (
          <GateFrame>
            <ParentSignIn />
          </GateFrame>
        ) : notified === null ? null : !notified ? (
          <GateFrame>
            <NotifyGate onOn={() => setTurnedOn(true)} />
          </GateFrame>
        ) : (
          children
        )}
      </div>
      <Toaster
        position="top-center"
        theme="dark"
        offset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
        mobileOffset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
      />
    </div>
  );
}
