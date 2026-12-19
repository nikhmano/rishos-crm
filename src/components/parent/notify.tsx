"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Bell, Share, SquarePlus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { primary } from "@/components/app/enquiries/shared";
import { joinNames } from "./bits";

const LATER_KEY = "parent-notify-later";
const LATER_MS = 3 * 24 * 60 * 60 * 1000; // ask again in three days

type InstallPrompt = Event & { prompt: () => Promise<void> };
type Mode = "none" | "ask" | "ios" | "install";

function vapidKey(): Uint8Array<ArrayBuffer> | null {
  const raw = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!raw) return null;
  const b64 = (raw + "=".repeat((4 - (raw.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function subJson(sub: PushSubscription) {
  const j = sub.toJSON();
  return { endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" };
}

/**
 * One calm card at the bottom, at most. On an iPhone that hasn't added the
 * app to its Home Screen, push can't work yet, so it shows how to add it.
 * Otherwise it offers pings (the browser's own pop-up only comes after a
 * tap), and once those are on, it offers to install where the browser can.
 */
export function NotifyCard() {
  const me = useQuery(api.parent.me);
  const save = useMutation(api.parent.subscribe);
  const [mode, setMode] = useState<Mode>("none");
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const pushable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const later = Number(localStorage.getItem(LATER_KEY) ?? 0) > Date.now() - LATER_MS;

    let t: ReturnType<typeof setTimeout> | undefined;
    const show = (m: Mode) => {
      t = setTimeout(() => setMode(m), 900); // after the first paint settles
    };

    if (pushable && Notification.permission === "granted") {
      // Already allowed: make sure this phone is saved (keys can change).
      void navigator.serviceWorker.ready.then(async (reg) => {
        const key = vapidKey();
        if (!key) return;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
        await save(subJson(sub));
      }).catch(() => {});
    } else if (!later) {
      if (ios && !standalone) show("ios");
      else if (pushable && Notification.permission === "default") show("ask");
    }

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
      if (!later) setMode((m) => (m === "none" ? "install" : m));
    };
    const onInstalled = () => {
      setPrompt(null);
      setMode((m) => (m === "install" ? "none" : m));
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [save]);

  if (mode === "none" || !me) return null;
  const who = me.petNames.length > 0 ? joinNames(me.petNames.slice(0, 2)) : "your pet";
  const eats = me.petNames.length > 1 ? "eat" : "eats";

  const later = () => {
    localStorage.setItem(LATER_KEY, String(Date.now()));
    setMode("none");
  };

  const turnOn = async () => {
    setBusy(true);
    try {
      const answer = await Notification.requestPermission();
      if (answer !== "granted") {
        toast("No problem. You can still check here any time.");
        setMode("none");
        return;
      }
      const key = vapidKey();
      if (!key) throw new Error("Push isn't set up yet.");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      await save(subJson(sub));
      toast(`Done. We'll ping you when ${who} ${eats} or we send a photo.`);
      setMode(prompt ? "install" : "none");
    } catch {
      toast("That didn't work on this phone. Try again in a bit.");
      setMode("none");
    } finally {
      setBusy(false);
    }
  };

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    setPrompt(null);
    setMode("none");
  };

  return (
    <div
      role="dialog"
      aria-label={mode === "ask" ? "Turn on notifications" : "Add to Home Screen"}
      className="animate-in fade-in slide-in-from-bottom-2 fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-40 mx-auto max-w-[520px] rounded-[22px] border border-line bg-surface p-4 shadow-[0_24px_60px_-24px_rgb(6_14_32/0.45)] duration-300 motion-reduce:animate-none"
    >
      <div className="flex gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunflower/20 text-[#9a7400]">
          {mode === "ask" ? <Bell className="size-[18px]" /> : <SquarePlus className="size-[18px]" />}
        </span>
        <div className="min-w-0">
          {mode === "ask" && (
            <>
              <p className="text-[15px] font-semibold text-ink">{`Get a ping when ${who} ${eats} or we send a photo`}</p>
              <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">Only for your pets. Nothing else, no ads.</p>
            </>
          )}
          {mode === "ios" && (
            <>
              <p className="text-[15px] font-semibold text-ink">Add us to your Home Screen</p>
              <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">
                Tap <Share className="mb-0.5 inline size-3.5" aria-label="Share" /> in Safari, then{" "}
                <span className="font-medium text-ink">Add to Home Screen</span>. Open it from there and we can ping you when {who} {eats} or we send a photo.
              </p>
            </>
          )}
          {mode === "install" && (
            <>
              <p className="text-[15px] font-semibold text-ink">Keep us on your Home Screen</p>
              <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">{`One tap to see how ${who} is doing.`}</p>
            </>
          )}
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={later}
          className="h-10 cursor-pointer rounded-xl px-4 text-[14px] font-medium text-ink-soft transition-colors hover:text-ink"
        >
          {mode === "ios" ? "Got it" : "Not now"}
        </button>
        {mode === "ask" && (
          <button type="button" disabled={busy} onClick={() => void turnOn()} className={primary}>
            Turn on
          </button>
        )}
        {mode === "install" && (
          <button type="button" onClick={() => void install()} className={primary}>
            Add it
          </button>
        )}
      </div>
    </div>
  );
}
