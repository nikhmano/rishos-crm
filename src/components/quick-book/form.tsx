"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useAction } from "convex/react";
import { Check, Lock } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { digits } from "@/convex/lib/bookingForm";
import {
  BOARD_SIZES,
  OPTION_ASK,
  QUICK_PAY,
  QUICK_TIMES,
  SERVICES,
  clock,
  needsSize,
  optionPrice,
  optionsFor,
  quickProblems,
  quickQuote,
  rupeeText,
  toQuick,
  type QuickDraft,
  type QuickProblems,
} from "@/convex/lib/quickBook";
import { errorText } from "@/lib/convex-error";
import { addDays, today } from "@/lib/day";
import { trackPixel } from "@/lib/pixel";
import { cn } from "@/lib/utils";
import { Brand } from "../brand";

// Built to feel instant: one screen, no animation library, no pictures to
// upload, the phone's own date and time pickers, and nothing asked of the
// server until the form is sent.

const INK = "#171717";
const box =
  "block h-12 w-full min-w-0 appearance-none rounded-xl border-2 border-[#cdc6b0] bg-white px-3.5 text-left text-[16px] text-[#171717] outline-none focus:border-[#171717] aria-invalid:border-[#c4502e]";

type Due = { orderId: string; keyId: string; amountPaise: number };
type Bill = Due & {
  state: "open" | "unpaid" | "checking" | "checking-later" | "paid" | "later";
};
type RazorpayCtor = new (o: {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name: string; contact: string };
  theme: { color: string };
  modal: { ondismiss: () => void };
  handler: (r: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => void;
}) => { open: () => void };

/** Razorpay's checkout script. Fetched as soon as Pay now is picked. */
let razorpayLoading: Promise<void> | undefined;
const razorpayScript = () =>
  (razorpayLoading ??= new Promise<void>((done, fail) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => done();
    s.onerror = () => {
      razorpayLoading = undefined;
      fail(new Error("Razorpay didn't load"));
    };
    document.head.appendChild(s);
  }));

const phoneText = (raw: string) => {
  const d = digits(raw);
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : raw;
};

const blank = (): QuickDraft => ({
  name: "",
  phone: "",
  date: "",
  to: "",
  time: "",
});

