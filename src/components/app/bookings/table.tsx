"use client";

import { useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { dayMonth, diffDays, relativeDay } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer, StatusPill, formatPhone } from "../kit";
import { dayOf } from "../enquiries/shared";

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
  { key: "phone", label: "Phone", className: "w-[12%]" },
  { key: "service", label: "Service", className: "w-[10%]" },
  { key: "in", label: "Check-in", sort: "checkIn", className: "w-[10%]" },
  { key: "out", label: "Check-out", sort: "checkOut", className: "w-[10%]" },
  { key: "kennel", label: "Kennel", className: "w-[9%]" },
  { key: "status", label: "Status", className: "w-[11%]" },
  { key: "booked", label: "Booked", sort: "booked", className: "w-[8%]" },
];

const length = (s: Stay) => {
  const n =
    s.unit === "night"
      ? diffDays(s.checkIn, s.checkOut)
      : diffDays(s.checkIn, s.checkOut) + 1;
  return `${n} ${s.unit === "night" ? (n === 1 ? "night" : "nights") : n === 1 ? "day" : "days"}`;
};

/** Every booking as a list, one row per pet. Same look as Leads. */
export function BookingsTable({
  data,
  onOpen,
}: {
  data: Data | undefined;
  onOpen: (key: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "checkIn",
    desc: true,
  });

  const all = data?.stays ?? [];
  const roomName = new Map(data?.rooms.map((r) => [r._id, r.name]));
  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const rows = all
    .filter((s) => filter === "all" || s.status === filter)
    .filter(
      (s) =>
        !q ||
        s.petName.toLowerCase().includes(q) ||
        s.owner.toLowerCase().includes(q) ||
        (s.breed ?? "").toLowerCase().includes(q) ||
        (digits.length >= 3 && s.phone.includes(digits)),
    )
    .sort((a, b) => {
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
          {FILTERS.map((f) => {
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
        <table className="w-full min-w-[1040px] table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b border-line">
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    "h-10 px-4 text-[12.5px] font-medium text-ink-soft",
                    c.className,
                  )}
                >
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
                    ? "No bookings yet. Add one with New booking."
                    : "Nothing matches that."}
                </td>
              </tr>
            ) : (
              rows.map((s) => (
                <Row
                  key={s.key}
                  s={s}
                  kennel={s.roomId ? roomName.get(s.roomId) : undefined}
                  onOpen={() => onOpen(s.key)}
                />
              ))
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
  return (
    <tr
      onClick={onOpen}
      className="cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-surface"
    >
      <td className={cn(cell, gone ? "text-ink-soft" : "text-ink")}>
        <span className="font-semibold">{s.petName}</span>
        <span className="text-ink-soft">
          {" "}
          {s.breed ||
            (s.species === "dog" ? "Dog" : s.species === "cat" ? "Cat" : "")}
        </span>
      </td>
      <td className={cn(cell, "text-ink")}>{s.owner}</td>
      <td className={cn(cell, "text-ink-soft tabular-nums")}>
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
      <td className="h-12 px-4">
        <StatusPill status={s.status} />
      </td>
      <td className={cn(cell, "text-ink-soft")}>
        {relativeDay(dayOf(s.bookedAt))}
      </td>
    </tr>
  );
}
