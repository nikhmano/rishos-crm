"use client";

import { useQuery } from "convex/react";
import { Scribble } from "./scribble";
import { api } from "@/convex/_generated/api";
import { Shimmer } from "./kit";
import { useMe } from "./me";

const R = 42;
const ROUND = 2 * Math.PI * R;

/** This month's pet parents: first timers, returning ones, and the share who came back. */
export function ParentMix({ date }: { date: string }) {
  // Owners only: staff don't see how the business is doing.
  const admin = useMe().access === "admin";
  const mix = useQuery(api.parents.mix, admin ? { date } : "skip");
  if (!admin) return null;

  if (mix === undefined) {
    return <Shimmer className="mt-8 h-[188px] max-w-[360px] rounded-xl" />;
  }
  const total = mix.newParents + mix.repeatParents;
  const rate = total === 0 ? 0 : Math.round((mix.repeatParents / total) * 100);
  const note =
    total === 0
      ? "no stays yet this month"
      : mix.repeatParents === 0
        ? "all new faces this month"
        : `${mix.repeatParents} of ${total} came back for more`;

  return (
    <section
      aria-labelledby="parent-mix"
      className="mt-14 max-w-[360px] rounded-[22px] border border-white/10 bg-white/[0.05] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl px-6 pt-6 pb-7"
    >
      <h2 id="parent-mix" className="text-[17px] text-ink-soft">
        Parents this month
      </h2>

      <div className="mt-6 flex items-center gap-5">
        {/* The ring fills to the repeat rate. */}
        <div className="relative size-[104px] shrink-0">
          <svg
            viewBox="0 0 100 100"
            className="size-full -rotate-90"
            aria-hidden
          >
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke="currentColor"
              strokeWidth="9"
              className="text-surface-2"
            />
            {rate > 0 && (
              <circle
                cx="50"
                cy="50"
                r={R}
                fill="none"
                stroke="#f2c230"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={`${(rate / 100) * ROUND} ${ROUND}`}
              />
            )}
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            <span className="font-heading text-[24px] leading-none font-semibold text-ink tabular-nums">
              {rate}%
            </span>
            <span className="mt-1 text-[11.5px] text-ink-soft">
              Repeat rate
            </span>
          </div>
        </div>

        <div className="grid flex-1 gap-3">
          <Count label="New parents" value={mix.newParents} dot="#e6e6ea" />
          <Count
            label="Repeat parents"
            value={mix.repeatParents}
            dot="#f2c230"
          />
        </div>
      </div>

      <div className="mt-3 text-right">
        <Scribble tone="sun" className="text-[23px]" tilt={-3}>
          {note}
        </Scribble>
      </div>
    </section>
  );
}

function Count({
  label,
  value,
  dot,
}: {
  label: string;
  value: number;
  dot: string;
}) {
  return (
    <div>
      <p className="font-heading text-[28px] leading-none font-semibold text-ink tabular-nums">
        {value}
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-[13.5px] text-ink-soft">
        <span
          aria-hidden
          className="size-2 rounded-full"
          style={{ background: dot }}
        />
        {label}
      </p>
    </div>
  );
}
