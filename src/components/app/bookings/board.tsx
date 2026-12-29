"use client";

import { DeleteHold } from "../delete-hold";
import { usePhone } from "@/lib/use-phone";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import type { FunctionReturnType } from "convex/server";
import { ChevronLeft, ChevronRight, Phone, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { errorCode, errorText } from "@/lib/convex-error";
import { addDays, diffDays, stayLabel, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer, StatusPill, formatPhone } from "../kit";
import { outline, primary, quiet, unroll } from "../enquiries/shared";
import { NewBooking, type NewBookingPrefill } from "./new-booking";
import { Manage } from "./manage";
import { RoomRack } from "./rack";
import { BookingsTable } from "./table";
import { Stats } from "../stats";
import { BedDouble, CalendarClock, House, PawPrint } from "lucide-react";
import { useSendForm } from "../../sheet/use-send-form";
import { PetLink } from "@/components/app/pet-link";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type Board = FunctionReturnType<typeof api.rooms.board>;
type Room = Board["rooms"][number];
type Stay = Board["stays"][number];
type View = "day" | "week" | "month";

const LABEL_W = 168; // the kennel names on the left
const MONTH_COL = 46; // px per day in month view
const LANE_H = 40; // one row of bars
const GROUP_H = 34; // the "Dog kennels" heading row

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) =>
  toDate(iso).toLocaleDateString("en-IN", { ...o, timeZone: "UTC" });

function monday(iso: string) {
  return addDays(iso, -((toDate(iso).getUTCDay() + 6) % 7));
}
function monthStart(iso: string) {
  return `${iso.slice(0, 8)}01`;
}
function monthEnd(iso: string) {
  const d = toDate(monthStart(iso));
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
}

/** Where a stay starts and ends, in days from the first day shown. */
function span(s: Stay, from: string) {
  // Overnight stays run from the middle of the arrival day to the middle of
  // the leaving day, like a hotel chart. Day care fills its day.
  const night = s.unit === "night";
  return {
    start: diffDays(from, s.checkIn) + (night ? 0.5 : 0),
    end: diffDays(from, s.until) + (night ? 0.5 : 1),
  };
}

/** Stacks stays that overlap into separate lines, so none hide another. */
function lanes(stays: Stay[], from: string) {
  const sorted = [...stays].sort(
    (a, b) => span(a, from).start - span(b, from).start,
  );
  const ends: number[] = [];
  const placed = sorted.map((s) => {
    const { start, end } = span(s, from);
    let lane = ends.findIndex((e) => e <= start);
    if (lane === -1) lane = ends.length;
    ends[lane] = end;
    return { s, lane };
  });
  return { placed, count: Math.max(1, ends.length) };
}

/** Is this pet in on this date? Overnight: arrival day to the night before leaving. */
const inOn = (s: Stay, d: string) =>
  s.unit === "night"
    ? s.checkIn <= d && d < s.until
    : s.checkIn <= d && d <= s.until;

const MODES = [
  { value: "manage", label: "Manage" },
  { value: "board", label: "Kennel" },
  { value: "table", label: "Table" },
] as const;
type Mode = (typeof MODES)[number]["value"];

