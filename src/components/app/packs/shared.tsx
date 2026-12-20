import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { dayMonth } from "@/lib/day";
import { cn } from "@/lib/utils";

export type Sale = FunctionReturnType<typeof api.packs.sales>[number];
export type Pack = FunctionReturnType<typeof api.packs.list>[number];
export type Filter = "active" | "used_up" | "expired" | "all";

export const FILTERS: { value: Filter; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "used_up", label: "Used up" },
  { value: "expired", label: "Expired" },
  { value: "all", label: "All" },
];

/** "ends in 6 days", "ends today", "expired", "used up", "starts 21 Dec". */
export function endsText(
  s: Pick<Sale, "status" | "daysLeft" | "startsOn" | "expiresOn">,
): string {
  switch (s.status) {
    case "cancelled":
      return "cancelled";
    case "used_up":
      return "used up";
    case "expired":
      return `expired ${dayMonth(s.expiresOn)}`;
    case "upcoming":
      return `starts ${dayMonth(s.startsOn)}`;
    case "active":
      return s.daysLeft === 0
        ? "ends today"
        : s.daysLeft === 1
          ? "ends tomorrow"
          : `ends in ${s.daysLeft} days`;
  }
}

export function endsTone(s: Pick<Sale, "status" | "daysLeft">): string {
  if (s.status === "active")
    return s.daysLeft <= 5 ? "text-terracotta" : "text-ink-soft";
  if (s.status === "expired" || s.status === "cancelled")
    return "text-terracotta";
  if (s.status === "used_up") return "text-lawn";
  return "text-ink-soft";
}

export const speciesText = (s?: "dog" | "cat") =>
  s === "dog" ? "Dogs" : s === "cat" ? "Cats" : "Any pet";

/** "Daycare, 10 sessions, 45 days" */
export const packLine = (p: {
  service: string;
  sessions: number;
  validDays: number;
}) =>
  `${p.service}, ${p.sessions} ${p.sessions === 1 ? "session" : "sessions"}, valid ${p.validDays} days`;

export function Progress({
  used,
  sessions,
  className,
}: {
  used: number;
  sessions: number;
  className?: string;
}) {
  const pct = Math.min(100, Math.round((used / Math.max(sessions, 1)) * 100));
  return (
    <span className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <span
        aria-hidden
        className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-surface-2"
      >
        <span
          className={cn(
            "block h-full rounded-full",
            used >= sessions ? "bg-lawn" : "bg-sunflower",
          )}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="text-[13.5px] whitespace-nowrap text-ink tabular-nums">
        {used} of {sessions} used
      </span>
    </span>
  );
}
