"use client";

import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import QRCode from "qrcode";
import { Check, Copy, Repeat as RepeatIcon } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  chargeText,
  cycleOf,
  daysOf,
  repeatText,
  weekdayOf,
  type Ends,
  type Repeat,
} from "@/convex/lib/repeat";
import { addDays, dayMonth } from "@/lib/day";
import { cn } from "@/lib/utils";

export type Sub = { repeat: Repeat; ends: Ends };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const pill = (on: boolean) =>
  cn(
    "inline-flex h-9 cursor-pointer items-center rounded-full border px-3.5 text-[13.5px] font-medium whitespace-nowrap transition-colors",
    on
      ? "border-sunflower bg-sunflower/[0.1] text-sunflower"
      : "border-line text-ink-soft hover:text-ink",
  );
const box =
  "h-9 rounded-lg border border-line bg-app px-2.5 text-[14px] text-ink outline-none focus:border-sunflower";

/** The first choices, the way a calendar offers them for this start day. */
function presets(start: string): { label: string; repeat: Repeat }[] {
  const day = weekdayOf(start);
  return [
    { every: 1, unit: "day" as const },
    { every: 1, unit: "week" as const, weekdays: [day] },
    { every: 1, unit: "week" as const, weekdays: [1, 2, 3, 4, 5] },
    { every: 1, unit: "month" as const },
  ].map((repeat) => ({ label: repeatText(repeat, start), repeat }));
}
// A weekly repeat with no days named means the first visit's own day.
const same = (a: Repeat, b: Repeat, start: string) =>
  a.every === b.every &&
  a.unit === b.unit &&
  (a.unit !== "week" || daysOf(a, start).join() === daysOf(b, start).join());

