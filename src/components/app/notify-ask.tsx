"use client";

import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { Bell } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { primary } from "./enquiries/shared";

const SKIP_KEY = "notify-later";

/**
 * Asks for notifications when the app opens. Browsers only show their own
 * permission pop-up after a tap (an iPhone insists on it), so this card asks
 * first and the tap brings up the real one. Shown until they answer; "Not now"
 * hides it for this visit.
 */
/** Saves this phone for push, so the team can be pinged later. Quietly skips if push isn't set up. */
async function savePush(
  save: (a: {
    endpoint: string;
    p256dh: string;
    auth: string;
  }) => Promise<unknown>,
) {
  const raw = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!raw || !("PushManager" in window)) return;
  const b64 = (raw + "=".repeat((4 - (raw.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const key = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    }));
  const j = sub.toJSON();
  await save({
    endpoint: sub.endpoint,
    p256dh: j.keys?.p256dh ?? "",
    auth: j.keys?.auth ?? "",
  });
}

export function NotifyAsk() {
  const [show, setShow] = useState(false);
  const save = useMutation(api.pushData.saveStaff);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
      if ("Notification" in window && Notification.permission === "granted") {
        savePush(save).catch(() => {});
      }
    }
    if (
      "Notification" in window &&
      Notification.permission === "default" &&
      !sessionStorage.getItem(SKIP_KEY)
    ) {
      // A beat after opening, so it doesn't land on top of the first paint.
      const t = setTimeout(() => setShow(true), 800);
      return () => clearTimeout(t);
    }
  }, [save]);

  if (!show) return null;

  const allow = async () => {
    setShow(false);
    if ((await Notification.requestPermission()) === "granted") {
      await savePush(save).catch(() => {});
    }
  };
  const later = () => {
    sessionStorage.setItem(SKIP_KEY, "1");
    setShow(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Turn on notifications"
      className="animate-in print:hidden fade-in slide-in-from-bottom-2 fixed inset-x-3 bottom-[calc(var(--bottom-bar)+0.75rem)] z-40 rounded-3xl border border-white/10 bg-[#141a22]/70 p-4 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.8)] backdrop-blur-2xl duration-300 motion-reduce:animate-none md:inset-x-auto md:right-6 md:bottom-6 md:w-[380px]"
    >
      <div className="flex gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunflower/15 text-sunflower">
          <Bell className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-ink">
            Turn on notifications
          </p>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">
            So you hear about new enquiries, payments and tasks without opening
            the app.
          </p>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={later}
          className="h-10 cursor-pointer rounded-xl px-4 text-[14px] font-medium text-ink-soft transition-colors hover:text-ink"
        >
          Not now
        </button>
        <button type="button" onClick={() => void allow()} className={primary}>
          Turn on
        </button>
      </div>
    </div>
  );
}
