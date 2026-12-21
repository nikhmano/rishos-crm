"use client";

import { useTapped } from "@/lib/use-tapped";

import { useState, type ComponentType } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Cake,
  Check,
  IndianRupee,
  MessageCircle,
  Play,
  Syringe,
  Undo2,
  UserRound,
} from "lucide-react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import { Moving } from "@/components/still";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { dayMonth, today as todayIst } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer, formatPhone } from "../kit";
import { useMe } from "../me";
import { LinkedTitle } from "@/components/app/pet-link";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type Reminder = FunctionReturnType<typeof api.reminders.list>[number];
type Kind = Reminder["kind"];
type Filter = "all" | Kind;

const KINDS: {
  value: Kind;
  label: string;
  icon: ComponentType<{ className?: string }>;
  tone: string;
  admin?: boolean;
}[] = [
  {
    value: "vaccine",
    label: "Vaccines",
    icon: Syringe,
    tone: "bg-lawn/15 text-lawn",
  },
  {
    value: "birthday",
    label: "Birthdays",
    icon: Cake,
    tone: "bg-sunflower/15 text-sunflower",
  },
  {
    value: "payment",
    label: "Payments",
    icon: IndianRupee,
    tone: "bg-terracotta/15 text-terracotta",
    admin: true,
  },
  {
    value: "enquiry",
    label: "Enquiries",
    icon: UserRound,
    tone: "bg-surface-2 text-ink-soft",
  },
];

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const petsText = (pets: string[]) =>
  pets.length <= 2
    ? pets.join(" and ")
    : `${pets.slice(0, -1).join(", ")} and ${pets.at(-1)}`;

/** A friendly WhatsApp message for the reminder, in the lounge's voice. */
function message(r: Reminder, today: string): string {
  const hi = `Hi ${firstName(r.owner)},`;
  const pet = petsText(r.pets) || "your pet";
  const day = dayMonth(r.date);
  const late = r.date < today;
  const sign = "Risho's Paw Lounge";
  switch (r.kind) {
    case "vaccine":
      return late
        ? `${hi} ${pet} was due for the ${r.vaccine} vaccine on ${day}. We can give it here at the lounge. Reply to book a slot. ${sign}`
        : `${hi} ${pet} is due for the ${r.vaccine} vaccine on ${day}. We can give it here at the lounge. Reply to book a slot. ${sign}`;
    case "birthday":
      return late
        ? `${hi} belated birthday wishes to ${pet} from all of us. Hope ${pet} had a lovely day full of treats. ${sign}`
        : `${hi} happy birthday to ${pet} from all of us. Hope ${pet} has a lovely day full of treats. ${sign}`;
    case "payment": {
      const amount = formatInr(r.amountPaise ?? 0);
      return r.when === "before"
        ? `${hi} looking forward to having ${pet} with us on ${day}. ${amount} is due for the stay. You can pay by UPI or at check-in. ${sign}`
        : `${hi} a gentle reminder that ${amount} is still due for ${pet}'s stay with us. You can pay by UPI or at the lounge. ${sign}`;
    }
    case "enquiry":
      return `${hi} this is ${sign}. You had asked about a stay${r.pets.length ? ` for ${pet}` : ""}. Would you like to come and see the place? Reply with a day that suits you.`;
  }
}

type Stage = Reminder["stage"];

const COLUMNS: { stage: Stage; label: string; dot: string; empty: string }[] = [
  {
    stage: "pending",
    label: "Pending",
    dot: "bg-terracotta",
    empty: "Nothing waiting.",
  },
  {
    stage: "doing",
    label: "Doing",
    dot: "bg-sunflower",
    empty: "Drag a card here when you start on it.",
  },
  { stage: "done", label: "Done", dot: "bg-lawn", empty: "Nothing done yet." },
];

