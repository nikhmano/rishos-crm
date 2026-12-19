"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Brand } from "@/components/brand";
import { Toaster } from "sonner";
import { NotifyCard } from "./notify";

/**
 * Frame for every parent screen: the light paper look, the logo, and the
 * check that this phone has a working link.
 */
export function ParentShell({ children }: { children: ReactNode }) {
  const me = useQuery(api.parent.me);
  const seen = useMutation(api.parent.seen);
  const marked = useRef(false);

  // Pop-ups render outside this tree, so the light look goes on <html>.
  useEffect(() => {
    const html = document.documentElement;
    const wasDark = html.classList.contains("dark");
    html.classList.remove("dark");
    html.classList.add("paper");
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      html.classList.remove("paper");
      if (wasDark) html.classList.add("dark");
    };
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
    <div className="paper flex min-h-[100dvh] flex-1 flex-col bg-app text-ink">
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col px-5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
        <header className="flex h-12 items-center">
          <Link
            href="/pet"
            aria-label="Home"
            className="rounded-[14px] outline-none focus-visible:ring-2 focus-visible:ring-sunflower/60"
          >
            <Brand />
          </Link>
        </header>
        {me === undefined ? null : me === null ? (
          <NoLink />
        ) : (
          <>
            {children}
            <NotifyCard />
          </>
        )}
      </div>
      <Toaster
        position="top-center"
        theme="light"
        offset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
        mobileOffset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
      />
    </div>
  );
}

/** No cookie, or the team turned the link off. */
function NoLink() {
  return (
    <main className="flex flex-1 flex-col justify-center py-10">
      <div className="relative size-20 overflow-hidden rounded-full border-4 border-white shadow-[0_6px_16px_-6px_rgb(11_25_60/0.35)]">
        <Image
          src="/photos/team/poornima.jpg"
          alt=""
          fill
          sizes="80px"
          className="object-cover object-top"
        />
      </div>
      <h1 className="mt-6 font-heading text-[30px] leading-[1.1] font-semibold tracking-[-0.03em] text-ink">
        We can&rsquo;t open your pets&rsquo; page from here.
      </h1>
      <p className="mt-3 max-w-[40ch] text-[16px] leading-relaxed text-ink-soft">
        Open the link we sent you on WhatsApp. If it stopped working, give us a
        call or message and we&rsquo;ll send a fresh one.
      </p>
    </main>
  );
}
