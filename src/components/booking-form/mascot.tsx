"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

export type Mood = "calm" | "shy" | "puzzled" | "happy" | "swim";

const INK = "#171717";
const spring = { type: "spring", stiffness: 260, damping: 18 } as const;
const BOOPS = [
  "Boop reseeved.",
  "Again. Do it again, hooman.",
  "OK stahp. I is working.",
  "Fine. One moar boop.",
];

/**
 * The front desk pet, hanging over the edge of the form. Covers its eyes for
 * the phone number, tilts its head when something's missing, wears goggles
 * for the pool. Pick a cat and the cat takes the job. Tap the nose for a boop.
 */
export function Mascot({
  kind,
  mood,
  look,
  says,
  still,
}: {
  kind: "dog" | "cat";
  mood: Mood;
  /** Where the eyes point, -1 (left) to 1 (right). */
  look: number;
  says: string;
  /** Reduced motion: moods change, but nothing bounces. */
  still: boolean;
}) {
  const [boops, setBoops] = useState(0);
  const [booped, setBooped] = useState(false);
  useEffect(() => {
    if (!booped) return;
    const t = setTimeout(() => setBooped(false), 1900);
    return () => clearTimeout(t);
  }, [booped, boops]);
  const now = booped ? "happy" : mood;
  const text = booped ? BOOPS[(boops - 1) % BOOPS.length] : says;

  return (
    // A fixed height: a longer or shorter line in the bubble must not push
    // the form up and down.
    <div className="relative z-10 flex h-[150px] items-end gap-1 pl-1 sm:h-[160px] sm:gap-3 sm:pl-6">
      <button
        type="button"
        aria-label="Boop the nose"
        onClick={() => {
          setBoops((n) => n + 1);
          setBooped(true);
        }}
        // Cut off at the card's top edge: sliding in or out, the pet stays
        // behind the card and never drops over the form.
        style={{ clipPath: "inset(-60px -30px 0 -30px)" }}
        className="w-[148px] shrink-0 cursor-pointer touch-manipulation sm:w-[184px]"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.svg
            key={kind}
            viewBox="0 0 220 148"
            className="block w-full overflow-visible"
            initial={still ? false : { y: 90 }}
            animate={{ y: 0 }}
            exit={still ? undefined : { y: 110 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            aria-hidden
          >
            {/* Ducks behind the card on its way in and out. */}
            <clipPath id={`peek-${kind}`}>
              <rect x="-20" y="-40" width="260" height="188" />
            </clipPath>
            <g clipPath={`url(#peek-${kind})`}>
              <motion.g
                animate={
                  now === "puzzled"
                    ? { rotate: -13, y: 0 }
                    : now === "happy" && !still
                      ? { rotate: [0, -5, 5, -3, 0], y: [0, -12, 0, -6, 0] }
                      : { rotate: 0, y: now === "shy" ? 6 : 0 }
                }
                transition={now === "happy" ? { duration: 0.75 } : spring}
              >
                {kind === "dog" ? (
                  <DogHead mood={now} look={look} still={still} />
                ) : (
                  <CatHead mood={now} look={look} still={still} />
                )}
              </motion.g>
            </g>
            {/* Paws rest on the card's top edge and never cross its border. */}
            <clipPath id={`arms-${kind}`}>
              <rect x="-20" y="-60" width="260" height="208" />
            </clipPath>
            <g clipPath={`url(#arms-${kind})`}>
              <Paw
                x={62}
                to={now === "shy" ? { x: 25, y: -52 } : undefined}
                kind={kind}
              />
              <Paw
                x={158}
                to={now === "shy" ? { x: -25, y: -52 } : undefined}
                kind={kind}
              />
            </g>
          </motion.svg>
        </AnimatePresence>
      </button>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={text}
          initial={still ? false : { opacity: 0, scale: 0.8, rotate: -4 }}
          animate={{ opacity: 1, scale: 1, rotate: -1.5 }}
          exit={still ? undefined : { opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.18 }}
          style={{ transformOrigin: "0% 100%" }}
          className="relative mb-12 max-w-[15rem] rounded-[20px] border-2 border-[#171717] bg-white px-4 py-2.5 font-hand text-[22px] leading-[1.05] font-semibold text-[#171717] sm:mb-16 sm:max-w-[19rem] sm:text-[26px]"
        >
          {text}
          <svg
            viewBox="0 0 22 18"
            className="absolute -bottom-[2px] -left-[15px] w-[20px]"
            aria-hidden
          >
            <path
              d="M20 1 C15 9 9 14 2 16 C9 17 16 17 21 15"
              fill="#fff"
              stroke={INK}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </svg>
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

const line = {
  stroke: INK,
  strokeWidth: 4,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function Paw({
  x,
  to,
  kind,
}: {
  x: number;
  to?: { x: number; y: number };
  kind: "dog" | "cat";
}) {
  const up = to !== undefined;
  return (
    <motion.g animate={to ?? { x: 0, y: 0 }} transition={spring}>
      {/* A long arm, so a raised paw still reaches down behind the card. */}
      <rect
        x={x - 15}
        y={124}
        width={30}
        height={90}
        fill={kind === "dog" ? "#c9632f" : "#f3a35c"}
        {...line}
      />
      {/* The mitt: toes hang over the edge, or point up when it's raised. */}
      <rect
        x={x - 24}
        y={104}
        width={48}
        height={44}
        rx={20}
        fill={kind === "dog" ? "#c9632f" : "#f3a35c"}
        {...line}
      />
      <path
        d={
          up
            ? `M${x - 8} 105 v12 M${x + 8} 105 v12`
            : `M${x - 8} 134 v12 M${x + 8} 134 v12`
        }
        fill="none"
        {...line}
        strokeWidth={3}
      />
    </motion.g>
  );
}

function Eye({
  x,
  y,
  look,
  still,
  children,
}: {
  x: number;
  y: number;
  look: number;
  still: boolean;
  children: React.ReactNode;
}) {
  return (
    <motion.g animate={{ x: look * 5, y: 2 }} transition={spring}>
      <motion.g
        animate={still ? undefined : { scaleY: [1, 1, 0.08, 1] }}
        transition={{
          duration: 4.2,
          times: [0, 0.94, 0.97, 1],
          repeat: Infinity,
        }}
      >
        <g transform={`translate(${x} ${y})`}>{children}</g>
      </motion.g>
    </motion.g>
  );
}

function Goggles({ on }: { on: boolean }) {
  return (
    <motion.g
      initial={false}
      animate={{ y: on ? 0 : -90, opacity: on ? 1 : 0 }}
      transition={spring}
    >
      <path d="M52 74 H168" fill="none" {...line} strokeWidth={9} />
      {[88, 132].map((x) => (
        <g key={x}>
          <rect
            x={x - 20}
            y={57}
            width={40}
            height={34}
            rx={15}
            fill="#8fd6ea"
            fillOpacity={0.75}
            {...line}
          />
          <path
            d={`M${x - 9} 70 l8 -7`}
            stroke="#fff"
            strokeWidth={4}
            strokeLinecap="round"
          />
        </g>
      ))}
    </motion.g>
  );
}

type Face = { mood: Mood; look: number; still: boolean };

function DogHead({ mood, look, still }: Face) {
  const open = mood === "happy" || mood === "swim";
  return (
    <>
      {/* One ear pops up when it's confused. */}
      <motion.path
        d="M66 44 C38 20 12 50 20 92 C24 114 48 110 58 86 Z"
        fill="#c9632f"
        {...line}
        animate={{ rotate: mood === "happy" ? 12 : 0 }}
        transition={spring}
      />
      <motion.path
        d="M154 44 C182 20 208 50 200 92 C196 114 172 110 162 86 Z"
        fill="#c9632f"
        {...line}
        animate={{
          rotate: mood === "puzzled" ? -38 : mood === "happy" ? -12 : 0,
        }}
        transition={spring}
      />
      <path
        d="M110 24 C150 24 172 50 170 90 C168 126 146 150 110 150 C74 150 52 126 50 90 C48 50 70 24 110 24 Z"
        fill="#fffaf0"
        {...line}
      />
      <path
        d="M112 26 C146 25 168 48 168 84 C160 100 130 104 120 88 C112 74 108 46 112 26 Z"
        fill="#e2734f"
      />
      <Eye x={88} y={72} look={look} still={still}>
        <circle r={7.5} fill={INK} />
        <circle cx={2.5} cy={-2.5} r={2.4} fill="#fff" />
      </Eye>
      <Eye x={132} y={72} look={look} still={still}>
        <circle r={7.5} fill={INK} />
        <circle cx={2.5} cy={-2.5} r={2.4} fill="#fff" />
      </Eye>
      <path
        d={
          mood === "puzzled"
            ? "M78 58 q9 -7 18 -2 M124 50 q9 -8 18 0"
            : "M80 57 q8 -5 16 -1 M124 56 q8 -4 16 1"
        }
        fill="none"
        {...line}
        strokeWidth={3.5}
      />
      {open && (
        <path
          d="M101 119 C101 142 121 142 121 119 Z"
          fill="#f2869a"
          {...line}
          strokeWidth={3.5}
        />
      )}
      <path
        d="M111 104 V113 M111 113 C106 124 92 122 88 114 M111 113 C116 124 130 122 134 114"
        fill="none"
        {...line}
      />
      <path
        d="M97 94 C97 86 125 86 125 94 C125 102 116 107 111 107 C106 107 97 102 97 94 Z"
        fill={INK}
      />
      <path
        d="M104 92 q4 -2.5 8 -2"
        stroke="#fff"
        strokeWidth={2.5}
        strokeLinecap="round"
        fill="none"
      />
      <Goggles on={mood === "swim"} />
    </>
  );
}

function CatHead({ mood, look, still }: Face) {
  return (
    <>
      <path d="M58 72 L52 14 L96 38 Z" fill="#f3a35c" {...line} />
      <path d="M162 72 L168 14 L124 38 Z" fill="#f3a35c" {...line} />
      <path
        d="M64 46 L62 30 L76 38 Z M156 46 L158 30 L144 38 Z"
        fill="#f2869a"
      />
      <path
        d="M110 32 C154 32 178 58 176 94 C174 130 148 150 110 150 C72 150 46 130 44 94 C42 58 66 32 110 32 Z"
        fill="#f3a35c"
        {...line}
      />
      <path
        d="M110 36 V54 M96 38 V50 M124 38 V50 M50 88 H64 M52 104 H64 M170 88 H156 M168 104 H156"
        fill="none"
        {...line}
        stroke="#c9632f"
        strokeWidth={6}
      />
      {[86, 134].map((x) => (
        <g key={x}>
          <ellipse
            cx={x}
            cy={80}
            rx={14}
            ry={mood === "happy" ? 15 : 12}
            fill="#e9f28a"
            {...line}
            strokeWidth={3.5}
          />
          <Eye x={x} y={78} look={look} still={still}>
            <ellipse rx={mood === "happy" ? 7 : 3.4} ry={9} fill={INK} />
          </Eye>
          {/* Half-shut lids: not impressed. */}
          {mood !== "happy" && (
            <path
              d={`M${x - 15} 74 H${x + 15} C${x + 12} 64 ${x - 12} 64 ${x - 15} 74 Z`}
              fill="#f3a35c"
              {...line}
              strokeWidth={3.5}
            />
          )}
        </g>
      ))}
      <path
        d="M102 102 H118 L110 110 Z"
        fill="#f2869a"
        {...line}
        strokeWidth={3}
      />
      <path
        d="M110 110 V115 M110 115 C106 123 96 123 92 117 M110 115 C114 123 124 123 128 117"
        fill="none"
        {...line}
        strokeWidth={3.5}
      />
      <path
        d="M72 108 L30 102 M72 116 L32 122 M148 108 L190 102 M148 116 L188 122"
        fill="none"
        {...line}
        strokeWidth={2.5}
      />
      <Goggles on={mood === "swim"} />
    </>
  );
}