export function Reminders() {
  const me = useMe();
  const isAdmin = me.access === "admin";
  const [today] = useState(() => todayIst());
  const [filter, setFilter] = useState<Filter>("all");
  const { slide, tap } = useTapped();
  const rows = useQuery(api.reminders.list, { today });

  const move = useMutation(api.reminders.move).withOptimisticUpdate(
    (store, { key, stage }) => {
      const cur = store.getQuery(api.reminders.list, { today });
      if (cur)
        store.setQuery(
          api.reminders.list,
          { today },
          cur.map((r) =>
            r.key === key
              ? { ...r, stage, by: stage === "pending" ? undefined : me.name }
              : r,
          ),
        );
    },
  );

  const kinds = KINDS.filter((k) => !k.admin || isAdmin);
  const all = rows ?? [];
  const shown = filter === "all" ? all : all.filter((r) => r.kind === filter);
  const waiting = all.filter((r) => r.stage !== "done");

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1280px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>Reminders</PageTitle>
        <div className="flex items-baseline gap-6 pb-1">
          <Figure
            value={rows && waiting.filter((r) => r.date < today).length}
            label="missed"
            tone="text-terracotta"
          />
          <Figure
            value={rows && waiting.filter((r) => r.date === today).length}
            label="today"
            tone="text-sunflower"
          />
          <Figure
            value={rows && waiting.filter((r) => r.date > today).length}
            label="coming up"
            tone="text-ink"
          />
        </div>
      </PageHeader>

      <Moving>
        <div
          role="radiogroup"
          aria-label="Show"
          className="mt-8 flex w-fit flex-wrap gap-1 rounded-full border border-line bg-surface p-1"
        >
          <Chip
            slide={slide}
            on={filter === "all"}
            onClick={() => {
              tap();
              setFilter("all");
            }}
            label="All"
            count={rows?.length}
          />
          {kinds.map((k) => (
            <Chip
              key={k.value}
              slide={slide}
              on={filter === k.value}
              onClick={() => {
                tap();
                setFilter(k.value);
              }}
              label={k.label}
              count={rows && all.filter((r) => r.kind === k.value).length}
            />
          ))}
        </div>
      </Moving>

      <Board
        rows={rows === undefined ? undefined : shown}
        today={today}
        onMove={(r, stage) =>
          move({ key: r.key, stage }).catch((err) =>
            toast.error(errorText(err)),
          )
        }
      />
    </main>
  );
}

/** The three columns. Cards are carried between them, or moved by button. */
export function Board({
  rows,
  today,
  onMove,
}: {
  rows: Reminder[] | undefined;
  today: string;
  onMove: (r: Reminder, stage: Stage) => void;
}) {
  const [over, setOver] = useState<Stage | null>(null);
  // The card just dropped on Done, for its little green tick.
  const [landed, setLanded] = useState<string | null>(null);
  const moveTo = (r: Reminder, stage: Stage) => {
    if (r.stage === stage) return;
    if (stage === "done") {
      setLanded(r.key);
      setTimeout(() => setLanded((k) => (k === r.key ? null : k)), 1400);
    }
    onMove(r, stage);
  };
  // Which column is under the pointer while a card is carried.
  const columnAt = (x: number, y: number): Stage | null => {
    for (const el of document.elementsFromPoint(x, y)) {
      const stage = (el as HTMLElement).dataset?.stage;
      if (stage) return stage as Stage;
    }
    return null;
  };

  return (
    <Moving>
      <div className="mt-8 grid w-full items-start gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const cards = (rows ?? [])
            .filter((r) => r.stage === col.stage)
            // Done: the newest first. The rest: oldest date first.
            .sort((a, b) =>
              col.stage === "done"
                ? b.date.localeCompare(a.date)
                : a.date.localeCompare(b.date),
            );
          return (
            <section
              key={col.stage}
              aria-label={col.label}
              data-stage={col.stage}
              className={cn(
                "rounded-2xl border bg-surface/40 p-2.5",
                over === col.stage
                  ? "border-sunflower/70 bg-sunflower/[0.05] shadow-[0_0_0_4px_rgba(242,194,48,0.08)]"
                  : "border-line",
              )}
            >
              <h2 className="flex items-center gap-2 px-2 pt-1.5 pb-3 text-[14.5px] font-semibold text-ink">
                <span className={cn("size-2 rounded-full", col.dot)} />
                {col.label}
                <span className="ml-auto rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-ink-soft tabular-nums">
                  {rows ? cards.length : "–"}
                </span>
              </h2>
              {rows === undefined ? (
                <div className="grid gap-2.5">
                  {[0, 1].map((i) => (
                    <Shimmer key={i} className="h-[112px] rounded-xl" />
                  ))}
                </div>
              ) : cards.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line/80 px-4 py-8 text-center text-[13px] text-ink-soft">
                  {col.empty}
                </p>
              ) : (
                <ul className="grid gap-2.5">
                  <AnimatePresence initial={false}>
                    {cards.map((r) => (
                      <Card
                        key={r.key}
                        r={r}
                        today={today}
                        landed={landed === r.key}
                        onMove={(stage) => moveTo(r, stage)}
                        onCarry={(x, y) =>
                          setOver(x === null ? null : columnAt(x, y!))
                        }
                        onDrop={(x, y) => {
                          const to = columnAt(x, y);
                          setOver(null);
                          if (to) moveTo(r, to);
                        }}
                      />
                    ))}
                  </AnimatePresence>
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </Moving>
  );
}

function Figure({
  value,
  label,
  tone,
}: {
  value?: number;
  label: string;
  tone: string;
}) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span
        className={cn(
          "font-heading text-[20px] font-semibold tabular-nums",
          value ? tone : "text-ink-soft",
        )}
      >
        {value === undefined ? "–" : value}
      </span>
      <span className="text-[13.5px] text-ink-soft">{label}</span>
    </span>
  );
}

