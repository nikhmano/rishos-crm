"use client";

import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { motion } from "motion/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { errorText } from "@/lib/convex-error";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ListFilter,
  Search,
  Undo2,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { api } from "@/convex/_generated/api";
import { dayMonth, diffDays, relativeDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer, StatusPill, formatPhone } from "../kit";
import { InlineMark } from "../enquiries/decided";
import { dayOf } from "../enquiries/shared";
import { Moving } from "@/components/still";
import { PetLink } from "@/components/app/pet-link";

type Data = FunctionReturnType<typeof api.rooms.table>;
type Stay = Data["stays"][number];
type Status = Stay["status"];
type SortKey = "pet" | "owner" | "checkIn" | "checkOut" | "booked";
type Filter = "all" | Status;

// Same words and colours as the status pills in the rows.
const FILTERS: { value: Filter; label: string; dot?: string }[] = [
  { value: "all", label: "All" },
  { value: "booked", label: "Booked", dot: "bg-pillar" },
  { value: "checked_in", label: "Here", dot: "bg-lawn" },
  { value: "checked_out", label: "Went home", dot: "bg-ink-soft" },
  { value: "cancelled", label: "Cancelled", dot: "bg-terracotta" },
];

const COLUMNS: {
  key: string;
  label: string;
  sort?: SortKey;
  className?: string;
}[] = [
  { key: "pet", label: "Pet", sort: "pet", className: "w-[16%]" },
  { key: "owner", label: "Owner", sort: "owner", className: "w-[14%]" },
  { key: "phone", label: "Phone", className: "w-[136px]" },
  { key: "service", label: "Service", className: "w-[9%]" },
  { key: "in", label: "Check-in", sort: "checkIn", className: "w-[9%]" },
  { key: "out", label: "Check-out", sort: "checkOut", className: "w-[9%]" },
  { key: "kennel", label: "Kennel", className: "w-[9%]" },
  { key: "status", label: "Status", className: "w-[21%]" },
];

const STATUS_LABEL: Record<string, string> = {
  booked: "Booked",
  checked_in: "Here",
  checked_out: "Went home",
  cancelled: "Cancelled",
};

/** What a cell shows, and how its values line up in the filter list. */
const cellOf = (
  key: string,
  s: Stay,
  kennel: (s: Stay) => string,
): { text: string; order: string | number } => {
  switch (key) {
    case "pet":
      return { text: s.petName, order: s.petName.toLowerCase() };
    case "owner":
      return { text: s.owner, order: s.owner.toLowerCase() };
    case "phone":
      return { text: formatPhone(s.phone), order: s.phone };
    case "service":
      return { text: s.service, order: s.service };
    case "in":
      return { text: dayMonth(s.checkIn), order: s.checkIn };
    case "out":
      return { text: dayMonth(s.checkOut), order: s.checkOut };
    case "kennel": {
      const k = kennel(s);
      return { text: k, order: k === "None" ? "~" : k };
    }
    case "status":
      return { text: STATUS_LABEL[s.status], order: STATUS_ORDER[s.status] };
    default:
      return {
        text: relativeDay(dayOf(s.bookedAt)),
        order: -s.bookedAt,
      };
  }
};

const length = (s: Stay) => {
  const n =
    s.unit === "night"
      ? diffDays(s.checkIn, s.checkOut)
      : diffDays(s.checkIn, s.checkOut) + 1;
  return `${n} ${s.unit === "night" ? (n === 1 ? "night" : "nights") : n === 1 ? "day" : "days"}`;
};

/** Every booking as a list, one row per pet. Same look as Leads. */
const STATUS_ORDER: Record<string, number> = {
  booked: 0,
  checked_in: 1,
  checked_out: 2,
  cancelled: 3,
};

