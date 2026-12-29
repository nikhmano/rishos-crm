"use client";

import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { Moving } from "@/components/still";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Shimmer } from "./kit";

export type Stat = {
  label: string;
  value: string | number;
  /** A short line under the number. */
  hint?: string;
  icon: LucideIcon;
  /** Colour of the icon and chart. Brand yellow when left out. */
  tone?: string;
  /** A small bar chart in the corner, one bar per day or group. */
  bars?: { label: string; n: number }[];
  /** A thin bar split into parts, e.g. dogs and cats. */
  split?: { label: string; n: number; color: string }[];
  /** Show the split's key as shares (for money) rather than counts. */
  share?: boolean;
  /**
   * What the number is counting. With this, the tile can be pressed and the
   * rows open in a side panel.
   */
  list?: StatRow[];
};

export type StatRow = {
  key: string;
  title: string;
  sub?: string;
  /** A short note at the right: a date, a kennel. */
  side?: string;
  /** Pressing the row, e.g. to open that stay. */
  onOpen?: () => void;
};

/** The few numbers that matter on a page, in a row above its list. */
export function Stats({
  stats,
  loading,
  className,
}: {
  stats: Stat[];
  loading?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const shown = stats.find((s) => s.label === open);
  return (
    <Moving>
      <Sheet open={!!shown?.list} onOpenChange={(on) => !on && setOpen(null)}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto border-line bg-app p-0 data-[side=right]:sm:max-w-[440px]"
        >
          <div className="border-b border-line px-6 pt-7 pb-5">
            <SheetTitle className="font-heading text-[24px] leading-tight font-semibold tracking-[-0.02em] text-ink">
              {shown?.label}
            </SheetTitle>
            <SheetDescription className="mt-1 text-[14px] text-ink-soft">
              {shown?.list?.length === 1
                ? "1 on this list"
                : `${shown?.list?.length ?? 0} on this list`}
            </SheetDescription>
          </div>
          {shown?.list?.length === 0 ? (
            <p className="px-6 py-8 text-[14.5px] text-ink-soft">
              Nothing here right now.
            </p>
          ) : (
            <ul className="px-3 py-3">
              {shown?.list?.map((r) => {
                const body = (
                  <>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold text-ink">
                        {r.title}
                      </span>
                      {r.sub && (
                        <span className="block truncate text-[13.5px] text-ink-soft">
                          {r.sub}
                        </span>
                      )}
                    </span>
                    {r.side && (
                      <span className="shrink-0 text-[13px] text-ink-soft tabular-nums">
                        {r.side}
                      </span>
                    )}
                  </>
                );
                const row =
                  "flex w-full items-center justify-between gap-4 rounded-xl px-3 py-3 text-left";
                return (
                  <li key={r.key}>
                    {r.onOpen ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(null);
                          r.onOpen?.();
                        }}
                        className={cn(
                          row,
                          "cursor-pointer transition-colors hover:bg-surface",
                        )}
                      >
                        {body}
                      </button>
                    ) : (
                      <div className={row}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </SheetContent>
      </Sheet>
      <ul
        aria-label="At a glance"
        className={cn("mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4", className)}
      >
        {stats.map((s, i) => (
          <Tile
            key={s.label}
            s={s}
            i={i}
            loading={loading}
            onOpen={s.list && !loading ? () => setOpen(s.label) : undefined}
          />
        ))}
      </ul>
    </Moving>
  );
}

function Tile({
  s,
  i,
  loading,
  onOpen,
}: {
  s: Stat;
  i: number;
  loading?: boolean;
  onOpen?: () => void;
}) {
  const Icon = s.icon;
  const tone = s.tone ?? "#f2c230";
  return (
    <motion.li
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        delay: i * 0.06,
        type: "spring",
        stiffness: 360,
        damping: 28,
      }}
      whileHover={{ y: -2 }}
      className={cn(
        "relative min-w-0 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.05] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl px-5 py-4",
        onOpen && "transition-colors hover:bg-surface-2",
      )}
    >
      {onOpen && (
        // The whole tile is the button; it sits over the numbers.
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${s.label}: see the list`}
          className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:ring-2 focus-visible:ring-sunflower focus-visible:outline-none"
        />
      )}
      {/* A soft glow in the tile's own colour. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -top-10 -right-10 size-28 rounded-full opacity-[0.12] blur-2xl"
        style={{ backgroundColor: tone }}
      />
      <span className="relative flex items-center gap-2 text-[12.5px] font-medium text-ink-soft">
        <span
          className="grid size-6 shrink-0 place-items-center rounded-full"
          style={{ backgroundColor: `${tone}1f`, color: tone }}
        >
          <Icon className="size-3.5" strokeWidth={2} />
        </span>
        <span className="truncate">{s.label}</span>
      </span>
      <div className="relative mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0">
          {loading ? (
            <Shimmer className="mt-0.5 h-8 w-16 rounded-lg" />
          ) : (
            <span className="block truncate font-heading text-[28px] leading-tight font-semibold tracking-[-0.02em] text-ink tabular-nums">
              {typeof s.value === "number" ? (
                <CountUp to={s.value} delay={i * 0.06} />
              ) : (
                s.value
              )}
            </span>
          )}
          {s.hint && !loading && (
            <span className="mt-0.5 block truncate text-[12.5px] text-ink-soft">
              {s.hint}
            </span>
          )}
        </div>
        {s.bars && !loading && <Bars bars={s.bars} tone={tone} delay={i} />}
      </div>
      {s.split && !loading && <Split parts={s.split} share={s.share} />}
    </motion.li>
  );
}

/** Counts up from 0 to the number when it first shows. */
function CountUp({ to, delay }: { to: number; delay: number }) {
  const n = useMotionValue(0);
  const shown = useTransform(n, (v) => Math.round(v).toLocaleString("en-IN"));
  useEffect(() => {
    const c = animate(n, to, { duration: 0.9, delay, ease: [0.16, 1, 0.3, 1] });
    return () => c.stop();
  }, [n, to, delay]);
  return <motion.span>{shown}</motion.span>;
}

/** Tiny bars that grow up from the bottom, one after another. */
function Bars({
  bars,
  tone,
  delay,
}: {
  bars: { label: string; n: number }[];
  tone: string;
  delay: number;
}) {
  const max = Math.max(1, ...bars.map((b) => b.n));
  return (
    <div
      aria-hidden
      className="flex h-10 shrink-0 items-end gap-[3px]"
      title={bars.map((b) => `${b.label}: ${b.n}`).join(", ")}
    >
      {bars.map((b, j) => (
        <motion.span
          key={b.label}
          initial={{ height: 2 }}
          animate={{ height: Math.max(2, (b.n / max) * 40) }}
          transition={{
            delay: delay * 0.06 + 0.25 + j * 0.05,
            type: "spring",
            stiffness: 260,
            damping: 20,
          }}
          className="w-[5px] rounded-full"
          style={{ backgroundColor: b.n ? tone : `${tone}40` }}
        />
      ))}
    </div>
  );
}

/** One thin bar split into coloured parts, with a key under it. */
function Split({
  parts,
  share,
}: {
  parts: { label: string; n: number; color: string }[];
  share?: boolean;
}) {
  const total = parts.reduce((t, p) => t + p.n, 0) || 1;
  return (
    <div className="relative mt-3">
      <div className="flex h-1.5 overflow-hidden rounded-full bg-surface-2">
        {parts.map((p, j) => (
          <motion.span
            key={p.label}
            initial={{ width: 0 }}
            animate={{ width: `${(p.n / total) * 100}%` }}
            transition={{
              delay: 0.3 + j * 0.1,
              duration: 0.8,
              ease: [0.16, 1, 0.3, 1],
            }}
            style={{ backgroundColor: p.color }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-ink-soft">
        {parts.map((p) => (
          <span key={p.label} className="flex items-center gap-1.5">
            <span
              className="size-1.5 rounded-full"
              style={{ backgroundColor: p.color }}
            />
            {p.label} {share ? `${Math.round((p.n / total) * 100)}%` : p.n}
          </span>
        ))}
      </div>
    </div>
  );
}
