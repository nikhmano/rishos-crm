"use client";

import Link from "next/link";

import { useState } from "react";
import { useQuery } from "convex/react";
import {
  Bone,
  CalendarCheck,
  ClipboardCheck,
  Clock3,
  Footprints,
  Image as ImageIcon,
  IndianRupee,
  ListChecks,
  NotebookPen,
  Pill,
  Syringe,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { HistoryItem, HistoryKind } from "@/convex/petHistory";
import { clockTime, relativeDay, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { Section } from "./shared";

const ICON: Record<HistoryKind, LucideIcon> = {
  stay: CalendarCheck,
  food: Bone,
  walk: Footprints,
  routine: ListChecks,
  meds: Pill,
  note: NotebookPen,
  incident: TriangleAlert,
  update: ImageIcon,
  form: ClipboardCheck,
  vaccine: Syringe,
  money: IndianRupee,
};

const FILTERS: { key: string; label: string; kinds: HistoryKind[] | null }[] = [
  { key: "all", label: "All", kinds: null },
  { key: "stays", label: "Stays", kinds: ["stay", "form"] },
  { key: "food", label: "Food", kinds: ["food"] },
  { key: "walks", label: "Walks", kinds: ["walk"] },
  { key: "meds", label: "Meds", kinds: ["meds", "vaccine"] },
  { key: "notes", label: "Notes", kinds: ["note", "incident", "routine"] },
  { key: "updates", label: "Updates", kinds: ["update"] },
  { key: "money", label: "Money", kinds: ["money"] },
];

const PAGE = 40;

// The IST calendar day something happened on.
const istDay = (ms: number) =>
  new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);

/**
 * Everything that happened with this pet across the app, newest first:
 * stays, meals, walks, meds, notes, photos sent home, forms and money.
 */
export function History({ petId }: { petId: Id<"pets"> }) {
  const items = useQuery(api.petHistory.list, { petId });
  const [filter, setFilter] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const base = today();

  const kinds = FILTERS.find((f) => f.key === filter)?.kinds ?? null;
  const counts = new Map<string, number>();
  for (const f of FILTERS)
    counts.set(
      f.key,
      (items ?? []).filter((i) => !f.kinds || f.kinds.includes(i.kind)).length,
    );
  const list = (items ?? []).filter((i) => !kinds || kinds.includes(i.kind));

  const days: { day: string; rows: HistoryItem[] }[] = [];
  for (const i of list.slice(0, shown)) {
    const day = istDay(i.at);
    const last = days.at(-1);
    if (last?.day === day) last.rows.push(i);
    else days.push({ day, rows: [i] });
  }

  return (
    <Section title="History" icon={Clock3} tone="bg-surface-2 text-ink-soft">
      {items === undefined ? (
        <div className="grid gap-3">
          <Shimmer className="h-9 rounded-lg" />
          <Shimmer className="h-14 rounded-lg" />
          <Shimmer className="h-14 rounded-lg" />
        </div>
      ) : (
        <>
          <div className="-mx-6 mb-5 flex gap-1.5 overflow-x-auto px-6 [scrollbar-width:none]">
            {FILTERS.filter((f) => f.key === "all" || counts.get(f.key)).map(
              (f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => {
                    setFilter(f.key);
                    setShown(PAGE);
                  }}
                  className={cn(
                    "h-8 shrink-0 cursor-pointer rounded-lg px-3 text-[13px] font-medium whitespace-nowrap",
                    filter === f.key
                      ? "bg-surface-2 text-ink"
                      : "text-ink-soft hover:text-ink",
                  )}
                >
                  {f.label}
                  <span className="ml-1.5 text-ink-soft tabular-nums">
                    {counts.get(f.key)}
                  </span>
                </button>
              ),
            )}
          </div>

          {list.length === 0 ? (
            <p className="text-[14px] text-ink-soft/60">Nothing here yet.</p>
          ) : (
            <div className="grid gap-6">
              {days.map(({ day, rows }) => (
                <div key={day}>
                  <p className="mb-2 text-[12.5px] font-medium text-ink-soft">
                    {relativeDay(day, base)}
                  </p>
                  <ol className="grid gap-3.5">
                    {rows.map((r) => (
                      <Row key={r.id} r={r} />
                    ))}
                  </ol>
                </div>
              ))}
              {list.length > shown && (
                <button
                  type="button"
                  onClick={() => setShown((n) => n + PAGE)}
                  className="h-9 cursor-pointer justify-self-start rounded-lg px-3 text-[13px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
                >
                  Show older
                </button>
              )}
            </div>
          )}
        </>
      )}
    </Section>
  );
}

function Row({ r }: { r: HistoryItem }) {
  const Icon = ICON[r.kind];
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-surface-2",
          r.kind === "incident" ? "text-terracotta" : "text-ink-soft",
        )}
      >
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          {r.href ? (
            <Link
              href={r.href}
              className="text-[14px] font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-ink"
            >
              {r.title}
            </Link>
          ) : (
            <p className="text-[14px] font-medium text-ink">{r.title}</p>
          )}
          {r.amountPaise !== undefined && (
            <span
              className={cn(
                "shrink-0 text-[13.5px] font-medium tabular-nums",
                r.amountPaise < 0 ? "text-terracotta" : "text-lawn",
              )}
            >
              {r.amountPaise < 0 ? "-" : "+"}
              {formatInr(Math.abs(r.amountPaise))}
            </span>
          )}
        </div>
        {r.detail && (
          <p className="mt-0.5 text-[13px] leading-snug text-ink-soft">
            {r.detail}
          </p>
        )}
        {r.photos && r.photos.length > 0 && (
          <div className="mt-2 flex gap-1.5">
            {r.photos.map((p, i) => {
              const src = p.kind === "video" ? p.posterUrl : p.url;
              return src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={src}
                  alt=""
                  draggable={false}
                  className="size-14 rounded-lg bg-surface-2 object-cover"
                />
              ) : null;
            })}
          </div>
        )}
        <p className="mt-0.5 text-[12px] text-ink-soft/70 tabular-nums">
          {[r.dayOnly ? null : clockTime(r.at), r.by]
            .filter(Boolean)
            .join(", ")}
        </p>
      </div>
    </li>
  );
}
