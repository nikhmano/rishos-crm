"use client";

import { SearchBox } from "../search-box";

import { House, PawPrint, Syringe, UsersRound } from "lucide-react";
import { Stats } from "../stats";

import { useTapped } from "@/lib/use-tapped";

import { useState } from "react";
import { useQuery } from "convex/react";
import { motion } from "motion/react";
import { Moving } from "@/components/still";
import { historyFits, isSmart, understand } from "@/lib/smart-search";
import type { FunctionReturnType } from "convex/server";
import { ArrowDown, ArrowUp } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { PetMark, Shimmer, formatPhone } from "../kit";
import { TONE_TEXT, dateText, vaccineSummary } from "./shared";
import { TagChips } from "./tags";
import { ColumnFilter, type Choice } from "./column-filter";

export type PetRow = FunctionReturnType<typeof api.customers.pets>[number];
type ColKey = "owner" | "phone" | "id" | "pet" | "stays" | "last" | "vaccines";
type Filter = "all" | "dog" | "cat" | "due" | "here" | "coming" | "past";

const FILTERS: { value: Filter; label: string; dot?: string }[] = [
  { value: "all", label: "All" },
  { value: "dog", label: "Dogs" },
  { value: "cat", label: "Cats" },
  { value: "due", label: "Vaccine due", dot: "bg-terracotta" },
  { value: "here", label: "With us now", dot: "bg-lawn" },
  { value: "coming", label: "Coming soon", dot: "bg-pillar" },
  { value: "past", label: "Ex customers", dot: "bg-ink-soft/60" },
];

const STATUS_ORDER = { here: 0, coming: 1, past: 2, new: 3 } as const;

const STATUS_DOT = {
  here: { tone: "bg-lawn", text: "With Risho's now" },
  coming: { tone: "bg-pillar", text: "Coming soon" },
  past: { tone: "bg-ink-soft/60", text: "Ex customer" },
} as const;

const COLUMNS: { key: ColKey; label: string; className?: string }[] = [
  { key: "owner", label: "Parent", className: "w-[18%]" },
  { key: "phone", label: "Phone", className: "w-[13%]" },
  { key: "id", label: "Pet ID", className: "w-[11%]" },
  { key: "pet", label: "Pets", className: "w-[20%]" },
  { key: "stays", label: "Stays", className: "w-[9%]" },
  { key: "last", label: "Last stay", className: "w-[15%]" },
  { key: "vaccines", label: "Vaccines", className: "w-[14%]" },
];

const VACCINE_WORD = {
  none: "None saved",
  valid: "Up to date",
  soon: "Due soon",
  overdue: "Overdue",
} as const;

// Vaccines as a small coloured pill, so trouble jumps out.
const VACCINE_PILL = {
  none: "bg-surface-2/70 text-ink-soft/60",
  valid: "bg-lawn/12 text-lawn",
  soon: "bg-sunflower/12 text-sunflower",
  overdue: "bg-terracotta/14 text-terracotta",
} as const;

