"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";

const INK = "#171717";

/**
 * How far along the form they are: a little dog runs along a line of treats
 * and eats one at every step. The plane at the end is for sending the form.
 */
export function Runner({
  at,
  stops,
  still,
  kind,
}: {
  /** Which stop the dog is at, from 0. */
  at: number;
  stops: number;
  still: boolean;
  /** A cat runs for fish; a dog for treats. */
  kind: "dog" | "cat";
}) {
  const was = useRef(at);
  const [running, setRunning] = useState(false);
  const [back, setBack] = useState(false);
  useEffect(() => {
    if (was.current === at) return;
    setBack(at < was.current);
    was.current = at;
    setRunning(true);
    const t = setTimeout(() => {
      setRunning(false);
      setBack(false);
    }, 650);
    return () => clearTimeout(t);
  }, [at]);
  const left = (i: number) => `${(i / (stops - 1)) * 100}%`;

  return (
    <div
      role="progressbar"
      aria-label="How far along you are"
      aria-valuemin={1}
      aria-valuemax={stops}
      aria-valuenow={at + 1}
      className="relative mr-5 ml-4 h-11 flex-1"
    >
      {/* The ground. */}
      <div className="absolute inset-x-[-14px] bottom-[5px] border-b-2 border-dashed border-[#d8d1bd]" />
      {Array.from({ length: stops }, (_, i) =>
        i === stops - 1 ? (
          <Plane key={i} left={left(i)} off={at >= i} />
        ) : (
          <motion.svg
            key={i}
            viewBox="0 0 24 14"
            aria-hidden
            initial={false}
            // Eaten once the dog gets there; back again if they go back.
            animate={{ scale: i > at ? 1 : 0, rotate: i > at ? -18 : 40 }}
            transition={{
              duration: still ? 0 : 0.2,
              delay: i > at || still ? 0 : 0.42,
            }}
            style={{ left: left(i) }}
            className="absolute bottom-[9px] -ml-[11px] w-[22px]"
          >
            {kind === "cat" ? <Fish /> : <Treat />}
          </motion.svg>
        ),
      )}
      <motion.div
        initial={false}
        animate={{ left: left(at) }}
        transition={
          still ? { duration: 0 } : { duration: 0.55, ease: [0.45, 0, 0.3, 1] }
        }
        className="absolute bottom-[5px] -ml-[30px] w-[46px]"
      >
        <motion.svg
          viewBox="0 0 60 44"
          aria-hidden
          className="block w-full overflow-visible"
          style={{ scaleX: back ? -1 : 1 }}
          animate={
            running && !still ? { y: [0, -5, 0, -5, 0, -4, 0] } : { y: 0 }
          }
          transition={{ duration: 0.6 }}
        >
          {kind === "cat" ? (
            <CatRun running={running && !still} />
          ) : (
            <Dog running={running && !still} />
          )}
        </motion.svg>
      </motion.div>
    </div>
  );
}

