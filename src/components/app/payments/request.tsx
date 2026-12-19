"use client";

import { useMutation, useQuery } from "convex/react";
import { Check, LoaderCircle, MessageCircle } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { formatPhone } from "../kit";
import { primary, quiet } from "../enquiries/shared";
import { useSendForm } from "../../sheet/use-send-form";

/**
 * Waits for a Razorpay QR code or payment link to be paid. Razorpay is asked
 * every few seconds on the server, so this just watches the request.
 */
export function PayRequest({
  id,
  who,
  pets,
  onBack,
  onDone,
}: {
  id: Id<"payRequests">;
  who: string;
  pets: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const r = useQuery(api.razorpay.get, { id });
  const cancel = useMutation(api.razorpay.cancel);
  const sendForm = useSendForm();

  if (r === undefined || r === null) {
    return <Centre>{r === null ? "That request is gone." : null}</Centre>;
  }
  const amount = formatInr(r.amountPaise);

  if (r.status === "paid") {
    return (
      <Shell
        footer={
          <>
            {r.bookingId && (
              <button
                type="button"
                onClick={() => r.bookingId && void sendForm(r.bookingId)}
                className={quiet}
              >
                <MessageCircle className="size-4" />
                Send admission form
              </button>
            )}
            <button type="button" onClick={onDone} className={cn(primary, "min-w-32")}>
              Done
            </button>
          </>
        }
      >
        <div className="flex flex-col items-center pt-10 text-center">
          <span className="grid size-16 place-items-center rounded-full bg-lawn/15 text-lawn animate-[pop_360ms_cubic-bezier(0.16,1,0.3,1)]">
            <Check className="size-8" strokeWidth={2.5} />
          </span>
          <p className="mt-5 font-heading text-[28px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
            {amount}
          </p>
          <p className="mt-1 text-[14px] text-ink-soft">
            Paid by {who}. Saved in Payments.
          </p>
        </div>
        <Lines items={r.items} />
      </Shell>
    );
  }

  if (r.status === "failed" || r.status === "closed") {
    return (
      <Shell
        footer={
          <>
            <button type="button" onClick={onDone} className={quiet}>
              Close
            </button>
            <button type="button" onClick={onBack} className={cn(primary, "min-w-32")}>
              Try again
            </button>
          </>
        }
      >
        <div className="pt-10 text-center">
          <p className="text-[16px] font-medium text-ink">
            {r.status === "failed"
              ? "Razorpay couldn't make it"
              : r.kind === "qr"
                ? "QR code closed"
                : "Link cancelled"}
          </p>
          <p className="mx-auto mt-1.5 max-w-xs text-[13.5px] text-ink-soft">
            {r.status === "failed"
              ? r.error
              : "Nothing was paid on it. Make a new one if they still want to pay."}
          </p>
        </div>
      </Shell>
    );
  }

  const waiting = r.status === "waiting";
  const stop = () => {
    void cancel({ id });
    onBack();
  };
  const whatsapp =
    r.kind === "link" && r.url && r.sentTo
      ? `https://wa.me/91${r.sentTo.phone}?text=${encodeURIComponent(
          `Hi ${who}, here's the payment link for ${pets} at Risho's Paw Lounge. Amount ${amount}.\n${r.url}`,
        )}`
      : null;

  return (
    <Shell
      footer={
        <button type="button" onClick={stop} className={quiet}>
          {r.kind === "qr" ? "Cancel QR code" : "Cancel link"}
        </button>
      }
    >
      <div className="flex flex-col items-center pt-4 text-center">
        <p className="font-heading text-[30px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
          {amount}
        </p>
        <p className="mt-0.5 text-[13.5px] text-ink-soft">
          {who}, {pets}
        </p>

        {r.kind === "qr" ? (
          <div className="mt-6 grid size-64 place-items-center overflow-hidden rounded-2xl bg-white">
            {waiting && r.url ? (
              // Razorpay's own QR image, made for this exact amount.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={r.url}
                alt={`UPI QR code for ${amount}`}
                draggable={false}
                className="size-full object-contain"
              />
            ) : (
              <LoaderCircle className="size-6 animate-spin text-[#8a93a6]" />
            )}
          </div>
        ) : (
          <div className="mt-6 w-full rounded-2xl border border-line px-5 py-5 text-left">
            {waiting ? (
              <>
                <p className="text-[14.5px] font-medium text-ink">
                  Payment link sent
                </p>
                <p className="mt-1 text-[13.5px] text-ink-soft">
                  Razorpay texted it to {formatPhone(r.sentTo!.phone)}
                  {r.sentTo!.email ? ` and emailed ${r.sentTo!.email}` : ""}.
                </p>
                {whatsapp && (
                  <a
                    href={whatsapp}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      "mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-[14px] font-medium text-ink transition-colors hover:bg-surface-2",
                    )}
                  >
                    <MessageCircle className="size-4 text-lawn" />
                    Send on WhatsApp
                  </a>
                )}
              </>
            ) : (
              <p className="flex items-center gap-2 text-[14px] text-ink-soft">
                <LoaderCircle className="size-4 animate-spin" />
                Making the link
              </p>
            )}
          </div>
        )}

        <p className="mt-5 flex items-center gap-2 text-[13.5px] text-ink-soft">
          <span className="relative flex size-2">
            <span className="absolute inset-0 animate-ping rounded-full bg-sunflower/60" />
            <span className="relative size-2 rounded-full bg-sunflower" />
          </span>
          {r.kind === "qr"
            ? "Waiting for them to scan and pay"
            : "Waiting for them to pay"}
        </p>
        <p className="mt-1 text-[12.5px] text-ink-soft/80">
          Keep this open. It turns to Paid on its own.
        </p>
      </div>
      <Lines items={r.items} />
    </Shell>
  );
}

function Lines({
  items,
}: {
  items: { itemId: string; name: string; qty: number; amountPaise: number }[];
}) {
  return (
    <ul className="mt-8 grid gap-1.5 border-t border-line pt-4">
      {items.map((l) => (
        <li
          key={l.itemId}
          className="flex justify-between gap-4 text-[13.5px] text-ink-soft"
        >
          <span className="truncate">
            {l.name}
            {l.qty > 1 ? ` × ${l.qty}` : ""}
          </span>
          <span className="shrink-0 tabular-nums">
            {l.amountPaise < 0
              ? `−${formatInr(-l.amountPaise)}`
              : formatInr(l.amountPaise)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Shell({
  children,
  footer,
}: {
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8">{children}</div>
      <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
        {footer}
      </div>
    </div>
  );
}

function Centre({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid h-full place-items-center text-[14px] text-ink-soft">
      {children ?? <LoaderCircle className="size-5 animate-spin" />}
    </div>
  );
}