export function Bookings({ kennels }: { kennels?: boolean } = {}) {
  // The Kennels page is this same board, kept on its kennel view.
  const base = kennels ? "/kennels" : "/bookings";
  // The tab, view and date live in the address as plain paths, so a refresh
  // lands here again: /bookings, /bookings/kennel/day, /bookings/table.
  const params = useParams<{ view?: string[] }>().view ?? [];
  // Read the address bar itself when there is one: the tab is written there
  // without Next knowing, so after an in-place refresh (Cmd+R) Next's own
  // params still say /bookings and the tab would fall back to Manage.
  const [seg] = useState(() =>
    (typeof window !== "undefined" && window.location.pathname.startsWith(base)
      ? window.location.pathname.split("/").slice(2).filter(Boolean)
      : params
    )
      .map(decodeURIComponent)
      // /kennels/week reads the same as /bookings/kennel/week.
      .flatMap((x, i) => (kennels && i === 0 ? ["kennel", x] : [x])),
  );
  const isDate = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const isView = (v?: string): v is View =>
    v === "day" || v === "week" || v === "month";
  // Anything else after /bookings/ is a booking id, from links elsewhere.
  const [wanted, setWanted] = useState<string | null>(() =>
    seg[0] && !["kennel", "table"].includes(seg[0]) ? seg[0] : null,
  );
  const [mode, setMode] = useState<Mode>(() =>
    kennels || seg[0] === "kennel"
      ? "board"
      : seg[0] === "table" || wanted
        ? "table"
        : "manage",
  );
  const [view, setView] = useState<View>(() =>
    isView(seg[1]) ? seg[1] : "day",
  );
  const [anchor, setAnchor] = useState(() =>
    isDate(seg[2]) ? seg[2] : isDate(seg[1]) ? seg[1] : today(),
  );
  useEffect(() => {
    if (wanted) return; // keep the id until that stay is open
    let path = base;
    if (mode === "table") path += "/table";
    if (mode === "board") {
      if (!kennels) path += "/kennel";
      const dated = anchor !== today();
      if (view !== "day" || dated) path += `/${view}`;
      if (dated) path += `/${anchor}`;
    }
    if (window.location.pathname !== path)
      window.history.replaceState(null, "", path);
  }, [mode, view, anchor, wanted, base, kennels]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  // Add booking drops down from its button, like the today lists.
  const [adding, setAdding] = useState<NewBookingPrefill | null>(null);
  const [opened, setOpened] = useState(0);

  // A phone shows three days from the one picked, so nothing scrolls sideways.
  const phone = usePhone();
  const from =
    view === "day" || phone
      ? anchor
      : view === "week"
        ? monday(anchor)
        : monthStart(anchor);
  const to =
    view === "day"
      ? anchor
      : phone
        ? addDays(from, 2)
        : view === "week"
          ? addDays(from, 6)
          : monthEnd(anchor);
  const days = useMemo(
    () =>
      Array.from({ length: diffDays(from, to) + 1 }, (_, i) =>
        addDays(from, i),
      ),
    [from, to],
  );

  // Keep showing the last range while the next one loads, so nothing flickers.
  const fresh = useQuery(api.rooms.board, { from, to });
  const [last, setLast] = useState<Board | undefined>(undefined);
  if (fresh !== undefined && fresh !== last) setLast(fresh);
  const data = fresh ?? last;

  const t = today();
  const todays = useQuery(api.rooms.board, { from: t, to: t });
  // Also feeds the numbers at the top, so it loads in every view.
  const list = useQuery(api.rooms.table);

  const step = (dir: 1 | -1) =>
    setAnchor((a) => {
      if (view === "day") return addDays(a, dir);
      if (phone) return addDays(a, 3 * dir);
      if (view === "week") return addDays(a, 7 * dir);
      const d = toDate(monthStart(a));
      d.setUTCMonth(d.getUTCMonth() + dir);
      return d.toISOString().slice(0, 10);
    });

  const open = (key: string) => {
    setOpenKey(key);
    setPanelOpen(true);
  };
  const openNew = (prefill: NewBookingPrefill = {}) => {
    setAdding(prefill);
    setOpened((n) => n + 1);
  };
  // Came from a visit's Book a stay: open Add booking with that lead in it,
  // then tidy the address so a refresh doesn't open it again.
  const book = useSearchParams().get("book");
  const [booking, setBooking] = useState<string | null>(null);
  if (book !== booking) {
    setBooking(book);
    if (book) openNew({ leadId: book as Id<"enquiries"> });
  }
  useEffect(() => {
    if (book) window.history.replaceState(null, "", window.location.pathname);
  }, [book]);
  // Came from a link to one booking: open it once the list is in.
  if (wanted && list) {
    const hit = list.stays.find((st) => st.bookingId === wanted);
    setWanted(null);
    if (hit) {
      setOpenKey(hit.key);
      setPanelOpen(true);
    }
  }
  // Looked up fresh each render, so the panel follows any change.
  const openStay =
    (mode === "table"
      ? list?.stays.find((s) => s.key === openKey)
      : data?.stays.find((s) => s.key === openKey)) ??
    todays?.stays.find((s) => s.key === openKey);

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <PageTitle>{kennels ? "Kennels" : "Lounge"}</PageTitle>
          <div
            role="radiogroup"
            aria-label="Show bookings as"
            className={cn(
              "flex rounded-xl border border-line p-1",
              kennels && "hidden",
            )}
          >
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={mode === m.value}
                onClick={() => setMode(m.value)}
                className={cn(
                  "flex h-8 cursor-pointer items-center rounded-lg px-3.5 text-[13.5px] font-medium transition-colors",
                  mode === m.value
                    ? "bg-surface-2 text-ink"
                    : "text-ink-soft hover:text-ink",
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <TodayLine stays={todays?.stays} onOpen={open} />
          <Popover
            open={adding !== null}
            onOpenChange={(v) => (v ? openNew() : setAdding(null))}
          >
            <PopoverTrigger className={primary}>
              <Plus className="size-4" strokeWidth={2.4} />
              Add booking
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={8}
              // Always drops straight down from the button, never jumps sideways.
              collisionAvoidance={{
                side: "none",
                align: "shift",
                fallbackAxisSide: "none",
              }}
              className={cn(
                "h-[min(820px,max(440px,calc(var(--available-height)-16px)))] w-[min(560px,calc(100vw-24px))] gap-0 overflow-hidden rounded-2xl border border-line bg-app p-0 shadow-2xl",
                unroll,
                "origin-top-right",
              )}
            >
              {adding && (
                <NewBooking
                  key={opened}
                  prefill={adding}
                  onDone={() => setAdding(null)}
                />
              )}
            </PopoverContent>
          </Popover>
        </div>
      </PageHeader>

      <LoungeStats data={list} today={t} onOpen={open} />

      {mode === "manage" ? (
        <Manage data={todays} date={t} onOpen={open} />
      ) : mode === "table" ? (
        <BookingsTable
          data={list}
          onOpen={open}
          statuses={["booked", "checked_in"]}
        />
      ) : (
        <section aria-label="Kennel board" className="mt-10">
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-3 rounded-[26px] border border-white/10 bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-2xl px-3 py-2 lg:rounded-full">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAnchor(today())}
                className={outline}
              >
                Today
              </button>
              <button
                type="button"
                aria-label={
                  view === "week" ? "Previous week" : "Previous month"
                }
                onClick={() => step(-1)}
                className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <ChevronLeft className="size-[18px]" />
              </button>
              <button
                type="button"
                aria-label={view === "week" ? "Next week" : "Next month"}
                onClick={() => step(1)}
                className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <ChevronRight className="size-[18px]" />
              </button>
              <h2 className="ml-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">
                {view === "day"
                  ? fmt(from, {
                      weekday: "short",
                      day: "numeric",
                      month: "long",
                    })
                  : (phone || view === "week") &&
                      from.slice(0, 7) !== to.slice(0, 7)
                    ? `${fmt(from, { month: "short" })} – ${fmt(to, { month: "short", year: "numeric" })}`
                    : fmt(from, { month: "long", year: "numeric" })}
              </h2>
            </div>
            <div className="flex items-center gap-5">
              <Legend />
              <div
                role="radiogroup"
                aria-label="View"
                className="flex rounded-xl border border-line p-1"
              >
                {(phone
                  ? (["day", "week"] as const)
                  : (["day", "week", "month"] as const)
                ).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={view === v}
                    onClick={() => setView(v)}
                    className={cn(
                      "h-8 cursor-pointer rounded-lg px-3.5 text-[13.5px] font-medium capitalize transition-colors",
                      view === v
                        ? "bg-surface-2 text-ink"
                        : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {view === "day" ? (
            <RoomRack data={data} date={from} onOpen={open} onNew={openNew} />
          ) : data === undefined ? (
            <div className="mt-5 grid gap-2 rounded-2xl border border-line p-4">
              {Array.from({ length: 8 }, (_, i) => (
                <Shimmer key={i} className="h-9 rounded-lg" />
              ))}
            </div>
          ) : (
            <Grid
              key={phone ? "phone" : view}
              view={phone ? "week" : view}
              labelW={phone ? 104 : LABEL_W}
              days={days}
              rooms={data.rooms}
              stays={data.stays}
              onOpen={open}
              onEmpty={(checkIn, roomId) => openNew({ checkIn, roomId })}
            />
          )}
          <p className="mt-3 text-[13px] text-ink-soft">
            {phone
              ? "Tap an empty kennel to book it."
              : "Click an empty kennel to book it. Drag a pet to move it."}
          </p>
        </section>
      )}

      <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[440px]"
        >
          {openStay ? (
            <StayPanel
              stay={openStay}
              rooms={data?.rooms ?? list?.rooms ?? []}
              onDone={() => setPanelOpen(false)}
            />
          ) : (
            <SheetTitle className="p-6 text-[16px] text-ink">
              This stay is gone.
            </SheetTitle>
          )}
        </SheetContent>
      </Sheet>
    </main>
  );
}

/** "4 arriving, 13 here, 4 leaving today". Always today, whatever week is shown. */
/**
 * Today's arrivals and departures. Arriving counts pets due in today who haven't
 * gone home yet (whether or not they've come in); leaving counts pets due out
 * today who are still here or still coming.
 */
function TodayLine({
  stays,
  onOpen,
}: {
  stays?: Stay[];
  onOpen: (key: string) => void;
}) {
  const t = today();
  // Pets that have already gone home drop off both lists: they're done for today.
  const live = (stays ?? []).filter(
    (s) => s.status !== "cancelled" && s.status !== "checked_out",
  );
  const arriving = live.filter((s) => s.checkIn === t);
  const here = live.filter((s) => s.status === "checked_in");
  const leaving = live.filter((s) => s.checkOut === t || s.overdue);
  return (
    <div className="flex items-baseline gap-2 pb-1">
      <TodayCount
        list={arriving}
        label="arriving today"
        empty="Nobody is due in today."
        loading={stays === undefined}
        onOpen={onOpen}
      />
      <TodayCount
        list={here}
        label="here now"
        empty="No pets are here right now."
        loading={stays === undefined}
        onOpen={onOpen}
      />
      <TodayCount
        list={leaving}
        label="leaving today"
        empty="Nobody is due out today."
        loading={stays === undefined}
        onOpen={onOpen}
      />
    </div>
  );
}

/** One of the today numbers. Click it to see who, and click a pet to open them. */
function TodayCount({
  list,
  label,
  empty,
  loading,
  onOpen,
}: {
  list: Stay[];
  label: string;
  empty: string;
  loading: boolean;
  onOpen: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const sorted = [...list].sort((a, b) => a.petName.localeCompare(b.petName));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "flex cursor-pointer items-baseline gap-1.5 rounded-lg px-2 py-1 transition-colors hover:bg-surface-2",
          open && "bg-surface-2",
        )}
      >
        <span className="font-heading text-[20px] font-semibold text-ink tabular-nums">
          {loading ? "–" : list.length}
        </span>
        <span className="text-[13.5px] text-ink-soft">{label}</span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className={cn("w-80 gap-0 border border-line bg-surface p-1.5", unroll)}
      >
        <p className="px-2.5 pt-1.5 pb-2 text-[12.5px] font-medium text-ink-soft first-letter:uppercase">
          {label}
        </p>
        {sorted.length === 0 ? (
          <p className="px-2.5 pb-3 text-[13.5px] text-ink-soft">{empty}</p>
        ) : (
          <ul className="grid max-h-80 gap-0.5 overflow-y-auto">
            {sorted.map((s) => (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpen(s.key);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-ink">
                      <PetLink petId={s.petId}>{s.petName}</PetLink>
                      <span className="font-normal text-ink-soft">
                        {" "}
                        {s.breed ||
                          (s.species === "cat"
                            ? "Cat"
                            : s.species === "dog"
                              ? "Dog"
                              : "")}
                      </span>
                    </span>
                    <span className="block truncate text-[12.5px] text-ink-soft">
                      {s.owner}, {s.service}
                    </span>
                  </span>
                  <StatusPill status={s.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Legend() {
  const dot = (cls: string, label: string) => (
    <span className="flex items-center gap-1.5 text-[12.5px] text-ink-soft">
      <span className={cn("h-2.5 w-4 rounded-[3px]", cls)} />
      {label}
    </span>
  );
  return (
    <div className="hidden items-center gap-4 lg:flex">
      {dot("shadow-[inset_0_0_0_1.5px_#f2c230]", "Coming")}
      {dot("bg-sunflower", "Here")}
      {dot("bg-[#2a2a30]", "Gone home")}
    </div>
  );
}

function Grid({
  view,
  labelW,
  days,
  rooms,
  stays,
  onOpen,
  onEmpty,
}: {
  view: View;
  labelW: number;
  days: string[];
  rooms: Room[];
  stays: Stay[];
  onOpen: (key: string) => void;
  onEmpty: (day: string, roomId?: string) => void;
}) {
  const t = today();
  const from = days[0];
  const n = days.length;
  const dayW = view === "month" ? `${n * MONTH_COL}px` : undefined;
  const assign = useMutation(api.rooms.assign);
  const [drag, setDrag] = useState<Stay | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const live = stays.filter((s) => s.status !== "cancelled");
  const byRoom = new Map<string, Stay[]>();
  const loose: Stay[] = [];
  for (const s of live) {
    if (s.roomId) byRoom.set(s.roomId, [...(byRoom.get(s.roomId) ?? []), s]);
    else loose.push(s);
  }
  // Pets who've gone home without a kennel don't need one any more.
  const waiting = loose.filter((s) => s.status !== "checked_out");

  const groups: { name: string; rooms: Room[] }[] = [];
  for (const r of [...rooms].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const g = groups.find((x) => x.name === r.group);
    if (g) g.rooms.push(r);
    else groups.push({ name: r.group, rooms: [r] });
  }

  // The board takes the room left in the window; only the board scrolls.
  // On a phone the page itself scrolls, so the board keeps its full height.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      if (window.matchMedia("(max-width: 767px)").matches) {
        el.style.height = "";
        return;
      }
      // Measure at its natural height, so what sits above and below is true
      // even after the numbers on top have loaded in.
      el.style.height = "";
      const top = el.getBoundingClientRect().top + window.scrollY;
      const below =
        document.documentElement.scrollHeight -
        (el.getBoundingClientRect().bottom + window.scrollY);
      el.style.height = `${Math.max(240, window.innerHeight - top - below)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    // The page around the board changes size as it loads: fit again each time,
    // so the page itself never needs to scroll.
    const watch = new ResizeObserver(fit);
    watch.observe(document.body);
    return () => {
      window.removeEventListener("resize", fit);
      watch.disconnect();
    };
  }, []);

  // Month view opens scrolled so today sits near the left.
  const todayIdx = days.indexOf(t);
  useEffect(() => {
    const el = box.current;
    if (el && view === "month" && todayIdx > 2) {
      el.scrollLeft = (todayIdx - 2) * MONTH_COL;
    }
  }, [view, from, todayIdx]);

  const fits = (room: Room | null) =>
    drag !== null &&
    (room === null ||
      drag.species === "other" ||
      drag.species === room.species) &&
    (room?._id ?? null) !== drag.roomId;

  const drop = async (room: Room | null) => {
    const s = drag;
    setDrag(null);
    setOver(null);
    if (!s || !fits(room)) return;
    // A pet moves between kennels; it is never taken out of one.
    if (!room) {
      if (s.roomId) toast.error("Every pet stays in a kennel.");
      return;
    }
    const back = s.roomId as Id<"rooms"> | null;
    const put = (friends?: boolean) =>
      assign({
        bookingId: s.bookingId,
        petId: s.petId,
        roomId: room?._id ?? null,
        friends,
      });
    try {
      await put();
      toast(
        room
          ? `${s.petName} moved to ${room.name}`
          : `${s.petName} has no kennel now`,
        {
          action: back
            ? {
                label: "Undo",
                onClick: () =>
                  void assign({
                    bookingId: s.bookingId,
                    petId: s.petId,
                    roomId: back,
                  }),
              }
            : undefined,
        },
      );
    } catch (err) {
      // Another family's pet is in there: one tap puts them together.
      if (errorCode(err) === "friends" && room)
        toast(errorText(err), {
          action: {
            label: "They're friends",
            onClick: () =>
              void put(true).then(
                () => toast(`${s.petName} is sharing ${room.name}`),
                (e: unknown) => toast.error(errorText(e)),
              ),
          },
        });
      else toast.error(errorText(err));
    }
  };

  const dropProps = (room: Room | null, id: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!fits(room)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (over !== id) setOver(id);
    },
    onDragLeave: () => setOver((o) => (o === id ? null : o)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      void drop(room);
    },
  });

  const row = (
    id: string,
    label: React.ReactNode,
    items: Stay[],
    room: Room | null,
    tone?: string,
  ) => {
    const { placed, count } = lanes(items, from);
    const target = drag !== null && fits(room);
    return (
      <div
        key={id}
        className="flex border-b border-line/70 last:border-b-0"
        style={{ height: count * LANE_H }}
      >
        <div
          className={cn(
            "sticky left-0 z-10 flex shrink-0 items-center border-r border-line bg-app px-4 text-[13px]",
            tone ?? "text-ink-soft",
          )}
          style={{ width: labelW }}
        >
          {label}
        </div>
        <div
          {...dropProps(room, id)}
          onClick={(e) => {
            // Only empty space: bars are buttons and handle their own clicks.
            if (e.target !== e.currentTarget || !room) return;
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.floor(((e.clientX - r.left) / r.width) * n);
            onEmpty(days[Math.max(0, Math.min(n - 1, i))], room._id);
          }}
          className={cn(
            "relative shrink-0 transition-colors",
            room && "cursor-pointer hover:bg-white/[0.02]",
            !dayW && "flex-1",
            target && "bg-sunflower/[0.03]",
            over === id && "bg-sunflower/[0.12]",
          )}
          style={{ width: dayW }}
        >
          <DayLines days={days} today={t} />
          {placed.map(({ s, lane }) => (
            <Bar
              key={s.key}
              s={s}
              from={from}
              n={n}
              lane={lane}
              dim={drag !== null && drag.key !== s.key}
              onOpen={() => onOpen(s.key)}
              onDragStart={() => setDrag(s)}
              onDragEnd={() => {
                setDrag(null);
                setOver(null);
              }}
            />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={box}
      className="mt-5 rounded-2xl border border-line md:isolate md:overflow-auto md:[scrollbar-gutter:stable]"
    >
      <div className={cn(view === "week" && "md:min-w-[860px]")}>
        {/* Day headings, pinned while the kennels scroll under them. */}
        <div className="sticky top-(--top-bar) z-10 flex border-b border-line bg-app md:top-0 md:z-20">
          <div
            className="sticky left-0 z-30 shrink-0 border-r border-line bg-app"
            style={{ width: labelW }}
          />
          <div
            className={cn("flex shrink-0 bg-app", !dayW && "flex-1")}
            style={{ width: dayW }}
          >
            {days.map((d) => {
              const isToday = d === t;
              return (
                <div
                  key={d}
                  className={cn(
                    "flex min-w-0 flex-1 flex-col items-center gap-0.5 border-l border-line py-2.5 first:border-l-0",
                    isToday && "bg-sunflower/[0.06]",
                  )}
                >
                  <span
                    className={cn(
                      "text-[11px] font-medium tracking-[0.06em] uppercase",
                      isToday ? "text-sunflower" : "text-ink-soft",
                    )}
                  >
                    {fmt(d, { weekday: view === "week" ? "short" : "narrow" })}
                  </span>
                  <span
                    className={cn(
                      "grid place-items-center rounded-full font-heading font-semibold tabular-nums",
                      view === "week"
                        ? "size-8 text-[17px]"
                        : "size-7 text-[14px]",
                      isToday ? "bg-sunflower text-black" : "text-ink",
                    )}
                  >
                    {toDate(d).getUTCDate()}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {waiting.length > 0 &&
          row(
            "unassigned",
            <span className="flex flex-col leading-tight">
              <span className="font-semibold text-sunflower">
                No kennel yet
              </span>
              <span className="text-[12px] text-ink-soft">
                Drag onto a kennel
              </span>
            </span>,
            waiting,
            null,
            "text-sunflower",
          )}

        {groups.map((g) => {
          const capacity = g.rooms.reduce((sum, r) => sum + r.capacity, 0);
          const ids = new Set(g.rooms.map((r) => r._id as string));
          const inGroup = live.filter((s) => s.roomId && ids.has(s.roomId));
          return (
            <div key={g.name}>
              <div
                className="flex border-b border-line bg-surface"
                style={{ height: GROUP_H }}
              >
                <div
                  className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-line bg-surface px-4"
                  style={{ width: labelW }}
                >
                  <span className="truncate text-[12px] font-semibold tracking-[0.04em] text-ink uppercase">
                    {g.name}
                  </span>
                </div>
                {/* Free places per day, so "can we take a dog on the 24th?" is one glance. */}
                <div
                  className={cn("flex shrink-0", !dayW && "flex-1")}
                  style={{ width: dayW }}
                >
                  {days.map((d) => {
                    // Kennels in use, not pets: a family can share one.
                    const used = new Set(
                      inGroup.filter((s) => inOn(s, d)).map((s) => s.roomId),
                    ).size;
                    const free = Math.max(0, capacity - used);
                    return (
                      <div
                        key={d}
                        title={`${free} of ${capacity} free`}
                        className={cn(
                          "flex min-w-0 flex-1 items-center justify-center border-l border-line text-[12px] tabular-nums first:border-l-0",
                          free <= 0
                            ? "font-semibold text-terracotta"
                            : "text-ink-soft",
                          d === t && "bg-sunflower/[0.06]",
                        )}
                      >
                        {free <= 0
                          ? "Full"
                          : view === "week"
                            ? `${free} free`
                            : free}
                      </div>
                    );
                  })}
                </div>
              </div>
              {g.rooms.map((r) =>
                row(
                  r._id,
                  <span className="flex w-full items-baseline justify-between gap-2">
                    <span className="truncate text-ink">{r.name}</span>
                    {r.capacity > 1 && (
                      <span className="text-[11.5px] text-ink-soft">
                        {r.capacity} pets
                      </span>
                    )}
                  </span>,
                  byRoom.get(r._id) ?? [],
                  r,
                ),
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DayLines({ days, today: t }: { days: string[]; today: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex">
      {days.map((d) => (
        <div
          key={d}
          className={cn(
            "min-w-0 flex-1 border-l border-line/60 first:border-l-0",
            d === t && "bg-sunflower/[0.06]",
          )}
        />
      ))}
    </div>
  );
}

function Bar({
  s,
  from,
  n,
  lane,
  dim,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  s: Stay;
  from: string;
  n: number;
  lane: number;
  dim: boolean;
  onOpen: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const { start, end } = span(s, from);
  const left = Math.max(0, start);
  const right = Math.min(n, end);
  if (right <= left) return null;
  const cutLeft = start < 0;
  const cutRight = end > n;
  const movable = s.status !== "checked_out";

  return (
    <button
      type="button"
      data-drag
      draggable={movable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", s.key);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      title={`${s.petName}, ${s.owner}`}
      className={cn(
        "@container absolute z-[1] flex items-center gap-1.5 overflow-hidden px-2 text-left text-[12.5px] leading-none transition-[filter,opacity] hover:brightness-110",
        movable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
        cutLeft ? "rounded-l-none" : "rounded-l-md",
        cutRight ? "rounded-r-none" : "rounded-r-md",
        s.status === "booked" &&
          "bg-app text-sunflower shadow-[inset_0_0_0_1.5px_#f2c230]",
        s.status === "checked_in" && "bg-sunflower text-black",
        s.status === "checked_out" && "bg-[#2a2a30] text-ink-soft",
        dim && "opacity-40",
      )}
      style={{
        top: lane * LANE_H + 5,
        height: LANE_H - 10,
        left: `calc(${(left / n) * 100}% + ${cutLeft ? 0 : 2}px)`,
        width: `calc(${((right - left) / n) * 100}% - ${(cutLeft ? 0 : 2) + (cutRight ? 0 : 2)}px)`,
      }}
    >
      <span className="truncate font-semibold">{s.petName}</span>
      {/* The owner only when the bar is long enough to read both. */}
      <span className="hidden truncate opacity-70 @[9rem]:inline">
        {s.owner}
      </span>
    </button>
  );
}

function StayPanel({
  stay: s,
  rooms,
  onDone,
}: {
  stay: Stay;
  rooms: Room[];
  onDone: () => void;
}) {
  const assign = useMutation(api.rooms.assign);
  const checkIn = useMutation(api.bookings.checkIn);
  const undoCheckIn = useMutation(api.bookings.undoCheckIn);
  const checkOut = useMutation(api.bookings.checkOut);
  const cancel = useMutation(api.bookings.cancel);
  const [sureCancel, setSureCancel] = useState(false);

  const run = async (
    fn: () => Promise<unknown>,
    done?: string,
    // Tried when the kennel has another family's pet and they're friends.
    asFriends?: () => Promise<unknown>,
  ) => {
    try {
      await fn();
      if (done) toast(done);
      return true;
    } catch (err) {
      if (errorCode(err) === "friends" && asFriends)
        toast(errorText(err), {
          action: {
            label: "They're friends",
            onClick: () =>
              void asFriends().then(
                () => {
                  if (done) toast(done);
                  onDone();
                },
                (e: unknown) => toast.error(errorText(e)),
              ),
          },
        });
      else toast.error(errorText(err));
      return false;
    }
  };

  const options = [
    // Only while the pet has none: once in a kennel it can only move.
    ...(s.roomId
      ? []
      : [
          {
            value: "none",
            label: s.species === "cat" ? "No room yet" : "No kennel yet",
          },
        ]),
    ...rooms
      .filter((r) => s.species === "other" || r.species === s.species)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((r) => ({ value: r._id as string, label: r.name })),
  ];
  const id = { bookingId: s.bookingId };
  const species =
    s.species === "dog" ? "Dog" : s.species === "cat" ? "Cat" : "Pet";

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="border-b border-line px-6 pt-7 pb-6">
        <div className="flex items-start justify-between gap-3 pr-8">
          <div className="min-w-0">
            <SheetTitle className="font-heading text-[24px] leading-tight font-semibold tracking-[-0.02em] text-ink">
              <PetLink petId={s.petId}>{s.petName}</PetLink>
            </SheetTitle>
            <SheetDescription className="mt-1 text-[14px] text-ink-soft">
              {[species, s.breed].filter(Boolean).join(", ")}
            </SheetDescription>
          </div>
          <StatusPill status={s.status} />
        </div>
      </div>

      <div className="grid gap-6 px-6 py-6">
        <div>
          <p className="text-[12.5px] text-ink-soft">Stay</p>
          <p className="mt-1 text-[15px] text-ink">
            {s.service}, {stayLabel(s.checkIn, s.checkOut, s.unit)}
          </p>
          <p className="text-[13.5px] text-ink-soft">
            Booked{" "}
            {new Intl.DateTimeFormat("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "Asia/Kolkata",
            }).format(s.bookedAt)}
          </p>
        </div>

        <div>
          <p className="text-[12.5px] text-ink-soft">Owner</p>
          <p className="mt-1 text-[15px] text-ink">{s.owner}</p>
          {s.phone && (
            <p className="text-[13.5px] text-ink-soft tabular-nums">
              {formatPhone(s.phone)}
            </p>
          )}
          {s.phone && (
            <div className="mt-3 flex gap-2">
              <a href={`tel:+91${s.phone}`} className={outline}>
                <Phone className="size-3.5" />
                Call
              </a>
              <a
                href={`https://wa.me/91${s.phone}`}
                target="_blank"
                rel="noreferrer"
                className={outline}
              >
                WhatsApp
              </a>
            </div>
          )}
        </div>

        <div>
          <p className="mb-2 text-[12.5px] text-ink-soft">
            {s.species === "cat" ? "Room" : "Kennel"}
          </p>
          <Select
            items={options}
            value={s.roomId ?? "none"}
            onValueChange={(v) => {
              if (!v || v === "none") return;
              const roomId = v === "none" ? null : (v as Id<"rooms">);
              const name = options.find((o) => o.value === v)?.label;
              void run(
                () =>
                  assign({ bookingId: s.bookingId, petId: s.petId, roomId }),
                roomId ? `${s.petName} is in ${name}` : undefined,
                roomId
                  ? () =>
                      assign({
                        bookingId: s.bookingId,
                        petId: s.petId,
                        roomId,
                        friends: true,
                      })
                  : undefined,
              ).then((ok) => {
                // Kennel picked: the panel's job is done, so it closes.
                if (ok && roomId) onDone();
              });
            }}
            disabled={s.status === "checked_out"}
          >
            <SelectTrigger
              aria-label="Kennel"
              className="h-11 w-full justify-between rounded-xl border-line bg-surface px-3.5 text-[15px] text-ink dark:bg-surface"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              alignItemWithTrigger={false}
              className={cn("max-h-72 border border-line bg-surface", unroll)}
            >
              {options.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <AdmissionRow
        bookingId={s.bookingId}
        petId={s.petId}
        petName={s.petName}
      />

      <div className="mt-auto grid gap-2 border-t border-line px-6 py-5">
        {s.status === "booked" && (
          <>
            <button
              type="button"
              className={primary}
              onClick={() => run(() => checkIn(id), `${s.petName} checked in`)}
            >
              Check in
            </button>
            <button
              type="button"
              className={cn(
                quiet,
                sureCancel && "text-terracotta hover:text-terracotta",
              )}
              onClick={() =>
                sureCancel
                  ? void run(() => cancel(id), "Booking cancelled").then(onDone)
                  : setSureCancel(true)
              }
            >
              {sureCancel
                ? "Tap again to cancel the whole booking"
                : "Cancel booking"}
            </button>
          </>
        )}
        {s.status === "checked_in" && (
          <>
            <button
              type="button"
              className={primary}
              onClick={() => run(() => checkOut(id), `${s.petName} went home`)}
            >
              Check out
            </button>
            <button
              type="button"
              className={quiet}
              onClick={() => run(() => undoCheckIn(id))}
            >
              Undo check-in
            </button>
          </>
        )}
        {s.status === "checked_out" && (
          <p className="text-center text-[13.5px] text-ink-soft">
            This stay is finished.
          </p>
        )}
        {s.status === "cancelled" && (
          <p className="text-center text-[13.5px] text-ink-soft">
            This booking was cancelled.
          </p>
        )}
        <DeleteHold
          bookingId={s.bookingId}
          label={`${s.petName}'s booking`}
          onDeleted={onDone}
          className="mt-2 w-full"
        />
      </div>
    </div>
  );
}

/** The pet's admission sheet for this stay: open it, or send it to the pet parent. */
function AdmissionRow({
  bookingId,
  petId,
  petName,
}: {
  bookingId: Id<"bookings">;
  petId: Id<"pets">;
  petName: string;
}) {
  const info = useQuery(api.sheets.forPet, { bookingId, petId });
  const open = useMutation(api.sheets.open);
  const sendForm = useSendForm();
  const router = useRouter();
  const sheet = info?.sheet;

  const status = !info
    ? "\u00a0"
    : sheet?.signedAt
      ? `Signed by ${sheet.signedByName}`
      : sheet?.parentSentAt
        ? "Pet parent has filled it in"
        : sheet
          ? `Started, record ${sheet.recordNo}`
          : info.paid
            ? "Not started"
            : "Opens for the pet parent once a payment is in";

  return (
    <div className="border-t border-line px-6 py-5">
      <p className="text-[12.5px] text-ink-soft">Admission sheet</p>
      <p
        className={cn(
          "mt-1 text-[14.5px]",
          sheet?.signedAt ? "text-lawn" : "text-ink",
        )}
      >
        {status}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={outline}
          onClick={async () => {
            try {
              const id = sheet?.id ?? (await open({ bookingId, petId }));
              router.push(`/sheets/${id}`);
            } catch (err) {
              toast.error(errorText(err));
            }
          }}
        >
          Open {petName}&rsquo;s sheet
        </button>
        {info?.paid && !sheet?.signedAt && (
          <button
            type="button"
            className={outline}
            onClick={() => void sendForm(bookingId)}
          >
            Send to pet parent
          </button>
        )}
      </div>
    </div>
  );
}

/** Who is here, who is coming, who goes home today, and how full we are. */
function LoungeStats({
  data,
  today: t,
  onOpen,
}: {
  data: FunctionReturnType<typeof api.rooms.table> | undefined;
  today: string;
  onOpen: (key: string) => void;
}) {
  const stays = data?.stays ?? [];
  const here = stays.filter((s) => s.status === "checked_in");
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i));
  const coming = stays.filter(
    (s) => s.status === "booked" && s.checkIn >= t && s.checkIn <= week[6],
  );
  const leaving = here.filter((s) => s.checkOut <= t);
  // Kennels are the dog kennels. The cat spaces are counted apart.
  const dogRooms = new Set(
    (data?.rooms ?? []).filter((r) => r.species === "dog").map((r) => r._id),
  );
  const kennels = dogRooms.size;
  const used = new Set(
    here.map((s) => s.roomId).filter((id) => id && dogRooms.has(id)),
  ).size;
  const day = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", {
      weekday: "short",
      timeZone: "UTC",
    });
  const roomName = new Map((data?.rooms ?? []).map((r) => [r._id, r.name]));
  const short = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  type Stay = (typeof stays)[number];
  const row = (s: Stay, side: string) => ({
    key: s.key,
    title: s.petName,
    sub: `${s.owner}, ${s.service}`,
    side,
    onOpen: () => onOpen(s.key),
  });
  const kennel = (s: Stay) =>
    (s.roomId && roomName.get(s.roomId)) || "No kennel yet";
  return (
    <Stats
      loading={data === undefined}
      stats={[
        {
          label: "In the lounge",
          value: here.length,
          list: here.map((s) => row(s, kennel(s))),
          icon: PawPrint,
          split: [
            {
              label: "Dogs",
              n: here.filter((s) => s.species === "dog").length,
              color: "#f2c230",
            },
            {
              label: "Cats",
              n: here.filter((s) => s.species === "cat").length,
              color: "#6cc4d8",
            },
          ],
        },
        {
          label: "Arriving this week",
          value: coming.length,
          list: [...coming]
            .sort((a, b) => a.checkIn.localeCompare(b.checkIn))
            .map((s) => row(s, short(s.checkIn))),
          hint: `${coming.filter((s) => s.checkIn === t).length} today`,
          icon: CalendarClock,
          tone: "#4fae4a",
          bars: week.map((d) => ({
            label: day(d),
            n: coming.filter((s) => s.checkIn === d).length,
          })),
        },
        {
          label: "Going home today",
          value: leaving.length,
          list: leaving.map((s) => row(s, kennel(s))),
          hint: leaving.length
            ? leaving
                .slice(0, 3)
                .map((s) => s.petName)
                .join(", ")
            : "Nobody today",
          icon: House,
          tone: "#f59e5b",
        },
        {
          label: "Kennels in use",
          value: kennels ? `${used} of ${kennels}` : used,
          list: here
            .filter((s) => s.roomId && dogRooms.has(s.roomId))
            .map((s) => ({ ...row(s, ""), title: kennel(s), sub: s.petName })),
          hint: kennels ? `${Math.max(0, kennels - used)} free` : undefined,
          icon: BedDouble,
          tone: "#6cc4d8",
          split: kennels
            ? [
                { label: "Used", n: used, color: "#6cc4d8" },
                {
                  label: "Free",
                  n: Math.max(0, kennels - used),
                  color: "#3a3a40",
                },
              ]
            : undefined,
        },
      ]}
    />
  );
}