function Chip({
  on,
  onClick,
  label,
  count,
  slide,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  count?: number;
  slide: ReturnType<typeof useTapped>["slide"];
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap",
        on ? "text-black" : "text-ink-soft hover:text-ink",
      )}
    >
      {on && (
        <motion.span
          layoutId="reminder-kind"
          transition={slide}
          className="absolute inset-0 rounded-full bg-sunflower"
        />
      )}
      <span className="relative">{label}</span>
      <span
        className={cn(
          "relative min-w-[1ch] tabular-nums",
          on ? "text-black/60" : "text-ink-soft",
        )}
      >
        {count ?? ""}
      </span>
    </button>
  );
}

function Card({
  r,
  today,
  landed,
  onMove,
  onCarry,
  onDrop,
}: {
  r: Reminder;
  today: string;
  landed: boolean;
  onMove: (stage: Stage) => void;
  onCarry: (x: number | null, y?: number) => void;
  onDrop: (x: number, y: number) => void;
}) {
  // Gravity: the card swings with how fast it's carried, like it hangs
  // from the finger, and settles back level on a spring.
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  // Stays above the other cards until it has flown all the way home.
  const z = useMotionValue(0);
  const swing = useSpring(
    useTransform(useVelocity(x), [-2000, 0, 2000], [-14, 0, 14]),
    { stiffness: 260, damping: 16 },
  );
  const kind = KINDS.find((k) => k.value === r.kind)!;
  const Icon = kind.icon;
  const wa = r.phone
    ? `https://wa.me/91${r.phone}?text=${encodeURIComponent(message(r, today))}`
    : undefined;
  const late = r.date < today && r.stage !== "done";
  const small =
    "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors";

  return (
    <motion.li
      layout="position"
      // Fades in softly; cards already there glide to their new place with
      // no overshoot, so switching filters never jumps.
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }}
      transition={{
        opacity: { duration: 0.22, ease: "easeOut" },
        scale: { type: "spring", stiffness: 380, damping: 30 },
        layout: { type: "spring", stiffness: 300, damping: 38 },
      }}
      // Picked up: it lifts, tilts and casts a shadow, then springs home
      // if it isn't dropped on another column.
      style={{ x, y, rotate: swing, zIndex: z }}
      onDragStart={() => z.set(50)}
      onDragTransitionEnd={() => z.set(0)}
      drag
      dragSnapToOrigin
      dragElastic={0.9}
      dragMomentum={false}
      // Let go anywhere else and it springs home with a wobble.
      dragTransition={{ bounceStiffness: 320, bounceDamping: 14 }}
      whileDrag={{
        scale: 1.06,
        boxShadow: "0 24px 48px -12px rgba(0,0,0,0.75)",
        cursor: "grabbing",
      }}
      // info.point is on the page; the columns are found on screen.
      onDrag={(_, info) =>
        onCarry(info.point.x - scrollX, info.point.y - scrollY)
      }
      onDragEnd={(_, info) =>
        onDrop(info.point.x - scrollX, info.point.y - scrollY)
      }
      className="relative list-none rounded-xl"
    >
      {/* A green tick pops over a card just dropped on Done. */}
      <AnimatePresence>
        {landed && (
          <motion.span
            aria-hidden
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: [0, 1.25, 1], opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ duration: 0.45 }}
            className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl bg-lawn/15"
          >
            <span className="grid size-12 place-items-center rounded-full bg-lawn text-black shadow-[0_0_24px_rgba(74,222,128,0.5)]">
              <Check className="size-6" strokeWidth={3} />
            </span>
          </motion.span>
        )}
      </AnimatePresence>
      <div
        className={cn(
          "cursor-grab touch-none rounded-xl border bg-surface p-3.5 select-none",
          late ? "border-terracotta/40" : "border-line",
          r.stage === "done" && "opacity-70",
        )}
      >
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-full",
              kind.tone,
            )}
          >
            <Icon className="size-3.5" />
          </span>
          <span className="text-[12px] font-medium text-ink-soft">
            {kind.label.replace(/s$/, "")}
          </span>
          <span
            className={cn(
              "ml-auto rounded-full px-2 py-0.5 text-[11.5px] font-medium tabular-nums",
              late
                ? "bg-terracotta/14 text-terracotta"
                : r.date === today
                  ? "bg-sunflower/14 text-sunflower"
                  : "bg-surface-2 text-ink-soft",
            )}
          >
            {r.date === today
              ? "Today"
              : late
                ? `${dayMonth(r.date)}, missed`
                : dayMonth(r.date)}
          </span>
        </div>
        <p
          className={cn(
            "mt-2.5 text-[14px] leading-snug font-medium text-ink",
            r.stage === "done" && "line-through decoration-ink-soft/50",
          )}
        >
          <LinkedTitle text={r.title} names={r.pets} ids={r.petIds} />
        </p>
        <p className="mt-1 truncate text-[12.5px] text-ink-soft">
          {r.owner}
          {r.phone && (
            <span className="tabular-nums">, {formatPhone(r.phone)}</span>
          )}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {wa && r.stage !== "done" && (
            <a
              href={wa}
              target="_blank"
              rel="noreferrer"
              className={cn(
                small,
                "border border-line text-ink-soft hover:text-ink",
              )}
            >
              <MessageCircle className="size-3.5" />
              WhatsApp
            </a>
          )}
          {r.stage === "pending" && (
            <button
              type="button"
              onClick={() => onMove("doing")}
              className={cn(
                small,
                "ml-auto bg-sunflower/12 text-sunflower hover:bg-sunflower/20",
              )}
            >
              <Play className="size-3.5" />
              Start
            </button>
          )}
          {r.stage === "doing" && (
            <>
              <button
                type="button"
                onClick={() => onMove("pending")}
                aria-label="Back to Pending"
                className={cn(small, "text-ink-soft hover:bg-surface-2")}
              >
                <Undo2 className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onMove("done")}
                className={cn(
                  small,
                  "ml-auto bg-lawn/12 text-lawn hover:bg-lawn/20",
                )}
              >
                <Check className="size-3.5" />
                Done
              </button>
            </>
          )}
          {r.stage === "done" && (
            <>
              {r.by && (
                <span className="text-[12px] text-ink-soft">By {r.by}</span>
              )}
              <button
                type="button"
                onClick={() => onMove("pending")}
                className={cn(
                  small,
                  "ml-auto text-ink-soft hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Undo2 className="size-3.5" />
                Undo
              </button>
            </>
          )}
        </div>
      </div>
    </motion.li>
  );
}
