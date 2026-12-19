"use client";

import { useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { relativeDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { PetMark, Shimmer, formatPhone } from "../kit";
import { dayOf } from "../enquiries/shared";
import { TONE_TEXT, dateText, vaccineSummary } from "./shared";
import { TagChips } from "./tags";

export type PetRow = FunctionReturnType<typeof api.customers.pets>[number];
type SortKey = "name" | "added";
type Filter = "all" | "dog" | "cat" | "due";

const FILTERS: { value: Filter; label: string; dot?: string }[] = [
  { value: "all", label: "All" },
  { value: "dog", label: "Dogs" },
  { value: "cat", label: "Cats" },
  { value: "due", label: "Vaccine due", dot: "bg-terracotta" },
];

const COLUMNS: {
  key: string;
  label: string;
  sort?: SortKey;
  className?: string;
}[] = [
  { key: "owner", label: "Owner", className: "w-[17%]" },
  { key: "phone", label: "Phone", className: "w-[12%]" },
  { key: "pet", label: "Pets", sort: "name", className: "w-[19%]" },
  { key: "stays", label: "Stays", className: "w-[8%]" },
  { key: "last", label: "Last stay", className: "w-[12%]" },
  { key: "vaccines", label: "Vaccines", className: "w-[19%]" },
  { key: "added", label: "Added", sort: "added", className: "w-[13%]" },
];

/** Every owner with their pets grouped under them, one row per pet. */
export function CustomersTable({
  rows: all,
  onOpen,
}: {
  rows: PetRow[] | undefined;
  onOpen: (id: Id<"pets">) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "added",
    desc: true,
  });

  const base = today();
  const withSummary = (all ?? []).map((r) => ({
    ...r,
    summary: vaccineSummary(r.vaccines, base),
  }));
  const matches = (r: (typeof withSummary)[number], f: Filter) =>
    f === "all" ||
    (f === "due"
      ? r.summary.tone === "soon" || r.summary.tone === "overdue"
      : r.species === f);

  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const rows = withSummary
    .filter((r) => matches(r, filter))
    .filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.owner.toLowerCase().includes(q) ||
        r.tags.some((t) => t.includes(q)) ||
        (r.breed ?? "").toLowerCase().includes(q) ||
        (digits.length >= 3 && r.phone.includes(digits)),
    )
    .sort((a, b) => {
      const dir = sort.desc ? -1 : 1;
      if (sort.key === "name") return a.name.localeCompare(b.name) * dir;
      return (a.addedAt - b.addedAt) * dir;
    });

  // Keep each owner's pets together, in the order the owner first shows up.
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const g = groups.get(r.customerId);
    if (g) g.push(r);
    else groups.set(r.customerId, [r]);
  }

  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, desc: !s.desc } : { key, desc: key === "added" },
    );

  return (
    <section aria-label="Pets and owners" className="mt-10">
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
                {f.dot && <span className={cn("size-1.5 rounded-full", f.dot)} />}
                {f.label}
                <span className="text-ink-soft tabular-nums">
                  {all ? withSummary.filter((r) => matches(r, f.value)).length : ""}
                </span>
              </button>
            );
          })}
        </div>
        <label className="relative">
          <span className="sr-only">Search pets and owners</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pet, owner, phone or breed"
            className="h-9 w-72 rounded-lg border border-line bg-surface pr-3 pl-9 text-[13.5px] text-ink outline-none placeholder:text-[#6b7590] focus:border-sunflower/70"
          />
        </label>
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
        <table className="stack-table w-full min-w-[980px] table-fixed border-collapse text-left">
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
            {all === undefined ? (
              [0, 1, 2, 3].map((i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <td colSpan={COLUMNS.length} className="h-14 px-4">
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
                    ? "No customers yet. Add one with Add customer."
                    : "Nothing matches that."}
                </td>
              </tr>
            ) : (
              [...groups.values()].flatMap((pets) =>
                pets.map((r, i) => {
                const cell = "h-14 truncate px-4 text-[13.5px]";
                const first = i === 0;
                const last = i === pets.length - 1;
                return (
                  <tr
                    key={r._id}
                    onClick={() => onOpen(r._id)}
                    className={cn(
                      "cursor-pointer transition-colors hover:bg-surface",
                      last && "border-b border-line last:border-0",
                      // On phones a second pet sits tucked under the owner's card.
                      !first && "max-md:-mt-2 max-md:pl-4",
                    )}
                  >
                    {first && (
                      <td rowSpan={pets.length} className={cn(cell, "align-middle text-ink md:border-r md:border-line")}>
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-medium">{r.owner}</span>
                          {pets.length > 1 && (
                            <span className="shrink-0 text-[12px] text-ink-soft tabular-nums">{pets.length} pets</span>
                          )}
                          <TagChips tags={r.tags} className="flex-nowrap overflow-hidden" />
                        </span>
                      </td>
                    )}
                    {first && (
                      <td rowSpan={pets.length} className={cn(cell, "align-middle text-ink-soft tabular-nums md:border-r md:border-line")}>
                        {formatPhone(r.phone)}
                      </td>
                    )}
                    <td className={cell}>
                      <span className="flex min-w-0 items-center gap-3">
                        <PetMark name={r.name} species={r.species} size={30} />
                        <span className="min-w-0 truncate">
                          <span className="font-semibold text-ink">{r.name}</span>
                          <span className="text-ink-soft">
                            {" "}
                            {r.breed ||
                              (r.species === "dog"
                                ? "Dog"
                                : r.species === "cat"
                                  ? "Cat"
                                  : "")}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td
                      className={cn(
                        cell,
                        "tabular-nums",
                        r.stays ? "text-ink" : "text-ink-soft/45",
                      )}
                    >
                      {r.stays}
                    </td>
                    <td className={cn(cell, "tabular-nums")}>
                      {r.lastStay ? (
                        <span className="text-ink">{dateText(r.lastStay, base)}</span>
                      ) : r.nextStay ? (
                        <span className="text-pillar-ink">
                          Coming {dateText(r.nextStay, base)}
                        </span>
                      ) : (
                        <span className="text-ink-soft/45">None</span>
                      )}
                    </td>
                    <td className={cn(cell, TONE_TEXT[r.summary.tone])}>
                      {r.summary.text}
                    </td>
                    <td className={cn(cell, "text-ink-soft")}>
                      {relativeDay(dayOf(r.addedAt))}
                    </td>
                  </tr>
                );
              }),
              )
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
