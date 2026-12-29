"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PawPrint } from "lucide-react";
import { Moving } from "@/components/still";

const FIRST = [
  "sniffing through today's stays",
  "counting the money",
  "checking who needs a reminder",
  "peeking at booking requests",
  "reading the team's day",
  "putting it together",
];
const LATER = ["digging it up", "checking the records", "almost there"];

const STEPS = [0, 1, 2, 3];

/** What shows while the assistant reads the records: paws walking, words changing. */
export function Digging({ first }: { first: boolean }) {
  const words = first ? FIRST : LATER;
  const reduce = Boolean(useReducedMotion());
  const [at, setAt] = useState(0);
  useEffect(() => {
    const t = setInterval(
      () => setAt((n) => Math.min(n + 1, words.length - 1)),
      1700,
    );
    return () => clearInterval(t);
  }, [words.length]);

  return (
    <Moving>
      <div
        role="status"
        className="relative flex items-center gap-4 self-start overflow-hidden rounded-3xl rounded-bl-lg border border-white/10 bg-[#16202b]/80 py-3 pr-5 pl-4"
      >
        {!reduce && (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-sunflower/15 to-transparent"
            initial={{ x: "-120%" }}
            animate={{ x: "420%" }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />
        )}
        <span aria-hidden className="flex items-end gap-1.5">
          {STEPS.map((i) => (
            <motion.span
              key={i}
              className="text-sunflower"
              style={{ rotate: i % 2 ? 18 : -14, y: i % 2 ? -5 : 3 }}
              animate={
                reduce
                  ? { opacity: 0.8 }
                  : { opacity: [0, 1, 1, 0], scale: [0.6, 1, 1, 0.9] }
              }
              transition={{
                duration: 1.6,
                times: [0, 0.2, 0.7, 1],
                repeat: Infinity,
                delay: i * 0.28,
              }}
            >
              <PawPrint className="size-4" strokeWidth={2} />
            </motion.span>
          ))}
        </span>
        <span className="relative h-6 min-w-[15ch]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={at}
              className="absolute inset-0 font-hand text-[21px] leading-6 whitespace-nowrap text-ink"
              initial={
                reduce ? false : { opacity: 0, y: 10, filter: "blur(4px)" }
              }
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={
                reduce ? undefined : { opacity: 0, y: -10, filter: "blur(4px)" }
              }
              transition={{ duration: 0.28 }}
            >
              {words[at]}
            </motion.span>
          </AnimatePresence>
          <span className="invisible font-hand text-[21px] whitespace-nowrap">
            {words.reduce((a, b) => (a.length > b.length ? a : b))}
          </span>
        </span>
      </div>
    </Moving>
  );
}

/**
 * Writes an answer out a few letters at a time, with a soft cursor. The whole
 * answer is laid out unseen from the start, so the bubble is its full size at
 * once and the page never grows or jumps while the words appear.
 */
export function Typed({ text }: { text: string }) {
  const reduce = Boolean(useReducedMotion());
  const [shown, setShown] = useState(reduce ? text.length : 0);
  const done = shown >= text.length;
  useEffect(() => {
    if (done) return;
    // Faster for long answers, so nothing takes more than a few seconds.
    const step = Math.max(2, Math.ceil(text.length / 160));
    const t = setInterval(() => {
      setShown((n) => {
        const next = Math.min(text.length, n + step);
        // Stop on a whole word where one is close.
        const space = text.indexOf(" ", next);
        return space !== -1 && space - next < 6 ? space : next;
      });
    }, 24);
    return () => clearInterval(t);
  }, [done, text]);

  if (done) return text;
  return (
    <span className="grid">
      <span className="invisible col-start-1 row-start-1">{text}</span>
      <span aria-hidden className="col-start-1 row-start-1">
        {text.slice(0, shown)}
        <span className="ml-0.5 inline-block h-[1.05em] w-[7px] translate-y-[3px] rounded-[2px] bg-sunflower" />
      </span>
    </span>
  );
}
