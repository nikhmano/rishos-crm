"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Smartphone } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { outline } from "../enquiries/shared";
import { small } from "./shared";

function ago(ms: number): string {
  const mins = Math.round((Date.now() - ms) / 60_000);
  if (mins < 60) return "just now";
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

/**
 * Makes a fresh private link and opens WhatsApp with it written out, ready
 * to send. Used on the customer page and at the top of a chat.
 */
export function useSendAppLink() {
  const create = useMutation(api.parentLinks.create);
  return async ({
    customerId,
    name,
    phone,
    pets,
  }: {
    customerId: Id<"customers">;
    name: string;
    phone: string;
    pets: string[];
  }) => {
    // Opened before the await, so the phone doesn't treat it as a pop-up.
    const tab = window.open("", "_blank");
    try {
      const token = await create({ customerId });
      const link = `${window.location.origin}/p/${token}`;
      const first = name.trim().split(/\s+/)[0];
      const who =
        pets.length === 0
          ? "your pet"
          : pets.length === 1
            ? pets[0]
            : `${pets.slice(0, -1).join(", ")} and ${pets[pets.length - 1]}`;
      const text = `Hi ${first}, this is Risho's Paw Lounge. Here's your own page for ${who}: meals, walks, photos and videos from the team, live while they stay with us.\n\n${link}\n\nOpen it once and add it to your Home Screen. Please keep the link to yourself, it opens your page without a password.`;
      const wa = `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
      if (tab) tab.location.href = wa;
      else window.location.href = wa;
    } catch (err) {
      tab?.close();
      throw err;
    }
  };
}

/**
 * The pet parent's app: send them their private link on WhatsApp, or turn
 * their access off. Each tap makes a new link; earlier ones keep working
 * until access is turned off.
 */
export function AppLink({
  customerId,
  name,
  phone,
  pets,
}: {
  customerId: Id<"customers">;
  name: string;
  phone: string;
  pets: string[];
}) {
  const status = useQuery(api.parentLinks.status, { customerId });
  const sendLink = useSendAppLink();
  const revoke = useMutation(api.parentLinks.revoke);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);

  const send = async () => {
    setBusy(true);
    try {
      await sendLink({ customerId, name, phone, pets });
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const off = async () => {
    setBusy(true);
    try {
      await revoke({ customerId });
      setSure(false);
      toast("App access turned off. Their old links won't open any more.");
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const line =
    status === undefined
      ? " "
      : !status.active
        ? "Not sent yet. They see their pets, today's care and your photos, never bills."
        : status.lastSeenAt
          ? `Last opened ${ago(status.lastSeenAt)}.`
          : `Link sent ${ago(status.sentAt!)}, not opened yet.`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[12.5px] text-ink-soft">Parent app</p>
        <p className="mt-0.5 text-[14px] text-ink">{line}</p>
      </div>
      <div className="flex gap-2">
        {status?.active &&
          (sure ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void off()}
              className={small}
            >
              Yes, turn off
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSure(true)}
              className={small}
            >
              Turn off app access
            </button>
          ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => void send()}
          className={outline}
        >
          <Smartphone className="size-3.5" />
          {status?.active ? "Send again" : "Send app link"}
        </button>
      </div>
    </div>
  );
}
