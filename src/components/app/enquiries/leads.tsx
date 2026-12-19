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
import { Shimmer, formatPhone } from "../kit";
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

type SortKey = "name" | "visit" | "added";
type Filter = "all" | Stage;

const COLUMNS: {
  key: string;
  label: string;
  sort?: SortKey;
  className?: string;
}[] = [
  { key: "name", label: "Name", sort: "name", className: "w-[16%]" },
  { key: "pet", label: "Pet", className: "w-[12%]" },
  { key: "phone", label: "Phone", className: "w-[13%]" },
  { key: "stay", label: "Interested in", className: "w-[17%]" },
  { key: "visit", label: "Visit", sort: "visit", className: "w-[14%]" },
  { key: "source", label: "Source", className: "w-[9%]" },
  { key: "stage", label: "Stage", className: "w-[10%]" },
  { key: "added", label: "Added", sort: "added", className: "w-[9%]" },
];

export function Leads() {
  const board = useQuery(api.enquiries.board);
  const { openLead } = useLeadPanel();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "added",
    desc: true,
  });

  const all = board
    ? [...board.new, ...board.visited, ...board.booked, ...board.lost]
    : [];
  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const rows = all
    .filter((e) => filter === "all" || e.stage === filter)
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
      if (sort.key === "name") return a.name.localeCompare(b.name) * dir;
      if (sort.key === "visit") {
        // Leads without a visit always sink to the bottom.
        const av = a.visitDate ? `${a.visitDate} ${a.visitTime}` : null;
        const bv = b.visitDate ? `${b.visitDate} ${b.visitTime}` : null;
        if (!av || !bv) return av ? -1 : bv ? 1 : 0;
        return av.localeCompare(bv) * dir;
      }
      return ((a.askedAt ?? a._creationTime) - (b.askedAt ?? b._creationTime)) * dir;
    });

  const count = (f: Filter) =>
    f === "all" ? all.length : (board?.[f].length ?? 0);
  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "name" },
    );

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
                  "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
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
        <label className="relative">
          <span className="sr-only">Search leads</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, pet or phone"
            className="h-9 w-64 rounded-lg border border-line bg-surface pr-3 pl-9 text-[13.5px] text-ink outline-none placeholder:text-[#6b7590] focus:border-sunflower/70"
          />
        </label>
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
            {board === undefined ? (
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
                    ? "No leads yet. Add one with New enquiry."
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
  const cell = "h-12 truncate px-4 text-[13.5px]";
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
          <>
            {e.petName ?? ""}
            <span className="text-ink-soft">
              {e.petName ? " " : ""}
              {e.breed ||
                (e.species === "dog"
                  ? "Dog"
                  : e.species === "cat"
                    ? "Cat"
                    : "")}
            </span>
          </>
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
        {e.visitDate && e.visitTime ? (
          <>
            {e.visitStatus === "pending" && (
              <span className="mr-1.5 inline-block size-1.5 rounded-full bg-sunflower align-middle" />
            )}
            {`${dayMonth(e.visitDate)}, ${timeLabel(e.visitTime)}`}
          </>
        ) : (
          none
        )}
      </td>
      <td className={cn(cell, "text-ink-soft")}>{sourceLabel(e.source)}</td>
      <td className="h-12 px-4" onClick={(ev) => ev.stopPropagation()}>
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
        {relativeDay(dayOf(e.askedAt ?? e._creationTime))}
      </td>
    </tr>
  );
}
