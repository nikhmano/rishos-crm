"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { errorText } from "@/lib/convex-error";
import { dayMonth, relativeDay } from "@/lib/day";
import { cn } from "@/lib/utils";
import { PetMark, Shimmer, formatPhone } from "../kit";
import { ColumnFilter, type Choice } from "../customers/column-filter";
import {
  STAGES,
  STAGE_COLOR,
  StageChip,
  datesText,
  dayOf,
  sourceLabel,
  timeLabel,
  unroll,
  useLeadPanel,
  type Lead,
  type Stage,
} from "./shared";

type ColKey =
  "name" | "pet" | "phone" | "stay" | "visit" | "source" | "stage" | "added";
type Filter = "all" | Stage;

const COLUMNS: { key: ColKey; label: string; className?: string }[] = [
  { key: "name", label: "Name", className: "w-[14%]" },
  { key: "pet", label: "Pet", className: "w-[16%]" },
  { key: "phone", label: "Phone", className: "w-[12%]" },
  { key: "stay", label: "Interested in", className: "w-[15%]" },
  { key: "visit", label: "Visit", className: "w-[13%]" },
  { key: "source", label: "Source", className: "w-[10%]" },
  { key: "stage", label: "Stage", className: "w-[10%]" },
  { key: "added", label: "Added", className: "w-[10%]" },
];

const askedAt = (e: Lead) => e.askedAt ?? e._creationTime;
const petWord = (e: Lead) =>
  e.breed ||
  (e.species === "dog" ? "Dog" : e.species === "cat" ? "Cat" : "No pet given");

