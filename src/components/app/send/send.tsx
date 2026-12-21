"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  MessageCircle,
  Search,
  SendHorizontal,
  Smartphone,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Moving } from "@/components/still";
import { errorText } from "@/lib/convex-error";
import { useTapped } from "@/lib/use-tapped";
import { cn } from "@/lib/utils";
import { primary } from "../enquiries/shared";
import { Shimmer } from "../kit";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type Audience = "all" | "staying" | "one";
type Via = "app" | "whatsapp";
const VIAS: { value: Via; label: string }[] = [
  { value: "app", label: "In app" },
  { value: "whatsapp", label: "WhatsApp" },
];
const AUDIENCES: { value: Audience; label: string }[] = [
  { value: "all", label: "Every parent" },
  { value: "staying", label: "Pets staying now" },
  { value: "one", label: "Pick parents" },
];

/** Ready-made openers; a tap fills the heading and message to edit. */
const STARTERS = [
  {
    label: "Holiday closing",
    title: "Closed on 25 December",
    body: "We're closed for walk-ins on Christmas Day. Pets staying with us are looked after as usual.",
  },
  {
    label: "Fully booked",
    title: "We're full for the long weekend",
    body: "All kennels are booked for the long weekend. Message us to join the waiting list.",
  },
  {
    label: "Festive wishes",
    title: "Happy holidays from the Lounge",
    body: "Thank you for trusting us with your pets this year. Wishing you and your family a lovely season.",
  },
];

const MAX = 240;

const field =
  "w-full rounded-xl border border-line bg-surface/60 px-3.5 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-soft/60 focus:border-sunflower/70 focus:bg-surface";

const when = (ms: number) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(ms);

