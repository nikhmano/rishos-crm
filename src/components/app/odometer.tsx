"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Moving } from "@/components/still";
import { playReels } from "@/lib/chime";

// Each wheel holds the ten digits and a dot, the dot being what a hidden amount shows.
const GLYPHS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "•"];
const SET = GLYPHS.length;
const DOT = SET - 1;
// Full turns a wheel makes on its way to a digit. The dot lives on the first
// turn and digits on the last, so revealing or hiding an amount spins every
// wheel through all of them, like a slot machine, while a small change (one
// digit to the next) only rolls a step.
const TURNS = 2;

/** Row of the strip a glyph stops on. */
const rowOf = (at: number) => (at === DOT ? DOT : TURNS * SET + at);

/**
 * Text drawn on spinning wheels. On first show the wheels spin up from 0 and
 * stop one after another, left to right, with a small overshoot. Later changes
 * spin the same way, or just show in place with `still`.
 * Anything else (commas) sits still between the wheels.
 */
export function Odometer({
  value,
  label,
  still = false,
  delay = 0,
  moving = false,
  quiet = false,
  className,
}: {
  value: string;
  label: string;
  /** After the first spin, show new values in place. */
  still?: boolean;
  /** Seconds before the wheels start, to stagger several numbers. */
  delay?: number;
  /** Spin even on screens where nothing else moves. Money figures only. */
  moving?: boolean;
  /** No reel sound: for numbers that change as you hover (the graph). */
  quiet?: boolean;
  className?: string;
}) {
  const chars = [...value];
  let order = 0;
  const reduce = useReducedMotion();

  // Money figures click like slot-machine reels while they spin.
  const before = useRef<string | null>(null);
  useEffect(() => {
    const prev = before.current;
    before.current = value;
    if (!moving || quiet || reduce || prev === value) return;
    if (prev !== null && still) return;
    const wheels = [...value].filter((c) => GLYPHS.includes(c)).length;
    if (wheels === 0) return;
    // A full spin (first show, or money shown or hidden) runs as long as
    // the last wheel takes to stop; a small change is a quick roll.
    const long = prev === null || prev.includes("•") !== value.includes("•");
    playReels(long ? delay + 0.8 + (wheels - 1) * 0.16 : delay + 0.45, long);
  }, [value, moving, quiet, still, reduce, delay]);

  const wheels = (
    <span className={className}>
      <span aria-hidden>
        {chars.map((ch, i) => {
          // Keyed from the right so the units wheel stays the units wheel when the number grows.
          const place = chars.length - i;
          const at = GLYPHS.indexOf(ch);
          if (at < 0) return <span key={`s${place}`}>{ch}</span>;
          return (
            <Wheel
              key={`w${place}`}
              row={rowOf(at)}
              order={order++}
              still={still}
              delay={delay}
            />
          );
        })}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
  return moving ? <Moving>{wheels}</Moving> : wheels;
}

function Wheel({
  row,
  order,
  still,
  delay,
}: {
  row: number;
  order: number;
  still: boolean;
  delay: number;
}) {
  const reduce = useReducedMotion();
  // How far the wheel travels this time decides how it moves: a long spin
  // blurs and settles slowly, a one-step roll is quick.
  const [last, setLast] = useState<number | null>(null);
  const [travel, setTravel] = useState(row);
  const [jump, setJump] = useState(false);
  if (last !== row) {
    setTravel(last === null ? row : Math.abs(row - last));
    setJump(last !== null && still);
    setLast(row);
  }

  const long = travel > SET;
  const instant = reduce || jump;
  const settle = 0.8 + order * 0.16;
  const wait = delay + (long ? 0 : order * 0.04);

  return (
    // An invisible "0" holds the wheel's place, so it sits on the same baseline as the
    // text around it; the spinning strip is laid over it and clipped to one character.
    <span className="relative inline-block leading-[1em]">
      <span className="invisible">0</span>
      <span className="absolute inset-0 overflow-hidden">
        <motion.span
          className="flex flex-col will-change-transform"
          initial={reduce ? false : { y: "0em" }}
          animate={{
            y: `${-row}em`,
            filter:
              long && !instant
                ? ["blur(0px)", "blur(2.5px)", "blur(0px)"]
                : "blur(0px)",
          }}
          transition={
            instant
              ? { duration: 0 }
              : long
                ? {
                    // Quick start, a slight run past the digit, then back onto it.
                    y: {
                      duration: settle,
                      delay: wait,
                      ease: [0.22, 0.9, 0.32, 1.06],
                    },
                    filter: {
                      duration: settle,
                      delay: wait,
                      times: [0, 0.3, 0.85],
                    },
                  }
                : {
                    type: "spring",
                    stiffness: 260,
                    damping: 22,
                    delay: wait,
                  }
          }
        >
          {Array.from({ length: TURNS + 1 }, (_, t) =>
            GLYPHS.map((g) => (
              <span key={`${t}${g}`} className="block h-[1em] text-center">
                {g}
              </span>
            )),
          )}
        </motion.span>
      </span>
    </span>
  );
}