export function BookingsTable({
  data,
  onOpen,
  statuses,
}: {
  data: Data | undefined;
  onOpen: (key: string) => void;
  /** Which stays this table covers. Lounge leaves out "Went home"; Customers shows only those. */
  statuses?: Status[];
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "checkIn",
    desc: true,
  });

  // Sheets-style column filters: the values someone has unticked, per column.
  const [hidden, setHidden] = useState<Record<string, string[]>>({});

  const all = (data?.stays ?? []).filter(
    (s) => !statuses || statuses.includes(s.status),
  );
  const chips =
    statuses && statuses.length === 1
      ? []
      : FILTERS.filter(
          (f) => f.value === "all" || !statuses || statuses.includes(f.value),
        );
  const roomName = new Map(data?.rooms.map((r) => [r._id, r.name]));
  const kennelOf = (s: Stay) =>
    (s.roomId ? roomName.get(s.roomId) : undefined) ?? "None";
  const passes = (s: Stay, skip?: string) =>
    Object.entries(hidden).every(
      ([key, off]) =>
        key === skip || !off.includes(cellOf(key, s, kennelOf).text),
    );
  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const rows = all
    .filter((s) => filter === "all" || s.status === filter)
    .filter((s) => passes(s))
    .filter(
      (s) =>
        !q ||
        s.petName.toLowerCase().includes(q) ||
        s.owner.toLowerCase().includes(q) ||
        (s.breed ?? "").toLowerCase().includes(q) ||
        (digits.length >= 3 && s.phone.includes(digits)),
    )
    .sort((a, b) => {
      // Booked first, then Here, then Went home, Cancelled last. The column
      // sort orders rows inside each group.
      const group =
        (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
      if (group) return group;
      const dir = sort.desc ? -1 : 1;
      switch (sort.key) {
        case "pet":
          return a.petName.localeCompare(b.petName) * dir;
        case "owner":
          return a.owner.localeCompare(b.owner) * dir;
        case "checkOut":
          return a.checkOut.localeCompare(b.checkOut) * dir;
        case "booked":
          return (a.bookedAt - b.bookedAt) * dir;
        default:
          return (
            (a.checkIn.localeCompare(b.checkIn) || a.bookedAt - b.bookedAt) *
            dir
          );
      }
    });

  // A column's list shows what's left after the other columns' filters,
  // like Sheets does.
  const valuesFor = (key: string) => {
    const seen = new Map<string, { order: string | number; n: number }>();
    for (const s of all) {
      if (!passes(s, key)) continue;
      const { text, order } = cellOf(key, s, kennelOf);
      const hit = seen.get(text);
      if (hit) hit.n += 1;
      else seen.set(text, { order, n: 1 });
    }
    for (const t of hidden[key] ?? [])
      if (!seen.has(t)) seen.set(t, { order: t, n: 0 });
    return [...seen.entries()]
      .sort(([, a], [, b]) =>
        typeof a.order === "number" && typeof b.order === "number"
          ? a.order - b.order
          : String(a.order).localeCompare(String(b.order), undefined, {
              numeric: true,
            }),
      )
      .map(([text, { n }]) => ({ text, n }));
  };

  const count = (f: Filter) =>
    f === "all" ? all.length : all.filter((s) => s.status === f).length;
  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, desc: !s.desc }
        : { key, desc: key !== "pet" && key !== "owner" },
    );

  return (
    <section aria-label="Bookings list" className="mt-10">
      {/* Same height as the board's toolbar, so switching doesn't jump. */}
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {chips.map((f) => {
            const on = filter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(f.value)}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
                  on
                    ? "border-line bg-surface-2 text-ink"
                    : "border-transparent text-ink-soft hover:text-ink",
                )}
              >
                {f.dot && (
                  <span className={cn("size-1.5 rounded-full", f.dot)} />
                )}
                {f.label}
                <span className="text-ink-soft tabular-nums">
                  {data ? count(f.value) : ""}
                </span>
              </button>
            );
          })}
        </div>
        <label className="relative">
          <span className="sr-only">Search bookings</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pet, owner or phone"
            className="h-9 w-64 rounded-lg border border-line bg-surface pr-3 pl-9 text-[13.5px] text-ink outline-none placeholder:text-[#6b7590] focus:border-sunflower/70"
          />
        </label>
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
        <table className="stack-table w-full min-w-[1040px] table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b border-line">
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    "h-10 px-4 text-[12.5px] font-medium whitespace-nowrap text-ink-soft",
                    c.className,
                  )}
                >
                  <span className="flex items-center gap-1">
                    {c.sort ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.sort!)}
                        className="inline-flex cursor-pointer items-center gap-1 hover:text-ink"
                      >
                        {c.label}
                        {sort.key === c.sort &&
                          (sort.desc ? (
                            <ArrowDown className="size-3.5" />
                          ) : (
                            <ArrowUp className="size-3.5" />
                          ))}
                      </button>
                    ) : (
                      c.label
                    )}
                    <ColumnFilter
                      label={c.label}
                      values={valuesFor(c.key)}
                      off={hidden[c.key] ?? []}
                      sortable={c.sort}
                      onSort={(desc) => setSort({ key: c.sort!, desc })}
                      onChange={(off) =>
                        setHidden((h) => {
                          const next = { ...h };
                          if (off.length) next[c.key] = off;
                          else delete next[c.key];
                          return next;
                        })
                      }
                    />
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data === undefined ? (
              [0, 1, 2].map((i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <td colSpan={COLUMNS.length} className="px-4 py-3">
                    <Shimmer className="h-6 rounded-md" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={COLUMNS.length}
                  className="px-4 py-14 text-center text-[14px] text-ink-soft"
                >
                  {all.length === 0
                    ? "No bookings yet. Tap Add booking to start."
                    : "Nothing matches that."}
                </td>
              </tr>
            ) : (
              <Moving>
                {rows.map((s) => (
                  <Row
                    key={s.key}
                    s={s}
                    kennel={s.roomId ? roomName.get(s.roomId) : undefined}
                    onOpen={() => onOpen(s.key)}
                  />
                ))}
              </Moving>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Row({
  s,
  kennel,
  onOpen,
}: {
  s: Stay;
  kennel?: string;
  onOpen: () => void;
}) {
  const cell = "h-12 truncate px-4 text-[13.5px]";
  const gone = s.status === "cancelled";
  const checkIn = useMutation(api.bookings.checkIn);
  const [busy, setBusy] = useState(false);
  // Coming today and not in yet: check them in from the row.
  const canCheckIn = s.status === "booked" && s.checkIn <= today();
  const undoCheckIn = useMutation(api.bookings.undoCheckIn);
  // Checked in today by mistake: undo puts them back to Booked.
  const canUndo =
    s.status === "checked_in" &&
    s.checkedInAt !== null &&
    dayOf(s.checkedInAt) === today();
  // The tick (check in) or cross (undo) that plays where the button was.
  const [mark, setMark] = useState<boolean | null>(null);
  const act = async (fn: () => Promise<unknown>, yes: boolean) => {
    setBusy(true);
    setMark(yes);
    try {
      // The mark draws while the row is still where it was; only then is it
      // saved, and the row slides to its new group.
      await new Promise((r) => setTimeout(r, 1000));
      await fn();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setMark(null);
      setBusy(false);
    }
  };
  return (
    <motion.tr
      layout="position"
      transition={{ layout: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } }}
      onClick={onOpen}
      className="cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-surface"
    >
      <td className={cn(cell, gone ? "text-ink-soft" : "text-ink")}>
        {/* The whole pet cell opens their profile; the rest of the row opens the stay. */}
        <PetLink petId={s.petId} className="block truncate">
          <span className="font-semibold">{s.petName}</span>
          <span className="text-ink-soft">
            {" "}
            {s.breed ||
              (s.species === "dog" ? "Dog" : s.species === "cat" ? "Cat" : "")}
          </span>
        </PetLink>
      </td>
      <td className={cn(cell, "text-ink")}>{s.owner}</td>
      <td
        className={cn(
          cell,
          "overflow-visible text-clip whitespace-nowrap text-ink-soft tabular-nums",
        )}
      >
        {formatPhone(s.phone)}
      </td>
      <td className={cn(cell, "text-ink")} title={length(s)}>
        {s.service}
      </td>
      <td className={cn(cell, "text-ink tabular-nums")}>
        {dayMonth(s.checkIn)}
      </td>
      <td className={cn(cell, "text-ink tabular-nums")} title={length(s)}>
        {dayMonth(s.checkOut)}
      </td>
      <td className={cn(cell, kennel ? "text-ink" : "text-ink-soft/40")}>
        {kennel ?? "None"}
      </td>
      <td className="h-12 overflow-hidden pr-5 pl-4">
        {/* Room for the pill, the button and the tick with its words. */}
        <span className="flex items-center gap-3 whitespace-nowrap">
          <StatusPill status={s.status} />
          {mark !== null && (
            <Moving>
              <InlineMark yes={mark} label={mark ? "Checked in" : "Undone"} />
            </Moving>
          )}
          {mark === null && canCheckIn && (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                e.stopPropagation();
                void act(() => checkIn({ bookingId: s.bookingId }), true);
              }}
              className="h-7 shrink-0 cursor-pointer rounded-lg bg-sunflower px-2 text-[12px] font-semibold whitespace-nowrap text-black hover:brightness-110 disabled:opacity-60"
            >
              Check in
            </button>
          )}
          {mark === null && canUndo && (
            <HoldToUndo
              petName={s.petName}
              disabled={busy}
              onUndo={() =>
                void act(() => undoCheckIn({ bookingId: s.bookingId }), false)
              }
            />
          )}
        </span>
      </td>
    </motion.tr>
  );
}

