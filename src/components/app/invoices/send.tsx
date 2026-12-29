"use client";

import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { cn } from "@/lib/utils";

/** One press sends the invoice to the parent's WhatsApp, once it is on. */
export function SendInvoice({
  id,
  className,
  short,
}: {
  id: string;
  className?: string;
  short?: boolean;
}) {
  const on = useQuery(api.invoiceSend.ready);
  const send = useAction(api.invoiceSend.toWhatsApp);
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      title={
        on === false
          ? "Sends once WhatsApp is connected"
          : "Send this invoice to their WhatsApp"
      }
      onClick={async () => {
        if (on === false)
          return void toast("WhatsApp isn't connected yet", {
            description: "Once it is, this button sends the invoice.",
          });
        setBusy(true);
        try {
          const { to } = await send({ id });
          toast(`Invoice sent to ${to} on WhatsApp`);
        } catch (err) {
          toast.error(errorText(err));
        }
        setBusy(false);
      }}
      className={cn(className, on === false && "opacity-60")}
    >
      <MessageCircle className="size-4" />
      {busy ? "Sending" : short ? "WhatsApp" : "Send on WhatsApp"}
    </button>
  );
}
