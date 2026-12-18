"use client";

import { motion, useReducedMotion } from "motion/react";

// Each wheel holds the ten digits and a dot, the dot being what a hidden amount shows.
const GLYPHS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "•"];

/**
 * Text drawn on rolling wheels, like a car's odometer. Digits and dots roll to
 * their place when the value changes, and from 0 when a wheel first appears.
 * With `still`, the value just shows in place.
 * Anything else (commas) sits still between the wheels.
 */
export function Odometer({
  value,
  label,
  still = false,
  className,
}: {
  value: string;
  label: string;
  /** Show the value in place with no roll, now and when it changes. */
  still?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const chars = [...value];

  return (
    <span className={className}>
      <span aria-hidden>
        {chars.map((ch, i) => {
          // Keyed from the right so the units wheel stays the units wheel when the number grows.
          const place = chars.length - i;
          const at = GLYPHS.indexOf(ch);
          if (at < 0) return <span key={`s${place}`}>{ch}</span>;
          return (
            // An invisible "0" holds the wheel's place, so it sits on the same baseline as the
            // text around it; the rolling strip is laid over it and clipped to one character.
            <span
              key={`w${place}`}
              className="relative inline-block leading-[1em]"
            >
              <span className="invisible">0</span>
              <span className="absolute inset-0 overflow-hidden">
                <motion.span
                  className="flex flex-col"
                  initial={still ? false : { y: "0em" }}
                  animate={{ y: `${-at}em` }}
                  transition={
                    reduce || still
                      ? { duration: 0 }
                      : {
                          type: "spring",
                          stiffness: 60,
                          damping: 15,
                          mass: 0.9,
                          delay: (place - 1) * 0.06,
                        }
                  }
                >
                  {GLYPHS.map((g) => (
                    <span key={g} className="block h-[1em] text-center">
                      {g}
                    </span>
                  ))}
                </motion.span>
              </span>
            </span>
          );
        })}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