function ColumnFilter({
  label,
  values,
  off,
  sortable,
  onSort,
  onChange,
}: {
  label: string;
  values: { text: string; n: number }[];
  off: string[];
  sortable?: SortKey;
  onSort: (desc: boolean) => void;
  onChange: (off: string[]) => void;
}) {
  const [find, setFind] = useState("");
  const active = off.length > 0;
  const q = find.trim().toLowerCase();
  const shown = values.filter((v) => !q || v.text.toLowerCase().includes(q));
  const flip = (t: string) =>
    onChange(off.includes(t) ? off.filter((x) => x !== t) : [...off, t]);
  const item =
    "flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-[13px] text-ink hover:bg-surface-2";
  return (
    <Popover onOpenChange={(open) => !open && setFind("")}>
      <PopoverTrigger
        aria-label={`Filter ${label}`}
        className={cn(
          "grid size-6 cursor-pointer place-items-center rounded-md hover:bg-surface-2 hover:text-ink",
          active ? "bg-sunflower/15 text-sunflower" : "text-ink-soft/60",
        )}
      >
        <ListFilter className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-60 gap-1.5 border border-line bg-surface p-1.5 font-normal"
      >
        {sortable && (
          <div className="border-b border-line pb-1.5">
            <button
              type="button"
              className={item}
              onClick={() => onSort(false)}
            >
              <ArrowUp className="size-3.5 text-ink-soft" />
              Sort A to Z
            </button>
            <button type="button" className={item} onClick={() => onSort(true)}>
              <ArrowDown className="size-3.5 text-ink-soft" />
              Sort Z to A
            </button>
          </div>
        )}
        <div className="flex items-center justify-between px-2 pt-1 text-[12.5px]">
          <button
            type="button"
            className="cursor-pointer text-sunflower hover:underline"
            onClick={() => onChange([])}
          >
            Select all
          </button>
          <button
            type="button"
            className="cursor-pointer text-ink-soft hover:text-ink hover:underline"
            onClick={() => onChange(values.map((v) => v.text))}
          >
            Clear
          </button>
        </div>
        {values.length > 8 && (
          <label className="relative block px-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-3.5 -translate-y-1/2 text-ink-soft" />
            <input
              value={find}
              onChange={(e) => setFind(e.target.value)}
              placeholder="Find"
              className="h-8 w-full rounded-md border border-line bg-app pr-2 pl-8 text-[13px] text-ink outline-none placeholder:text-[#6b7590] focus:border-sunflower/70"
            />
          </label>
        )}
        <div className="max-h-64 overflow-y-auto overscroll-contain">
          {shown.length === 0 ? (
            <p className="px-2 py-3 text-[13px] text-ink-soft">No matches</p>
          ) : (
            shown.map((v) => {
              const on = !off.includes(v.text);
              return (
                <button
                  key={v.text}
                  type="button"
                  className={item}
                  onClick={() => flip(v.text)}
                >
                  <span
                    className={cn(
                      "grid size-4 shrink-0 place-items-center rounded border",
                      on
                        ? "border-sunflower bg-sunflower text-black"
                        : "border-line",
                    )}
                  >
                    {on && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{v.text}</span>
                  <span className="text-[12px] text-ink-soft tabular-nums">
                    {v.n}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** How long Undo has to be held down before it goes through. */
const HOLD_UNDO_MS = 1200;

/**
 * Undo can't be a slip of the finger: press and hold, the button fills red
 * from the left, and the undo happens only once it's full. Let go early and
 * nothing happens.
 */
function HoldToUndo({
  petName,
  disabled,
  onUndo,
}: {
  petName: string;
  disabled: boolean;
  onUndo: () => void;
}) {
  const [holding, setHolding] = useState(false);
  const startedAt = useRef(0);
  const stop = () => {
    if (!holding) return;
    setHolding(false);
    // A quick tap: say how it works.
    if (Date.now() - startedAt.current < 250)
      toast("Press and hold Undo until it turns red");
  };
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        startedAt.current = Date.now();
        setHolding(true);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={`Hold to undo ${petName}'s check in`}
      title="Hold to undo"
      className={cn(
        "relative inline-flex h-7 shrink-0 cursor-pointer touch-none items-center gap-1 overflow-hidden rounded-lg border px-2 text-[12px] font-medium whitespace-nowrap select-none disabled:opacity-60",
        holding
          ? "border-[#ff6369] text-white"
          : "border-line text-ink-soft hover:border-ink-soft/60 hover:text-ink",
      )}
    >
      <Moving>
        <motion.span
          aria-hidden
          className="absolute inset-0 origin-left bg-[#e5484d]"
          initial={false}
          animate={{ scaleX: holding ? 1 : 0 }}
          transition={
            holding
              ? { duration: HOLD_UNDO_MS / 1000, ease: "linear" }
              : { duration: 0.18 }
          }
          onAnimationComplete={() => {
            if (!holding) return;
            setHolding(false);
            onUndo();
          }}
        />
      </Moving>
      <Undo2 className="relative size-3.5" />
      <span className="relative">Undo</span>
    </button>
  );
}
