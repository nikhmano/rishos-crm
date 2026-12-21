"use client";

import { SearchBox } from "../search-box";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, animate, motion, useMotionValue } from "motion/react";
import { Moving } from "@/components/still";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Check,
  ChevronLeft,
  MessageCircle,
  ImagePlus,
  Send,
  Smartphone,
  X,
} from "lucide-react";
import { photoFor } from "@/lib/breed-photo";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { clockTime, relativeDay, today as todayIso } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Empty, PetMark, Shimmer, field, formatPhone } from "../kit";
import { useMe } from "../me";
import { dayOf, primary } from "../enquiries/shared";
import { MediaPicker, SentThumbs, useMediaTray } from "./media";
import { TAGS, type Tag, composeMessage, istHour, joinAnd } from "./message";
import { PetNames } from "@/components/app/pet-link";
import {
  TypingBubble,
  useStillTyping,
  useTypingPing,
} from "@/components/chat/typing";
import { PageHeader, PageTitle } from "@/components/app/page-header";
import { useSendAppLink } from "../customers/app-link";

type Stay = FunctionReturnType<typeof api.updates.lounge>[number];
type Other = FunctionReturnType<typeof api.updates.others>[number];

const chip = (on: boolean) =>
  cn(
    "h-9 cursor-pointer rounded-xl border px-3.5 text-[13.5px] font-medium transition-colors",
    on
      ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
      : "border-line bg-surface text-ink hover:bg-surface-2",
  );

type Thread = FunctionReturnType<typeof api.chat.thread>;

// A soft spring with no bounce: the new screen eases in while the old one
// fades out quickly underneath, so the two never fight for attention.
const SLIDE = { type: "spring", duration: 0.55, bounce: 0 } as const;
type Item = Thread["items"][number];

/**
 * Updates: every pet in the lounge as a photo. Tap one to open the chat with
 * their parent: what the team sent, what the parent wrote back, and a box to
 * reply or send a photo update. The open chat lives in the address
 * (?chat=<customer>), so a refresh or a notification lands on it.
 */
