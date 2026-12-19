"use client";

import { useState } from "react";
import {
  ArrowDownAZ,
  ArrowUpZA,
  Check,
  ListFilter,
  Search,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { unroll } from "../enquiries/shared";

export type Choice = { value: string; count: number };

/**
 * The little filter button on a column, the way Google Sheets does it: sort
 * either way, then tick the values to keep. Nothing changes until OK.
 */
export function ColumnFilter({
  label,
  choices,
  kept,
  sorted,
  onSort,
  onApply,
}: {
  label: string;
  /** Every value in this column, with how many rows have it. */
  choices: Choice[];
  /** Values kept now; undefined when the column isn't filtered. */
  kept: Set<string> | undefined;
  sorted: "asc" | "desc" | null;
  onSort: (dir: "asc" | "desc") => void;
  onApply: (kept: Set<string> | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const active = kept !== undefined;

  const start = (next: boolean) => {
    if (next) {
      setDraft(new Set(kept ?? choices.map((c) => c.value)));
      setQ("");
    }
    setOpen(next);
  };

  const shown = q.trim()
    ? choices.filter((c) =>
        c.value.toLowerCase().includes(q.trim().toLowerCase()),
      )
    : choices;
  const flip = (v: string) =>
    setDraft((d) => {
      const n = new Set(d);
      if (n.has(v)) n.delete(v);
      else n.add(v);
      return n;
    });

  const apply = () => {
    const all = choices.every((c) => draft.has(c.value));
    onApply(all ? undefined : new Set(draft));
    setOpen(false);
  };

  const sortRow =
    "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] hover:bg-surface-2";

  return (
    <Popover open={open} onOpenChange={start}>
      <PopoverTrigger
        aria-label={`Filter ${label}`}
        className={cn(
          "grid size-6 cursor-pointer place-items-center rounded-md transition-colors",
          active
            ? "bg-sunflower/15 text-sunflower"
            : "text-ink-soft/60 hover:bg-surface-2 hover:text-ink",
        )}
      >
        <ListFilter className="size-3.5" strokeWidth={2} />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn(
          "w-64 gap-0 border border-line bg-surface p-1.5 font-normal",
          unroll,
        )}
      >
        <button
          type="button"
          onClick={() => {
            onSort("asc");
            setOpen(false);
          }}
          className={cn(
            sortRow,
            sorted === "asc" ? "text-sunflower" : "text-ink",
          )}
        >
          <ArrowDownAZ className="size-4" />
          Sort A to Z
        </button>
        <button
          type="button"
          onClick={() => {
            onSort("desc");
            setOpen(false);
          }}
          className={cn(
            sortRow,
            sorted === "desc" ? "text-sunflower" : "text-ink",
          )}
        >
          <ArrowUpZA className="size-4" />
          Sort Z to A
        </button>

        <div className="mt-1.5 border-t border-line px-1 pt-3">
          <p className="px-1.5 text-[12px] font-medium text-ink-soft">
            Filter by values
          </p>
          <div className="mt-2 flex items-center gap-3 px-1.5 text-[12.5px]">
            <button
              type="button"
              onClick={() => setDraft(new Set(choices.map((c) => c.value)))}
              className="cursor-pointer text-sunflower hover:underline"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={() => setDraft(new Set())}
              className="cursor-pointer text-sunflower hover:underline"
            >
              Clear
            </button>
            <span className="ml-auto text-ink-soft tabular-nums">
              {draft.size} of {choices.length}
            </span>
          </div>
          <label className="relative mt-2 block">
            <span className="sr-only">Find a value</span>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-soft" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search"
              className="h-8 w-full rounded-lg border border-line bg-app pr-2 pl-8 text-[13px] text-ink outline-none placeholder:text-[#6b7590] focus:border-sunflower/70"
            />
          </label>
          <ul className="mt-1.5 max-h-56 overflow-y-auto py-1">
            {shown.length === 0 ? (
              <li className="px-2 py-3 text-center text-[13px] text-ink-soft">
                Nothing matches.
              </li>
            ) : (
              shown.map((c) => {
                const on = draft.has(c.value);
                return (
                  <li key={c.value}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => flip(c.value)}
                      className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-1.5 text-left text-[13px] text-ink hover:bg-surface-2"
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded-[5px] border",
                          on
                            ? "border-sunflower bg-sunflower text-black"
                            : "border-ink-soft/40",
                        )}
                      >
                        {on && <Check className="size-3" strokeWidth={3} />}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{c.value}</span>
                      <span className="text-[12px] text-ink-soft tabular-nums">
                        {c.count}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>

        <div className="mt-1 flex justify-end gap-2 border-t border-line px-1 pt-2 pb-0.5">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-8 cursor-pointer rounded-lg px-3 text-[13px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={apply}
            disabled={draft.size === 0}
            className="h-8 cursor-pointer rounded-lg bg-sunflower px-3.5 text-[13px] font-semibold text-black hover:bg-[#f5cd4f] disabled:cursor-default disabled:opacity-40"
          >
            OK
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
