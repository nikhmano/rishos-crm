"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { AnimatePresence, motion } from "motion/react";
import { Moving } from "@/components/still";
import { keepFocus } from "../next-ring";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { addDays, clockTime, dayMonth, relativeDay, today } from "@/lib/day";
import { employees, findStaff } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { Label, Shimmer, field } from "../kit";
import { useMe } from "../me";
import { primary, quiet } from "../enquiries/shared";
import {
  monthEnd,
  monthName,
  monthStart,
  shiftMonth,
} from "../expenses/shared";
import { outline } from "../enquiries/shared";
import { StaffAvatar } from "@/components/staff-avatar";
import { formatInr } from "@/lib/inr";
import {
  Cake,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { HeaderTools } from "@/components/app/header-tools";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type Row = Doc<"attendance">;

/** "7h 05m", or "25m" under an hour. */
function hours(ms: number) {
  const mins = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m}m` : `${h}h ${String(m).padStart(2, "0")}m`;
}

/** The time now, ticking every half minute, for "so far" figures. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const nameOf = (r: Row) => findStaff(r.staffId)?.name ?? r.staffName;

/** Clocking in and out, and the whole team's days. */
export function Attendance() {
  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>People</PageTitle>
        <div className="flex items-center gap-2">
          <HeaderTools />
        </div>
      </PageHeader>
      <MyClockIfEmployee />
      <Roster />
      <Team />
    </main>
  );
}

// Owners and the developer don't clock in; only employees see their own clock.
function MyClockIfEmployee() {
  const me = useMe();
  if (!employees.some((e) => e.id === me.id)) return <div className="mt-6" />;
  return <MyClock />;
}

function MyClock() {
  const day = today();
  const row = useQuery(api.attendance.mine, { today: day });
  const clockIn = useMutation(api.attendance.clockIn);
  const clockOut = useMutation(api.attendance.clockOut);
  const [busy, setBusy] = useState(false);
  const now = useNow();

  const isIn = row != null && row.clockOut === undefined;
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast(done);
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  };

  return (
    <section
      aria-label="Your day"
      className="mt-10 flex flex-wrap items-center justify-between gap-6 border-b border-line pb-10"
    >
      <div className="min-h-[68px]">
        {row === undefined ? (
          <Shimmer className="h-[68px] w-64" />
        ) : row === null ? (
          <>
            <p className="font-heading text-[26px] font-semibold tracking-[-0.02em] text-ink">
              Not clocked in
            </p>
            <p className="mt-1 text-[14px] text-ink-soft">
              Clock in when you start work.
            </p>
          </>
        ) : isIn ? (
          <>
            <p className="font-heading text-[26px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
              {hours(now - row.clockIn)}
              <span className="ml-2 text-[15px] font-normal text-ink-soft">
                so far
              </span>
            </p>
            <p className="mt-1 text-[14px] text-ink-soft">
              In since {clockTime(row.clockIn)}
              {row.date !== day ? " yesterday" : ""}
            </p>
          </>
        ) : (
          <>
            <p className="font-heading text-[26px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
              {hours(row.clockOut! - row.clockIn)}
              <span className="ml-2 text-[15px] font-normal text-ink-soft">
                today
              </span>
            </p>
            <p className="mt-1 text-[14px] text-ink-soft">
              {clockTime(row.clockIn)} to {clockTime(row.clockOut!)}
            </p>
          </>
        )}
      </div>

      {row !== undefined &&
        (isIn ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => clockOut(), "Clocked out")}
            className="inline-flex h-14 min-w-44 cursor-pointer items-center justify-center rounded-2xl border border-line px-8 text-[16px] font-semibold text-ink transition-colors hover:bg-surface-2 active:translate-y-px disabled:opacity-50"
          >
            Clock out
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => clockIn(), "Clocked in")}
            className={cn(
              primary,
              "h-14 min-w-44 rounded-2xl px-8 text-[16px]",
            )}
          >
            {row ? "Clock back in" : "Clock in"}
          </button>
        ))}
    </section>
  );
}

/* ------------------------------------------------------------------ */

const th = "h-10 px-4 text-[12.5px] font-medium text-ink-soft";
const cell = "h-12 truncate px-4 text-[13.5px]";

function Team() {
  const me = useMe();
  // Nobody but an admin fixes their own times.
  const canFix = (r: Row) => me.access === "admin" || r.staffId !== me.id;
  const day = today();
  const [period, setPeriod] = useState<Period>("month");
  const [anchor, setAnchor] = useState(day);
  const range = rangeOf(period, anchor);
  const [person, setPerson] = useState<string>("all");
  const [fixing, setFixing] = useState<Row | null>(null);
  const [panel, setPanel] = useState(false);
  const now = useNow();

  const rows = useQuery(api.attendance.team, range);

  const isEmployee = (id: string) => employees.some((e) => e.id === id);
  const all = (rows ?? []).filter((r) => isEmployee(r.staffId));
  const shown = all.filter((r) => person === "all" || r.staffId === person);
  const worked = (r: Row) =>
    r.clockOut !== undefined
      ? r.clockOut - r.clockIn
      : r.date === day
        ? now - r.clockIn
        : 0;
  // Days someone turned up (a day counts once, however many times they clocked in).
  const daysFor = (id: string) =>
    new Set(
      all
        .filter((r) => id === "all" || r.staffId === id)
        .map((r) => `${r.staffId}:${r.date}`),
    ).size;
  const totalFor = (id: string) =>
    all
      .filter((r) => id === "all" || r.staffId === id)
      .reduce((s, r) => s + worked(r), 0);

  return (
    <>
      <section aria-label="Team" className="mt-4">
        <h2 className="mb-4 font-heading text-[19px] font-semibold tracking-[-0.015em] text-ink">
          Attendance
        </h2>
        <div className="flex min-h-10 flex-wrap items-center gap-2">
          <PeriodNav
            period={period}
            setPeriod={setPeriod}
            anchor={anchor}
            setAnchor={setAnchor}
          />
          <span className="basis-full" />
          {(["all", ...employees.map((s) => s.id)] as const).map((id) => {
            const on = person === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => setPerson(id)}
                className={cn(
                  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border text-[13px] font-medium transition-colors",
                  id === "all" ? "px-3.5" : "pr-3.5 pl-1",
                  on
                    ? "border-sunflower/50 bg-sunflower/10 text-ink"
                    : "border-line/70 text-ink-soft hover:border-line hover:text-ink",
                )}
              >
                {id !== "all" && findStaff(id) && (
                  <StaffAvatar member={findStaff(id)!} size={26} />
                )}
                {id === "all" ? "Everyone" : findStaff(id)?.name}
                <span className="text-ink-soft tabular-nums">
                  {rows ? `${daysFor(id)}d, ${hours(totalFor(id))}` : ""}
                </span>
              </button>
            );
          })}
        </div>

        {period === "year" ? (
          <YearGrid
            rows={rows === undefined ? undefined : all}
            year={range.from.slice(0, 4)}
            worked={worked}
          />
        ) : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
            <table className="stack-table w-full min-w-[760px] table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className={cn(th, "w-[16%]")}>
                    Date
                  </th>
                  <th scope="col" className={cn(th, "w-[20%]")}>
                    Person
                  </th>
                  <th scope="col" className={cn(th, "w-[16%]")}>
                    In
                  </th>
                  <th scope="col" className={cn(th, "w-[20%]")}>
                    Out
                  </th>
                  <th scope="col" className={cn(th, "w-[16%] text-right")}>
                    Hours
                  </th>
                  <th scope="col" className={cn(th, "w-[12%]")} />
                </tr>
              </thead>
              <tbody>
                {rows === undefined ? (
                  [0, 1, 2].map((i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      <td colSpan={6} className="px-4 py-3">
                        <Shimmer className="h-6 rounded-md" />
                      </td>
                    </tr>
                  ))
                ) : shown.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-14 text-center text-[14px] text-ink-soft"
                    >
                      Nobody clocked in{" "}
                      {period === "week"
                        ? "this week"
                        : period === "month"
                          ? "this month"
                          : "this year"}
                      .
                    </td>
                  </tr>
                ) : (
                  shown.map((r) => {
                    const open = r.clockOut === undefined;
                    // Open for over 16 hours isn't a shift: they forgot.
                    const live = open && now - r.clockIn < 16 * 3_600_000;
                    return (
                      <tr
                        key={r._id}
                        className="group border-b border-line last:border-0 hover:bg-surface"
                      >
                        <td className={cn(cell, "text-ink tabular-nums")}>
                          {relativeDay(r.date) === "Today"
                            ? "Today"
                            : dayMonth(r.date)}
                        </td>
                        <td className={cn(cell, "font-semibold text-ink")}>
                          {nameOf(r)}
                        </td>
                        <td className={cn(cell, "text-ink tabular-nums")}>
                          {clockTime(r.clockIn)}
                        </td>
                        <td
                          className={cn(
                            cell,
                            "tabular-nums",
                            live
                              ? "text-lawn"
                              : open
                                ? "text-terracotta"
                                : "text-ink",
                          )}
                        >
                          {live
                            ? "Still in"
                            : open
                              ? "Didn't clock out"
                              : clockTime(r.clockOut!)}
                        </td>
                        <td
                          className={cn(
                            cell,
                            "text-right tabular-nums",
                            open && !live ? "text-ink-soft" : "text-ink",
                          )}
                        >
                          {open && !live ? "–" : hours(worked(r))}
                        </td>
                        <td className="h-12 px-3 text-right">
                          {canFix(r) && (
                            <button
                              type="button"
                              onClick={() => {
                                setFixing(r);
                                setPanel(true);
                              }}
                              className="h-8 cursor-pointer rounded-lg px-3 text-[13px] font-medium text-ink-soft opacity-0 transition hover:bg-surface-2 hover:text-ink group-hover:opacity-100"
                            >
                              Fix
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Sheet open={panel} onOpenChange={setPanel}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[420px]"
        >
          {fixing && (
            <FixTimes
              key={fixing._id}
              row={fixing}
              onDone={() => setPanel(false)}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

/** "09:30" in India for a timestamp. */
const hhmm = (ms: number) =>
  new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(ms);

/** A time on a given IST day, in ms. */
const at = (date: string, time: string) =>
  Date.parse(`${date}T${time}:00+05:30`);

function FixTimes({ row, onDone }: { row: Row; onDone: () => void }) {
  const fix = useMutation(api.attendance.fix);
  const remove = useMutation(api.attendance.remove);
  const [inAt, setInAt] = useState(hhmm(row.clockIn));
  const [outAt, setOutAt] = useState(
    row.clockOut !== undefined ? hhmm(row.clockOut) : "",
  );
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!inAt) return;
    const clockIn = at(row.date, inAt);
    let clockOut = outAt ? at(row.date, outAt) : undefined;
    // An out time earlier than the in time is the next morning.
    if (clockOut !== undefined && clockOut <= clockIn) clockOut += 86_400_000;
    setSaving(true);
    try {
      await fix({ id: row._id, clockIn, clockOut });
      toast(`${nameOf(row)}'s times fixed`);
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          Fix times
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          {nameOf(row)}, {relativeDay(row.date)}
        </SheetDescription>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-7 px-6 pb-8">
          <div>
            <Label htmlFor="fix-in">Clock in</Label>
            <input
              id="fix-in"
              type="time"
              required
              className={cn(field, "scheme-dark")}
              value={inAt}
              onChange={(e) => setInAt(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="fix-out" hint="Leave empty if still in">
              Clock out
            </Label>
            <input
              id="fix-out"
              type="time"
              className={cn(field, "scheme-dark")}
              value={outAt}
              onChange={(e) => setOutAt(e.target.value)}
            />
          </div>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await remove({ id: row._id });
              toast(`${nameOf(row)}'s day removed`);
              onDone();
            } catch (err) {
              toast.error(errorText(err));
              setSaving(false);
            }
          }}
          className={cn(quiet, "mr-auto px-2.5 hover:text-terracotta")}
        >
          Remove day
        </button>
        <button type="button" onClick={onDone} className={quiet}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={!inAt || saving}
          className={cn(primary, "min-w-28")}
        >
          {saving ? "Saving" : "Save"}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Everyone on the team, today: salary, where they are, clock in/out. */

