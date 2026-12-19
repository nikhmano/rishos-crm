"use client";

import { useRef, useState } from "react";
import { motion } from "motion/react";

/** How long the tick or cross plays before the row goes. */
const HOLD_MS = 750;

/**
 * Tick or cross with a little flourish: the mark draws itself over the row,
 * then the decision is saved and the row folds away. Pair with <Moving>, since
 * everything else in the CRM stands still.
 */
export function useDecided(onDecide: (id: string, yes: boolean) => void) {
  const [going, setGoing] = useState<Record<string, boolean>>({});
  const busy = useRef(new Set<string>());
  const decide = (id: string, yes: boolean) => {
    if (busy.current.has(id)) return;
    busy.current.add(id);
    setGoing((g) => ({ ...g, [id]: yes }));
    setTimeout(() => {
      onDecide(id, yes);
      busy.current.delete(id);
      setGoing((g) => {
        const next = { ...g };
        delete next[id];
        return next;
      });
    }, HOLD_MS);
  };
  return { going, decide };
}

/** The drawn tick or cross laid over a row while it leaves. */
export function DecidedMark({ yes }: { yes: boolean }) {
  const color = yes ? "#6fd16a" : "#ff6369";
  const draw = (delay: number) => ({
    initial: { pathLength: 0, opacity: 0 },
    animate: { pathLength: 1, opacity: 1 },
    transition: {
      pathLength: { duration: 0.32, delay, ease: [0.65, 0, 0.35, 1] as const },
      opacity: { duration: 0.01, delay },
    },
  });
  return (
    <motion.div
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-3"
      style={{
        background: yes ? "rgb(15 34 16)" : "rgb(42 13 15)",
      }}
    >
      <motion.svg
        viewBox="0 0 40 40"
        className="size-9"
        initial={{ scale: 0.6 }}
        animate={{ scale: [0.6, 1.12, 1] }}
        transition={{ duration: 0.4, times: [0, 0.6, 1] }}
      >
        <motion.circle
          cx="20"
          cy="20"
          r="17"
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          {...draw(0)}
        />
        {yes ? (
          <motion.path
            d="M12 20.5 L17.5 26 L28 15"
            fill="none"
            stroke={color}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            {...draw(0.22)}
          />
        ) : (
          <>
            <motion.path
              d="M14 14 L26 26"
              fill="none"
              stroke={color}
              strokeWidth="3"
              strokeLinecap="round"
              {...draw(0.22)}
            />
            <motion.path
              d="M26 14 L14 26"
              fill="none"
              stroke={color}
              strokeWidth="3"
              strokeLinecap="round"
              {...draw(0.36)}
            />
          </>
        )}
      </motion.svg>
      <motion.span
        initial={{ opacity: 0, x: -6 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.25, delay: 0.3 }}
        className="text-[15px] font-semibold"
        style={{ color }}
      >
        {yes ? "Confirmed" : "Turned down"}
      </motion.span>
    </motion.div>
  );
}

/**
 * The same tick or cross, small and inline, for a button that just did its
 * job (Check in, Undo). Wrap in <Moving>.
 */
export function InlineMark({ yes, label }: { yes: boolean; label: string }) {
  const color = yes ? "#6fd16a" : "#ff6369";
  const draw = (delay: number) => ({
    initial: { pathLength: 0, opacity: 0 },
    animate: { pathLength: 1, opacity: 1 },
    transition: {
      pathLength: { duration: 0.3, delay, ease: [0.65, 0, 0.35, 1] as const },
      opacity: { duration: 0.01, delay },
    },
  });
  return (
    <span
      role="status"
      className="inline-flex h-7 shrink-0 items-center gap-1.5 text-[12.5px] font-semibold whitespace-nowrap"
      style={{ color }}
    >
      <motion.svg
        viewBox="0 0 40 40"
        className="size-6"
        initial={{ scale: 0.6 }}
        animate={{ scale: [0.6, 1.12, 1] }}
        transition={{ duration: 0.4, times: [0, 0.6, 1] }}
        aria-hidden
      >
        <motion.circle
          cx="20"
          cy="20"
          r="17"
          fill="none"
          stroke={color}
          strokeWidth="3"
          {...draw(0)}
        />
        {yes ? (
          <motion.path
            d="M12 20.5 L17.5 26 L28 15"
            fill="none"
            stroke={color}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            {...draw(0.2)}
          />
        ) : (
          <>
            <motion.path
              d="M14 14 L26 26"
              fill="none"
              stroke={color}
              strokeWidth="3.5"
              strokeLinecap="round"
              {...draw(0.2)}
            />
            <motion.path
              d="M26 14 L14 26"
              fill="none"
              stroke={color}
              strokeWidth="3.5"
              strokeLinecap="round"
              {...draw(0.34)}
            />
          </>
        )}
      </motion.svg>
      <motion.span
        initial={{ opacity: 0, x: -4 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.22, delay: 0.28 }}
      >
        {label}
      </motion.span>
    </span>
  );
}

/**
 * Just the green circle and tick, for a box that's been ticked. It draws
 * itself only when `fresh` (ticked just now); ticks already saved sit still.
 * Wrap in <Moving>.
 */
export function DrawnTick({
  fresh,
  className,
}: {
  fresh: boolean;
  className?: string;
}) {
  const color = "#6fd16a";
  const draw = (delay: number) =>
    fresh
      ? {
          initial: { pathLength: 0, opacity: 0 },
          animate: { pathLength: 1, opacity: 1 },
          transition: {
            pathLength: {
              duration: 0.3,
              delay,
              ease: [0.65, 0, 0.35, 1] as const,
            },
            opacity: { duration: 0.01, delay },
          },
        }
      : { initial: false as const };
  return (
    <motion.svg
      viewBox="0 0 40 40"
      className={className}
      initial={fresh ? { scale: 0.6 } : false}
      animate={{ scale: fresh ? [0.6, 1.12, 1] : 1 }}
      transition={{ duration: 0.4, times: [0, 0.6, 1] }}
      aria-hidden
    >
      <motion.circle
        cx="20"
        cy="20"
        r="17"
        fill="none"
        stroke={color}
        strokeWidth="3"
        {...draw(0)}
      />
      <motion.path
        d="M12 20.5 L17.5 26 L28 15"
        fill="none"
        stroke={color}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...draw(0.2)}
      />
    </motion.svg>
  );
}
