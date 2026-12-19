import type { Doc } from "../_generated/dataModel";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "26 Nov" */
export function dayMonthText(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
}

/** Overdue shots older than this stop being nudged: by then it's a chat, not a ping. */
export const OVERDUE_DAYS = 180;

const key = (s: string) => s.trim().toLowerCase();

/**
 * True when a newer record of the same vaccine exists for the pet, so this
 * due date was already dealt with (the shot was given and re-recorded).
 */
export function supersededBy(shot: Doc<"vaccinations">, all: Doc<"vaccinations">[]): boolean {
  return all.some(
    (o) =>
      o._id !== shot._id &&
      key(o.vaccine) === key(shot.vaccine) &&
      ((o.givenOn ?? "") > (shot.givenOn ?? "") ||
        (o.givenOn !== undefined && shot.dueOn !== undefined && o.givenOn >= shot.dueOn) ||
        (o.dueOn ?? "") > (shot.dueOn ?? "")),
  );
}