function Roster() {
  const me = useMe();
  const admin = me.access === "admin";
  const day = today();
  const status = useQuery(api.attendance.today, { today: day });
  const pay = useQuery(api.attendance.salaries, admin ? {} : "skip");
  const paid = useQuery(api.salaryPay.thisMonth, admin ? {} : "skip");
  const markPaid = useMutation(api.salaryPay.markPaid);
  const unmark = useMutation(api.salaryPay.unmark);
  const info = useQuery(api.staffInfo.all);
  const members = useQuery(api.team.list);
  const [adding, setAdding] = useState(false);
  const fullTimers = (members ?? []).filter((m) => m.kind === "full_time");
  const salaried = employees.length + fullTimers.length;
  const paidCount =
    paid === undefined
      ? 0
      : employees.filter((e) => paid.paid[e.id]).length +
        fullTimers.filter((m) => paid.paid[m.id]).length;
  // Whose birthday comes next, counting from today.
  const upcoming = employees
    .map((e) => ({ e, d: daysToBirthday(info?.[e.id]?.birthday, day) }))
    .filter(
      (x): x is { e: (typeof employees)[number]; d: number } => x.d !== null,
    )
    .sort((a, b) => a.d - b.d);
  const birthdayToday = upcoming.filter((x) => x.d === 0);
  const [busy, setBusy] = useState<string | null>(null);
  const [ledger, setLedger] = useState<string | null>(null);
  const now = useNow();
  const monthWord = monthName(`${day.slice(0, 7)}-01`, false);

  // The employee is told a few seconds later, so Undo in the toast stops it.
  async function markSalaryPaid(id: string) {
    setBusy(id);
    try {
      const paymentId = await markPaid({ staffId: id });
      toast(`${findStaff(id)?.name}'s ${monthWord} salary marked paid`, {
        duration: 12_000,
        action: {
          label: "Undo",
          onClick: () =>
            void unmark({ id: paymentId }).catch((err) =>
              toast.error(errorText(err)),
            ),
        },
      });
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Team today" className="py-9">
      {birthdayToday.length > 0 && (
        <div className="mb-5 flex items-center gap-3 rounded-2xl border border-sunflower/40 bg-gradient-to-r from-sunflower/15 via-sunflower/5 to-transparent px-5 py-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunflower text-black">
            <Cake className="size-5" strokeWidth={2} />
          </span>
          <p className="text-[15px] text-ink">
            It&rsquo;s{" "}
            <span className="font-semibold">
              {birthdayToday.map((x) => x.e.name).join(" and ")}
              &rsquo;s
            </span>{" "}
            birthday today. Don&rsquo;t forget the cake.
          </p>
        </div>
      )}
      {/* The day and the month at a glance, like an HR dashboard. */}
      <Stats
        items={[
          {
            label: "On the team",
            value: String(employees.length + (members?.length ?? 0)),
            note: "people",
          },
          {
            label: "Next birthday",
            value:
              info === undefined
                ? undefined
                : upcoming[0]
                  ? upcoming[0].e.name
                  : "None yet",
            note: upcoming[0]
              ? upcoming[0].d === 0
                ? "today"
                : upcoming[0].d === 1
                  ? "tomorrow"
                  : `in ${upcoming[0].d} days`
              : undefined,
            tone: "sunflower",
            below: true,
          },
          {
            label: "In right now",
            value:
              status === undefined
                ? undefined
                : String(
                    employees.filter(
                      (e) => status[e.id] && status[e.id]!.clockOut === null,
                    ).length,
                  ),
            note: `of ${employees.length}`,
            tone: "lawn",
          },
          ...(admin
            ? [
                {
                  label: "Monthly payroll",
                  value:
                    pay === undefined
                      ? undefined
                      : formatInr(
                          employees.reduce((t, e) => t + (pay[e.id] ?? 0), 0) +
                            fullTimers.reduce(
                              (t, m) => t + (m.payPaise ?? 0),
                              0,
                            ),
                        ),
                  note: "a month",
                },
                {
                  label: `${monthWord} salaries`,
                  value: paid === undefined ? undefined : String(paidCount),
                  note: `of ${salaried} paid`,
                  tone: "sunflower" as const,
                  bar:
                    paid === undefined ? 0 : paidCount / Math.max(1, salaried),
                },
              ]
            : []),
        ]}
      />
      <div className="mt-10 mb-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <h2 className="mr-auto font-heading text-[19px] font-semibold tracking-[-0.015em] text-ink">
          Team today
        </h2>
        {status !== undefined && (
          <p className="text-[13px] text-ink-soft tabular-nums">
            <span className="font-semibold text-lawn">
              {
                employees.filter(
                  (e) => status[e.id] && status[e.id]!.clockOut === null,
                ).length
              }
            </span>{" "}
            of {employees.length} in now
          </p>
        )}
        {admin && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-dashed border-ink-soft/40 pr-4 pl-1.5 text-[13.5px] font-medium text-ink transition-colors hover:border-sunflower/70 hover:text-sunflower"
          >
            <span className="grid size-6 place-items-center rounded-full bg-surface-2">
              <Plus className="size-3.5" strokeWidth={2.2} />
            </span>
            Add team member
          </button>
        )}
      </div>
      <ul className="overflow-hidden rounded-2xl border border-line/70 bg-surface/30 divide-y divide-line/60">
        {employees.map((e) => {
          const s = status?.[e.id];
          const isIn = s != null && s.clockOut === null;
          return (
            <li
              key={e.id}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-surface/70 sm:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.6fr)_auto]"
            >
              {/* A green ring while they're clocked in. */}
              <span
                className={cn(
                  "rounded-full p-[2px] ring-2 transition-colors",
                  isIn ? "ring-lawn" : "ring-transparent",
                )}
              >
                <StaffAvatar member={e} size={44} />
              </span>
              <div className="min-w-0">
                {admin ? (
                  <button
                    type="button"
                    onClick={() => setLedger(e.id)}
                    title={`${e.name}'s salary history`}
                    className="block max-w-full min-w-0 cursor-pointer text-left"
                  >
                    <p className="truncate text-[15.5px] font-semibold text-ink underline-offset-4 hover:underline">
                      {e.name}
                    </p>
                    <p className="truncate text-[13px] text-ink-soft">
                      {e.role}
                    </p>
                  </button>
                ) : (
                  <>
                    <p className="truncate text-[15.5px] font-semibold text-ink">
                      {e.name}
                    </p>
                    <p className="truncate text-[13px] text-ink-soft">
                      {e.role}
                    </p>
                  </>
                )}
                <BirthdayChip
                  staffId={e.id}
                  birthday={info?.[e.id]?.birthday ?? null}
                  today={day}
                  canEdit={admin}
                />
              </div>

              <div className="col-start-2 row-start-2 min-w-0 sm:col-start-auto sm:row-start-auto">
                {admin && (
                  <Salary
                    staffId={e.id}
                    paise={pay?.[e.id]}
                    loading={pay === undefined}
                  />
                )}
              </div>

              <p className="col-span-2 col-start-2 row-start-3 min-w-0 sm:col-span-1 sm:col-start-auto sm:row-start-auto">
                {status !== undefined && (
                  <span
                    className={cn(
                      "inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1 text-[13px] tabular-nums",
                      isIn
                        ? "bg-lawn/12 text-lawn"
                        : s
                          ? "bg-surface-2 text-ink"
                          : "bg-surface-2/60 text-ink-soft",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        isIn ? "bg-lawn" : s ? "bg-ink-soft" : "bg-[#4a4a52]",
                      )}
                    />
                    <span className="truncate">
                      {isIn
                        ? `In since ${clockTime(s.clockIn)}${s.date !== day ? " yesterday" : ""}, ${hours(now - s.clockIn)}`
                        : s
                          ? `${clockTime(s.clockIn)} to ${clockTime(s.clockOut!)}, ${hours(s.clockOut! - s.clockIn)}`
                          : "Not in yet"}
                    </span>
                  </span>
                )}
              </p>

              <div className="col-start-3 row-start-1 sm:col-start-auto sm:row-start-auto">
                {admin &&
                  paid !== undefined &&
                  (paid.paid[e.id] ? (
                    <span
                      title={`Marked by ${paid.paid[e.id].by}`}
                      className="inline-flex h-10 min-w-32 items-center justify-center gap-1.5 rounded-full border border-lawn/30 bg-lawn/8 text-[13.5px] font-medium text-lawn"
                    >
                      <Check className="size-4" strokeWidth={2.4} />
                      Paid{" "}
                      {dayMonth(
                        new Date(paid.paid[e.id].at + 330 * 60_000)
                          .toISOString()
                          .slice(0, 10),
                      )}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy === e.id || !pay?.[e.id]}
                      title={
                        pay?.[e.id] ? `Pay ${monthWord}` : "Add a salary first"
                      }
                      onClick={() => void markSalaryPaid(e.id)}
                      className={cn(
                        primary,
                        "h-10 min-w-32 rounded-full px-4 shadow-[0_4px_14px_-4px_rgba(242,194,48,0.5)]",
                      )}
                    >
                      Salary paid
                    </button>
                  ))}
              </div>
            </li>
          );
        })}
        {(members ?? []).map((m) => (
          <MemberRow
            key={m.id}
            m={m}
            admin={admin}
            paidAt={paid?.paid[m.id]?.at}
            monthWord={monthWord}
          />
        ))}
      </ul>

      <Sheet open={adding} onOpenChange={setAdding}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[440px]"
        >
          {adding && <AddMember onDone={() => setAdding(false)} />}
        </SheetContent>
      </Sheet>

      <Sheet
        open={ledger !== null}
        onOpenChange={(open) => !open && setLedger(null)}
      >
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[440px]"
        >
          {ledger && <SalaryHistory staffId={ledger} />}
        </SheetContent>
      </Sheet>
    </section>
  );
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Days from today to the next time this MM-DD comes round. 0 is today. */
function daysToBirthday(
  mmdd: string | null | undefined,
  today: string,
): number | null {
  if (!mmdd) return null;
  const year = Number(today.slice(0, 4));
  const at = (y: number) => {
    // 29 Feb falls on 28 Feb in other years.
    const d = new Date(`${y}-${mmdd}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ||
      d.getUTCMonth() + 1 !== Number(mmdd.slice(0, 2))
      ? new Date(`${y}-${mmdd.slice(0, 2)}-28T00:00:00Z`)
      : d;
  };
  const now = new Date(`${today}T00:00:00Z`).getTime();
  let next = at(year).getTime();
  if (next < now) next = at(year + 1).getTime();
  return Math.round((next - now) / 86_400_000);
}

/**
 * A small cake line under someone's name: "Birthday in 12 days", or a bright
 * "Birthday today". Admins tap it to set or change the day.
 */
function BirthdayChip({
  staffId,
  birthday,
  today,
  canEdit,
}: {
  staffId: string;
  birthday: string | null;
  today: string;
  canEdit: boolean;
}) {
  const save = useMutation(api.staffInfo.set);
  const input = useRef<HTMLInputElement>(null);
  const d = daysToBirthday(birthday, today);
  if (!birthday && !canEdit) return null;
  const label = !birthday
    ? "Add birthday"
    : d === 0
      ? "Birthday today"
      : d === 1
        ? "Birthday tomorrow"
        : d !== null && d <= 30
          ? `Birthday in ${d} days`
          : `Birthday ${Number(birthday.slice(3))} ${MONTH_SHORT[Number(birthday.slice(0, 2)) - 1]}`;
  const soon = d !== null && d <= 30;
  const chip = (
    <span
      className={cn(
        "mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-medium",
        d === 0
          ? "bg-sunflower text-black shadow-[0_0_18px_-4px_rgba(242,194,48,0.7)]"
          : soon
            ? "bg-sunflower/12 text-sunflower"
            : birthday
              ? "bg-surface-2 text-ink-soft"
              : "border border-dashed border-line text-ink-soft/70",
      )}
    >
      {d === 0 ? (
        <Sparkles className="size-3" strokeWidth={2} />
      ) : (
        <Cake className="size-3" strokeWidth={2} />
      )}
      {label}
    </span>
  );
  if (!canEdit) return chip;
  return (
    <label className="relative block w-fit cursor-pointer">
      {chip}
      {/* The phone's own date picker; only the day and month are kept. */}
      <input
        ref={input}
        type="date"
        aria-label="Birthday"
        defaultValue={birthday ? `2000-${birthday}` : undefined}
        onClick={() => input.current?.showPicker?.()}
        onChange={(ev) => {
          const v = ev.target.value;
          if (!v) return;
          save({ staffId, birthday: v.slice(5) }).catch((err) =>
            toast.error(errorText(err)),
          );
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  );
}

type Member = NonNullable<FunctionReturnType<typeof api.team.list>>[number];

const UNIT_WORD = { month: "a month", day: "a day", job: "a job" } as const;

/** Someone added from this page: full timer or freelancer. */
function MemberRow({
  m,
  admin,
  paidAt,
  monthWord,
}: {
  m: Member;
  admin: boolean;
  paidAt: number | undefined;
  monthWord: string;
}) {
  const pay = useMutation(api.team.pay);
  const remove = useMutation(api.team.remove);
  const unmark = useMutation(api.salaryPay.unmark);
  const unpay = useMutation(api.team.unpay);
  const [busy, setBusy] = useState(false);
  const [units, setUnits] = useState(1);
  const [sure, setSure] = useState(false);
  const free = m.kind === "freelancer";
  const unit = m.payUnit === "day" ? "day" : "job";

  async function go() {
    setBusy(true);
    try {
      const r = await pay({ id: m.id, units: free ? units : undefined });
      toast(
        free
          ? `Paid ${m.name} ${formatInr((m.payPaise ?? 0) * units)} for ${units} ${units === 1 ? unit : `${unit}s`}`
          : `${m.name}'s ${monthWord} salary marked paid`,
        {
          duration: 12_000,
          action: {
            label: "Undo",
            onClick: () =>
              void (
                r.kind === "salary"
                  ? unmark({ id: r.id })
                  : unpay({ expenseId: r.id })
              ).catch((err) => toast.error(errorText(err))),
          },
        },
      );
      setUnits(1);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="group/row grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-surface/70 sm:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.6fr)_auto]">
      <span className="rounded-full p-[2px]">
        <span
          aria-hidden
          className={cn(
            "grid size-11 place-items-center overflow-hidden rounded-full text-[16px] font-semibold ring-1 ring-white/10",
            free
              ? "bg-[#6cc4d8]/15 text-[#6cc4d8]"
              : "bg-sunflower/15 text-sunflower",
          )}
        >
          {m.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={m.photo}
              alt=""
              className="size-full rounded-full object-cover"
            />
          ) : (
            m.name.trim()[0]?.toUpperCase()
          )}
        </span>
      </span>
      <div className="min-w-0">
        <p className="truncate text-[15.5px] font-semibold text-ink">
          {m.name}
        </p>
        <p className="truncate text-[13px] text-ink-soft">{m.role}</p>
        <span
          className={cn(
            "mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-medium",
            free
              ? "bg-[#6cc4d8]/12 text-[#6cc4d8]"
              : "bg-surface-2 text-ink-soft",
          )}
        >
          {free ? "Freelancer" : "Full time"}
        </span>
      </div>
      <div className="col-start-2 row-start-2 min-w-0 sm:col-start-auto sm:row-start-auto">
        {admin && m.payPaise !== null && (
          <span className="text-[14px] font-semibold text-ink tabular-nums">
            {formatInr(m.payPaise)}
            <span className="ml-1 font-normal text-ink-soft">
              {UNIT_WORD[m.payUnit]}
            </span>
          </span>
        )}
      </div>
      <p className="col-span-2 col-start-2 row-start-3 min-w-0 sm:col-span-1 sm:col-start-auto sm:row-start-auto">
        {admin && (
          <button
            type="button"
            onClick={() => {
              if (!sure) {
                setSure(true);
                return;
              }
              remove({ id: m.id }).catch((err) => toast.error(errorText(err)));
            }}
            onBlur={() => setSure(false)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] transition-colors",
              sure
                ? "bg-terracotta/12 text-terracotta"
                : "text-ink-soft/0 group-hover/row:text-ink-soft hover:text-terracotta",
            )}
          >
            <X className="size-3.5" />
            {sure ? "Tap again to remove" : "Remove"}
          </button>
        )}
      </p>
      <div className="col-start-3 row-start-1 flex items-center gap-2 sm:col-start-auto sm:row-start-auto">
        {admin &&
          (free ? (
            <>
              <span className="inline-flex h-10 items-center rounded-full border border-line">
                <button
                  type="button"
                  aria-label={`One ${unit} less`}
                  disabled={units <= 1}
                  onClick={() => setUnits((n) => Math.max(1, n - 1))}
                  className="grid size-9 cursor-pointer place-items-center rounded-full text-ink-soft hover:text-ink disabled:opacity-30"
                >
                  <Minus className="size-3.5" />
                </button>
                <span className="min-w-14 text-center text-[13px] text-ink tabular-nums">
                  {units} {units === 1 ? unit : `${unit}s`}
                </span>
                <button
                  type="button"
                  aria-label={`One ${unit} more`}
                  onClick={() => setUnits((n) => Math.min(100, n + 1))}
                  className="grid size-9 cursor-pointer place-items-center rounded-full text-ink-soft hover:text-ink"
                >
                  <Plus className="size-3.5" />
                </button>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void go()}
                className={cn(
                  primary,
                  "h-10 min-w-32 rounded-full px-4 shadow-[0_4px_14px_-4px_rgba(242,194,48,0.5)]",
                )}
              >
                Pay {formatInr((m.payPaise ?? 0) * units)}
              </button>
            </>
          ) : paidAt ? (
            <span className="inline-flex h-10 min-w-32 items-center justify-center gap-1.5 rounded-full border border-lawn/30 bg-lawn/8 text-[13.5px] font-medium text-lawn">
              <Check className="size-4" strokeWidth={2.4} />
              Paid{" "}
              {dayMonth(
                new Date(paidAt + 330 * 60_000).toISOString().slice(0, 10),
              )}
            </span>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void go()}
              className={cn(
                primary,
                "h-10 min-w-32 rounded-full px-4 shadow-[0_4px_14px_-4px_rgba(242,194,48,0.5)]",
              )}
            >
              Salary paid
            </button>
          ))}
      </div>
    </li>
  );
}