export function Leads() {
  const board = useQuery(api.enquiries.board);
  const { openLead } = useLeadPanel();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  // Newest first until a column is sorted.
  const [sort, setSort] = useState<{ key: ColKey; desc: boolean }>({
    key: "added",
    desc: true,
  });
  // Per column, the values kept by its filter. Missing means "everything".
  const [kept, setKept] = useState<Partial<Record<ColKey, Set<string>>>>({});

  const all = board
    ? [...board.new, ...board.visited, ...board.booked, ...board.lost]
    : [];

  // What a row shows in a column, for the column's filter list.
  const valueOf = (e: Lead, k: ColKey): string => {
    switch (k) {
      case "name":
        return e.name;
      case "pet":
        return petWord(e);
      case "phone":
        return formatPhone(e.phone);
      case "stay":
        return e.serviceName ?? "None";
      case "visit":
        return e.visitDate ? dayMonth(e.visitDate) : "None";
      case "source":
        return sourceLabel(e.source);
      case "stage":
        return STAGES.find((s) => s.value === e.stage)?.label ?? e.stage;
      case "added":
        return relativeDay(dayOf(askedAt(e)));
    }
  };
  // How a column sorts: dates and times by when, words A to Z.
  const sortValue = (e: Lead, k: ColKey): string | number => {
    switch (k) {
      case "pet":
        return (e.petName || petWord(e)).toLowerCase();
      case "stay":
        return e.from ?? (e.serviceName ? `~${e.serviceName}` : "~~");
      case "visit":
        // Leads without a visit sink to the bottom when sorted A to Z.
        return e.visitDate ? `${e.visitDate} ${e.visitTime ?? ""}` : "~";
      case "stage":
        return STAGES.findIndex((s) => s.value === e.stage);
      case "added":
        return askedAt(e);
      default:
        return valueOf(e, k).toLowerCase();
    }
  };
  const passes = (e: Lead, skip?: ColKey) =>
    COLUMNS.every(
      (c) =>
        c.key === skip || !kept[c.key] || kept[c.key]!.has(valueOf(e, c.key)),
    );
  const inChip = (e: Lead) => filter === "all" || e.stage === filter;

  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const rows = all
    .filter(inChip)
    .filter((e) => passes(e))
    .filter(
      (e) =>
        !q ||
        e.name.toLowerCase().includes(q) ||
        (e.petName ?? "").toLowerCase().includes(q) ||
        (e.breed ?? "").toLowerCase().includes(q) ||
        (digits.length >= 3 && e.phone.includes(digits)),
    )
    .sort((a, b) => {
      const dir = sort.desc ? -1 : 1;
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });

  // A column's choices come from rows the other filters leave, like Sheets.
  const choicesFor = (k: ColKey): Choice[] => {
    const counts = new Map<string, number>();
    const order = new Map<string, string | number>();
    for (const e of all) {
      if (!inChip(e) || !passes(e, k)) continue;
      const v = valueOf(e, k);
      counts.set(v, (counts.get(v) ?? 0) + 1);
      const o = k === "pet" ? v.toLowerCase() : sortValue(e, k);
      // Dates list soonest first, whichever row of that day is seen first.
      if (!order.has(v) || o < order.get(v)!) order.set(v, o);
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

  const count = (f: Filter) =>
    f === "all" ? all.length : (board?.[f].length ?? 0);

  return (
    <section aria-label="Leads" className="mt-10">
      {/* Toolbar: same height as the Visits one, so switching doesn't jump. */}
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(["all", ...STAGES.map((s) => s.value)] as Filter[]).map((f) => {
            const on = filter === f;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(f)}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium whitespace-nowrap transition-colors",
                  on
                    ? "border-line bg-surface-2 text-ink"
                    : "border-transparent text-ink-soft hover:text-ink",
                )}
              >
                {f !== "all" && (
                  <span
                    className="size-1.5 rounded-full"
                    style={{ backgroundColor: STAGE_COLOR[f] }}
                  />
                )}
                {f === "all" ? "All" : STAGES.find((s) => s.value === f)?.label}
                <span className="text-ink-soft tabular-nums">
                  {board ? count(f) : ""}
                </span>
              </button>
            );
          })}
        </div>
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
          <label className="relative">
            <span className="sr-only">Search leads</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, pet, phone, breed"
              className="h-9 w-56 rounded-lg border border-line bg-surface pr-3 pl-9 text-[13.5px] text-ink outline-none placeholder:text-[#6b6b73] focus:border-sunflower/70"
            />
          </label>
        </div>
      </div>

      {/* Table */}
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
                  <span className="inline-flex items-center gap-1.5">
                    {c.label}
                    {sort.key === c.key &&
                      (sort.desc ? (
                        <ArrowDown className="size-3.5" />
                      ) : (
                        <ArrowUp className="size-3.5" />
                      ))}
                    <ColumnFilter
                      label={c.label}
                      choices={board ? choicesFor(c.key) : []}
                      kept={kept[c.key]}
                      sorted={
                        sort.key === c.key ? (sort.desc ? "desc" : "asc") : null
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
            {board === undefined ? (
              [0, 1, 2].map((i) => (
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
                    ? "No leads yet. Add one with New lead."
                    : "Nobody matches that."}
                </td>
              </tr>
            ) : (
              rows.map((e) => (
                <Row key={e._id} e={e} onOpen={() => openLead(e._id)} />
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Row({ e, onOpen }: { e: Lead; onOpen: () => void }) {
  const move = useMutation(api.enquiries.setStage);
  const stay = [e.serviceName, datesText(e.from, e.to)]
    .filter(Boolean)
    .join(", ");
  // Text wraps rather than getting cut off.
  const cell = "h-14 px-4 py-3 text-[13.5px] break-words";
  const none = <span className="text-ink-soft/40">None</span>;

  const changeStage = async (stage: Stage) => {
    if (stage === e.stage) return;
    try {
      await move({ id: e._id, stage });
      toast(
        `${e.name} moved to ${STAGES.find((s) => s.value === stage)?.label}`,
        {
          action: {
            label: "Undo",
            onClick: () =>
              void move({
                id: e._id,
                stage: e.stage,
                lostReason: e.lostReason,
              }),
          },
        },
      );
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <tr
      onClick={onOpen}
      className="cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-surface"
    >
      <td className={cn(cell, "font-semibold text-ink")}>{e.name}</td>
      <td className={cn(cell, "text-ink")}>
        {e.petName || e.breed || e.species ? (
          <span className="flex min-w-0 items-center gap-3">
            <PetMark
              name={e.petName || e.name}
              species={
                e.species === "cat"
                  ? "cat"
                  : e.species === "dog"
                    ? "dog"
                    : "other"
              }
              breed={e.breed}
              size={30}
            />
            <span className="min-w-0">
              {e.petName && (
                <span className="font-semibold text-ink">{e.petName} </span>
              )}
              {(e.breed || e.species) && (
                <span className="text-ink-soft">{petWord(e)}</span>
              )}
            </span>
          </span>
        ) : (
          none
        )}
      </td>
      <td className={cn(cell, "text-ink-soft tabular-nums")}>
        {formatPhone(e.phone)}
      </td>
      <td className={cn(cell, "text-ink")}>{stay || none}</td>
      <td
        className={cn(
          cell,
          "tabular-nums",
          e.visitStatus === "pending" ? "text-ink-soft" : "text-ink",
        )}
        title={e.visitStatus === "pending" ? "Waiting for approval" : undefined}
      >
        {e.visitDate ? (
          <>
            {e.visitStatus === "pending" && (
              <span className="mr-1.5 inline-block size-1.5 rounded-full bg-sunflower align-middle" />
            )}
            {e.visitTime
              ? `${dayMonth(e.visitDate)}, ${timeLabel(e.visitTime)}`
              : dayMonth(e.visitDate)}
          </>
        ) : (
          none
        )}
      </td>
      <td className={cn(cell, "text-ink-soft")}>{sourceLabel(e.source)}</td>
      <td className="h-14 px-4 py-3" onClick={(ev) => ev.stopPropagation()}>
        <DropdownMenu>
          <DropdownMenuTrigger className="cursor-pointer rounded-md outline-none">
            <StageChip stage={e.stage} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className={cn("min-w-36 border border-line bg-surface", unroll)}
          >
            {STAGES.map((s) => (
              <DropdownMenuItem
                key={s.value}
                onClick={() => changeStage(s.value)}
                className="gap-2"
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: STAGE_COLOR[s.value] }}
                />
                {s.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </td>
      <td className={cn(cell, "text-ink-soft")}>
        {relativeDay(dayOf(askedAt(e)))}
      </td>
    </tr>
  );
}