/** "How often?", with ready choices and a custom one, and when it ends. */
export function RepeatPicker({
  start,
  value,
  onChange,
  perVisitPaise,
}: {
  start: string;
  value: Sub;
  onChange: (next: Sub) => void;
  /** One visit's bill, when the person may see money. */
  perVisitPaise?: number;
}) {
  const ready = presets(start);
  const [custom, setCustom] = useState(
    () => !ready.some((p) => same(p.repeat, value.repeat, start)),
  );
  const r = value.repeat;
  const set = (repeat: Repeat) => onChange({ ...value, repeat });
  const cycle = cycleOf(r, start);
  return (
    <div className="grid gap-4 rounded-xl border border-line bg-surface p-4">
      <div className="grid gap-2">
        <p className="text-[13px] font-medium text-ink-soft">How often?</p>
        <div className="flex flex-wrap gap-2">
          {ready.map((p) => (
            <button
              key={p.label}
              type="button"
              aria-pressed={!custom && same(p.repeat, r, start)}
              onClick={() => {
                setCustom(false);
                set(p.repeat);
              }}
              className={pill(!custom && same(p.repeat, r, start))}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={custom}
            onClick={() => setCustom(true)}
            className={pill(custom)}
          >
            Custom
          </button>
        </div>
        {custom && (
          <div className="grid gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2 text-[14px] text-ink">
              Every
              <input
                inputMode="numeric"
                aria-label="Every how many"
                value={r.every}
                onChange={(e) =>
                  set({
                    ...r,
                    every: Math.min(
                      30,
                      Math.max(
                        1,
                        Number(e.target.value.replace(/\D/g, "")) || 1,
                      ),
                    ),
                  })
                }
                className={cn(box, "w-14 text-center tabular-nums")}
              />
              {(["day", "week", "month"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={r.unit === u}
                  onClick={() =>
                    set({
                      every: r.every,
                      unit: u,
                      weekdays: u === "week" ? [weekdayOf(start)] : undefined,
                    })
                  }
                  className={pill(r.unit === u)}
                >
                  {r.every === 1 ? u : `${u}s`}
                </button>
              ))}
            </div>
            {r.unit === "week" && (
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map((name, i) => {
                  const d = (i + 1) % 7; // 0 is Sunday
                  const list = r.weekdays ?? [weekdayOf(start)];
                  const on = list.includes(d);
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        const next = on
                          ? list.filter((x) => x !== d)
                          : [...list, d];
                        // At least one day stays picked.
                        if (next.length > 0) set({ ...r, weekdays: next });
                      }}
                      className={cn(pill(on), "h-9 w-12 justify-center px-0")}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-2">
        <p className="text-[13px] font-medium text-ink-soft">Ends</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={value.ends.kind === "never"}
            onClick={() => onChange({ ...value, ends: { kind: "never" } })}
            className={pill(value.ends.kind === "never")}
          >
            Never
          </button>
          <button
            type="button"
            aria-pressed={value.ends.kind === "on"}
            onClick={() =>
              onChange({
                ...value,
                ends: { kind: "on", date: addDays(start, 90) },
              })
            }
            className={pill(value.ends.kind === "on")}
          >
            On a date
          </button>
          <button
            type="button"
            aria-pressed={value.ends.kind === "count"}
            onClick={() =>
              onChange({ ...value, ends: { kind: "count", count: 10 } })
            }
            className={pill(value.ends.kind === "count")}
          >
            After some visits
          </button>
          {value.ends.kind === "on" && (
            <input
              type="date"
              aria-label="Last day"
              min={addDays(start, 1)}
              value={value.ends.date}
              onChange={(e) =>
                e.target.value &&
                onChange({
                  ...value,
                  ends: { kind: "on", date: e.target.value },
                })
              }
              className={cn(box, "[color-scheme:dark]")}
            />
          )}
          {value.ends.kind === "count" && (
            <span className="inline-flex items-center gap-2 text-[14px] text-ink">
              <input
                inputMode="numeric"
                aria-label="How many visits"
                value={value.ends.count}
                onChange={(e) =>
                  onChange({
                    ...value,
                    ends: {
                      kind: "count",
                      count: Math.min(
                        500,
                        Math.max(
                          2,
                          Number(e.target.value.replace(/\D/g, "")) || 2,
                        ),
                      ),
                    },
                  })
                }
                className={cn(box, "w-16 text-center tabular-nums")}
              />
              visits
            </span>
          )}
        </div>
      </div>

      <p className="flex items-start gap-2 text-[13.5px] leading-snug text-ink-soft">
        <RepeatIcon className="mt-0.5 size-4 shrink-0 text-sunflower" />
        <span>
          <span className="text-ink">
            {repeatText(r, start)}, from {dayMonth(start)}.
          </span>{" "}
          Razorpay autopay takes{" "}
          {perVisitPaise !== undefined ? (
            <span className="font-medium text-ink tabular-nums">
              ₹{((perVisitPaise * cycle.visits) / 100).toLocaleString("en-IN")}
            </span>
          ) : (
            "the bill"
          )}{" "}
          {chargeText(r, start)}
          {cycle.visits > 1 ? `, for ${cycle.visits} visits` : ""}. The parent
          approves it once on their phone.
        </span>
      </p>
    </div>
  );
}

const STATE: Record<string, { label: string; tone: string }> = {
  setting_up: { label: "Setting up autopay", tone: "text-ink-soft" },
  waiting: {
    label: "Waiting for the parent to approve",
    tone: "text-sunflower",
  },
  active: { label: "Autopay is on", tone: "text-lawn" },
  halted: { label: "Autopay is stuck", tone: "text-terracotta" },
  cancelled: { label: "Stopped", tone: "text-ink-soft" },
  ended: { label: "Finished", tone: "text-ink-soft" },
  failed: { label: "Autopay couldn't be set up", tone: "text-terracotta" },
};
export const subState = (status: string) => STATE[status] ?? STATE.waiting;

/** After the booking is saved: the link the parent opens to turn autopay on. */
export function Autopay({
  bookingId,
  onDone,
}: {
  bookingId: Id<"bookings">;
  onDone: () => void;
}) {
  const s = useQuery(api.subscriptions.forBooking, { bookingId });
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = s?.shortUrl ?? null;
  useEffect(() => {
    if (!url) return;
    let live = true;
    QRCode.toDataURL(url, { margin: 1, width: 400 }).then(
      (img) => live && setQr(img),
    );
    return () => {
      live = false;
    };
  }, [url]);
  const state = subState(s?.status ?? "setting_up");
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-8 py-10 text-center">
      <p className="font-hand text-[26px] leading-none text-sunflower">
        booked, one step left
      </p>
      <h2 className="font-heading text-[24px] leading-tight font-semibold tracking-[-0.02em] text-ink">
        {s?.status === "active" ? "Autopay is on" : "Turn on autopay"}
      </h2>
      <p className={cn("text-[14.5px] font-medium", state.tone)}>
        {state.label}
      </p>
      {s?.status === "active" ? (
        <span className="grid size-20 place-items-center rounded-full bg-lawn text-white">
          <Check className="size-10" strokeWidth={2.5} />
        </span>
      ) : s?.status === "failed" ? (
        <p className="max-w-sm text-[14px] leading-relaxed text-ink-soft">
          {s.problem} The booking is saved and can be paid the usual way.
        </p>
      ) : (
        <>
          <div className="grid size-52 place-items-center rounded-2xl bg-white p-2">
            {qr && url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qr}
                alt="Autopay link as a QR code"
                className="size-full"
              />
            ) : (
              <span className="text-[13px] text-black/50">Making the link</span>
            )}
          </div>
          <p className="max-w-sm text-[14px] leading-relaxed text-ink-soft">
            The parent scans this or opens the link Razorpay sent to their
            phone, and approves once. After that{" "}
            {s
              ? `the money comes in ${s.charge} by itself`
              : "it runs by itself"}
            .
          </p>
          {url && (
            <button
              type="button"
              onClick={() =>
                navigator.clipboard.writeText(url).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                })
              }
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-line px-4 text-[14px] font-medium text-ink hover:bg-surface-2"
            >
              {copied ? (
                <Check className="size-4" />
              ) : (
                <Copy className="size-4" />
              )}
              {copied ? "Copied" : "Copy the autopay link"}
            </button>
          )}
        </>
      )}
      {s && (
        <p className="text-[13px] text-ink-soft">
          {s.repeat}
          {s.ends ? `, ends ${s.ends}` : ""}
        </p>
      )}
      <button
        type="button"
        onClick={onDone}
        className="mt-2 inline-flex h-11 cursor-pointer items-center rounded-xl bg-sunflower px-6 text-[14.5px] font-semibold text-black"
      >
        Done
      </button>
    </div>
  );
}
