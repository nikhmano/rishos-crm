"use client";

import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { formMessage, openWhatsApp } from "./share";

/** Sends a paid stay's admission form links to the pet parent on WhatsApp. */
export function useSendForm() {
  const share = useMutation(api.sheets.share);
  return async (bookingId: Id<"bookings">) => {
    // Open the tab now, while the tap still counts, so the browser allows it.
    const tab = window.open("", "_blank");
    try {
      const r = await share({ bookingId });
      const url = `https://wa.me/91${r.phone}?text=${encodeURIComponent(formMessage(r.owner, r.pets))}`;
      if (tab) tab.location.href = url;
      else openWhatsApp(r.phone, formMessage(r.owner, r.pets));
    } catch (err) {
      tab?.close();
      toast.error(errorText(err));
    }
  };
}