const line = {
  stroke: INK,
  strokeWidth: 2.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function Treat() {
  return (
    <g fill="#e2734f" stroke={INK} strokeWidth={1.6} strokeLinejoin="round">
      <path d="M6 4.5 H18 A2.6 2.6 0 1 1 20.5 7 A2.6 2.6 0 1 1 18 9.5 H6 A2.6 2.6 0 1 1 3.5 7 A2.6 2.6 0 1 1 6 4.5 Z" />
    </g>
  );
}

function Fish() {
  return (
    <g stroke={INK} strokeWidth={1.6} strokeLinejoin="round">
      <path d="M17 7 L22.5 2.5 V11.5 Z" fill="#6fb7d6" />
      <path d="M2 7 C5 1.5 13 1.5 18 7 C13 12.5 5 12.5 2 7 Z" fill="#6fb7d6" />
      <circle cx={6.5} cy={6} r={0.9} fill={INK} stroke="none" />
    </g>
  );
}

/** The plane at the end of the run. It waits until they get there. */
function Plane({ left, off }: { left: string; off: boolean }) {
  return (
    <motion.svg
      viewBox="0 0 36 24"
      aria-hidden
      initial={false}
      // Nose up once the last step is reached: ready for take-off.
      animate={{ rotate: off ? -14 : 0, y: off ? -4 : 0 }}
      transition={{ duration: 0.3, delay: off ? 0.45 : 0 }}
      style={{ left }}
      className="absolute bottom-[6px] -ml-[8px] w-[34px]"
    >
      <path
        d="M6 10 L3 2 H8 L13 9 Z"
        fill="#f2c230"
        {...line}
        strokeWidth={2}
      />
      <path
        d="M3 14 C3 10 8 9 12 9 H26 C31 9 34 12 34 14 C34 16 31 18 26 18 H8 C5 18 3 16 3 14 Z"
        fill="#fffdf6"
        {...line}
        strokeWidth={2.2}
      />
      <path
        d="M15 15 L11 22 H16 L22 15 Z"
        fill="#e2734f"
        {...line}
        strokeWidth={2}
      />
      <circle cx={19} cy={12.6} r={1.1} fill={INK} />
      <circle cx={23.5} cy={12.6} r={1.1} fill={INK} />
      <circle cx={28} cy={12.6} r={1.1} fill={INK} />
    </motion.svg>
  );
}

function Leg({
  x,
  swing,
  running,
  delay,
}: {
  x: number;
  swing: number;
  running: boolean;
  delay: number;
}) {
  return (
    <motion.path
      d={`M${x} 30 V41`}
      fill="none"
      {...line}
      strokeWidth={4.2}
      style={{ originX: `${x}px`, originY: "30px", transformBox: "view-box" }}
      animate={{ rotate: running ? [swing, -swing, swing] : 0 }}
      transition={
        running
          ? { duration: 0.22, repeat: Infinity, delay }
          : { duration: 0.1 }
      }
    />
  );
}

/** Side on, facing right, the same patchy dog as the big one up top. */
function Dog({ running }: { running: boolean }) {
  return (
    <>
      <motion.path
        d="M12 22 C5 20 3 13 6 9"
        fill="none"
        {...line}
        strokeWidth={3.4}
        style={{ originX: "12px", originY: "22px", transformBox: "view-box" }}
        animate={{ rotate: running ? [-16, 22, -16] : [-6, 8, -6] }}
        transition={{ duration: running ? 0.18 : 0.9, repeat: Infinity }}
      />
      <Leg x={17} swing={32} running={running} delay={0.11} />
      <Leg x={37} swing={32} running={running} delay={0} />
      <rect
        x={10}
        y={17}
        width={33}
        height={17}
        rx={8.5}
        fill="#fffaf0"
        {...line}
      />
      <path d="M17 18 C22 17 27 20 26 26 C22 29 15 27 14 22 Z" fill="#e2734f" />
      <Leg x={21} swing={-32} running={running} delay={0} />
      <Leg x={41} swing={-32} running={running} delay={0.11} />
      <circle cx={45} cy={15} r={10.5} fill="#fffaf0" {...line} />
      <path
        d="M40 6 C33 5 31 15 35 21 C39 21 42 14 40 6 Z"
        fill="#c9632f"
        {...line}
        strokeWidth={2.2}
      />
      <circle cx={48} cy={12.5} r={1.9} fill={INK} />
      <circle cx={55} cy={15.5} r={2.6} fill={INK} />
      <path d="M49 20 q3 2.5 6 0" fill="none" {...line} strokeWidth={2} />
    </>
  );
}

/** Side on, facing right: the ginger cat from the top of the form. */
function CatRun({ running }: { running: boolean }) {
  return (
    <>
      <motion.path
        d="M11 22 C3 22 2 12 7 7"
        fill="none"
        {...line}
        stroke="#c9632f"
        strokeWidth={4}
        style={{ originX: "11px", originY: "22px", transformBox: "view-box" }}
        animate={{ rotate: running ? [-10, 16, -10] : [-4, 6, -4] }}
        transition={{ duration: running ? 0.2 : 1.4, repeat: Infinity }}
      />
      <Leg x={17} swing={32} running={running} delay={0.11} />
      <Leg x={36} swing={32} running={running} delay={0} />
      <rect
        x={10}
        y={18}
        width={32}
        height={15}
        rx={7.5}
        fill="#f3a35c"
        {...line}
      />
      <path
        d="M19 18.5 V24 M25 18.5 V25 M31 18.5 V24"
        fill="none"
        stroke="#c9632f"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <Leg x={21} swing={-32} running={running} delay={0} />
      <Leg x={40} swing={-32} running={running} delay={0.11} />
      <path
        d="M37 9 L38 0 L44 5 Z M50 6 L55 0 L55 9 Z"
        fill="#f3a35c"
        {...line}
        strokeWidth={2.2}
      />
      <circle cx={46} cy={15} r={10} fill="#f3a35c" {...line} />
      <ellipse cx={49} cy={13} rx={1.3} ry={2.4} fill={INK} />
      <path
        d="M53.5 16.5 h3 l-1.5 1.8 Z"
        fill="#f2869a"
        stroke={INK}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <path
        d="M50 19 L59 17.5 M50 21 L59 22"
        fill="none"
        stroke={INK}
        strokeWidth={1.2}
        strokeLinecap="round"
      />
    </>
  );
}