// A warm colour per parent, picked from their name, for the round initial.
const FACE_TONES = [
  "bg-sunflower/15 text-sunflower",
  "bg-[#6cc4d8]/15 text-[#6cc4d8]",
  "bg-lawn/15 text-lawn",
  "bg-terracotta/15 text-terracotta",
  "bg-[#c9a3e8]/15 text-[#c9a3e8]",
];
const toneOf = (name: string) =>
  FACE_TONES[
    [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % FACE_TONES.length
  ];

const monthYear = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** Every owner with their pets grouped under them, one row per pet. */
export function CustomersTable({
  rows: all,
  onOpen,
}: {
  rows: PetRow[] | undefined;
  onOpen: (id: Id<"pets">) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const { slide, tap } = useTapped();
  const [search, setSearch] = useState("");
  const [focused, setFocused] = useState(false);
  // Null until a column is sorted: then pets with us now come first, then
  // those coming soon, then ex customers, newest Pet ID first within each.
  const [sort, setSort] = useState<{ key: ColKey; desc: boolean } | null>(null);
  // Per column, the values kept by its filter. Missing means "everything".
  const [kept, setKept] = useState<Partial<Record<ColKey, Set<string>>>>({});

  const base = today();
  const withSummary = (all ?? []).map((r) => ({
    ...r,
    summary: vaccineSummary(r.vaccines, base),
  }));
  const matches = (r: (typeof withSummary)[number], f: Filter) =>
    f === "all" ||
    (f === "due"
      ? r.summary.tone === "soon" || r.summary.tone === "overdue"
      : f === "here" || f === "coming" || f === "past"
        ? r.status === f
        : r.species === f);

  type Row = (typeof withSummary)[number];
  // What a row shows in a column, for the column's filter list.
  const valueOf = (r: Row, k: ColKey): string => {
    switch (k) {
      case "owner":
        return r.owner;
      case "phone":
        return formatPhone(r.phone);
      case "pet":
        return (
          r.breed ||
          (r.species === "dog" ? "Dog" : r.species === "cat" ? "Cat" : "Other")
        );
      case "stays":
        return String(r.stays);
      case "last":
        return r.lastStay
          ? monthYear(r.lastStay)
          : r.nextStay
            ? "Coming up"
            : "None";
      case "vaccines":
        return VACCINE_WORD[r.summary.tone];
      case "id":
        return r.code || "No ID";
    }
  };
  // How a column sorts: numbers and dates by size, words A to Z.
  const sortValue = (r: Row, k: ColKey): string | number => {
    switch (k) {
      case "pet":
        return r.name.toLowerCase();
      case "stays":
        return r.stays;
      case "last":
        return r.lastStay ?? r.nextStay ?? "";
      case "vaccines":
        return ["overdue", "soon", "valid", "none"].indexOf(r.summary.tone);
      case "id":
        return r.num;
      default:
        return valueOf(r, k).toLowerCase();
    }
  };
  const passes = (r: Row, skip?: ColKey) =>
    COLUMNS.every(
      (c) =>
        c.key === skip || !kept[c.key] || kept[c.key]!.has(valueOf(r, c.key)),
    );

  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  // Sentences like "boarding on 13 Sep" or "rabies in March".
  const history = useQuery(api.customers.history, q ? {} : "skip");
  const vaccineNames = [
    ...new Set((all ?? []).flatMap((r) => r.vaccines.map((v) => v.vaccine))),
  ];
  const u = understand(search, base, vaccineNames);
  const smart = isSmart(u);
  const fitsSmart = (r: Row) =>
    (!u.species || r.species === u.species) &&
    (!u.here || r.status === "here") &&
    historyFits(history?.[r._id], u) &&
    u.words.every((w) =>
      [r.name, r.owner, r.breed ?? "", ...r.tags].some((x) =>
        x.toLowerCase().includes(w),
      ),
    );
  // "RPL001", "rpl 1" or "001" looks up that one Pet ID, not phone numbers.
  const idHit = /^(rpl\s*\d{1,4}|\d{3,4})$/.test(q) ? Number(digits) : null;
  const rows = withSummary
    .filter((r) => matches(r, filter))
    .filter((r) => passes(r))
    .filter(
      (r) =>
        !q ||
        (smart
          ? fitsSmart(r)
          : idHit !== null
            ? r.num === idHit
            : r.name.toLowerCase().includes(q) ||
              r.owner.toLowerCase().includes(q) ||
              r.tags.some((t) => t.includes(q)) ||
              (r.breed ?? "").toLowerCase().includes(q) ||
              (digits.length >= 5 && r.phone.includes(digits))),
    )
    .sort((a, b) => {
      if (!sort)
        return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.num - a.num;
      const dir = sort.desc ? -1 : 1;
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });

  // A column's choices come from rows the other filters leave, like Sheets.
  const choicesFor = (k: ColKey): Choice[] => {
    const counts = new Map<string, number>();
    const order = new Map<string, string | number>();
    for (const r of withSummary) {
      if (!matches(r, filter) || !passes(r, k)) continue;
      const v = valueOf(r, k);
      counts.set(v, (counts.get(v) ?? 0) + 1);
      if (!order.has(v))
        order.set(v, k === "pet" ? v.toLowerCase() : sortValue(r, k));
    }
    return [...counts]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => {
        const x = order.get(a.value)!;
        const y = order.get(b.value)!;
        return x < y ? -1 : x > y ? 1 : 0;
      });
  };
  const filtered = Object.keys(kept).length;

  // Keep each owner's pets together, in the order the owner first shows up.
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const g = groups.get(r.customerId);
    if (g) g.push(r);
    else groups.set(r.customerId, [r]);
  }

  return (
    <>
      <CustomerStats rows={withSummary} loading={all === undefined} />
      <section aria-label="Pets and owners" className="mt-10">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <Moving>
            <div className="flex flex-wrap gap-1 rounded-full border border-line bg-surface p-1">
              {FILTERS.map((f) => {
                const on = filter === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      tap();
                      setFilter(f.value);
                    }}
                    className={cn(
                      "relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap",
                      on ? "text-black" : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {on && (
                      <motion.span
                        layoutId="customer-filter"
                        transition={slide}
                        className="absolute inset-0 rounded-full bg-sunflower"
                      />
                    )}
                    {f.dot && (
                      <span
                        className={cn(
                          "relative size-1.5 rounded-full",
                          f.dot,
                          on && "bg-black/60",
                        )}
                      />
                    )}
                    <span className="relative">{f.label}</span>
                    <span
                      className={cn(
                        "relative tabular-nums",
                        on ? "text-black/60" : "text-ink-soft",
                      )}
                    >
                      {all
                        ? withSummary.filter((r) => matches(r, f.value)).length
                        : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </Moving>
          <div className="flex items-center gap-3">
            {filtered > 0 && (
              <button
                type="button"
                onClick={() => setKept({})}
                className="h-9 cursor-pointer rounded-lg px-3 text-[13px] font-medium text-sunflower hover:bg-surface-2"
              >
                Clear {filtered === 1 ? "filter" : `${filtered} filters`}
              </button>
            )}
          </div>
        </div>
        {/* On its own line under the chips. Small until clicked, then it
          opens to the right with a gradient ring, covering nothing. */}
        <SearchBox
          className="mt-3"
          value={search}
          onChange={setSearch}
          label="Search pets and parents"
          hint="Try: boarding on 13 Sep"
          ai
          left
          wide={420}
          onFocusChange={setFocused}
          panel={
            focused &&
            (q ? smart : true) && (
              <div
                onMouseDown={(e) => e.preventDefault()}
                className="absolute top-full left-0 z-20 mt-2 w-[420px] max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-3 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.7)]"
              >
                {q && smart && (
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                    <span className="text-ink-soft">Showing</span>
                    {u.species && (
                      <Understood>
                        {u.species === "dog" ? "Dogs" : "Cats"}
                      </Understood>
                    )}
                    {u.here && <Understood>Here now</Understood>}
                    {u.service && <Understood>{u.service.label}</Understood>}
                    {u.vaccine && (
                      <Understood>{u.vaccine.name ?? "Any vaccine"}</Understood>
                    )}
                    {u.range && <Understood>{u.range.label}</Understood>}
                    {u.words.length > 0 && (
                      <Understood>&ldquo;{u.words.join(" ")}&rdquo;</Understood>
                    )}
                    <span className="text-ink-soft tabular-nums">
                      {history === undefined &&
                      (u.service || u.vaccine || u.range)
                        ? "Looking..."
                        : `${rows.length} ${rows.length === 1 ? "pet" : "pets"}`}
                    </span>
                  </div>
                )}
                {!q && (
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-soft">
                    <span>Try</span>
                    {[
                      "boarding last month",
                      "vaccine on 13 Sep",
                      "cats here now",
                      "grooming this week",
                    ].map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setSearch(ex)}
                        className="cursor-pointer rounded-full border border-line/70 px-2.5 py-0.5 transition-colors hover:border-sunflower/60 hover:text-ink"
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          }
        />

        {/* Phones: one block per owner, with room between owners. */}
        <ul className="mt-4 md:hidden">
          {all === undefined ? (
            [0, 1, 2].map((i) => (
              <li key={i} className="py-4">
                <Shimmer className="h-20 rounded-xl" />
              </li>
            ))
          ) : rows.length === 0 ? (
            <li className="py-14 text-center text-[14px] text-ink-soft">
              {all.length === 0 ? "No customers yet." : "Nothing matches that."}
            </li>
          ) : (
            [...groups.values()].map((pets) => (
              <li
                key={pets[0]._id}
                className="border-b border-line py-5 first:pt-1 last:border-0"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[16px] font-semibold text-ink">
                      {pets[0].owner}
                    </span>
                    <TagChips tags={pets[0].tags} />
                  </span>
                  <span className="shrink-0 text-[13px] text-ink-soft tabular-nums">
                    {formatPhone(pets[0].phone)}
                  </span>
                </div>
                <div className="mt-3 grid gap-3">
                  {pets.map((r) => (
                    <button
                      key={r._id}
                      type="button"
                      onClick={() => onOpen(r._id)}
                      className="flex w-full cursor-pointer items-center gap-3 text-left"
                    >
                      <PetMark
                        name={r.name}
                        species={r.species}
                        breed={r.breed}
                        size={40}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[14.5px]">
                          <span className="mr-1 shrink-0 font-semibold text-sunflower tabular-nums">
                            {r.code || "No ID"}
                          </span>
                          {r.status !== "new" && (
                            <span
                              role="img"
                              aria-label={STATUS_DOT[r.status].text}
                              className={cn(
                                "inline-block size-2 shrink-0 rounded-full",
                                STATUS_DOT[r.status].tone,
                              )}
                            />
                          )}
                          <span className="truncate">
                            <span className="font-semibold text-ink">
                              {r.name}
                            </span>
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
                        <span className="mt-0.5 block truncate text-[12.5px] text-ink-soft tabular-nums">
                          {[
                            r.lastStay
                              ? `${dateText(r.lastStay, base)}${
                                  r.lastOut && r.lastOut !== r.lastStay
                                    ? ` to ${dateText(r.lastOut, base)}`
                                    : ""
                                }`
                              : r.nextStay
                                ? `Coming ${dateText(r.nextStay, base)}`
                                : null,
                            r.lastKennel,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 text-[12.5px]",
                          TONE_TEXT[r.summary.tone],
                        )}
                      >
                        {r.summary.text}
                      </span>
                    </button>
                  ))}
                </div>
              </li>
            ))
          )}
        </ul>

        <div className="mt-5 overflow-x-auto rounded-2xl border border-[#303036] bg-surface/30 max-md:hidden">
          <table className="stack-table w-full min-w-[980px] table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-[#303036] bg-surface/60">
                {COLUMNS.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    className={cn(
                      "h-11 px-4 text-[12.5px] font-medium whitespace-nowrap text-ink-soft",
                      c.className,
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {c.label}
                      {sort?.key === c.key &&
                        (sort.desc ? (
                          <ArrowDown className="size-3.5" />
                        ) : (
                          <ArrowUp className="size-3.5" />
                        ))}
                      <ColumnFilter
                        label={c.label}
                        choices={all ? choicesFor(c.key) : []}
                        kept={kept[c.key]}
                        sorted={
                          sort?.key === c.key
                            ? sort.desc
                              ? "desc"
                              : "asc"
                            : null
                        }
                        onSort={(dir) =>
                          setSort({ key: c.key, desc: dir === "desc" })
                        }
                        onApply={(next) =>
                          setKept((k) => {
                            const n = { ...k };
                            if (next) n[c.key] = next;
                            else delete n[c.key];
                            return n;
                          })
                        }
                      />
                    </span>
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
                    // Text wraps rather than getting cut off.
                    const cell = "h-16 px-4 py-3 text-[13.5px] break-words";
                    const first = i === 0;
                    const last = i === pets.length - 1;
                    return (
                      <tr
                        key={r._id}
                        onClick={() => onOpen(r._id)}
                        className={cn(
                          "cursor-pointer transition-colors hover:bg-surface/80",
                          last && "border-b border-[#303036] last:border-0",
                          // On phones a second pet sits tucked under the owner's card.
                          !first && "max-md:-mt-2 max-md:pl-4",
                        )}
                      >
                        {first && (
                          <td
                            rowSpan={pets.length}
                            className={cn(
                              cell,
                              "align-middle text-ink md:border-r md:border-[#303036]",
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-3">
                              <span
                                aria-hidden
                                className={cn(
                                  "grid size-9 shrink-0 place-items-center rounded-full text-[14px] font-semibold ring-1 ring-white/10",
                                  toneOf(r.owner),
                                )}
                              >
                                {r.owner.trim()[0]?.toUpperCase()}
                              </span>
                              <span className="flex min-w-0 flex-col gap-1">
                                <span className="font-semibold">{r.owner}</span>
                                {(pets.length > 1 || r.tags.length > 0) && (
                                  <span className="flex flex-wrap items-center gap-1.5">
                                    {pets.length > 1 && (
                                      <span className="rounded-full bg-surface-2 px-2 py-px text-[11.5px] text-ink-soft tabular-nums">
                                        {pets.length} pets
                                      </span>
                                    )}
                                    <TagChips tags={r.tags} />
                                  </span>
                                )}
                              </span>
                            </span>
                          </td>
                        )}
                        {first && (
                          <td
                            rowSpan={pets.length}
                            className={cn(
                              cell,
                              "align-middle text-ink-soft tabular-nums md:border-r md:border-[#303036]",
                            )}
                          >
                            {formatPhone(r.phone)}
                          </td>
                        )}
                        <td className={cell}>
                          {r.code ? (
                            <span className="inline-flex h-6 items-center rounded-md bg-sunflower/10 px-2 text-[12px] font-semibold tracking-wide text-sunflower tabular-nums">
                              {r.code}
                            </span>
                          ) : (
                            <span className="text-[12.5px] text-ink-soft/45">
                              No ID
                            </span>
                          )}
                        </td>
                        <td className={cn(cell, "relative")}>
                          {/* Dog or cat at a glance: yellow or blue on the left. */}
                          <span
                            aria-hidden
                            className={cn(
                              "absolute inset-y-3 left-0 w-[3px] rounded-r-full",
                              r.species === "cat"
                                ? "bg-[#6cc4d8]"
                                : r.species === "dog"
                                  ? "bg-sunflower"
                                  : "bg-line",
                            )}
                          />
                          <span className="flex min-w-0 items-center gap-3">
                            <PetMark
                              name={r.name}
                              species={r.species}
                              breed={r.breed}
                              size={36}
                            />
                            <span className="min-w-0">
                              {r.status !== "new" && (
                                <span
                                  role="img"
                                  aria-label={STATUS_DOT[r.status].text}
                                  title={STATUS_DOT[r.status].text}
                                  className={cn(
                                    "mr-1.5 inline-block size-2 rounded-full align-middle",
                                    STATUS_DOT[r.status].tone,
                                  )}
                                />
                              )}
                              <span className="font-semibold text-ink">
                                {r.name}
                              </span>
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
                            "overflow-visible tabular-nums",
                            r.stays ? "text-ink" : "text-ink-soft/45",
                          )}
                        >
                          <span className="group/days relative inline-flex items-center gap-2">
                            <span className="font-semibold">{r.stays}</span>
                            {r.stays >= 3 && (
                              <span className="rounded-full bg-sunflower/12 px-2 py-px text-[11px] font-semibold text-sunflower">
                                Regular
                              </span>
                            )}
                            <span
                              role="tooltip"
                              className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden -translate-x-1/2 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-[12.5px] whitespace-nowrap text-ink shadow-xl group-hover/days:block"
                            >
                              {r.days === 0
                                ? "No days with us yet"
                                : `${r.days} ${r.days === 1 ? "day" : "days"} with Risho's`}
                            </span>
                          </span>
                        </td>
                        <td className={cn(cell, "tabular-nums")}>
                          {r.lastStay ? (
                            <>
                              <span className="block text-ink">
                                {dateText(r.lastStay, base)}
                                {r.lastOut && r.lastOut !== r.lastStay
                                  ? ` to ${dateText(r.lastOut, base)}`
                                  : ""}
                              </span>
                              {(r.lastService || r.lastKennel) && (
                                <span className="block text-[12.5px] text-ink-soft">
                                  {[r.lastService, r.lastKennel]
                                    .filter(Boolean)
                                    .join(", ")}
                                </span>
                              )}
                            </>
                          ) : r.nextStay ? (
                            <span className="text-pillar-ink">
                              Coming {dateText(r.nextStay, base)}
                            </span>
                          ) : (
                            <span className="text-ink-soft/45">None</span>
                          )}
                        </td>
                        <td className={cell}>
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2.5 py-1 text-[12px] font-medium",
                              VACCINE_PILL[r.summary.tone],
                            )}
                          >
                            {r.summary.text}
                          </span>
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
    </>
  );
}

/** One thing the search picked out of the sentence. */
function Understood({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-gradient-to-r from-sunflower/20 to-terracotta/20 px-2.5 py-0.5 font-medium text-ink">
      {children}
    </span>
  );
}

/** How many families and pets, who is here, and whose shots are due. */
function CustomerStats({
  rows,
  loading,
}: {
  rows: (PetRow & { summary: ReturnType<typeof vaccineSummary> })[];
  loading: boolean;
}) {
  const parents = new Set(rows.map((r) => r.phone)).size;
  const now = today();
  // New pets per month, the last six months.
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(`${now.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - (5 - i));
    return d.toISOString().slice(0, 7);
  });
  const monthOf = (ms: number) =>
    new Date(ms + 5.5 * 3_600_000).toISOString().slice(0, 7);
  const added = (m: string) =>
    rows.filter((r) => monthOf(r.addedAt) === m).length;
  const due = rows.filter(
    (r) => r.summary.tone === "soon" || r.summary.tone === "overdue",
  );
  return (
    <Stats
      loading={loading}
      stats={[
        {
          label: "Pets",
          value: rows.length,
          icon: PawPrint,
          split: [
            {
              label: "Dogs",
              n: rows.filter((r) => r.species === "dog").length,
              color: "#f2c230",
            },
            {
              label: "Cats",
              n: rows.filter((r) => r.species === "cat").length,
              color: "#6cc4d8",
            },
          ],
        },
        {
          label: "Families",
          value: parents,
          hint: `${added(months[5])} new pets this month`,
          icon: UsersRound,
          tone: "#4fae4a",
          bars: months.map((m) => ({
            label: new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", {
              month: "short",
              timeZone: "UTC",
            }),
            n: added(m),
          })),
        },
        {
          label: "With us now",
          value: rows.filter((r) => r.status === "here").length,
          hint: `${rows.filter((r) => r.status === "coming").length} coming soon`,
          icon: House,
          tone: "#6cc4d8",
        },
        {
          label: "Vaccines due",
          value: due.length,
          hint: `${due.filter((r) => r.summary.tone === "overdue").length} overdue`,
          icon: Syringe,
          tone: "#e07a5f",
        },
      ]}
    />
  );
}
