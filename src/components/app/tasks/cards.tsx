"use client";

import Link from "next/link";
import { useMutation } from "convex/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  MoreHorizontal,
  PawPrint,
  Pill,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { errorText } from "@/lib/convex-error";
import { clockTime } from "@/lib/day";
import { staff } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { timeLabel } from "../enquiries/shared";
import { PetMark } from "../kit";
import { useMe } from "../me";
import {
  type Log,
  type Status,
  type Stay,
  type Task,
  moveInstantly,
  nameOf,
  progress,
  roundsFor,
  tickInstantly,
} from "./shared";
import { PetLink, PetNames } from "@/components/app/pet-link";

const card = "rounded-2xl border border-line bg-surface p-4";
const small =
  "inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[13px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-default disabled:opacity-40";

/** One stay's care rounds for the day. Ticks write care logs, like Today. */
export function PetCareCard({
  stay,
  logs,
  date,
  today,
}: {
  stay: Stay;
  logs: Log[];
  date: string;
  today: string;
}) {
  const me = useMe();
  const toggle = useMutation(api.care.toggle).withOptimisticUpdate(
    tickInstantly(me, today),
  );
  const { done, total } = progress(stay, logs);
  const live = stay.status === "checked_in";
  const many = stay.pets.length > 1;

  return (
    <article className={card}>
      <Link
        href={`/bookings/${stay._id}`}
        className="flex items-center gap-3 rounded-lg outline-none"
      >
        <div className="flex -space-x-2">
          {stay.pets.slice(0, 3).map((p) => (
            <span key={p._id} className="rounded-full ring-2 ring-surface">
              <PetMark
                name={p.name}
                species={p.species}
                breed={p.breed}
                size={32}
              />
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14.5px] font-semibold text-ink">
            <PetNames pets={stay.pets} sep=", " last=" and " />
          </p>
          <p className="truncate text-[12.5px] text-ink-soft">
            {stay.customer.name}, {stay.service.name}
          </p>
        </div>
      </Link>

      <div className="mt-3 flex items-center gap-3">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-2">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300",
              done === total ? "bg-lawn" : "bg-sunflower",
            )}
            style={{ width: `${total ? (done / total) * 100 : 0}%` }}
          />
        </div>
        <span
          className={cn(
            "text-[12.5px] font-medium tabular-nums",
            done === total ? "text-lawn" : "text-ink-soft",
          )}
        >
          {done} of {total} done
        </span>
      </div>

      {!live && (
        <p className="mt-2 text-[12.5px] text-ink-soft">
          {stay.status === "booked"
            ? "Not checked in yet. Rounds open once they arrive."
            : "Went home."}
        </p>
      )}

      <div className="mt-2 grid gap-1">
        {stay.pets.map((pet) => (
          <div key={pet._id} className="grid">
            {many && (
              <p className="mt-2 mb-0.5 text-[12px] font-semibold tracking-[0.04em] text-ink-soft uppercase">
                <PetLink petId={pet._id}>{pet.name}</PetLink>
              </p>
            )}
            {pet.medication && (
              <p className="mb-1 flex items-start gap-1.5 text-[12.5px] text-terracotta">
                <Pill
                  className="mt-0.5 size-3 shrink-0"
                  aria-label="Medication"
                />
                {pet.medication}
              </p>
            )}
            {roundsFor(pet, stay.service.unit).map((r) => {
              const log = logs.find(
                (l) =>
                  l.bookingId === stay._id &&
                  l.petId === pet._id &&
                  l.kind === r.kind &&
                  l.slot === r.slot,
              );
              return (
                <button
                  key={`${r.kind}-${r.slot}`}
                  type="button"
                  disabled={!live}
                  aria-pressed={Boolean(log)}
                  onClick={() =>
                    void toggle({
                      bookingId: stay._id,
                      petId: pet._id,
                      date,
                      kind: r.kind,
                      slot: r.slot,
                    }).catch((err) => toast.error(errorText(err)))
                  }
                  className="-mx-1.5 flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-1.5 text-left transition-colors hover:bg-surface-2 disabled:cursor-default disabled:hover:bg-transparent"
                >
                  <span
                    className={cn(
                      "grid size-[18px] shrink-0 place-items-center rounded-full border-2 transition-colors",
                      log
                        ? "border-lawn bg-lawn text-white"
                        : "border-[#3a3a40]",
                    )}
                  >
                    {log && <Check className="size-2.5" strokeWidth={4} />}
                  </span>
                  <span
                    className={cn(
                      "flex-1 truncate text-[13.5px]",
                      log
                        ? "text-ink-soft line-through decoration-ink-soft/50"
                        : "text-ink",
                    )}
                  >
                    {r.label}
                  </span>
                  {log && (
                    <span className="shrink-0 text-[11.5px] text-ink-soft tabular-nums">
                      {log.staffName}, {clockTime(log._creationTime)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </article>
  );
}

const NEXT: Record<
  Status,
  { back?: Status; fwd?: Status; fwdLabel?: string; backLabel?: string }
> = {
  todo: { fwd: "doing", fwdLabel: "Start" },
  doing: { back: "todo", backLabel: "Back", fwd: "done", fwdLabel: "Done" },
  done: { back: "doing", backLabel: "Not done" },
};

/** A job someone added: facility work or a one-off for a pet. */
export function TaskCard({
  task,
  petName,
  date,
  today,
  onDelete,
}: {
  task: Task;
  petName?: string;
  date: string;
  today: string;
  onDelete: (task: Task) => void;
}) {
  const me = useMe();
  const setStatus = useMutation(api.tasks.setStatus).withOptimisticUpdate(
    moveInstantly(me, date, today),
  );
  const assign = useMutation(api.tasks.assign);
  const step = NEXT[task.status];

  const move = (status: Status) =>
    void setStatus({ taskId: task._id, status }).catch((err) =>
      toast.error(errorText(err)),
    );
  const give = (assignee: string | null) =>
    void assign({ taskId: task._id, assignee }).catch((err) =>
      toast.error(errorText(err)),
    );

  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-task", task._id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cn(card, "cursor-grab active:cursor-grabbing")}
    >
      <div className="flex items-start gap-2">
        <p
          className={cn(
            "min-w-0 flex-1 pt-1 text-[14.5px] leading-snug font-semibold",
            task.status === "done" ? "text-ink-soft" : "text-ink",
          )}
        >
          {task.title}
        </p>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="More"
            className="-mr-1.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-soft outline-none transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Assign to</DropdownMenuLabel>
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={() => give(null)}
              >
                Anyone
                {!task.assignee && <Check className="ml-auto size-3.5" />}
              </DropdownMenuItem>
              {staff.map((s) => (
                <DropdownMenuItem
                  key={s.id}
                  className="cursor-pointer"
                  onClick={() => give(s.id)}
                >
                  {s.name}
                  {task.assignee === s.id && (
                    <Check className="ml-auto size-3.5" />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="cursor-pointer text-terracotta"
              onClick={() => onDelete(task)}
            >
              <Trash2 className="size-3.5" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-soft">
        {task.time && (
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="size-3" />
            {timeLabel(task.time)}
          </span>
        )}
        {petName && (
          <span className="inline-flex items-center gap-1">
            <PawPrint className="size-3" />
            {petName}
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <User className="size-3" />
          {task.assignee ? nameOf(task.assignee) : "Anyone"}
        </span>
      </div>

      {task.note && (
        <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
          {task.note}
        </p>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        {task.status === "done" && task.doneByName ? (
          <span className="text-[12.5px] font-medium text-lawn">
            Done by {task.doneByName}
          </span>
        ) : step.back ? (
          <button
            type="button"
            className={cn(small, "-ml-2.5")}
            onClick={() => move(step.back!)}
          >
            <ArrowLeft className="size-3.5" />
            {step.backLabel}
          </button>
        ) : (
          <span />
        )}
        {task.status === "done" ? (
          <button
            type="button"
            className={cn(small, "-mr-2.5")}
            onClick={() => move("doing")}
          >
            {step.backLabel}
          </button>
        ) : (
          <div className="-mr-2.5 flex gap-1">
            {task.status === "todo" && (
              <button
                type="button"
                className={small}
                onClick={() => move("done")}
              >
                <Check className="size-3.5" />
                Done
              </button>
            )}
            <button
              type="button"
              className={cn(
                small,
                "text-ink",
                task.status === "doing" && "text-lawn hover:text-lawn",
              )}
              onClick={() => move(step.fwd!)}
            >
              {task.status === "doing" ? (
                <Check className="size-3.5" />
              ) : (
                <ArrowRight className="size-3.5" />
              )}
              {step.fwdLabel}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