/** The form for a new team member: name, what they do, full time or freelance, pay. */
// Each part of Add team member slides up into place, one after another.
const rise = {
  hidden: { opacity: 0, y: 14 },
  shown: {
    opacity: 1,
    y: 0,
    transition: { type: "spring" as const, stiffness: 260, damping: 24 },
  },
};

function AddMember({ onDone }: { onDone: () => void }) {
  const add = useMutation(api.team.add);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [kind, setKind] = useState<"full_time" | "freelancer">("full_time");
  const [unit, setUnit] = useState<"day" | "job">("day");
  const [rupees, setRupees] = useState("");
  const [phone, setPhone] = useState("");
  const [birthday, setBirthday] = useState(""); // YYYY-MM-DD from the picker
  const [pin, setPin] = useState("");
  // Most of the team never opens the app, so that is where it starts.
  const [access, setAccess] = useState<"none" | "staff" | "admin">("none");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const uploadUrl = useMutation(api.team.photoUploadUrl);
  const [busy, setBusy] = useState(false);
  const ready =
    name.trim() &&
    role.trim() &&
    Number(rupees) > 0 &&
    (access === "none" || /^\d{4}$/.test(pin)) &&
    birthday &&
    phone.length === 10;

  async function save(ev: FormEvent) {
    ev.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    try {
      // The photo goes up first, then the person is saved with it.
      let photoId: Id<"_storage"> | undefined;
      if (photo) {
        const res = await fetch(await uploadUrl(), {
          method: "POST",
          headers: { "Content-Type": photo.type },
          body: photo,
        });
        if (!res.ok) throw new Error("photo");
        photoId = ((await res.json()) as { storageId: Id<"_storage"> })
          .storageId;
      }
      await add({
        name,
        role,
        kind,
        payPaise: Number(rupees) * 100,
        payUnit: kind === "full_time" ? "month" : unit,
        phone,
        photoId,
        birthday: birthday.slice(5),
        pin: access === "none" ? undefined : pin,
        access: access === "admin" ? "admin" : "staff",
      });
      toast(`${name.trim()} added to the team`);
      onDone();
    } catch (err) {
      toast.error(
        err instanceof Error && err.message === "photo"
          ? "The photo didn't upload. Try again."
          : errorText(err),
      );
    } finally {
      setBusy(false);
    }
  }

  const done = [
    name.trim(),
    role.trim(),
    Number(rupees) > 0,
    birthday,
    access === "none" || pin.length === 4,
    phone.length === 10,
  ].filter(Boolean).length;

  const pick = (on: boolean) =>
    cn(
      "h-11 flex-1 cursor-pointer rounded-xl border text-[14px] font-medium transition-colors",
      on
        ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
        : "border-line bg-surface text-ink hover:bg-surface-2",
    );

  return (
    <Moving>
      <form
        onSubmit={(ev) => void save(ev)}
        onMouseDown={keepFocus}
        data-tab-boxes
        className="flex h-full flex-col"
      >
        <div className="border-b border-line px-6 pt-7 pb-5">
          <SheetTitle className="font-heading text-[21px] font-semibold tracking-[-0.02em] text-ink">
            Add team member
          </SheetTitle>
          <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
            They show up here for pay and birthdays.
          </SheetDescription>
          {/* Fills up as the boxes are filled in. */}
          <div className="mt-4 h-1 overflow-hidden rounded-full bg-surface-2">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-sunflower to-terracotta"
              initial={false}
              animate={{ width: `${(done / 6) * 100}%` }}
              transition={{ type: "spring", stiffness: 140, damping: 22 }}
            />
          </div>
        </div>
        <motion.div
          className="grid flex-1 content-start gap-6 overflow-y-auto px-6 py-6"
          initial="hidden"
          animate="shown"
          variants={{ shown: { transition: { staggerChildren: 0.045 } } }}
        >
          {/* Their face, for the sign-in screen and this page. */}
          <motion.label
            variants={rise}
            className="flex w-fit cursor-pointer items-center gap-4"
          >
            <span className="relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border border-dashed border-ink-soft/40 bg-surface text-ink-soft transition-colors hover:border-sunflower/70 hover:text-sunflower">
              {preview ? (
                <motion.img
                  key={preview}
                  src={preview}
                  alt=""
                  initial={{ scale: 1.25, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 260, damping: 22 }}
                  className="absolute inset-0 size-full object-cover"
                />
              ) : (
                <Camera className="size-6" strokeWidth={1.75} />
              )}
            </span>
            <span>
              <span className="block text-[14px] font-medium text-ink">
                {photo ? "Change photo" : "Add a photo"}
              </span>
              <span className="block text-[12.5px] text-ink-soft">
                Optional. Shows on the sign-in screen.
              </span>
            </span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setPhoto(f);
                setPreview((old) => {
                  if (old) URL.revokeObjectURL(old);
                  return f ? URL.createObjectURL(f) : null;
                });
              }}
            />
          </motion.label>
          <motion.div variants={rise}>
            <Label htmlFor="tm-name">Name</Label>
            <input
              id="tm-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Their name"
              className={field}
            />
          </motion.div>
          <motion.div variants={rise}>
            <Label htmlFor="tm-role">What they do</Label>
            <input
              id="tm-role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Groomer, Pet Handler, Trainer"
              className={field}
            />
          </motion.div>
          <motion.div variants={rise}>
            <p className="mb-2 text-[13.5px] font-medium text-ink">Works</p>
            <div className="flex gap-2">
              <button
                type="button"
                aria-pressed={kind === "full_time"}
                onClick={() => setKind("full_time")}
                className={pick(kind === "full_time")}
              >
                Full time
              </button>
              <button
                type="button"
                aria-pressed={kind === "freelancer"}
                onClick={() => setKind("freelancer")}
                className={pick(kind === "freelancer")}
              >
                Freelancer
              </button>
            </div>
          </motion.div>
          <AnimatePresence initial={false}>
            {kind === "freelancer" && (
              <motion.div
                key="paid-by"
                initial={{ opacity: 0, height: 0, marginBottom: -24 }}
                animate={{ opacity: 1, height: "auto", marginBottom: 0 }}
                exit={{ opacity: 0, height: 0, marginBottom: -24 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <p className="mb-2 text-[13.5px] font-medium text-ink">
                  Paid by
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    aria-pressed={unit === "day"}
                    onClick={() => setUnit("day")}
                    className={pick(unit === "day")}
                  >
                    The day
                  </button>
                  <button
                    type="button"
                    aria-pressed={unit === "job"}
                    onClick={() => setUnit("job")}
                    className={pick(unit === "job")}
                  >
                    The job
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <motion.div variants={rise}>
            <Label htmlFor="tm-pay">
              {kind === "full_time"
                ? "Salary a month"
                : unit === "day"
                  ? "Pay for one day"
                  : "Pay for one job"}
            </Label>
            <span className="relative block">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
                ₹
              </span>
              <input
                id="tm-pay"
                inputMode="numeric"
                value={rupees}
                onChange={(e) =>
                  setRupees(e.target.value.replace(/\D/g, "").slice(0, 7))
                }
                placeholder={kind === "full_time" ? "12000" : "800"}
                className={cn(field, "pl-8 tabular-nums")}
              />
            </span>
          </motion.div>
          <motion.div variants={rise}>
            <Label htmlFor="tm-birthday">Birthday</Label>
            <input
              id="tm-birthday"
              type="date"
              value={birthday}
              onChange={(e) => setBirthday(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              className={cn(field, "cursor-pointer [color-scheme:dark]")}
            />
          </motion.div>
          <motion.div variants={rise}>
            <p className="mb-2 text-[13.5px] font-medium text-ink">
              App access
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                aria-pressed={access === "none"}
                onClick={() => setAccess("none")}
                className={pick(access === "none")}
              >
                None
              </button>
              <button
                type="button"
                aria-pressed={access === "staff"}
                onClick={() => setAccess("staff")}
                className={pick(access === "staff")}
              >
                User
              </button>
              <button
                type="button"
                aria-pressed={access === "admin"}
                onClick={() => setAccess("admin")}
                className={pick(access === "admin")}
              >
                Admin
              </button>
            </div>
            <p className="mt-1.5 text-[12.5px] text-ink-soft">
              {access === "none"
                ? "They're on the team for pay and birthdays, and can't sign in."
                : access === "admin"
                  ? "Everything the owners see, money and settings included."
                  : "The daily work: pets, bookings, care and updates. No money."}
            </p>
          </motion.div>
          {access !== "none" && (
            <motion.div variants={rise}>
              <Label htmlFor="tm-pin">Their sign-in PIN</Label>
              <input
                id="tm-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                onChange={(e) =>
                  setPin(e.target.value.replace(/\D/g, "").slice(0, 4))
                }
                placeholder="4 digits"
                className={cn(field, "tracking-[0.4em] tabular-nums")}
              />
              <p className="mt-1.5 text-[12.5px] text-ink-soft">
                Tell them in person. They sign in with their face and this PIN.
              </p>
            </motion.div>
          )}
          <motion.div variants={rise}>
            <Label htmlFor="tm-phone">Phone</Label>
            <input
              id="tm-phone"
              inputMode="numeric"
              value={phone}
              onChange={(e) =>
                setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
              }
              placeholder="10 digits"
              className={cn(field, "tabular-nums")}
            />
          </motion.div>
        </motion.div>
        <div className="border-t border-line px-6 py-4">
          <button
            type="submit"
            disabled={!ready || busy}
            className={cn(primary, "h-12 w-full text-[15px]")}
          >
            {busy ? "Adding" : "Add to the team"}
          </button>
        </div>
      </form>
    </Moving>
  );
}

type Stat = {
  label: string;
  value: string | undefined; // undefined while loading
  note?: string;
  tone?: "lawn" | "sunflower";
  bar?: number; // 0 to 1
  below?: boolean; // note on its own line under the value
};

/** A row of figures across the top of the page. */
function Stats({ items }: { items: Stat[] }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 overflow-hidden rounded-2xl border border-line/70 bg-surface/30",
        items.length >= 5
          ? "lg:grid-cols-5"
          : items.length > 2
            ? "lg:grid-cols-4"
            : "",
        "max-lg:[&>*:nth-child(odd)]:border-r max-lg:[&>*:nth-child(-n+2)]:border-b max-lg:[&>*]:border-line/60",
      )}
    >
      {items.map((it, i) => (
        <div
          key={it.label}
          className={cn("px-5 py-5", i > 0 && "lg:border-l lg:border-line/60")}
        >
          <p className="text-[13px] text-ink-soft">{it.label}</p>
          {it.value === undefined ? (
            <Shimmer className="mt-3 h-8 w-20 rounded-md" />
          ) : (
            <p className="mt-2.5 flex items-baseline gap-1.5">
              <span
                className={cn(
                  "truncate font-heading text-[30px] leading-none font-semibold tracking-[-0.03em] tabular-nums",
                  it.tone === "lawn"
                    ? "text-lawn"
                    : it.tone === "sunflower"
                      ? "text-sunflower"
                      : "text-ink",
                )}
              >
                {it.value}
              </span>
              {it.note && !it.below && (
                <span className="text-[13.5px] text-ink-soft">{it.note}</span>
              )}
            </p>
          )}
          {it.value !== undefined && it.note && it.below && (
            <p className="mt-1.5 text-[13px] text-ink-soft">{it.note}</p>
          )}
          {it.bar !== undefined && (
            <span
              aria-hidden
              className="mt-3 block h-[3px] w-full max-w-40 overflow-hidden rounded-full bg-line/70"
            >
              <span
                className="block h-full rounded-full bg-sunflower transition-[width] duration-500"
                style={{ width: `${Math.round(it.bar * 100)}%` }}
              />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Every month's salary paid to one person since they started. */
function SalaryHistory({ staffId }: { staffId: string }) {
  const person = findStaff(staffId);
  const rows = useQuery(api.salaryPay.history, { staffId });
  const total = rows?.reduce((sum, r) => sum + r.amountPaise, 0) ?? 0;
  const first = rows?.at(-1);
  const paidOn = (at: number) =>
    dayMonth(new Date(at + 330 * 60_000).toISOString().slice(0, 10));
  const yearOf = (at: number) =>
    new Date(at + 330 * 60_000).toISOString().slice(0, 4);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-4 px-6 pt-7 pb-6">
        {person && <StaffAvatar member={person} size={52} />}
        <div className="min-w-0">
          <SheetTitle className="truncate font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
            {person?.name}&apos;s salary
          </SheetTitle>
          <SheetDescription className="mt-0.5 text-[13.5px] text-ink-soft">
            {person?.role}
          </SheetDescription>
        </div>
      </div>

      {rows === undefined ? (
        <div className="px-6">
          <Shimmer className="h-16 w-full rounded-xl" />
        </div>
      ) : rows.length === 0 ? (
        <p className="px-6 pt-10 text-center text-[14px] text-ink-soft">
          No salary marked paid yet.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-6 border-y border-line px-6 py-5">
            <div>
              <p className="text-[12.5px] text-ink-soft">Paid in all</p>
              <p className="mt-1 font-heading text-[24px] font-semibold tracking-[-0.02em] text-ink tabular-nums">
                {formatInr(total)}
              </p>
            </div>
            <div>
              <p className="text-[12.5px] text-ink-soft">
                {rows.length === 1 ? "1 month" : `${rows.length} months`}
              </p>
              <p className="mt-1 text-[14px] text-ink">
                Since {monthName(`${first!.month}-01`)}
              </p>
            </div>
          </div>
          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto px-6">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-4 py-4"
              >
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-ink">
                    {monthName(`${r.month}-01`)}
                  </p>
                  <p className="truncate text-[12.5px] text-ink-soft">
                    Paid {paidOn(r.at)}
                    {yearOf(r.at) !== r.month.slice(0, 4)
                      ? ` ${yearOf(r.at)}`
                      : ""}
                    , by {r.by}
                  </p>
                </div>
                <p className="text-[15px] font-semibold text-ink tabular-nums">
                  {formatInr(r.amountPaise)}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Monthly salary, tap to change. Admins only ever see this. */
function Salary({
  staffId,
  paise,
  loading,
}: {
  staffId: string;
  paise: number | undefined;
  loading: boolean;
}) {
  const save = useMutation(api.attendance.setSalary);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading) return <Shimmer className="h-5 w-24 rounded-md" />;
  if (!editing)
    return (
      <button
        type="button"
        onClick={() => {
          setText(paise ? String(Math.round(paise / 100)) : "");
          setEditing(true);
        }}
        className="-mx-2 cursor-pointer rounded-lg px-2 py-1 text-left hover:bg-surface-2"
      >
        {paise ? (
          <span className="text-[14px] font-semibold text-ink tabular-nums">
            {formatInr(paise)}
            <span className="ml-1 font-normal text-ink-soft">a month</span>
          </span>
        ) : (
          <span className="text-[13.5px] text-sunflower">Add salary</span>
        )}
      </button>
    );

  async function done() {
    const rupees = Number(text.replace(/[^\d]/g, ""));
    if (!text.trim()) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      await save({ staffId, monthlyPaise: rupees * 100 });
      setEditing(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <span className="relative">
        <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[13.5px] text-ink-soft">
          ₹
        </span>
        <input
          autoFocus
          inputMode="numeric"
          value={text}
          onChange={(e) =>
            setText(e.target.value.replace(/[^\d]/g, "").slice(0, 7))
          }
          aria-label="Monthly salary in rupees"
          placeholder="15000"
          className={cn(field, "h-9 w-28 pl-6 text-[14px] tabular-nums")}
        />
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => void done()}
        className={cn(primary, "h-9 px-3")}
      >
        Save
      </button>
      <button
        type="button"
        onClick={() => setEditing(false)}
        className="h-9 cursor-pointer rounded-lg px-2 text-[13px] text-ink-soft hover:text-ink"
      >
        Cancel
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Week, month or year.                                                 */

type Period = "week" | "month" | "year";

/** Monday of the week an ISO date falls in. */
const weekStart = (iso: string) => {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((dow + 6) % 7));
};

function rangeOf(period: Period, anchor: string) {
  if (period === "week") {
    const from = weekStart(anchor);
    return { from, to: addDays(from, 6) };
  }
  if (period === "month")
    return { from: monthStart(anchor), to: monthEnd(anchor) };
  const y = anchor.slice(0, 4);
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

function step(period: Period, anchor: string, n: number) {
  if (period === "week") return addDays(weekStart(anchor), 7 * n);
  if (period === "month") return shiftMonth(monthStart(anchor), n);
  return `${Number(anchor.slice(0, 4)) + n}-01-01`;
}

function labelOf(period: Period, anchor: string) {
  const { from, to } = rangeOf(period, anchor);
  if (period === "year") return from.slice(0, 4);
  if (period === "month") return monthName(from);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return sameMonth
    ? `${Number(from.slice(8))} to ${dayMonth(to)}`
    : `${dayMonth(from)} to ${dayMonth(to)}`;
}

function PeriodNav({
  period,
  setPeriod,
  anchor,
  setAnchor,
}: {
  period: Period;
  setPeriod: (p: Period) => void;
  anchor: string;
  setAnchor: (d: string) => void;
}) {
  const day = today();
  const current = rangeOf(period, anchor).to >= day;
  const arrow =
    "grid size-9 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-xl border border-line p-1">
        {(["week", "month", "year"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={period === p}
            onClick={() => {
              setPeriod(p);
              setAnchor(day);
            }}
            className={cn(
              "h-8 cursor-pointer rounded-lg px-3.5 text-[13.5px] font-medium capitalize transition-colors",
              period === p
                ? "bg-surface-2 text-ink"
                : "text-ink-soft hover:text-ink",
            )}
          >
            {p === "week" ? "Weekly" : p === "month" ? "Monthly" : "Yearly"}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={current}
        onClick={() => setAnchor(day)}
        className={cn(outline, "disabled:opacity-40")}
      >
        This {period}
      </button>
      <button
        type="button"
        aria-label={`Previous ${period}`}
        onClick={() => setAnchor(step(period, anchor, -1))}
        className={arrow}
      >
        <ChevronLeft className="size-[18px]" />
      </button>
      <button
        type="button"
        aria-label={`Next ${period}`}
        disabled={current}
        onClick={() => setAnchor(step(period, anchor, 1))}
        className={arrow}
      >
        <ChevronRight className="size-[18px]" />
      </button>
      <h2 className="mr-3 ml-1 text-[18px] font-semibold tracking-[-0.01em] whitespace-nowrap text-ink tabular-nums">
        {labelOf(period, anchor)}
      </h2>
    </div>
  );
}

/** A year at a glance: each month, each person's days and hours. */
function YearGrid({
  rows,
  year,
  worked,
}: {
  rows: Row[] | undefined;
  year: string;
  worked: (r: Row) => number;
}) {
  const months = Array.from(
    { length: 12 },
    (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`,
  );
  const sum = (ym: string | null, id: string) => {
    const mine = (rows ?? []).filter(
      (r) => r.staffId === id && (ym === null || r.date.startsWith(ym)),
    );
    return {
      days: new Set(mine.map((r) => r.date)).size,
      ms: mine.reduce((s, r) => s + worked(r), 0),
    };
  };
  const thisMonth = today().slice(0, 7);
  return (
    <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[640px] table-fixed border-collapse text-left">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={cn(th, "w-[16%]")}>
              Month
            </th>
            {employees.map((e) => (
              <th key={e.id} scope="col" className={cn(th, "text-right")}>
                {e.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows === undefined
            ? [0, 1, 2].map((i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <td colSpan={employees.length + 1} className="px-4 py-3">
                    <Shimmer className="h-6 rounded-md" />
                  </td>
                </tr>
              ))
            : months
                .filter((ym) => ym <= thisMonth)
                .map((ym) => (
                  <tr
                    key={ym}
                    className="border-b border-line hover:bg-surface"
                  >
                    <td className={cn(cell, "font-medium text-ink")}>
                      {monthName(`${ym}-01`, false)}
                    </td>
                    {employees.map((e) => {
                      const t = sum(ym, e.id);
                      return (
                        <td
                          key={e.id}
                          className={cn(
                            cell,
                            "text-right tabular-nums",
                            t.days ? "text-ink" : "text-ink-soft/40",
                          )}
                        >
                          {t.days ? `${t.days}d, ${hours(t.ms)}` : "–"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
          {rows !== undefined && (
            <tr className="bg-surface">
              <td className={cn(cell, "font-semibold text-ink")}>Total</td>
              {employees.map((e) => {
                const t = sum(null, e.id);
                return (
                  <td
                    key={e.id}
                    className={cn(
                      cell,
                      "text-right font-semibold text-ink tabular-nums",
                    )}
                  >
                    {t.days ? `${t.days}d, ${hours(t.ms)}` : "–"}
                  </td>
                );
              })}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