/** Write once, and it lands on parents' phones through the Paw Lounge app. */
export function SendNotifications() {
  const [via, setVia] = useState<Via>("app");
  const [audience, setAudience] = useState<Audience>("all");
  const [picked, setPicked] = useState<{ id: Id<"customers">; name: string }[]>(
    [],
  );
  const pickedIds = picked.map((p) => p.id);
  const isPicked = (id: Id<"customers">) => pickedIds.includes(id);
  const toggle = (c: { id: Id<"customers">; name: string }) =>
    setPicked((all) =>
      all.some((p) => p.id === c.id)
        ? all.filter((p) => p.id !== c.id)
        : [...all, c],
    );
  const [q, setQ] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const { slide, tap } = useTapped();
  const viaPill = useTapped();

  const data = useQuery(
    api.broadcasts.page,
    picked.length ? { customerIds: pickedIds } : {},
  );
  const found = useQuery(
    api.customers.search,
    audience === "one" ? { q } : "skip",
  );
  const send = useMutation(api.broadcasts.send);

  const counts = via === "app" ? data?.counts : data?.whatsapp;
  const reach = counts?.[audience] ?? 0;
  // WhatsApp sending waits for WhatsApp Business to be connected.
  const live = via === "app";
  const ready =
    live &&
    title.trim() &&
    body.trim() &&
    reach > 0 &&
    (audience !== "one" || picked.length > 0);

  async function submit() {
    setBusy(true);
    try {
      await send({
        title,
        body,
        audience,
        customerIds: audience === "one" ? pickedIds : undefined,
      });
      toast.success(
        reach === 1 ? "Sent to 1 parent" : `Sent to ${reach} parents`,
      );
      setTitle("");
      setBody("");
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const reachText =
    data === undefined
      ? " "
      : audience === "one" && picked.length === 0
        ? "Search below and tap the parents to send to."
        : reach === 0
          ? via === "whatsapp"
            ? "Nobody in this group has a phone number saved."
            : audience === "one"
              ? picked.length === 1
                ? `${picked[0].name} hasn't added the app yet. Send them the app link from their profile.`
                : "None of these parents have the app yet."
              : "Nobody in this group has the app yet."
          : via === "whatsapp"
            ? `Goes to ${reach} WhatsApp ${reach === 1 ? "number" : "numbers"}.`
            : `Lands on ${reach} ${reach === 1 ? "phone" : "phones"}.`;

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader>
        <PageTitle>Send notifications</PageTitle>
      </PageHeader>
      <p className="mt-1 text-[15px] text-ink-soft">
        {via === "app"
          ? "Goes to parents who have the Paw Lounge app on their phone."
          : "Goes to parents on WhatsApp, from the Paw Lounge number."}
      </p>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-16">
        <section aria-label="New message" className="grid content-start gap-8">
          <div className="grid gap-3">
            <span className="text-[14px] font-medium text-ink">Send by</span>
            <Moving>
              <div
                role="radiogroup"
                aria-label="Send by"
                className="flex gap-1 self-start rounded-full border border-line bg-surface/50 p-1"
              >
                {VIAS.map((o) => {
                  const on = via === o.value;
                  const Icon = o.value === "app" ? Smartphone : MessageCircle;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        viaPill.tap();
                        setVia(o.value);
                      }}
                      className={cn(
                        "relative inline-flex h-9 cursor-pointer items-center gap-2 rounded-full px-4 text-[13.5px] font-medium whitespace-nowrap",
                        on ? "text-black" : "text-ink-soft hover:text-ink",
                      )}
                    >
                      {on && (
                        <motion.span
                          layoutId="send-via"
                          transition={viaPill.slide}
                          className="absolute inset-0 rounded-full bg-sunflower"
                        />
                      )}
                      <Icon className="relative size-4" strokeWidth={1.75} />
                      <span className="relative">{o.label}</span>
                    </button>
                  );
                })}
              </div>
            </Moving>
            {!live && (
              <p className="text-[13.5px] text-ink-soft">
                WhatsApp sending turns on once WhatsApp Business is connected.
                You can write and preview the message now.
              </p>
            )}
          </div>

          <div className="grid gap-3">
            <span className="text-[14px] font-medium text-ink">
              Who gets it
            </span>
            <Moving>
              <div
                role="radiogroup"
                aria-label="Who gets it"
                className="flex flex-wrap gap-1 self-start rounded-full border border-line bg-surface/50 p-1"
              >
                {AUDIENCES.map((a) => {
                  const on = audience === a.value;
                  const n = a.value === "one" ? null : counts?.[a.value];
                  return (
                    <button
                      key={a.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        tap();
                        setAudience(a.value);
                      }}
                      className={cn(
                        "relative inline-flex h-9 cursor-pointer items-center gap-2 rounded-full px-4 text-[13.5px] font-medium whitespace-nowrap",
                        on ? "text-black" : "text-ink-soft hover:text-ink",
                      )}
                    >
                      {on && (
                        <motion.span
                          layoutId="send-audience"
                          transition={slide}
                          className="absolute inset-0 rounded-full bg-sunflower"
                        />
                      )}
                      <span className="relative">{a.label}</span>
                      {n !== undefined && n !== null && (
                        <span
                          className={cn(
                            "relative min-w-5 rounded-full px-1.5 text-center text-[11.5px] font-semibold tabular-nums",
                            on ? "bg-black/15" : "bg-surface-2 text-ink-soft",
                          )}
                        >
                          {n}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </Moving>
            <p className="flex items-center gap-2 text-[13.5px] text-ink-soft">
              {via === "app" ? (
                <Smartphone className="size-4 shrink-0" strokeWidth={1.75} />
              ) : (
                <MessageCircle className="size-4 shrink-0" strokeWidth={1.75} />
              )}
              {reachText}
            </p>
          </div>

          {audience === "one" && (
            <div className="grid gap-2.5">
              <span className="flex items-center justify-between text-[14px] font-medium text-ink">
                Parents
                {picked.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPicked([])}
                    className="cursor-pointer text-[13px] font-normal text-ink-soft hover:text-ink"
                  >
                    Clear {picked.length}
                  </button>
                )}
              </span>
              {picked.length > 0 && (
                <Moving>
                  <ul className="flex flex-wrap gap-2">
                    <AnimatePresence initial={false}>
                      {picked.map((p) => (
                        <motion.li
                          key={p.id}
                          layout
                          initial={{ opacity: 0, scale: 0.85 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.85 }}
                          transition={{
                            type: "spring",
                            stiffness: 420,
                            damping: 30,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => toggle(p)}
                            aria-label={`Remove ${p.name}`}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-sunflower/15 pr-2 pl-3 text-[13px] font-medium text-ink hover:bg-sunflower/25"
                          >
                            {p.name}
                            <X className="size-3.5 text-ink-soft" />
                          </button>
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </ul>
                </Moving>
              )}
              <label className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Name, phone or pet"
                  aria-label="Find parents"
                  className={cn(field, "h-11 pl-10")}
                />
              </label>
              <ul className="max-h-64 overflow-y-auto overscroll-contain">
                {(found ?? []).slice(0, 12).map((c) => {
                  const on = isPicked(c._id);
                  return (
                    <li key={c._id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        onClick={() => toggle({ id: c._id, name: c.name })}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface-2"
                      >
                        <span
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded-md border transition-colors",
                            on
                              ? "border-sunflower bg-sunflower text-black"
                              : "border-line",
                          )}
                        >
                          {on && <Check className="size-3.5" strokeWidth={3} />}
                        </span>
                        <span className="text-[14.5px] text-ink">{c.name}</span>
                        <span className="truncate text-[13px] text-ink-soft">
                          {c.pets.map((p) => p.name).join(", ")}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="grid gap-3">
            <span className="text-[14px] font-medium text-ink">Start from</span>
            <div className="flex flex-wrap gap-2">
              {STARTERS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    setTitle(s.title);
                    setBody(s.body);
                  }}
                  className="h-8 cursor-pointer rounded-full border border-line px-3.5 text-[13px] text-ink-soft transition-colors hover:border-sunflower/60 hover:text-ink"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <label className="grid gap-2">
            <span className="text-[14px] font-medium text-ink">Heading</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={60}
              placeholder="Closed on 25 December"
              className={cn(field, "h-12")}
            />
          </label>
          <label className="grid gap-2">
            <span className="flex items-center justify-between text-[14px] font-medium text-ink">
              Message
              <Gauge used={body.length} />
            </span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={MAX}
              rows={4}
              placeholder="We're closed for walk-ins on Christmas Day. Pets staying with us are looked after as usual."
              className={cn(field, "resize-none py-3 leading-relaxed")}
            />
          </label>

          <button
            type="button"
            disabled={!ready || busy}
            onClick={() => void submit()}
            className={cn(primary, "h-11 justify-self-start px-5")}
          >
            <SendHorizontal className="size-4" strokeWidth={2} />
            {busy
              ? "Sending"
              : !live
                ? "WhatsApp not connected yet"
                : reach > 0 && (audience !== "one" || picked.length > 0)
                  ? `Send to ${reach} ${reach === 1 ? "parent" : "parents"}`
                  : "Send"}
          </button>
        </section>

        <aside
          aria-label="How it looks"
          className="lg:sticky lg:top-8 lg:self-start"
        >
          <Moving>
            <Phone title={title} body={body} via={via} />
          </Moving>
        </aside>
      </div>

      <section aria-labelledby="sent" className="mt-16">
        <h2
          id="sent"
          className="font-heading text-[18px] font-semibold text-ink"
        >
          Sent before
        </h2>
        {data === undefined ? (
          <Shimmer className="mt-5 h-24 rounded-2xl" />
        ) : data.history.length === 0 ? (
          <p className="mt-3 text-[14.5px] text-ink-soft">
            Nothing sent yet. Your first message will show up here.
          </p>
        ) : (
          <ol className="mt-6 grid gap-6 border-l border-line pl-6">
            {data.history.map((b) => (
              <li key={b._id} className="relative">
                <span
                  aria-hidden
                  className="absolute top-1.5 -left-[29px] size-2.5 rounded-full bg-sunflower ring-4 ring-app"
                />
                <p className="text-[12.5px] text-ink-soft">
                  {when(b._creationTime)}, by {b.sentByName}
                </p>
                <p className="mt-1 text-[15px] font-semibold text-ink">
                  {b.title}
                </p>
                <p className="mt-0.5 max-w-[65ch] text-[14.5px] text-ink-soft">
                  {b.body}
                </p>
                <p className="mt-2 flex flex-wrap gap-2 text-[12px] font-medium">
                  <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-ink-soft">
                    {b.to}
                  </span>
                  {b.phones !== undefined && (
                    <span className="rounded-full bg-sunflower/15 px-2.5 py-0.5 text-sunflower tabular-nums">
                      Reached {b.phones} {b.phones === 1 ? "phone" : "phones"}
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}

/** A small ring that fills as the message gets longer. */
function Gauge({ used }: { used: number }) {
  const r = 8;
  const c = 2 * Math.PI * r;
  const left = MAX - used;
  return (
    <span className="flex items-center gap-2 text-[12.5px] font-normal text-ink-soft tabular-nums">
      {left <= 40 && <span>{left} left</span>}
      <svg viewBox="0 0 20 20" className="size-5 -rotate-90" aria-hidden>
        <circle
          cx="10"
          cy="10"
          r={r}
          fill="none"
          strokeWidth="2.5"
          className="stroke-line"
        />
        <circle
          cx="10"
          cy="10"
          r={r}
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - used / MAX)}
          className={left <= 20 ? "stroke-terracotta" : "stroke-sunflower"}
        />
      </svg>
    </span>
  );
}

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** The parent's lock screen, showing the message as it will arrive. */
function Phone({
  title,
  body,
  via,
}: {
  title: string;
  body: string;
  via: Via;
}) {
  const now = useClock();
  const typed = Boolean(title.trim() || body.trim());
  const time = now
    ? new Intl.DateTimeFormat("en-IN", {
        hour: "numeric",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Kolkata",
      }).format(now)
    : "";
  const date = now
    ? new Intl.DateTimeFormat("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Asia/Kolkata",
      }).format(now)
    : "";

  return (
    <div className="mx-auto w-full max-w-[320px]">
      <div className="relative aspect-[9/18.5] overflow-hidden rounded-[46px] border-[7px] border-[#1c1c1e] bg-[#0b0b0d] shadow-[0_40px_90px_-40px_rgb(242_194_48/0.35)]">
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_0%,rgb(242_194_48/0.32),transparent_60%),radial-gradient(90%_60%_at_80%_100%,rgb(214_120_80/0.28),transparent_65%)]"
        />
        <div
          aria-hidden
          className="absolute top-2.5 left-1/2 h-6 w-24 -translate-x-1/2 rounded-full bg-black"
        />
        {via === "whatsapp" ? (
          <div className="absolute inset-0 flex flex-col bg-[#0b141a]">
            <div className="flex items-center gap-2.5 bg-[#1f2c34] px-4 pt-11 pb-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/app-icons/icon-192.png"
                alt=""
                width={32}
                height={32}
                className="size-8 rounded-full"
              />
              <div className="min-w-0">
                <p className="truncate text-[14px] font-semibold text-white">
                  Risho&rsquo;s Paw Lounge
                </p>
                <p className="text-[11px] text-white/55">Business account</p>
              </div>
            </div>
            <div className="flex-1 px-3 pt-5">
              <p className="mx-auto w-fit rounded-md bg-[#1f2c34] px-2 py-0.5 text-[10.5px] text-white/60">
                Today
              </p>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={typed ? "on" : "off"}
                  initial={{ opacity: 0, y: 14, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className={cn(
                    "mt-3 mr-8 rounded-xl rounded-tl-sm bg-[#202c33] px-3 pt-2 pb-1.5 text-white",
                    !typed && "opacity-60",
                  )}
                >
                  <p className="text-[13.5px] leading-snug font-semibold break-words">
                    {title.trim() || "Your heading"}
                  </p>
                  <p className="mt-1 text-[13px] leading-snug break-words whitespace-pre-line text-white/85">
                    {body.trim() || "Your message shows here as you type."}
                  </p>
                  <p className="mt-1 text-right text-[10px] text-white/45 tabular-nums">
                    {time}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        ) : (
          <>
            <div className="relative pt-16 text-center text-white">
              <p className="text-[13px] font-medium text-white/75">{date}</p>
              <p className="font-heading text-[64px] leading-none font-semibold tracking-[-0.03em] tabular-nums">
                {time}
              </p>
            </div>

            <div className="relative mt-8 px-3">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={typed ? "on" : "off"}
                  initial={{ opacity: 0, y: -18, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className={cn(
                    "rounded-[22px] bg-white/14 p-3 backdrop-blur-xl",
                    !typed && "opacity-60",
                  )}
                >
                  <div className="flex items-center gap-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/app-icons/icon-192.png"
                      alt=""
                      width={20}
                      height={20}
                      className="size-5 rounded-[6px]"
                    />
                    <span className="text-[11.5px] font-medium tracking-wide text-white/70 uppercase">
                      Paw Lounge
                    </span>
                    <span className="ml-auto text-[11.5px] text-white/55">
                      now
                    </span>
                  </div>
                  <p className="mt-2 text-[14px] leading-snug font-semibold break-words text-white">
                    {title.trim() || "Your heading"}
                  </p>
                  <p className="mt-0.5 line-clamp-4 text-[13px] leading-snug break-words text-white/80">
                    {body.trim() || "Your message shows here as you type."}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
          </>
        )}

        <div
          aria-hidden
          className="absolute bottom-2.5 left-1/2 h-1 w-28 -translate-x-1/2 rounded-full bg-white/60"
        />
      </div>
      <p className="mt-4 text-center text-[12.5px] text-ink-soft">
        {via === "whatsapp"
          ? "How it shows in a parent\u2019s WhatsApp"
          : "How it shows on a parent\u2019s phone"}
      </p>
    </div>
  );
}
