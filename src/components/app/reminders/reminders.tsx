"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Cake,
  Check,
  MessageCircle,
  Pill,
  Send,
  Scissors,
  StickyNote,
  Syringe,
  Trash2,
  Undo2,
  X,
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
import { Pills } from "../pills";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AddReminder } from "./add";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { dayMonth, today as todayIst } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer, formatPhone } from "../kit";
import { useMe } from "../me";
import { PetLink } from "@/components/app/pet-link";
import { PageHeader, PageTitle } from "@/components/app/page-header";
import { useKept } from "@/lib/kept";
import { HeaderTools } from "@/components/app/header-tools";

type Reminder = FunctionReturnType<typeof api.reminders.list>[number];
type Kind = Reminder["kind"];
type Filter = Kind;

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
    value: "deworming",
    label: "Deworming",
    icon: Pill,
    tone: "bg-surface-2 text-ink-soft",
  },
  {
    value: "grooming",
    label: "Grooming",
    icon: Scissors,
    tone: "bg-terracotta/15 text-terracotta",
  },
  {
    value: "custom",
    label: "Custom",
    icon: StickyNote,
    tone: "bg-sunflower/15 text-sunflower",
  },
];

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const petsText = (pets: string[]) =>
  pets.length <= 2
    ? pets.join(" and ")
    : `${pets.slice(0, -1).join(", ")} and ${pets.at(-1)}`;

/** A friendly WhatsApp message for the reminder, in the lounge's voice. */
function message(r: Reminder, today: string): string {
  const hi = r.owner ? `Hi ${firstName(r.owner)},` : "Hi,";
  const pet = petsText(r.pets) || "your pet";
  const day = dayMonth(r.date);
  const late = r.date < today;
  const sign = "Risho's Paw Lounge";
  if (r.custom)
    return `${hi} a quick reminder from us${r.pets[0] ? ` about ${pet}` : ""}: ${r.title}. Reply here or call us and we'll sort it out. ${sign}`;
  // Every care reminder ends by asking, kindly, whether they'd like to come.
  const ask =
    "Would you like to bring them in? A quick yes or no works for us, whenever you get a moment. Thank you.";
  switch (r.kind) {
    case "vaccine":
      return `${hi} a gentle reminder that ${pet} ${late ? "was" : "is"} due for the ${r.item} on ${day}. We can give it here at the lounge. ${ask} ${sign}`;
    case "deworming":
      return `${hi} a gentle reminder that ${pet} ${late ? "was" : "is"} due for deworming on ${day}${r.last ? `, three months after the last one on ${dayMonth(r.last)}` : ""}. We can do it here at the lounge. ${ask} ${sign}`;
    case "birthday":
      return late
        ? `${hi} belated birthday wishes to ${pet} from all of us. Hope ${pet} had a lovely day full of treats. ${sign}`
        : `${hi} happy birthday to ${pet} from all of us. Hope ${pet} has a lovely day full of treats. ${sign}`;
    case "custom":
      return "";
    case "grooming":
      return r.item === "Grooming"
        ? `${hi} it's been a while since ${pet}'s last groom${r.last ? `, on ${dayMonth(r.last)}` : ""}, so a fresh bath and trim is due. ${ask} ${sign}`
        : `${hi} a gentle reminder that ${pet} is due for ${(r.item ?? "a tidy up").toLowerCase()}${r.last ? `, last done on ${dayMonth(r.last)}` : ""}. ${ask} ${sign}`;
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
    stage: "sent",
    label: "Reminder sent",
    dot: "bg-sunflower",
    empty: "Messaged, waiting to hear.",
  },
  {
    stage: "coming",
    label: "Client coming",
    dot: "bg-[#6aa8e8]",
    empty: "Parents who said yes.",
  },
  { stage: "done", label: "Done", dot: "bg-lawn", empty: "Nothing done yet." },
  {
    stage: "no",
    label: "Client said no",
    dot: "bg-ink-soft/60",
    empty: "Nobody has said no.",
  },
];

/** Nothing more to do on these. */
const closed = (s: Stage) => s === "done" || s === "no";

const WISH_COLUMNS: typeof COLUMNS = [
  { ...COLUMNS[0], empty: "No birthdays waiting." },
  {
    stage: "done",
    label: "Wished",
    dot: "bg-lawn",
    empty: "Nobody wished yet.",
  },
];