export function Updates() {
  const [today] = useState(todayIso);
  const stays = useQuery(api.updates.lounge, { date: today });
  const params = useSearchParams();
  const [open, setOpen] = useState<string | null>(() => params.get("chat"));
  // The screen can stay alive in the background between visits, so a new
  // ?chat= (from a pet's profile or a notification) has to open that chat
  // even when the screen was already mounted.
  const asked = params.get("chat");
  const [lastAsked, setLastAsked] = useState(asked);
  if (asked !== lastAsked) {
    setLastAsked(asked);
    if (asked) setOpen(asked);
  }
  const [q, setQ] = useState("");
  // Wide list: pets in the lounge now, or every other pet parent.
  const [only, setOnly] = useState<"in" | "out">("in");
  const convex = useConvex();
  // Two panes from tablet width up.
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Starts loading the chat the moment a finger touches the tile, so it
  // slides in already filled instead of swapping placeholders for messages.
  const warm = (customerId: Id<"customers">) =>
    convex.prewarmQuery({
      query: api.chat.thread,
      args: { customerId, limit: STEP },
    });

  const openChat = (customerId: Id<"customers">) => setOpen(customerId);

  useEffect(() => {
    const url = open ? `/updates?chat=${open}` : "/updates";
    if (window.location.pathname + window.location.search !== url)
      window.history.replaceState(null, "", url);
  }, [open]);

  const stay = open ? stays?.find((s) => s.customer._id === open) : undefined;
  const others = useQuery(api.updates.others, wide ? {} : "skip");
  const other =
    open && !stay ? others?.find((o) => o.customer._id === open) : undefined;

  const needle = q.trim().toLowerCase();
  const todo = (stays ?? []).filter((s) => s.updates.length === 0).length;
  const shown = (stays ?? [])
    .filter(
      (s) =>
        !needle ||
        s.customer.name.toLowerCase().includes(needle) ||
        s.pets.some((p) => p.name.toLowerCase().includes(needle)),
    )
    // Unread replies first, then pets nobody has sent anything about today.
    .sort(
      (a, b) =>
        Number(b.unread > 0) - Number(a.unread > 0) ||
        Number(a.updates.length > 0) - Number(b.updates.length > 0) ||
        a.pets[0].name.localeCompare(b.pets[0].name),
    );

  const grid = (
    <main className="mx-auto flex w-full max-w-[1120px] flex-col px-5 pt-4 pb-6 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <PageTitle>Updates</PageTitle>
          <p className="mt-1 text-[15px] text-ink-soft">
            Tap a pet to chat with their parent.
          </p>
        </div>
        <SearchBox
          value={q}
          onChange={setQ}
          label="Search pets"
          hint="Pet or owner"
          className="max-sm:w-full"
        />
      </PageHeader>

      {stays === undefined ? (
        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <Shimmer key={i} className="h-48 rounded-2xl" />
          ))}
        </div>
      ) : stays.length === 0 ? (
        <div className="mt-8">
          <Empty
            title="No pets in the lounge"
            body="Chats open up once a pet is checked in."
          />
        </div>
      ) : shown.length === 0 ? (
        <p className="mt-8 text-[14px] text-ink-soft">No one by that name.</p>
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
          {shown.map((s) => (
            <li key={s._id}>
              <PetTile
                stay={s}
                onWarm={() => warm(s.customer._id)}
                onOpen={() => openChat(s.customer._id)}
              />
            </li>
          ))}
        </ul>
      )}
    </main>
  );

  // On a computer: WhatsApp-style, parents down the left, the open chat on
  // the right. On a phone the grid stays and the chat slides over it.
  if (wide)
    return (
      <div className="fixed inset-x-0 top-[calc(4rem+1px+env(safe-area-inset-top))] bottom-0 flex md:top-0 md:left-(--side-bar)">
        <aside className="flex w-[340px] shrink-0 flex-col border-r border-line lg:w-[380px]">
          <div className="shrink-0 px-5 pt-7 pb-3">
            <PageTitle>Updates</PageTitle>
            {stays && stays.length > 0 && (
              <p className="mt-1 text-[13px] text-ink-soft tabular-nums">
                {stays.length} {stays.length === 1 ? "family" : "families"} in
                the lounge, {todo} still to hear from you today
              </p>
            )}
            <SearchBox
              full
              className="mt-4"
              value={q}
              onChange={setQ}
              label="Search parents"
              hint="Pet or parent"
            />
            <HouseSwitch
              value={only}
              onChange={setOnly}
              inCount={stays?.length}
              outCount={others?.length}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
            {only === "out" ? (
              others === undefined ? (
                <div className="grid gap-2 px-3">
                  {[0, 1, 2, 3].map((i) => (
                    <Shimmer key={i} className="h-16 rounded-xl" />
                  ))}
                </div>
              ) : (
                <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
                  {others
                    .filter(
                      (o) =>
                        !needle ||
                        o.customer.name.toLowerCase().includes(needle) ||
                        o.pets.some((p) =>
                          p.name.toLowerCase().includes(needle),
                        ),
                    )
                    .map((o) => (
                      <li key={o.customer._id}>
                        <OtherRow
                          other={o}
                          on={open === o.customer._id}
                          today={today}
                          onWarm={() => warm(o.customer._id)}
                          onOpen={() => openChat(o.customer._id)}
                        />
                      </li>
                    ))}
                </ul>
              )
            ) : stays === undefined ? (
              <div className="grid gap-2 px-3">
                {[0, 1, 2, 3].map((i) => (
                  <Shimmer key={i} className="h-16 rounded-xl" />
                ))}
              </div>
            ) : stays.length === 0 ? (
              <p className="px-3 pt-4 text-[14px] text-ink-soft">
                No pets in the lounge. Chats open up once a pet is checked in.
              </p>
            ) : shown.length === 0 ? (
              <p className="px-3 pt-4 text-[14px] text-ink-soft">
                No one by that name.
              </p>
            ) : (
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
                {shown.map((s) => (
                  <li key={s._id}>
                    <ChatRow
                      stay={s}
                      on={open === s.customer._id}
                      onWarm={() => warm(s.customer._id)}
                      onOpen={() => openChat(s.customer._id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
        <section className="min-w-0 flex-1">
          {stay ? (
            <ChatScreen key={stay._id} stay={stay} date={today} />
          ) : other ? (
            <ParentChat key={other.customer._id} other={other} date={today} />
          ) : (
            <div className="grid h-full place-items-center px-8 text-center">
              <div className="grid justify-items-center">
                <span className="mb-4 grid size-16 place-items-center rounded-full bg-sunflower/10 text-sunflower">
                  <MessageCircle className="size-7" strokeWidth={1.5} />
                </span>
                <p className="font-heading text-[20px] font-semibold tracking-[-0.02em] text-ink">
                  Pick a parent
                </p>
                <p className="mt-1.5 text-[14px] text-ink-soft">
                  Their chat opens here.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    );

  // The chat slides in over the grid like a new screen. The grid never moves
  // or unmounts underneath, so it stays steady and Back lands exactly where
  // you were scrolled to.
  return (
    <Moving>
      <div
        className="isolate"
        inert={Boolean(stay)}
        aria-hidden={Boolean(stay)}
      >
        {grid}
      </div>
      <AnimatePresence initial={false}>
        {stay && (
          <motion.div
            key="chat"
            initial={{ x: "100%" }}
            animate={{ x: 0, transition: SLIDE }}
            exit={{
              x: "100%",
              transition: { duration: 0.28, ease: [0.4, 0, 1, 1] },
            }}
            style={{ willChange: "transform" }}
            className="fixed inset-x-0 top-[calc(4rem+1px+env(safe-area-inset-top))] bottom-(--bottom-bar) z-10 overscroll-contain bg-app shadow-[-24px_0_48px_-24px_rgb(0_0_0/0.8)] md:top-0 md:bottom-0 md:left-(--side-bar)"
          >
            <ChatScreen stay={stay} date={today} onBack={() => setOpen(null)} />
          </motion.div>
        )}
      </AnimatePresence>
    </Moving>
  );
}

/** A photo of the pet's breed, or their initial when the breed has none. */
function Face({
  stay,
  size,
}: {
  stay: { pets: Pick<Stay["pets"][number], "name" | "species" | "breed">[] };
  size: number;
}) {
  const pet = stay.pets[0];
  const photo = pet.breed
    ? photoFor(pet.breed, pet.species === "other" ? undefined : pet.species)
    : undefined;
  return (
    <span
      className={cn(
        "relative z-10 block shrink-0 rounded-full bg-surface-2 group-hover:bg-line",
        size >= 80 ? "p-1" : "p-0.5",
      )}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          draggable={false}
          style={{ width: size, height: size }}
          className="rounded-full object-cover"
        />
      ) : (
        <PetMark name={pet.name} species={pet.species} size={size} />
      )}
    </span>
  );
}

function PetTile({
  stay,
  onOpen,
  onWarm,
}: {
  stay: Stay;
  onOpen: () => void;
  onWarm: () => void;
}) {
  const last = stay.updates[0];
  return (
    <button
      type="button"
      onClick={onOpen}
      onPointerEnter={onWarm}
      onPointerDown={onWarm}
      className="group flex w-full cursor-pointer flex-col items-center gap-3 rounded-2xl px-2 pt-3 pb-3.5 text-center hover:bg-surface"
    >
      <span className="relative">
        <Face stay={stay} size={104} />
        {stay.unread > 0 && (
          <span
            aria-label={`${stay.unread} new`}
            className="absolute -top-0.5 -right-0.5 z-20 grid h-6 min-w-6 place-items-center rounded-full bg-[#e5484d] px-1.5 text-[12px] font-semibold text-white tabular-nums ring-4 ring-app"
          >
            {stay.unread}
          </span>
        )}
      </span>
      <span className="w-full min-w-0">
        <span className="block truncate text-[15.5px] font-semibold text-ink">
          {joinAnd(stay.pets.map((p) => p.name))}
        </span>
        <span className="block truncate text-[12.5px] text-ink-soft">
          {stay.customer.name}
        </span>
        <AppTag app={stay.app} />
        <span
          className={cn(
            "mt-1 block truncate text-[12px] tabular-nums",
            stay.unread > 0
              ? "font-medium text-[#ff6369]"
              : last
                ? "text-lawn"
                : "text-ink-soft/70",
          )}
        >
          {stay.unread > 0
            ? stay.unread === 1
              ? "New message"
              : `${stay.unread} new messages`
            : last
              ? `Sent ${clockTime(last._creationTime)}`
              : "Nothing sent today"}
        </span>
      </span>
    </button>
  );
}

/** One parent in the list on the left, like a WhatsApp chat row. */
function ChatRow({
  stay,
  on,
  onOpen,
  onWarm,
}: {
  stay: Stay;
  on: boolean;
  onOpen: () => void;
  onWarm: () => void;
}) {
  const last = stay.updates[0];
  return (
    <button
      type="button"
      onClick={onOpen}
      onPointerEnter={onWarm}
      aria-current={on || undefined}
      className={cn(
        "group flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
        on ? "bg-surface-2" : "hover:bg-surface",
      )}
    >
      <span className="relative">
        <Face stay={stay} size={44} />
        {/* Green: they have the app. Red: they deleted it. No dot otherwise. */}
        {stay.app !== "none" && stay.app !== undefined && (
          <span
            aria-hidden
            className={cn(
              "absolute right-0 bottom-0 z-20 size-3 rounded-full ring-2",
              on ? "ring-surface-2" : "ring-app",
              stay.app === "installed" ? "bg-lawn" : "bg-[#ff6369]",
            )}
          />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-semibold text-ink">
          {stay.customer.name}
        </span>
        <span
          className={cn(
            "mt-0.5 block truncate text-[13px]",
            stay.unread > 0 ? "font-medium text-ink" : "text-ink-soft",
          )}
        >
          {joinAnd(stay.pets.map((p) => p.name))}
        </span>
      </span>
      {/* One thing on the right: new messages, when the last update went,
          or a quiet nudge that nothing has gone today. */}
      {stay.unread > 0 ? (
        <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-sunflower px-1.5 text-[11px] font-semibold text-black tabular-nums">
          {stay.unread}
        </span>
      ) : last ? (
        <span className="flex shrink-0 items-center gap-1 text-[12px] text-lawn tabular-nums">
          <Check className="size-3.5" />
          {clockTime(last._creationTime)}
        </span>
      ) : (
        <span className="shrink-0 rounded-full bg-sunflower/10 px-2 py-0.5 text-[11.5px] font-medium text-sunflower">
          To update
        </span>
      )}
    </button>
  );
}

/**
 * In house / Not in house. A yellow thumb slides between the two: tap a side,
 * or grab the thumb and drag it across.
 */
export function HouseSwitch({
  value,
  onChange,
  inCount,
  outCount,
}: {
  value: "in" | "out";
  onChange: (v: "in" | "out") => void;
  inCount?: number;
  outCount?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [half, setHalf] = useState(0);
  const x = useMotionValue(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const h = (el.clientWidth - 8) / 2;
      setHalf(h);
      x.set(value === "out" ? h : 0);
    });
    ro.observe(el);
    return () => ro.disconnect();
    // Only on size changes; moves are animated below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = (v: "in" | "out") => {
    void animate(x, v === "out" ? half : 0, {
      type: "spring",
      stiffness: 420,
      damping: 34,
    });
    if (v !== value) onChange(v);
  };
  const side = [
    { v: "in" as const, label: "In house", n: inCount },
    { v: "out" as const, label: "Not in house", n: outCount },
  ];
  return (
    <Moving>
      <div
        ref={box}
        role="radiogroup"
        aria-label="Show"
        className="relative mt-3 grid h-10 grid-cols-2 rounded-full border border-line bg-surface p-1"
      >
        {half > 0 && (
          <motion.span
            aria-hidden
            drag="x"
            dragConstraints={{ left: 0, right: half }}
            dragElastic={0.08}
            dragMomentum={false}
            onDragEnd={() => go(x.get() > half / 2 ? "out" : "in")}
            whileDrag={{ scale: 1.04 }}
            style={{ x, width: half }}
            className="absolute top-1 bottom-1 left-1 z-10 cursor-grab rounded-full bg-sunflower shadow-[0_4px_16px_-4px_rgba(242,194,48,0.6)] active:cursor-grabbing"
          />
        )}
        {side.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            onClick={() => go(o.v)}
            className={cn(
              "pointer-events-auto relative z-20 flex cursor-pointer items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold",
              value === o.v ? "text-black" : "text-ink-soft hover:text-ink",
            )}
            // The thumb sits under the label it's on; let drags reach it.
            style={value === o.v ? { pointerEvents: "none" } : undefined}
          >
            {o.label}
            <span
              className={cn(
                "tabular-nums",
                value === o.v ? "text-black/60" : "text-ink-soft",
              )}
            >
              {o.n ?? ""}
            </span>
          </button>
        ))}
      </div>
    </Moving>
  );
}

/** A parent with no pet in the lounge now, in the "Not in house" list. */
function OtherRow({
  other,
  on,
  today,
  onOpen,
  onWarm,
}: {
  other: Other;
  on: boolean;
  today: string;
  onOpen: () => void;
  onWarm: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      onPointerEnter={onWarm}
      aria-current={on || undefined}
      className={cn(
        "group flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
        on ? "bg-surface-2" : "hover:bg-surface",
      )}
    >
      <span className="relative">
        <Face stay={other} size={44} />
        {other.app !== "none" && (
          <span
            aria-hidden
            className={cn(
              "absolute right-0 bottom-0 z-20 size-3 rounded-full ring-2",
              on ? "ring-surface-2" : "ring-app",
              other.app === "installed" ? "bg-lawn" : "bg-[#ff6369]",
            )}
          />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-semibold text-ink">
          {other.customer.name}
        </span>
        <span
          className={cn(
            "mt-0.5 block truncate text-[13px]",
            other.unread > 0 ? "font-medium text-ink" : "text-ink-soft",
          )}
        >
          {joinAnd(other.pets.map((p) => p.name))}
        </span>
      </span>
      {other.unread > 0 ? (
        <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-sunflower px-1.5 text-[11px] font-semibold text-black tabular-nums">
          {other.unread}
        </span>
      ) : (
        <span className="shrink-0 text-[12px] text-ink-soft tabular-nums">
          {other.lastOut ? relativeDay(other.lastOut, today) : "New"}
        </span>
      )}
    </button>
  );
}

/**
 * The chat with a parent who has no pet staying. Their whole thread shows;
 * a reply goes by WhatsApp, since in-app updates belong to a stay.
 */
function ParentChat({ other, date }: { other: Other; date: string }) {
  const sendLink = useSendAppLink();
  const [linking, setLinking] = useState(false);
  const [text, setText] = useState("");
  const thread = useQuery(api.chat.thread, {
    customerId: other.customer._id,
    limit: STEP,
  });
  const markRead = useMutation(api.chat.markRead);
  const box = useRef<HTMLDivElement>(null);
  const phone = other.customer.phone;
  const first = other.customer.name.split(" ")[0];

  useEffect(() => {
    if (other.unread > 0)
      markRead({ customerId: other.customer._id }).catch(() => {});
  }, [other.unread, other.customer._id, markRead]);
  const lastAt = thread?.items.at(-1)?.at ?? 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (el && lastAt) el.scrollTop = el.scrollHeight;
  }, [lastAt]);

  const reply = () => {
    const message = text.trim();
    if (!message || !phone) return;
    window.open(
      `https://wa.me/91${phone}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noreferrer",
    );
    setText("");
  };

  return (
    <main className="flex h-full w-full flex-col px-4 pt-4 pb-3 sm:px-8 md:pt-6 md:pb-6">
      <header className="flex shrink-0 items-center gap-3 border-b border-line pb-4">
        <Face stay={other} size={48} />
        <div className="min-w-0">
          <h2 className="truncate font-heading text-[20px] leading-tight font-semibold tracking-[-0.02em] text-ink">
            {joinAnd(other.pets.map((p) => p.name))}
          </h2>
          <p className="truncate text-[13px] text-ink-soft">
            {other.customer.name}
            {phone && (
              <span className="tabular-nums">, {formatPhone(phone)}</span>
            )}
            {other.lastOut
              ? `, last here ${relativeDay(other.lastOut, date)}`
              : ", no stay yet"}
          </p>
          <AppTag app={other.app} className="mt-0.5 justify-start" />
        </div>
        {other.app !== "installed" && phone && (
          <button
            type="button"
            disabled={linking}
            onClick={async () => {
              setLinking(true);
              try {
                await sendLink({
                  customerId: other.customer._id,
                  name: other.customer.name,
                  phone,
                  pets: other.pets.map((p) => p.name),
                });
              } catch (err) {
                toast.error(errorText(err));
              } finally {
                setLinking(false);
              }
            }}
            className="ml-auto flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-sunflower px-4 text-[13.5px] font-semibold text-black hover:brightness-110 disabled:opacity-60"
          >
            <Smartphone className="size-4" strokeWidth={2} />
            Send app link
          </button>
        )}
      </header>
      <p className="shrink-0 pt-3 text-[12.5px] text-ink-soft">
        {first} has no pet with us right now, so replies open in WhatsApp, ready
        to send.
      </p>

      <div
        ref={box}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 [scrollbar-gutter:stable]"
      >
        {thread === undefined ? (
          <div className="grid gap-3">
            <Shimmer className="ml-auto h-14 w-2/3 rounded-2xl" />
            <Shimmer className="h-12 w-1/2 rounded-2xl" />
          </div>
        ) : thread.items.length === 0 ? (
          <p className="py-10 text-center text-[14px] text-ink-soft">
            No messages with {first} yet.
          </p>
        ) : (
          <ol className="grid gap-2">
            {thread.items.map((m, i) => (
              <Bubble
                key={m._id}
                m={m}
                prev={thread.items[i - 1]}
                today={date}
                owner={first}
                canTakeBack={false}
                sure={false}
                onTakeBack={() => {}}
              />
            ))}
          </ol>
        )}
      </div>

      <div className="flex shrink-0 items-end gap-2 border-t border-line pt-3">
        <textarea
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              reply();
            }
          }}
          rows={1}
          maxLength={1500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`WhatsApp ${first}`}
          aria-label="Message"
          className={cn(
            field,
            "max-h-32 min-h-11 flex-1 resize-none py-2.5 leading-relaxed [field-sizing:content]",
          )}
        />
        <button
          type="button"
          onClick={reply}
          disabled={!text.trim() || !phone}
          aria-label="Open in WhatsApp"
          className={cn(primary, "size-11 shrink-0 px-0")}
        >
          <Send className="size-4" />
        </button>
      </div>
    </main>
  );
}

const STEP = 40;

function ChatScreen({
  stay,
  date,
  onBack,
}: {
  stay: Stay;
  date: string;
  /** Phone only: back to the grid. On a computer the list stays beside it. */
  onBack?: () => void;
}) {
  const me = useMe();
  const sendLink = useSendAppLink();
  const [linking, setLinking] = useState(false);
  const noApp = stay.app !== "installed";
  const [limit, setLimit] = useState(STEP);
  const thread = useQuery(api.chat.thread, {
    customerId: stay.customer._id,
    limit,
  });
  const markRead = useMutation(api.chat.markRead);
  const send = useMutation(api.updates.send);
  const takeBack = useMutation(api.updates.remove);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const phone = stay.customer.phone;
  const ping = useMutation(api.typing.team);
  useTypingPing(text, (on) => ping({ customerId: stay.customer._id, on }));
  const theirs = useQuery(api.typing.parentState, {
    customerId: stay.customer._id,
  });
  const typing = useStillTyping(theirs?.until);
  // Keep the dots in view when they appear.
  useEffect(() => {
    const el = box.current;
    if (typing && el) el.scrollTo({ top: el.scrollHeight });
  }, [typing]);

  // Cursor goes straight into the message box once the chat has slid in.
  // Only on a computer: on a phone it would throw the keyboard over the chat.
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const t = window.setTimeout(
      () => input.current?.focus({ preventScroll: true }),
      300,
    );
    return () => window.clearTimeout(t);
  }, []);

  // Opening the chat reads whatever the parent wrote.
  useEffect(() => {
    if (stay.unread > 0)
      markRead({ customerId: stay.customer._id }).catch(() => {});
  }, [stay.unread, stay.customer._id, markRead]);

  // Newest at the bottom, like any chat: stay pinned there as messages arrive.
  const count = thread?.items.length ?? 0;
  const lastAt = thread?.items.at(-1)?.at ?? 0;
  // Jump straight to the bottom on open; glide down for messages that arrive after.
  const opened = useRef(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !lastAt) return;
    if (!opened.current) {
      el.scrollTop = el.scrollHeight;
      opened.current = true;
    } else el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [lastAt]);

  async function reply() {
    const message = text.trim();
    if (!message || busy) return;
    // No app: the same words go to their WhatsApp. Opened before the save, or
    // the browser blocks the new tab.
    if (noApp && phone)
      window.open(
        `https://wa.me/91${phone}?text=${encodeURIComponent(message)}`,
        "_blank",
        "noreferrer",
      );
    setBusy(true);
    try {
      await send({
        bookingId: stay._id,
        petIds: stay.pets.map((p) => p._id),
        date,
        tags: [],
        message,
      });
      setText("");
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  // Taking back deletes the photos too, so it needs a second tap.
  const [sure, setSure] = useState<string | null>(null);
  async function unsend(id: string) {
    if (sure !== id) {
      setSure(id);
      return;
    }
    setSure(null);
    try {
      await takeBack({ id: id as Id<"petUpdates"> });
      toast("Message taken back");
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <main
      className={cn(
        "flex h-full w-full flex-col px-4 pt-4 pb-3 sm:px-8 md:pt-6 md:pb-6",
        onBack && "mx-auto max-w-[820px] md:pt-8",
      )}
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-line pb-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to all pets"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl text-ink-soft hover:bg-surface-2 hover:text-ink"
          >
            <ChevronLeft className="size-5" />
          </button>
        )}
        <Face stay={stay} size={48} />
        <div className="min-w-0">
          <h2 className="truncate font-heading text-[20px] leading-tight font-semibold tracking-[-0.02em] text-ink">
            <PetNames pets={stay.pets} sep=", " last=" and " />
          </h2>
          <p className="truncate text-[13px] text-ink-soft">
            {stay.customer.name}
            {phone && (
              <span className="tabular-nums">, {formatPhone(phone)}</span>
            )}
            {", goes home "}
            {(() => {
              const d = relativeDay(stay.checkOut, date);
              return /^(Today|Tomorrow|Yesterday)$/.test(d)
                ? d.toLowerCase()
                : `on ${d}`;
            })()}
          </p>
          <AppTag app={stay.app} className="mt-0.5 justify-start" />
        </div>
        {/* No app on their phone: one tap writes the install link in WhatsApp. */}
        {noApp && phone && (
          <button
            type="button"
            disabled={linking}
            onClick={async () => {
              setLinking(true);
              try {
                await sendLink({
                  customerId: stay.customer._id,
                  name: stay.customer.name,
                  phone,
                  pets: stay.pets.map((p) => p.name),
                });
              } catch (err) {
                toast.error(errorText(err));
              } finally {
                setLinking(false);
              }
            }}
            className="ml-auto flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-sunflower px-4 text-[13.5px] font-semibold text-black transition-[filter,transform] hover:brightness-110 active:scale-95 disabled:opacity-60"
          >
            <Smartphone className="size-4" strokeWidth={2} />
            Send app link
          </button>
        )}
      </header>
      {noApp && (
        <p className="shrink-0 pt-3 text-[12.5px] text-ink-soft">
          {stay.customer.name.split(" ")[0]}{" "}
          {stay.app === "deleted" ? "deleted the app" : "doesn't have the app"},
          so your messages also open in WhatsApp, ready to send.
        </p>
      )}

      <div
        ref={box}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 [scrollbar-gutter:stable]",
          photoMode && "hidden",
        )}
      >
        {thread === undefined ? (
          <div className="grid gap-3">
            <Shimmer className="ml-auto h-14 w-2/3 rounded-2xl" />
            <Shimmer className="h-12 w-1/2 rounded-2xl" />
          </div>
        ) : count === 0 ? (
          <p className="py-10 text-center text-[14px] text-ink-soft">
            Nothing yet. Say hello or send a photo, and{" "}
            {stay.customer.name.split(" ")[0]} can reply from their app.
          </p>
        ) : (
          <ol className="grid gap-2">
            {thread.more && (
              <li className="pb-2 text-center">
                <button
                  type="button"
                  onClick={() => setLimit((n) => n + STEP)}
                  className="h-8 cursor-pointer rounded-lg px-3 text-[13px] text-ink-soft hover:bg-surface-2 hover:text-ink"
                >
                  Show earlier messages
                </button>
              </li>
            )}
            {thread.items.map((m, i) => (
              <Bubble
                key={m._id}
                m={m}
                prev={thread.items[i - 1]}
                today={date}
                owner={stay.customer.name.split(" ")[0]}
                canTakeBack={
                  m.kind === "team" &&
                  (me.access === "admin" ||
                    (m.sentBy === me.id && m.date === date))
                }
                sure={sure === m._id}
                onTakeBack={() => void unsend(m._id)}
              />
            ))}
          </ol>
        )}
        <AnimatePresence>
          {typing && theirs && (
            <TypingBubble key="typing" name={theirs.name} className="mt-2" />
          )}
        </AnimatePresence>
      </div>

      {photoMode ? (
        <Composer stay={stay} date={date} onClose={() => setPhotoMode(false)} />
      ) : (
        <div className="flex shrink-0 items-end gap-2 border-t border-line pt-3">
          <button
            type="button"
            onClick={() => setPhotoMode(true)}
            aria-label="Send a photo update"
            title="Photo update"
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-line text-ink-soft hover:bg-surface-2 hover:text-ink"
          >
            <ImagePlus className="size-5" />
          </button>
          <textarea
            ref={input}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter starts a new line.
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void reply().then(() => input.current?.focus());
              }
            }}
            rows={1}
            maxLength={1500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Message ${stay.customer.name.split(" ")[0]}`}
            aria-label="Message"
            className={cn(
              field,
              "max-h-32 min-h-11 flex-1 resize-none py-2.5 leading-relaxed [field-sizing:content]",
            )}
          />
          <button
            type="button"
            onClick={() => void reply()}
            disabled={busy || !text.trim()}
            aria-label="Send"
            className={cn(primary, "size-11 shrink-0 px-0")}
          >
            <Send className="size-4" />
          </button>
        </div>
      )}
    </main>
  );
}

const dayHeading = (iso: string, today: string) => relativeDay(iso, today);

function Bubble({
  m,
  prev,
  today,
  owner,
  canTakeBack,
  sure,
  onTakeBack,
}: {
  m: Item;
  prev?: Item;
  today: string;
  owner: string;
  canTakeBack: boolean;
  sure: boolean;
  onTakeBack: () => void;
}) {
  const day = dayOf(m.at);
  const newDay = !prev || dayOf(prev.at) !== day;
  const team = m.kind === "team";
  return (
    <li>
      {newDay && (
        <p className="py-3 text-center text-[12px] font-medium text-ink-soft">
          {dayHeading(day, today)}
        </p>
      )}
      <div className={cn("flex flex-col", team ? "items-end" : "items-start")}>
        <div
          className={cn(
            "max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-line sm:max-w-[70%]",
            team
              ? "rounded-br-md bg-[#1d3324] text-[#e4efe2]"
              : "rounded-bl-md bg-surface-2 text-ink",
          )}
        >
          {m.text}
          {team && m.media.length > 0 && <SentThumbs media={m.media} />}
        </div>
        <p className="mt-1 flex items-center gap-2 px-1 text-[11.5px] text-ink-soft tabular-nums">
          {team ? m.from : owner}, {clockTime(m.at)}
          {canTakeBack && (
            <button
              type="button"
              onClick={onTakeBack}
              className={cn(
                "cursor-pointer rounded px-1 font-medium",
                sure
                  ? "text-terracotta"
                  : "text-ink-soft/70 hover:text-terracotta",
              )}
            >
              {sure ? "Tap again to take back" : "Take back"}
            </button>
          )}
        </p>
      </div>
    </li>
  );
}

function Composer({
  stay,
  date,
  onClose,
}: {
  stay: Stay;
  date: string;
  onClose: () => void;
}) {
  const send = useMutation(api.updates.send);
  const tray = useMediaTray();
  const [petIds, setPetIds] = useState<Id<"pets">[]>(() =>
    stay.pets.map((p) => p._id),
  );
  const [tags, setTags] = useState<Tag[]>([]);
  const [note, setNote] = useState("");
  const [hour] = useState(istHour);
  const [busy, setBusy] = useState(false);

  const pets = stay.pets.filter((p) => petIds.includes(p._id));
  const written = composeMessage({
    owner: stay.customer.name,
    pets,
    tags,
    note,
    hour,
  });
  const phone = stay.customer.phone;
  // Photos or videos with nothing picked or typed go as they are, with only
  // a short "Photo of Bruno" caption. No greeting needed.
  const bare = tray.items.length > 0 && tags.length === 0 && !note.trim();
  const message = bare ? "" : written;

  const togglePet = (id: Id<"pets">) =>
    setPetIds((ids) =>
      ids.includes(id)
        ? ids.length > 1
          ? ids.filter((x) => x !== id)
          : ids
        : [...ids, id],
    );
  const toggleTag = (t: Tag) =>
    setTags((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t]));

  const waiting = tray.items.some(
    (i) => i.state === "shrinking" || i.state === "uploading",
  );
  const failed = tray.items.some((i) => i.state === "failed");

  /** Saves the update and pings the parent's app. WhatsApp opens too if asked. */
  async function go(whatsapp: boolean) {
    if (whatsapp && !phone) return;
    if (failed) {
      toast.error("One file didn't upload. Try it again or take it off.");
      return;
    }
    setBusy(true);
    // Open WhatsApp straight from the click, or the browser blocks the new tab.
    if (whatsapp)
      window.open(
        `https://wa.me/91${phone}?text=${encodeURIComponent(message)}`,
        "_blank",
        "noreferrer",
      );
    try {
      // Files still on their way finish first. Usually they're already done.
      const media = await tray.collect().catch(() => {
        throw new Error("upload");
      });
      await send({
        bookingId: stay._id,
        petIds,
        date,
        tags,
        message,
        media: media.length ? media : undefined,
      });
      toast.success(
        media.length
          ? `Sent to ${stay.customer.name.split(" ")[0]}'s app`
          : `Update for ${stay.customer.name} saved`,
      );
      tray.clear();
      setTags([]);
      setNote("");
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error && err.message === "upload"
          ? "One file didn't upload. Try it again or take it off."
          : errorText(err),
      );
    } finally {
      setBusy(false);
    }
  }

  const files = tray.items.length;
  const owner = stay.customer.name.split(" ")[0];
  const label = busy
    ? waiting
      ? "Finishing upload"
      : "Sending"
    : files > 0
      ? `Send ${files} ${files === 1 ? "file" : "files"} to ${owner}`
      : `Send to ${owner}`;

  // Takes over the chat: a title bar, the form, and Send always in reach.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-3 pt-4 pb-3">
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
            Photo update
          </p>
          <p className="truncate text-[13px] text-ink-soft">
            Goes to {owner}&rsquo;s app
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Close photo update"
          className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl text-ink-soft hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-5" />
        </button>
      </div>

      <div className="grid min-h-0 flex-1 content-start gap-7 overflow-y-auto overscroll-contain pt-2 pb-6">
        {stay.pets.length > 1 && (
          <div>
            <p className="mb-2.5 text-[13.5px] font-medium text-ink">About</p>
            <div className="flex flex-wrap gap-2">
              {stay.pets.map((p) => {
                const on = petIds.includes(p._id);
                return (
                  <button
                    key={p._id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => togglePet(p._id)}
                    className={cn(
                      "flex h-11 cursor-pointer items-center gap-2 rounded-full border pr-4 pl-1 text-[14px] font-medium transition-colors",
                      on
                        ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
                        : "border-line bg-surface text-ink-soft hover:bg-surface-2",
                    )}
                  >
                    <span className={cn(!on && "opacity-50")}>
                      <PetMark
                        name={p.name}
                        species={p.species}
                        breed={p.breed}
                        size={34}
                      />
                    </span>
                    {p.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <MediaPicker tray={tray} disabled={busy} />

        <div>
          <p className="mb-2.5 text-[13.5px] font-medium text-ink">
            What happened
          </p>
          <div className="flex flex-wrap gap-2">
            {TAGS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tags.includes(t)}
                onClick={() => toggleTag(t)}
                className={chip(tags.includes(t))}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="update-note"
            className="mb-2.5 block text-[13.5px] font-medium text-ink"
          >
            A line from you{" "}
            <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <textarea
            id="update-note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ate everything and made a new friend."
            className={cn(field, "h-auto resize-none py-3 leading-relaxed")}
          />
        </div>

        <div>
          <p className="mb-2.5 text-[13.5px] font-medium text-ink">
            {owner} will see
          </p>
          {bare ? (
            <p className="text-[14px] text-ink-soft">
              Just the {tray.items.length === 1 ? "file" : "files"}, no message.
              Pick what happened or add a line to send words too.
            </p>
          ) : (
            <p className="max-w-[460px] rounded-2xl rounded-tl-md bg-[#1d3324] px-4 py-3 text-[14.5px] leading-relaxed whitespace-pre-line text-[#e4efe2]">
              {message}
            </p>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-line pt-3">
        <button
          type="button"
          onClick={() => void go(false)}
          disabled={busy}
          className={cn(primary, "h-12 w-full text-[15px]")}
        >
          <Send className="size-4" />
          {label}
        </button>
      </div>
    </div>
  );
}

const APP_TAGS = {
  installed: { text: "Has the app", tone: "text-lawn" },
  deleted: { text: "Deleted the app", tone: "text-[#ff6369]" },
  none: { text: "No app yet", tone: "text-ink-soft/70" },
} as const;

/** Whether the parent has the app on their phone, deleted it, or never got it. */
function AppTag({
  app,
  className,
}: {
  app: "installed" | "deleted" | "none";
  className?: string;
}) {
  const t = APP_TAGS[app];
  return (
    <span
      className={cn(
        "mt-0.5 flex items-center justify-center gap-1 text-[12px]",
        t.tone,
        className,
      )}
    >
      <Smartphone className="size-3.5 shrink-0" strokeWidth={1.75} />
      {t.text}
    </span>
  );
}
