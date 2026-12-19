"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { Doc } from "@/convex/_generated/dataModel";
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
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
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
      <PageHeader className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <PageTitle>People and attendance</PageTitle>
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
      <section aria-label="Team" className="mt-9">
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
                  "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
                  on
                    ? "border-line bg-surface-2 text-ink"
                    : "border-transparent text-ink-soft hover:text-ink",
                )}
              >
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
                    const live = open && r.date >= dayBefore(day);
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

const dayBefore = (iso: string) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);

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
    <section aria-label="Team today" className="border-b border-line py-9">
      <h2 className="mb-2 text-[15px] font-semibold text-ink">Team today</h2>
      <ul className="divide-y divide-line">
        {employees.map((e) => {
          const s = status?.[e.id];
          const isIn = s != null && s.clockOut === null;
          return (
            <li
              key={e.id}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 py-4 sm:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.6fr)_auto]"
            >
              <StaffAvatar member={e} size={44} />
              {admin ? (
                <button
                  type="button"
                  onClick={() => setLedger(e.id)}
                  title={`${e.name}'s salary history`}
                  className="min-w-0 cursor-pointer text-left"
                >
                  <p className="truncate text-[15.5px] font-semibold text-ink underline-offset-4 hover:underline">
                    {e.name}
                  </p>
                  <p className="truncate text-[13px] text-ink-soft">{e.role}</p>
                </button>
              ) : (
                <div className="min-w-0">
                  <p className="truncate text-[15.5px] font-semibold text-ink">
                    {e.name}
                  </p>
                  <p className="truncate text-[13px] text-ink-soft">{e.role}</p>
                </div>
              )}

              <div className="col-start-2 row-start-2 min-w-0 sm:col-start-auto sm:row-start-auto">
                {admin && (
                  <Salary
                    staffId={e.id}
                    paise={pay?.[e.id]}
                    loading={pay === undefined}
                  />
                )}
              </div>

              <p
                className={cn(
                  "col-span-2 col-start-2 row-start-3 truncate text-[13.5px] tabular-nums sm:col-span-1 sm:col-start-auto sm:row-start-auto",
                  isIn ? "text-lawn" : s ? "text-ink" : "text-ink-soft",
                )}
              >
                {status === undefined
                  ? ""
                  : isIn
                    ? `In since ${clockTime(s.clockIn)}${s.date !== day ? " yesterday" : ""}, ${hours(now - s.clockIn)}`
                    : s
                      ? `${clockTime(s.clockIn)} to ${clockTime(s.clockOut!)}, ${hours(s.clockOut! - s.clockIn)}`
                      : "Not in yet"}
              </p>

              <div className="col-start-3 row-start-1 sm:col-start-auto sm:row-start-auto">
                {admin &&
                  paid !== undefined &&
                  (paid.paid[e.id] ? (
                    <span
                      title={`Marked by ${paid.paid[e.id].by}`}
                      className="inline-flex h-10 min-w-32 items-center justify-center gap-1.5 text-[13.5px] font-medium text-lawn"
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
                      className={cn(primary, "h-10 min-w-32 px-4")}
                    >
                      Salary paid
                    </button>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>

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
