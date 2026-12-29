"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Cat, Dog, DoorOpen, Phone, Warehouse } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { HeaderTools } from "@/components/app/header-tools";
import { errorText } from "@/lib/convex-error";
import {
  addDays,
  dayMonth,
  diffDays,
  relativeDay,
  stayLabel,
  today,
} from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { useKept } from "@/lib/kept";
import { cn } from "@/lib/utils";
import { Shimmer, button, formatPhone } from "../kit";
import { PageHeader, PageTitle } from "../page-header";
import { Pills } from "../pills";

type Board = FunctionReturnType<typeof api.today.board>;
type Stay = Board["here"][number];

type Tab = "today" | "early";
const TABS: readonly Tab[] = ["today", "early"];
type Side = "in" | "out";
const SIDES: readonly Side[] = ["in", "out"];

const names = (list: string[]) =>
  list.length < 2
    ? (list[0] ?? "")
    : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

/**
 * Two lists: who checks out today (anyone overdue sits here too, on top), and
 * everyone else staying, for when a parent comes early.
 */
export function Checkouts() {
  const day = today();
  const board = useQuery(api.today.board, { date: day });
  const kennels = useQuery(api.rooms.board, { from: day, to: day });
  const money = useQuery(api.payments.balances, {});
  const [tab, setTab] = useKept<Tab>("checkouts", "today", TABS);
  const [side, setSide] = useKept<Side>("checkinout", "in", SIDES);
  const [inTab, setInTab] = useKept<Tab>("checkins", "today", TABS);
  // Booked for a later day, for a parent who turns up before their date.
  const ahead = useQuery(api.bookings.list, {
    from: addDays(day, 1),
    to: addDays(day, 60),
  });
  const soon = useMemo(
    () =>
      ahead?.filter(
        (s) => s.status === "booked" && s.checkIn > day && !s.unpaid,
      ),
    [ahead, day],
  );
  const [asking, setAsking] = useState<Stay | null>(null);

  const piles = useMemo(() => {
    if (!board) return undefined;
    const by = (a: Stay, b: Stay) => a.checkOut.localeCompare(b.checkOut);
    return {
      coming: [...board.arriving].sort((a, b) =>
        a.checkIn.localeCompare(b.checkIn),
      ),
      today: board.here.filter((s) => s.checkOut <= day).sort(by),
      early: board.here.filter((s) => s.checkOut > day).sort(by),
      late: board.here.filter((s) => s.checkOut < day),
      gone: board.wentHome,
    };
  }, [board, day]);

  const kennelOf = useMemo(() => {
    const name = new Map(
      (kennels?.rooms ?? []).map((r) => [r._id as string, r.name]),
    );
    return (s: Stay) => [
      ...new Set(
        (s.rooms ?? []).flatMap((r) => name.get(r.roomId as string) ?? []),
      ),
    ];
  }, [kennels]);
  const dueOf = useMemo(() => {
    const left = new Map(
      (money ?? []).flatMap((m) =>
        "bookingId" in m ? [[m.bookingId as string, m.leftPaise] as const] : [],
      ),
    );
    return (s: Stay) => left.get(s._id as string);
  }, [money]);

  const coming = side === "in";
  const earlyIn = coming && inTab === "early";
  const rows = coming
    ? inTab === "early"
      ? soon
      : piles?.coming
    : piles?.[tab];
  const pets = (list: Stay[]) => list.reduce((n, s) => n + s.pets.length, 0);
  const due = piles ? pets(piles.today) - pets(piles.late) : 0;
  const late = piles ? pets(piles.late) : 0;
  const inLate = piles ? pets(piles.coming.filter((s) => s.checkIn < day)) : 0;
  const inToday = piles ? pets(piles.coming) - inLate : 0;

  return (
    <main className="mx-auto w-full max-w-[1180px] px-5 pt-4 pb-28 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <PageTitle>Check in / out</PageTitle>
          <Pills
            label="Check in or check out"
            value={side}
            onChange={setSide}
            options={[
              { value: "in", label: "Check in", count: piles?.coming.length },
              {
                value: "out",
                label: "Check out",
                count: piles?.today.length,
              },
            ]}
          />
        </div>
        <div className="flex items-center gap-2">
          <HeaderTools />
        </div>
      </PageHeader>

      <div className="mt-7 max-w-[640px]">
        {piles === undefined ? (
          <Shimmer className="h-12 w-80 rounded-xl" />
        ) : (
          <>
            <p className="font-heading text-[30px] leading-[1.12] font-semibold tracking-[-0.03em] text-ink sm:text-[38px]">
              {coming ? (
                inToday === 0 ? (
                  "Nobody arrives today."
                ) : (
                  <>
                    <span className="text-sunflower tabular-nums">
                      {inToday}
                    </span>{" "}
                    {inToday === 1 ? "pet arrives" : "pets arrive"} today.
                  </>
                )
              ) : due === 0 ? (
                "Nobody goes home today."
              ) : (
                <>
                  <span className="text-sunflower tabular-nums">{due}</span>{" "}
                  {due === 1 ? "pet goes" : "pets go"} home today.
                </>
              )}
            </p>
            <p className="mt-2 -rotate-1 font-hand text-[24px] leading-none text-ink-soft">
              {coming
                ? inLate > 0
                  ? `${inLate} booked earlier and not here yet`
                  : "everyone expected so far has come"
                : late > 0
                  ? `${late} should have left already`
                  : piles.gone.length > 0
                    ? `${pets(piles.gone)} already waved goodbye`
                    : "nobody is running late"}
            </p>
          </>
        )}
      </div>

      {coming && (
        <Pills
          label="Which check ins"
          className="mt-7"
          value={inTab}
          onChange={setInTab}
          options={[
            { value: "today", label: "Today", count: piles?.coming.length },
            { value: "early", label: "Early check in", count: soon?.length },
          ]}
        />
      )}
      {!coming && (
        <Pills
          label="Which check outs"
          className="mt-7"
          value={tab}
          onChange={setTab}
          options={[
            { value: "today", label: "Today", count: piles?.today.length },
            {
              value: "early",
              label: "Early check out",
              count: piles?.early.length,
            },
          ]}
        />
      )}

      <div className="mt-6">
        {rows === undefined ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Shimmer key={i} className="h-[210px] rounded-3xl" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="text-[15px] text-ink-soft">
            {coming
              ? earlyIn
                ? "No one is booked for the days ahead."
                : "No one is booked to arrive today."
              : tab === "today"
                ? "No one is due to leave today."
                : "No one else is staying right now."}
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((s) => (
              <li key={s._id} className="min-w-0">
                <Card
                  s={s}
                  day={day}
                  mode={earlyIn ? "soon" : coming ? "in" : tab}
                  kennels={kennelOf(s)}
                  left={dueOf(s)}
                  onOut={() => setAsking(s)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <Sure
        s={asking}
        left={asking ? dueOf(asking) : undefined}
        day={day}
        coming={coming}
        onClose={() => setAsking(null)}
      />
    </main>
  );
}

function Card({
  s,
  day,
  mode,
  kennels,
  left,
  onOut,
}: {
  s: Stay;
  day: string;
  mode: "in" | "soon" | Tab;
  kennels: string[];
  left: number | null | undefined;
  onOut: () => void;
}) {
  const arriving = mode === "in" || mode === "soon";
  const edge = arriving ? s.checkIn : s.checkOut;
  const lateBy = diffDays(edge, day);
  // "yesterday" reads better small; a date keeps its capitals.
  const when = relativeDay(edge, day);
  const due = /\d/.test(when) ? when : when.toLowerCase();
  return (
    <div className="flex h-full flex-col rounded-3xl border border-white/10 bg-white/[0.05] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl">
      <p className="font-heading text-[20px] leading-tight font-semibold tracking-[-0.015em] text-ink">
        {s.customer.name}
      </p>
      {s.customer.phone && (
        <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink-soft tabular-nums">
          <Phone className="size-3.5" strokeWidth={1.75} />
          {formatPhone(s.customer.phone)}
        </p>
      )}

      <ul className="mt-3.5 grid gap-1.5">
        {s.pets.map((p) => {
          const Kind = p.species === "cat" ? Cat : Dog;
          return (
            <li key={p._id} className="flex items-center gap-2 text-[14.5px]">
              <Kind
                className="size-4 shrink-0 text-sunflower"
                strokeWidth={1.75}
              />
              <span className="font-medium text-ink">{p.name}</span>
              {p.breed && (
                <span className="truncate text-ink-soft">{p.breed}</span>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-4 grid gap-1.5 border-t border-white/10 pt-3.5 text-[13.5px] text-ink-soft">
        <p className="flex items-center gap-2">
          <Warehouse className="size-4 shrink-0" strokeWidth={1.75} />
          {kennels.length > 0 ? names(kennels) : "No kennel on record"}
        </p>
        <p className="flex items-center gap-2">
          <DoorOpen className="size-4 shrink-0" strokeWidth={1.75} />
          <span>
            {arriving ? "Comes" : "Came"} {dayMonth(s.checkIn)}, leaves{" "}
            <span className="font-medium text-ink">{dayMonth(s.checkOut)}</span>
            ,{" "}
            {stayLabel(s.checkIn, s.checkOut, s.service.unit)
              .split(", ")
              .at(-1)}
          </span>
        </p>
        {lateBy > 0 && (
          <p className="font-medium text-terracotta">
            Was due {arriving ? "in" : "out"} {due}
          </p>
        )}
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        <Owed left={left} />
        <button
          type="button"
          onClick={onOut}
          className={arriving ? button.primary : button.go}
        >
          {mode === "soon"
            ? "Early check in"
            : mode === "in"
              ? "Check in"
              : mode === "early"
                ? "Early check out"
                : "Check out"}
        </button>
      </div>
    </div>
  );
}

/** What is still to pay on the stay, as a small pill. */
function Owed({ left }: { left: number | null | undefined }) {
  if (left === undefined || left === null) return <span />;
  return (
    <span
      className={cn(
        "rounded-full px-3 py-1.5 text-[13px] font-medium",
        left > 0 ? "bg-terracotta/15 text-terracotta" : "bg-lawn/15 text-lawn",
      )}
    >
      {left > 0 ? `${formatInr(left)} to pay` : "Paid in full"}
    </span>
  );
}

/** One press, then one confirm. */
function Sure({
  s,
  left,
  day,
  coming,
  onClose,
}: {
  day: string;
  coming: boolean;
  s: Stay | null;
  left: number | null | undefined;
  onClose: () => void;
}) {
  const checkOut = useMutation(api.bookings.checkOut);
  const checkIn = useMutation(api.bookings.checkIn);
  const [busy, setBusy] = useState(false);
  const who = s ? names(s.pets.map((p) => p.name)) : "";
  return (
    <Dialog open={!!s} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-md">
        <DialogHeader className="mb-5">
          <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
            {coming ? "Check in" : "Check out"} {who}?
          </DialogTitle>
          <DialogDescription className="text-[14px] text-ink-soft">
            {coming && s && s.checkIn > day
              ? `Booked from ${dayMonth(s.checkIn)}, coming early. `
              : ""}
            {coming ? "They will show as staying from now. " : ""}
            {!coming && s && s.checkOut > day
              ? `Booked till ${dayMonth(s.checkOut)}, leaving early. `
              : ""}
            {left ? `${formatInr(left)} is still to pay on this stay. ` : ""}
            {coming ? "" : "This action can't be undone."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={button.quiet}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            className={coming ? button.primary : button.go}
            onClick={async () => {
              if (!s) return;
              setBusy(true);
              try {
                if (coming) await checkIn({ bookingId: s._id });
                else await checkOut({ bookingId: s._id });
                toast(`${who} checked ${coming ? "in" : "out"}`);
                onClose();
              } catch (err) {
                toast.error(errorText(err));
              }
              setBusy(false);
            }}
          >
            {coming ? "Check in" : "Check out"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