export function Reminders() {
  const me = useMe();
  const isAdmin = me.access === "admin";
  const [today] = useState(() => todayIst());
  const [filter, setFilter] = useKept<Filter>(
    "reminders",
    "vaccine",
    KINDS.map((k) => k.value),
  );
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
  // The board changes once the pill has landed. Swapping the cards while the
  // pill is still sliding made the slide stutter, so the board dims at once
  // and shows the new cards a moment later.
  const [boardFilter, setBoardFilter] = useState<Filter>(filter);
  useEffect(() => {
    const t = setTimeout(() => setBoardFilter(filter), 220);
    return () => clearTimeout(t);
  }, [filter]);
  const shown = all.filter((r) => r.kind === boardFilter);
  // Still needs a message: nobody has been told yet.
  const unsent = all.filter((r) => r.stage === "pending");
  const missed = unsent.filter((r) => r.date < today).length;
  const dueToday = unsent.filter((r) => r.date === today).length;
  const ahead = unsent.filter((r) => r.date > today).length;
  const coming = all.filter((r) => r.stage === "coming").length;

  // Where the pinned title and pills end, so column headings stop below them.
  const page = useRef<HTMLElement>(null);
  useEffect(() => {
    const main = page.current;
    const head = main?.querySelector<HTMLElement>("[data-page-header]");
    if (!main || !head) return;
    const measure = () => {
      // Just under the pinned island, with a little air.
      const top = parseFloat(getComputedStyle(head).top) || 12;
      main.style.setProperty("--head", `${top + head.offsetHeight + 6}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(head);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  return (
    <main
      ref={page}
      className="animate-in fade-in mx-auto w-full max-w-[1280px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8"
    >
      {/* The title and the pills stay put while the board scrolls. */}
      <PageHeader keep className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PageTitle>Reminders</PageTitle>
        {/* Wide screens: one row. Narrower: the pills drop below and slide sideways. */}
        <div className="order-last -ml-3 min-w-0 basis-full overflow-x-auto [scrollbar-width:none] lg:order-none lg:ml-0 lg:basis-auto [&::-webkit-scrollbar]:hidden">
          <Pills
            label="Show"
            className="flex-nowrap"
            value={filter}
            onChange={setFilter}
            options={[
              ...kinds.map((k) => ({
                value: k.value as Filter,
                label: k.label,
                count: rows && all.filter((r) => r.kind === k.value).length,
              })),
            ]}
          />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <AddReminder today={today} />
          <HeaderTools />
        </div>
      </PageHeader>

      {/* One sentence says where things stand. */}
      <div className="mt-5 max-w-[680px]">
        {rows === undefined ? (
          <Shimmer className="h-12 w-80 rounded-xl" />
        ) : (
          <>
            <p className="font-heading text-[30px] leading-[1.12] font-semibold tracking-[-0.03em] text-ink sm:text-[38px]">
              {missed > 0 ? (
                <>
                  <span className="text-terracotta tabular-nums">{missed}</span>{" "}
                  {missed === 1 ? "reminder is" : "reminders are"} overdue.
                </>
              ) : dueToday > 0 ? (
                <>
                  <span className="text-sunflower tabular-nums">
                    {dueToday}
                  </span>{" "}
                  to send today.
                </>
              ) : (
                "Nothing overdue."
              )}
            </p>
            <p className="mt-2 -rotate-1 font-hand text-[24px] leading-none text-ink-soft">
              {[
                missed > 0 && dueToday > 0 && `${dueToday} more due today`,
                ahead > 0 && `${ahead} coming up in the next 30 days`,
                coming > 0 &&
                  `${coming} ${coming === 1 ? "parent has" : "parents have"} said yes`,
              ]
                .filter(Boolean)
                .join(", ") || "all quiet for the next 30 days"}
            </p>
          </>
        )}
      </div>

      <Board
        rows={rows === undefined ? undefined : shown}
        swap={boardFilter}
        changing={filter !== boardFilter}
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
  swap,
  changing,
  today,
  onMove,
}: {
  rows: Reminder[] | undefined;
  /** Which filter the cards are for. A new one swaps the cards in one go. */
  swap: string;
  /** A new filter is on its way. */
  changing: boolean;
  today: string;
  onMove: (r: Reminder, stage: Stage) => void;
}) {
  const [over, setOver] = useState<Stage | null>(null);
  // The column a card is being carried out of. Each column is frosted glass,
  // which paints later columns on top, so this one is raised above the rest
  // or the carried card slides underneath them.
  const [lifted, setLifted] = useState<Stage | null>(null);
  // The card just dropped on Done, for its little green tick.
  const [landed, setLanded] = useState<string | null>(null);
  // Birthdays only need two columns: still to wish, and wished.
  const wishes = swap === "birthday";
  const columns = wishes ? WISH_COLUMNS : COLUMNS;
  // Deleting asks twice: first which one, then "are you sure".
  const [asking, setAsking] = useState<Reminder | null>(null);
  const [sure, setSure] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const remove = useMutation(api.reminders.remove);
  // "Send reminders" on Pending: the cards it would go out for, once asked.
  const [sending, setSending] = useState<Reminder[] | null>(null);
  const [busy, setBusy] = useState(false);
  const sendAll = useMutation(api.reminders.sendAll);
  const send = async (list: Reminder[] | null = sending) => {
    if (!list || busy) return;
    setBusy(true);
    try {
      const res = await sendAll({
        today,
        items: list.map((r) => ({ key: r.key, text: message(r, today) })),
      });
      const parts = [
        `${res.sent} sent${res.sent ? `, ${res.app} to the app` : ""}`,
        res.missed > 0 &&
          `${res.missed} left in Pending: ${res.whatsapp ? "no phone or app to reach them on" : "WhatsApp isn't connected yet and they don't have the app"}`,
      ].filter(Boolean);
      (res.sent > 0 ? toast.success : toast.error)(parts.join(". "));
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
    setSending(null);
  };
  const stopAsking = () => {
    setAsking(null);
    setSure(false);
    setDeleting(false);
  };
  const moveTo = (r: Reminder, stage: Stage) => {
    if (r.stage === stage) return;
    // Bought at the lounge: it is done, and stays done.
    if (r.paid) return;
    // A birthday that has been wished stays wished.
    if (r.kind === "birthday" && !r.custom && r.stage !== "pending") return;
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
      <motion.div
        key={swap}
        initial={{ opacity: 0 }}
        animate={{ opacity: changing ? 0.3 : 1 }}
        transition={{ duration: 0.16, ease: "easeOut" }}
        className={cn(
          "mt-8 grid w-full items-stretch gap-4",
          wishes
            ? "max-w-[760px] sm:grid-cols-2"
            : "md:grid-cols-3 xl:grid-cols-5 xl:gap-3",
        )}
      >
        {columns.map((col) => {
          const cards = (rows ?? [])
            .filter((r) =>
              wishes && col.stage === "done"
                ? r.stage !== "pending"
                : r.stage === col.stage,
            )
            // Done and said no: the newest first. The rest: oldest date first.
            .sort((a, b) =>
              closed(col.stage)
                ? b.date.localeCompare(a.date)
                : a.date.localeCompare(b.date),
            );
          return (
            <section
              key={col.stage}
              aria-label={col.label}
              data-stage={col.stage}
              className={cn(
                // Frosted glass, not a hard-edged box.
                "relative flex min-w-0 flex-col rounded-3xl border bg-white/[0.04] p-2 pt-1 backdrop-blur-xl",
                lifted === col.stage ? "z-30" : "z-0",
                over === col.stage
                  ? "border-sunflower/70 bg-sunflower/[0.05] shadow-[0_0_0_4px_rgba(242,194,48,0.08)]"
                  : "border-white/10",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "absolute inset-x-5 top-[-1px] z-[11] h-[3px] rounded-b-full",
                  col.dot,
                )}
              />
              <h2 className="sticky top-[var(--head,0px)] z-10 -mx-2 mb-2 flex h-11 items-center gap-2 rounded-2xl bg-[#141a22]/85 px-4 backdrop-blur-2xl font-heading text-[15px] font-semibold tracking-[-0.01em] text-ink">
                {col.label}
                {col.stage === "pending" && cards.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSending(cards)}
                    aria-label="Send reminders"
                    className="ml-auto inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-sunflower px-2.5 whitespace-nowrap font-sans text-[12.5px] font-semibold tracking-normal text-black hover:bg-[#e0b320]"
                  >
                    <Send className="size-3.5" /> Send
                    <span className="min-[1700px]:hidden">all</span>
                    <span className="max-[1699px]:hidden">reminders</span>
                  </button>
                )}
                <span
                  className={cn(
                    "rounded-full bg-surface-2 px-2 py-0.5 font-sans text-[12px] font-medium tracking-normal text-ink-soft tabular-nums",
                    !(col.stage === "pending" && cards.length > 0) && "ml-auto",
                  )}
                >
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
                <p className="grid min-h-[132px] flex-1 place-items-center rounded-2xl bg-white/[0.03] px-4 py-6 text-center font-hand text-[20px] leading-tight text-ink-soft">
                  {col.empty.toLowerCase().replace(/\.$/, "")}
                </p>
              ) : (
                <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
                  <AnimatePresence initial={false}>
                    {cards.map((r) => (
                      <Card
                        key={r.key}
                        r={r}
                        today={today}
                        landed={landed === r.key}
                        onMove={(stage) => moveTo(r, stage)}
                        onDelete={() => setAsking(r)}
                        onSend={() => send([r])}
                        onCarry={(x, y) =>
                          setOver(x === null ? null : columnAt(x, y!))
                        }
                        onLift={(up) => setLifted(up ? col.stage : null)}
                        onDrop={(x, y) => {
                          const to = columnAt(x, y);
                          setOver(null);
                          if (to && to !== col.stage) setLifted(null);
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
      </motion.div>
      <Dialog
        open={!!sending}
        onOpenChange={(o) => !o && !busy && setSending(null)}
      >
        <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-sm">
          <DialogHeader className="mb-5">
            <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
              Send {sending?.length}{" "}
              {sending?.length === 1 ? "reminder" : "reminders"}?
            </DialogTitle>
            <DialogDescription className="text-[14px] text-ink-soft">
              Each parent gets a WhatsApp message and a notification in the app.
              The ones that go out move to Reminder sent.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSending(null)}
              disabled={busy}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[14px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => send()}
              disabled={busy}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-sunflower px-3.5 text-[14px] font-semibold text-black hover:bg-[#e0b320] disabled:opacity-40"
            >
              Send
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!asking}
        onOpenChange={(o) => !o && !deleting && stopAsking()}
      >
        <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-sm">
          <DialogHeader className="mb-5">
            <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
              {sure ? "Are you sure?" : "Delete this reminder?"}
            </DialogTitle>
            <DialogDescription className="text-[14px] text-ink-soft">
              {sure
                ? "It can't be brought back once it's deleted."
                : asking &&
                  `${asking.pets[0] ? `${asking.pets[0]}, ` : ""}${(asking.custom ? asking.title : (asking.item ?? asking.title)).toLowerCase()}, due ${dayMonth(asking.date)}. It goes off the board for everyone.`}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={stopAsking}
              disabled={deleting}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[14px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              {sure ? "Keep it" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => {
                if (!sure) return setSure(true);
                if (!asking) return;
                setDeleting(true);
                remove({ key: asking.key })
                  .then(() => toast.success("Reminder deleted"))
                  .catch((err) => toast.error(errorText(err)))
                  .finally(stopAsking);
              }}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[14px] font-semibold disabled:opacity-40",
                sure
                  ? "bg-[#e5484d] text-white hover:bg-[#e5484d]/90"
                  : "text-[#ff6369] hover:bg-surface-2",
              )}
            >
              {sure ? "Yes, delete it" : "Delete"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </Moving>
  );
}

function Card({
  r,
  today,
  landed,
  onMove,
  onDelete,
  onSend,
  onCarry,
  onLift,
  onDrop,
}: {
  onLift: (up: boolean) => void;
  r: Reminder;
  today: string;
  landed: boolean;
  onMove: (stage: Stage) => void;
  onDelete: () => void;
  onSend: () => void;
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
  const wish = r.kind === "birthday" && !r.custom;
  const shut = closed(r.stage) || (wish && r.stage !== "pending");
  const late = r.date < today && !shut;
  const small =
    "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors";
  const icon =
    "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors";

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
      onDragStart={() => {
        z.set(50);
        onLift(true);
      }}
      onDragTransitionEnd={() => {
        z.set(0);
        onLift(false);
      }}
      drag
      dragSnapToOrigin
      dragElastic={0.9}
      dragMomentum={false}
      // Let go anywhere else and it springs home with a wobble.
      dragTransition={{ bounceStiffness: 320, bounceDamping: 14 }}
      whileDrag={{
        // Solid while carried, so what is underneath does not show through.
        backgroundColor: "rgba(22,32,43,0.97)",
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
          // Late shows in the date, not as a red box round the whole card.
          "group/card cursor-grab touch-none rounded-2xl border border-white/10 bg-white/[0.06] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] select-none",
          shut && "opacity-70",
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
          <span className="min-w-0 truncate text-[12px] font-medium text-ink-soft">
            {r.custom
              ? r.type
                ? `Custom, ${KINDS.find((k) => k.value === r.type)
                    ?.label.replace(/s$/, "")
                    .toLowerCase()}`
                : "Custom"
              : (r.item ?? kind.label.replace(/s$/, ""))}
          </span>
          <span
            className={cn(
              "ml-auto shrink-0 rounded-full px-2 py-1 text-[12px] leading-none font-medium whitespace-nowrap tabular-nums",
              late
                ? "bg-terracotta/14 text-terracotta"
                : r.date === today
                  ? "bg-sunflower/14 text-sunflower"
                  : "bg-white/[0.07] text-ink-soft",
            )}
          >
            {r.date === today
              ? "today"
              : late
                ? `late, ${dayMonth(r.date)}`
                : dayMonth(r.date)}
          </span>
        </div>
        <div className="mt-2.5 flex items-center gap-1">
          <p
            className={cn(
              "min-w-0 flex-1 truncate font-heading text-[17px] leading-tight font-semibold tracking-[-0.01em] text-ink",
              r.stage === "done" &&
                !wish &&
                "line-through decoration-ink-soft/50",
            )}
          >
            {/* The parent's name leads, and opens their profile. */}
            {r.owner ? (
              <PetLink petId={r.petIds[0]}>{r.owner}</PetLink>
            ) : (
              r.title
            )}
          </p>
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete reminder"
            title="Delete reminder"
            className="-mr-1.5 grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-soft/60 opacity-0 transition-opacity group-hover/card:opacity-100 hover:text-terracotta focus-visible:opacity-100 max-md:opacity-100"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
        {(r.custom || r.kind === "birthday") && r.owner && (
          <p
            className={cn(
              "mt-1 leading-snug",
              r.kind === "birthday" && !r.custom
                ? "font-hand text-[21px] leading-none text-sunflower"
                : "text-[13.5px] text-ink",
            )}
          >
            {r.title}
          </p>
        )}
        {r.custom && r.note && (
          <p className="mt-1 line-clamp-3 text-[12.5px] leading-snug text-ink-soft">
            {r.note}
          </p>
        )}
        {r.phone && (
          <p className="mt-1 text-[12.5px] text-ink-soft tabular-nums">
            {formatPhone(r.phone)}
          </p>
        )}
        {r.last && (
          <p className="mt-0.5 truncate text-[12.5px] text-ink-soft">
            Last {dayMonth(r.last)}
            {r.last.slice(0, 4) !== today.slice(0, 4) &&
              ` ${r.last.slice(0, 4)}`}
            , {r.from === "lounge" ? "at the lounge" : "parent told us"}
          </p>
        )}
        {r.stage !== "pending" && (
          <p className="mt-0.5 truncate text-[12.5px] text-ink-soft">
            <span className={r.auto ? "text-lawn" : "text-sunflower"}>
              {r.auto ? "Auto" : "Manual"}
            </span>
            {r.paid
              ? `, paid here ${dayMonth(r.paid)}`
              : r.auto
                ? ", WhatsApp reply"
                : r.by
                  ? `, by ${r.by}`
                  : ""}
          </p>
        )}
        <div className="mt-3 flex items-center gap-1.5">
          {wa && !shut && (
            <a
              href={wa}
              target="_blank"
              rel="noreferrer"
              aria-label="Message on WhatsApp"
              title="Message on WhatsApp"
              className={cn(
                icon,
                "border border-line text-ink-soft hover:text-ink",
              )}
            >
              <MessageCircle className="size-4" />
            </a>
          )}
          {!shut && (r.stage === "sent" || r.stage === "coming") && (
            <button
              type="button"
              onClick={() => onMove("no")}
              aria-label="Client said no"
              title="Client said no"
              className={cn(
                icon,
                "border border-line text-ink-soft hover:text-terracotta",
              )}
            >
              <X className="size-4" />
            </button>
          )}
          {r.stage === "pending" && (
            <button
              type="button"
              onClick={wish ? () => onMove("done") : onSend}
              className={cn(
                small,
                "h-8 flex-1 justify-center",
                wish
                  ? "bg-lawn/12 text-lawn hover:bg-lawn/20"
                  : "bg-sunflower/12 text-sunflower hover:bg-sunflower/20",
              )}
            >
              {wish ? (
                <Check className="size-3.5" />
              ) : (
                <Send className="size-3.5" />
              )}
              {wish ? "Wished?" : "Send"}
            </button>
          )}
          {!shut && (r.stage === "sent" || r.stage === "coming") && (
            <button
              type="button"
              onClick={() => onMove(r.stage === "sent" ? "coming" : "done")}
              className={cn(
                small,
                "h-8 flex-1 justify-center bg-lawn/12 text-lawn hover:bg-lawn/20",
              )}
            >
              <Check className="size-3.5" />
              {r.stage === "sent" ? "Coming" : "Done"}
            </button>
          )}
          {shut && (
            <>
              {!wish && !r.paid && (
                <button
                  type="button"
                  onClick={() => onMove("pending")}
                  aria-label="Back to Pending"
                  title="Back to Pending"
                  className={cn(
                    icon,
                    "ml-auto text-ink-soft hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <Undo2 className="size-4" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </motion.li>
  );
}
