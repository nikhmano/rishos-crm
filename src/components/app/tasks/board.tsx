"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import {
  addDays,
  dayMonth,
  longDay,
  relativeDay,
  today as todayIso,
} from "@/lib/day";
import { staff } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { outline, primary, unroll } from "../enquiries/shared";
import { Shimmer } from "../kit";
import { useMe } from "../me";
import { AddTask } from "./add-task";
import { PetCareCard, TaskCard } from "./cards";
import {
  type Board,
  COLUMNS,
  type Status,
  type Stay,
  type Task,
  moveInstantly,
  progress,
} from "./shared";

type Filter = "pet" | "facility";

function dayLabel(date: string, today: string) {
  const rel = relativeDay(date, today);
  return ["Today", "Tomorrow", "Yesterday"].includes(rel)
    ? `${rel}, ${dayMonth(date)}`
    : longDay(date);
}

type Item =
  | { kind: "stay"; stay: Stay; status: Status }
  | { kind: "task"; task: Task; status: Status };

/** One board, two pages: Pet care (rounds and pet jobs) and Facility tasks. */
export function Tasks({ kind: filter }: { kind: Filter }) {
  const me = useMe();
  const [today] = useState(todayIso);
  const [date, setDate] = useState(today);
  const [who, setWho] = useState("anyone");
  const [adding, setAdding] = useState(false);
  const [opened, setOpened] = useState(0);
  const [over, setOver] = useState<Status | null>(null);

  // Keep showing the last day while the next one loads, so nothing jumps.
  const fresh = useQuery(api.tasks.board, { date, today });
  const [last, setLast] = useState<Board | undefined>(undefined);
  if (fresh !== undefined && fresh !== last) setLast(fresh);
  const data = fresh ?? last;

  const setStatus = useMutation(api.tasks.setStatus).withOptimisticUpdate(
    moveInstantly(me, date, today),
  );
  const remove = useMutation(api.tasks.remove);
  const create = useMutation(api.tasks.create);

  const petName = new Map<string, string>();
  for (const s of data?.stays ?? [])
    for (const p of s.pets) petName.set(p._id, p.name);

  const items: Item[] = [];
  if (data) {
    for (const t of [...data.tasks].sort(
      (a, b) =>
        (a.time ?? "99").localeCompare(b.time ?? "99") ||
        a._creationTime - b._creationTime,
    )) {
      if (t.kind !== filter) continue;
      if (who !== "anyone" && t.assignee && t.assignee !== who) continue;
      items.push({ kind: "task", task: t, status: t.status });
    }
    if (filter !== "facility") {
      for (const s of data.stays)
        items.push({
          kind: "stay",
          stay: s,
          status: progress(s, data.logs).status,
        });
    }
  }

  function onDelete(task: Task) {
    remove({ taskId: task._id })
      .then(() =>
        toast("Task deleted", {
          action: {
            label: "Undo",
            onClick: () =>
              void create({
                date: task.date,
                title: task.title,
                kind: task.kind,
                petId: task.petId,
                bookingId: task.bookingId,
                time: task.time,
                assignee: task.assignee,
                note: task.note,
                status: task.status,
              }).catch((err) => toast.error(errorText(err))),
          },
        }),
      )
      .catch((err) => toast.error(errorText(err)));
  }

  function drop(status: Status, id: string) {
    setOver(null);
    const task = data?.tasks.find((t) => t._id === id);
    if (!task || task.status === status) return;
    void setStatus({ taskId: task._id, status }).catch((err) =>
      toast.error(errorText(err)),
    );
  }

  const whoOptions = [
    { value: "anyone", label: "Anyone" },
    ...staff.map((s) => ({ value: s.id, label: s.name })),
  ];

  return (
    <main className="animate-in fade-in mx-auto flex md:h-[calc(100dvh-var(--top-bar))] w-full max-w-[1120px] flex-col px-5 pt-8 pb-6 duration-500 sm:px-8 lg:pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <h1 className="font-heading text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[34px]">
              {filter === "pet" ? "Pet care" : "Facility tasks"}
            </h1>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setDate(today)}
              disabled={date === today}
              className={cn(outline, "mr-1")}
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Previous day"
              onClick={() => setDate((d) => addDays(d, -1))}
              className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <ChevronLeft className="size-[18px]" />
            </button>
            <button
              type="button"
              aria-label="Next day"
              onClick={() => setDate((d) => addDays(d, 1))}
              className="grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <ChevronRight className="size-[18px]" />
            </button>
            <p
              className="ml-2 w-[210px] min-w-0 max-sm:w-auto max-sm:flex-1 truncate text-[14.5px] text-ink"
              aria-live="polite"
            >
              {dayLabel(date, today)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpened((n) => n + 1);
            setAdding(true);
          }}
          className={primary}
        >
          <Plus className="size-4" strokeWidth={2.4} />
          Add task
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[13.5px] text-ink-soft">Assigned to</span>
          <Select
            items={whoOptions}
            value={who}
            onValueChange={(v) => v && setWho(v)}
          >
            <SelectTrigger
              aria-label="Assigned to"
              className="h-9 w-36 justify-between rounded-lg border-line bg-transparent px-3 text-[13.5px] text-ink dark:bg-transparent"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              alignItemWithTrigger={false}
              className={cn("max-h-72 border border-line bg-surface", unroll)}
            >
              {whoOptions.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:min-h-0 md:flex-1 md:grid-cols-[repeat(3,minmax(280px,1fr))] md:overflow-x-auto">
        {COLUMNS.map((col) => {
          const mine = items.filter((i) => i.status === col.value);
          return (
            <section
              key={col.value}
              aria-label={col.label}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes("application/x-task"))
                  return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== col.value) setOver(col.value);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(col.value, e.dataTransfer.getData("application/x-task"));
              }}
              className={cn(
                "flex flex-col rounded-2xl md:min-h-0 bg-surface/40 outline-2 -outline-offset-2 outline-transparent transition-[outline-color]",
                over === col.value && "outline-sunflower/40",
              )}
            >
              <h2 className="flex items-center gap-2 px-4 pt-4 pb-3 text-[14px] font-semibold text-ink">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    col.value === "todo"
                      ? "bg-ink-soft"
                      : col.value === "doing"
                        ? "bg-sunflower"
                        : "bg-lawn",
                  )}
                />
                {col.label}
                <span className="text-[13px] font-medium text-ink-soft tabular-nums">
                  {data ? mine.length : ""}
                </span>
              </h2>
              <div className="grid content-start gap-3 px-3 pb-3 md:min-h-0 md:flex-1 md:overflow-y-auto md:[scrollbar-gutter:stable]">
                {!data ? (
                  <>
                    <Shimmer className="h-28" />
                    <Shimmer className="h-20" />
                  </>
                ) : mine.length === 0 ? (
                  <p className="px-1 pt-1 text-[13px] text-ink-soft">
                    {col.value === "done"
                      ? "Nothing done yet."
                      : "Nothing here."}
                  </p>
                ) : (
                  mine.map((i) =>
                    i.kind === "stay" ? (
                      <PetCareCard
                        key={i.stay._id}
                        stay={i.stay}
                        logs={data.logs}
                        date={date}
                        today={today}
                      />
                    ) : (
                      <TaskCard
                        key={i.task._id}
                        task={i.task}
                        petName={
                          i.task.petId ? petName.get(i.task.petId) : undefined
                        }
                        date={date}
                        today={today}
                        onDelete={onDelete}
                      />
                    ),
                  )
                )}
              </div>
            </section>
          );
        })}
      </div>

      <Sheet open={adding} onOpenChange={setAdding}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[440px]"
        >
          <AddTask
            key={opened}
            kind={filter}
            date={date}
            stays={data?.stays ?? []}
            onDone={() => setAdding(false)}
          />
        </SheetContent>
      </Sheet>
    </main>
  );
}
