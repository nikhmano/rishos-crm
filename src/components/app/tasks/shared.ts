import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { OptimisticUpdate } from "convex/browser";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { findStaff } from "@/lib/staff";

export type Board = FunctionReturnType<typeof api.tasks.board>;
export type Stay = Board["stays"][number];
export type Log = Board["logs"][number];
export type Task = Board["tasks"][number];
export type Status = Task["status"];
export type Round = {
  kind: "meal" | "walk" | "medication";
  slot: "am" | "pm";
  label: string;
};

export const COLUMNS: { value: Status; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "doing", label: "Doing" },
  { value: "done", label: "Done" },
];

/** The fixed daily rounds for a pet. Meds only when the pet has medication listed. */
export function roundsFor(pet: Doc<"pets">, unit: "night" | "day"): Round[] {
  if (unit === "day") {
    const r: Round[] = [
      { kind: "meal", slot: "am", label: "Meal" },
      { kind: "walk", slot: "am", label: "Walk" },
    ];
    if (pet.medication)
      r.push({ kind: "medication", slot: "am", label: "Meds" });
    return r;
  }
  const r: Round[] = [
    { kind: "meal", slot: "am", label: "Breakfast" },
    { kind: "walk", slot: "am", label: "Morning walk" },
    { kind: "meal", slot: "pm", label: "Dinner" },
    { kind: "walk", slot: "pm", label: "Evening walk" },
  ];
  if (pet.medication) {
    r.splice(1, 0, { kind: "medication", slot: "am", label: "Morning meds" });
    r.push({ kind: "medication", slot: "pm", label: "Evening meds" });
  }
  return r;
}

/** How far along a stay's rounds are, and the column that puts it in. */
export function progress(stay: Stay, logs: Log[]) {
  let total = 0;
  let done = 0;
  for (const pet of stay.pets) {
    for (const r of roundsFor(pet, stay.service.unit)) {
      total++;
      if (
        logs.some(
          (l) =>
            l.bookingId === stay._id &&
            l.petId === pet._id &&
            l.kind === r.kind &&
            l.slot === r.slot,
        )
      )
        done++;
    }
  }
  const status: Status =
    done === 0 ? "todo" : done === total ? "done" : "doing";
  return { total, done, status };
}

export const nameOf = (id: string) => findStaff(id)?.name ?? id;

export const petNames = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** Ticks show the moment they're tapped; Convex confirms a beat later. */
export function tickInstantly(
  me: { id: string; name: string },
  today: string,
): OptimisticUpdate<FunctionArgs<typeof api.care.toggle>> {
  return (store, args) => {
    const key = { date: args.date, today };
    const current = store.getQuery(api.tasks.board, key);
    if (!current) return;
    const hit = current.logs.find(
      (l) =>
        l.bookingId === args.bookingId &&
        l.petId === args.petId &&
        l.kind === args.kind &&
        l.slot === args.slot,
    );
    const now = Date.now();
    const logs = hit
      ? current.logs.filter((l) => l !== hit)
      : [
          ...current.logs,
          {
            _id: `optimistic-${now}` as Id<"careLogs">,
            _creationTime: now,
            ...args,
            staffId: me.id,
            staffName: me.name,
          },
        ];
    store.setQuery(api.tasks.board, key, { ...current, logs });
  };
}

/** Cards change column the moment they're moved. */
export function moveInstantly(
  me: { id: string; name: string },
  date: string,
  today: string,
): OptimisticUpdate<FunctionArgs<typeof api.tasks.setStatus>> {
  return (store, args) => {
    const key = { date, today };
    const current = store.getQuery(api.tasks.board, key);
    if (!current) return;
    const tasks = current.tasks.map((t) =>
      t._id === args.taskId
        ? {
            ...t,
            status: args.status,
            doneBy: args.status === "done" ? me.id : undefined,
            doneByName: args.status === "done" ? me.name : undefined,
          }
        : t,
    );
    store.setQuery(api.tasks.board, key, { ...current, tasks });
  };
}