export function QuickBookForm() {
  const submit = useAction(api.quickBook.submit);
  const confirmPaid = useAction(api.bookingPay.confirm);
  const [now] = useState(today);
  const [d, setD] = useState<QuickDraft>(blank);
  const [tried, setTried] = useState(false);
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<QuickDraft | null>(null);
  const [bill, setBill] = useState<Bill | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const set = (patch: Partial<QuickDraft>) => {
    setError(null);
    setD((x) => ({ ...x, ...patch }));
  };
  const bad: QuickProblems = tried ? quickProblems(d, now) : {};
  const quote = quickQuote(d);
  const options = optionsFor(d.service, d.species);
  const boarding = d.service === "boarding";

  /** Opens Razorpay's own window. The card or UPI details never touch us. */
  const checkout = async (due: Due, who: QuickDraft) => {
    const service = who.service;
    const mark = (state: Bill["state"]) =>
      setBill((b) => (b && b.state !== "paid" ? { ...b, state } : b));
    try {
      await razorpayScript();
      const Razorpay = (window as unknown as { Razorpay: RazorpayCtor })
        .Razorpay;
      mark("open");
      new Razorpay({
        key: due.keyId,
        order_id: due.orderId,
        amount: due.amountPaise,
        currency: "INR",
        name: "Risho's Paw Lounge",
        description: "Booking",
        prefill: {
          name: who.name.trim(),
          contact: `+91${digits(who.phone)}`,
        },
        theme: { color: INK },
        modal: { ondismiss: () => mark("unpaid") },
        handler: (r) => {
          mark("checking");
          confirmPaid({
            orderId: r.razorpay_order_id,
            paymentId: r.razorpay_payment_id,
            signature: r.razorpay_signature,
          }).then(
            () => {
              mark("paid");
              // The ads are tuned to this: money actually received.
              trackPixel("Purchase", {
                value: due.amountPaise / 100,
                currency: "INR",
                content_name: service,
              });
            },
            // Paid, but we couldn't check it just now. The server looks
            // again by itself, so they aren't asked to pay twice.
            () => mark("checking-later"),
          );
        },
      }).open();
    } catch {
      mark("unpaid");
    }
  };

  const send = async (ev: FormEvent) => {
    ev.preventDefault();
    if (sending) return;
    const ready = toQuick(d);
    if (Object.keys(quickProblems(d, now)).length > 0 || !ready) {
      setTried(true);
      // Once the messages are on the page, go to the first one.
      requestAnimationFrame(() =>
        form.current
          ?.querySelector("[data-bad]")
          ?.scrollIntoView({ block: "center" }),
      );
      return;
    }
    setSending(true);
    setError(null);
    try {
      const { due, amountPaise } = await submit({
        form: ready,
        website: website || undefined,
      });
      setSent(d);
      // A booking sent, paid or not.
      trackPixel("Lead", {
        value: amountPaise / 100,
        currency: "INR",
        content_name: d.service,
      });
      if (due) {
        setBill({ ...due, state: "open" });
        void checkout(due, d);
      } else if (d.pay === "now") {
        setBill({ orderId: "", keyId: "", amountPaise, state: "later" });
      }
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="paper min-h-[100dvh] w-full bg-[#f5f0e2] text-[#171717]">
      <div className="mx-auto w-full max-w-[560px] px-3 pt-5 pb-16 sm:px-6 sm:pt-8">
        <Brand tone="dark" className="px-2" />
        <div className="mt-6 rounded-[28px] border-2 border-[#171717] bg-[#fffdf6] px-5 pt-7 pb-8 sm:px-9 sm:pt-9 sm:pb-10">
          {sent ? (
            <Done
              sent={sent}
              bill={bill}
              onPay={() => bill && void checkout(bill, sent)}
            />
          ) : (
            <form ref={form} onSubmit={send} noValidate>
              {/* Bots fill this in; people never see it. */}
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
              />
              <h1 className="font-heading text-[30px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[36px]">
                Book your pet in
              </h1>
              <p className="mt-2 text-[16px] text-[#5a5548]">
                Takes about a minute.
              </p>

              <Part n={1} title="You">
                <Field id="qb-name" label="Your name" error={bad.name}>
                  <input
                    id="qb-name"
                    className={box}
                    autoComplete="name"
                    maxLength={80}
                    value={d.name}
                    onChange={(e) => set({ name: e.target.value })}
                    aria-invalid={bad.name ? true : undefined}
                  />
                </Field>
                <Field id="qb-phone" label="Mobile number" error={bad.phone}>
                  <div className="flex">
                    <span className="grid h-12 place-items-center rounded-l-xl border-2 border-r-0 border-[#cdc6b0] bg-[#f1ecdc] px-3 text-[16px] text-[#5a5548]">
                      +91
                    </span>
                    <input
                      id="qb-phone"
                      className={cn(box, "rounded-l-none tabular-nums")}
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={16}
                      value={d.phone}
                      onChange={(e) =>
                        set({ phone: e.target.value.replace(/[^\d+ ]/g, "") })
                      }
                      aria-invalid={bad.phone ? true : undefined}
                    />
                  </div>
                </Field>
              </Part>

              <Part n={2} title="Your pet" error={bad.species}>
                <div className="grid grid-cols-2 gap-2.5">
                  {(["dog", "cat"] as const).map((s) => (
                    <Pick
                      key={s}
                      on={d.species === s}
                      // A vaccine or groom for the other kind no longer fits.
                      onClick={() => set({ species: s, option: undefined })}
                    >
                      {s === "dog" ? "Dog" : "Cat"}
                    </Pick>
                  ))}
                </div>
              </Part>

              <Part n={3} title="Service" error={bad.service}>
                <div className="grid grid-cols-2 gap-2.5">
                  {SERVICES.map((s) => (
                    <Pick
                      key={s.value}
                      on={d.service === s.value}
                      onClick={() =>
                        set({ service: s.value, option: undefined })
                      }
                      className="last:odd:col-span-2"
                    >
                      {s.label}
                    </Pick>
                  ))}
                </div>
                {needsSize(d) && (
                  <Ask title="How big is your dog?" error={bad.size}>
                    <div className="grid grid-cols-2 gap-2.5">
                      {BOARD_SIZES.map((s) => (
                        <Pick
                          key={s.value}
                          on={d.size === s.value}
                          onClick={() => set({ size: s.value })}
                          note={s.hint}
                        >
                          {s.label}
                        </Pick>
                      ))}
                    </div>
                  </Ask>
                )}
                {d.service && options.length > 0 && (
                  <Ask title={OPTION_ASK[d.service]!} error={bad.option}>
                    <div className="grid gap-2.5">
                      {options.map((o) => {
                        const price = optionPrice(o.id, d.size);
                        return (
                          <Pick
                            key={o.id}
                            on={d.option === o.id}
                            onClick={() => set({ option: o.id })}
                            note={o.note}
                            right={
                              price === undefined ? undefined : rupeeText(price)
                            }
                          >
                            {o.name}
                          </Pick>
                        );
                      })}
                    </div>
                  </Ask>
                )}
              </Part>

              <Part n={4} title="When">
                <div className="grid grid-cols-2 gap-2.5">
                  <Field
                    id="qb-date"
                    label={boarding ? "Drop-off day" : "Day"}
                    error={bad.date}
                    className={boarding ? undefined : "col-span-2 sm:col-span-1"}
                  >
                    <input
                      id="qb-date"
                      type="date"
                      className={box}
                      min={now}
                      max={addDays(now, 365)}
                      value={d.date}
                      onChange={(e) => set({ date: e.target.value })}
                      aria-invalid={bad.date ? true : undefined}
                    />
                  </Field>
                  {boarding && (
                    <Field id="qb-to" label="Pick-up day" error={bad.to}>
                      <input
                        id="qb-to"
                        type="date"
                        className={box}
                        min={d.date ? addDays(d.date, 1) : addDays(now, 1)}
                        max={addDays(now, 455)}
                        value={d.to}
                        onChange={(e) => set({ to: e.target.value })}
                        aria-invalid={bad.to ? true : undefined}
                      />
                    </Field>
                  )}
                  <Field
                    id="qb-time"
                    label={boarding ? "Drop-off time" : "Time"}
                    error={bad.time}
                    className="col-span-2 sm:col-span-1"
                  >
                    <select
                      id="qb-time"
                      className={cn(box, !d.time && "text-[#8a8473]")}
                      value={d.time}
                      onChange={(e) => set({ time: e.target.value })}
                      aria-invalid={bad.time ? true : undefined}
                    >
                      <option value="" disabled>
                        Pick a time
                      </option>
                      {QUICK_TIMES.map((t) => (
                        <option key={t} value={t}>
                          {clock(t)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </Part>

              <Part n={5} title="Pay" error={bad.pay}>
                {quote ? (
                  <dl className="mb-4 grid gap-2 text-[15px]">
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="min-w-0">
                        {quote.name}
                        {quote.detail && (
                          <span className="block text-[13px] text-[#5a5548]">
                            {quote.detail}
                          </span>
                        )}
                      </dt>
                      <dd className="shrink-0 tabular-nums">
                        {rupeeText(quote.full)}
                      </dd>
                    </div>
                    {quote.savings.map((s) => (
                      <div
                        key={s.name}
                        className="flex items-baseline justify-between gap-4 text-[#2f8a2b]"
                      >
                        <dt>{s.name}</dt>
                        <dd className="shrink-0 tabular-nums">
                          -{rupeeText(s.rupees)}
                        </dd>
                      </div>
                    ))}
                    <div className="flex items-baseline justify-between gap-4 border-t-2 border-[#171717] pt-2.5">
                      <dt className="font-heading text-[17px] font-semibold">
                        Total
                      </dt>
                      <dd className="font-heading text-[24px] font-semibold tabular-nums">
                        {rupeeText(quote.total)}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="mb-4 text-[14px] text-[#5a5548]">
                    The price shows here once the steps above are filled in.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  {QUICK_PAY.map((w) => (
                    <Pick
                      key={w.value}
                      on={d.pay === w.value}
                      onClick={() => {
                        set({ pay: w.value });
                        // Ready before they press the button.
                        if (w.value === "now")
                          razorpayScript().catch(() => {});
                      }}
                    >
                      {w.label}
                    </Pick>
                  ))}
                </div>
              </Part>

              <div className="mt-9 grid gap-3">
                {error && (
                  <p role="alert" className="text-[14px] text-[#c4502e]">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={sending}
                  className="flex h-14 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-full border-2 border-[#171717] bg-sunflower text-[17px] font-semibold text-[#171717] active:translate-y-px disabled:cursor-default disabled:opacity-60"
                >
                  {sending ? (
                    "Sending..."
                  ) : d.pay === "now" ? (
                    <>
                      <Lock className="size-4" />
                      {quote ? `Pay ${rupeeText(quote.total)}` : "Pay now"}
                    </>
                  ) : (
                    "Book now"
                  )}
                </button>
                <p className="text-[13px] text-[#5a5548]">
                  {d.pay === "now"
                    ? "Razorpay opens next, on their secure page."
                    : "We'll call you to confirm."}
                </p>
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}

/** One numbered part of the form. */
function Part({
  n,
  title,
  error,
  children,
}: {
  n: number;
  title: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-9" data-bad={error ? "" : undefined}>
      <h2 className="mb-3.5 flex items-center gap-2.5 font-heading text-[20px] font-semibold tracking-[-0.01em]">
        <span className="grid size-7 place-items-center rounded-full bg-[#171717] text-[13px] font-semibold text-white tabular-nums">
          {n}
        </span>
        {title}
      </h2>
      <div className="grid gap-3.5">{children}</div>
      <Wrong text={error} />
    </section>
  );
}

/** A follow-up question inside a part. */
function Ask({
  title,
  error,
  children,
}: {
  title: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="mt-2" data-bad={error ? "" : undefined}>
      <p className="mb-2.5 text-[15px] font-medium">{title}</p>
      {children}
      <Wrong text={error} />
    </div>
  );
}

function Field({
  id,
  label,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)} data-bad={error ? "" : undefined}>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium">
        {label}
      </label>
      {children}
      <Wrong text={error} />
    </div>
  );
}

function Wrong({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p role="alert" className="mt-1.5 text-[13px] text-[#c4502e]">
      {text}
    </p>
  );
}

/** A choice. No transition on it, so a tap shows at once. */
function Pick({
  on,
  onClick,
  note,
  right,
  className,
  children,
}: {
  on: boolean;
  onClick: () => void;
  note?: string;
  right?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex min-h-[52px] cursor-pointer touch-manipulation items-center justify-between gap-3 rounded-xl border-2 px-3.5 py-2.5 text-left active:translate-y-px",
        on
          ? "border-[#171717] bg-sunflower"
          : "border-[#cdc6b0] bg-white hover:border-[#171717]",
        className,
      )}
    >
      <span className="min-w-0">
        <span className="block text-[16px] font-semibold">{children}</span>
        {note && (
          <span
            className={cn(
              "mt-0.5 block text-[13px] leading-snug",
              on ? "text-[#171717]/75" : "text-[#5a5548]",
            )}
          >
            {note}
          </span>
        )}
      </span>
      {right ? (
        <span className="shrink-0 text-[15px] font-semibold tabular-nums">
          {right}
        </span>
      ) : (
        on && <Check className="size-4.5 shrink-0" strokeWidth={3} />
      )}
    </button>
  );
}

function Done({
  sent,
  bill,
  onPay,
}: {
  sent: QuickDraft;
  bill: Bill | null;
  onPay: () => void;
}) {
  const first = sent.name.trim().split(" ")[0];
  const sum = bill ? rupeeText(bill.amountPaise / 100) : "";
  return (
    <div role="status">
      <h1 className="font-heading text-[30px] leading-[1.1] font-semibold tracking-[-0.03em] text-balance sm:text-[36px]">
        Thank you, {first}. We have your booking.
      </h1>
      <p className="mt-3 max-w-[46ch] text-[16px] leading-relaxed text-[#5a5548]">
        We&rsquo;ll call {phoneText(sent.phone)} to confirm it.
      </p>
      {bill && (
        <div className="mt-8 border-t-2 border-[#171717] pt-6">
          {bill.state === "paid" ? (
            <p className="flex items-center gap-2 font-heading text-[20px] font-semibold text-[#2f8a2b]">
              <Check className="size-5" strokeWidth={3} /> Paid {sum}
            </p>
          ) : bill.state === "checking" ? (
            <p className="text-[16px]">Checking your payment...</p>
          ) : bill.state === "checking-later" ? (
            <p className="max-w-[46ch] text-[16px] leading-relaxed">
              Your payment went through at Razorpay. We&rsquo;re matching it on
              our side; no need to pay again.
            </p>
          ) : bill.state === "later" ? (
            <p className="max-w-[46ch] text-[16px] leading-relaxed">
              Online payment isn&rsquo;t open right now. You can pay{" "}
              {sum} at the lounge.
            </p>
          ) : (
            <>
              <p className="max-w-[46ch] text-[16px] leading-relaxed">
                {bill.state === "open"
                  ? `Razorpay is opening for ${sum}.`
                  : "The payment didn't come through. You can try again, or pay at the lounge."}
              </p>
              <button
                type="button"
                onClick={onPay}
                className="mt-4 flex h-14 cursor-pointer touch-manipulation items-center gap-2 rounded-full border-2 border-[#171717] bg-[#171717] px-8 text-[17px] font-semibold text-white active:translate-y-px"
              >
                <Lock className="size-4" />
                {bill.state === "open" ? `Pay ${sum}` : `Try again, ${sum}`}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
