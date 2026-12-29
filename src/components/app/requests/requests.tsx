"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Cat,
  Check,
  Copy,
  Dog,
  Moon,
  Sun,
  UserRound,
  Waves,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { PLANS, coreVaccine } from "@/convex/lib/bookingForm";
import { BOARD_SIZES, type BoardSize } from "@/convex/lib/prices";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { Pills } from "../pills";
import { dayMonth, relativeDay, shortDay, stayLabel, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { PageHeader, PageTitle } from "../page-header";
import { useKept } from "@/lib/kept";
import { HeaderTools } from "@/components/app/header-tools";
import { Choice, Shimmer, button, formatPhone } from "../kit";
import { dayOf, outline, timeLabel } from "../enquiries/shared";

type Request = FunctionReturnType<typeof api.bookingRequests.board>[number];
type Status = Request["status"];
const STATUSES: readonly Status[] = ["new", "accepted", "declined"];

const TABS: { value: Status; label: string }[] = [
  { value: "new", label: "New" },
  { value: "accepted", label: "Accepted" },
  { value: "declined", label: "Turned down" },
];

const names = (list: string[]) =>
  list.length < 2
    ? (list[0] ?? "")
    : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

/** "Boarding 28 Dec to 30 Dec, 2 nights". One line per thing they asked for. */
function wants(r: Request): string[] {
  if (r.kind === "profile") return ["Details only, no dates"];
  const { boarding: b, daycare: c, pool: s } = r.want;
  return [
    b && `Boarding ${stayLabel(b.from, b.to, "night")}`,
    c &&
      `Day care ${c.dates.length === 1 ? shortDay(c.dates[0]) : `${c.dates.length} days from ${dayMonth(c.dates[0])}`}`,
    s && `Pool ${shortDay(s.date)}, ${timeLabel(s.time)}`,
  ].filter((x): x is string => !!x);
}

/** What came in through the booking link, for the owners to accept or not. */
export function Requests() {
  const [tab, setTab] = useKept<Status>("requests", "new", STATUSES);
  const [openId, setOpenId] = useState<string | null>(null);
  // All three piles, so the boxes at the top can count them.
  const piles: Record<Status, Request[] | undefined> = {
    new: useQuery(api.bookingRequests.board, { status: "new" }),
    accepted: useQuery(api.bookingRequests.board, { status: "accepted" }),
    declined: useQuery(api.bookingRequests.board, { status: "declined" }),
  };
  const rows = piles[tab];
  const open = rows?.find((r) => r._id === openId);
  const waiting = piles.new;

  // The tick on a card opens the request straight at the accept steps.
  const [accepting, setAccepting] = useState(false);
  const decline = useMutation(api.bookingRequests.decline);
  // The cross on a card asks first: a turned down request stays turned down.
  const [refusing, setRefusing] = useState<Request | null>(null);
  const [refusingBusy, setRefusingBusy] = useState(false);
  const turnDown = (r: Request) => {
    setRefusingBusy(true);
    return decline({ id: r._id })
      .then(() => {
        toast(`${r.owner.name}'s request turned down`);
        setRefusing(null);
      })
      .catch((e) => toast.error(errorText(e)))
      .finally(() => setRefusingBusy(false));
  };
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    // The parents' address, even when this is opened from the team's one.
    const base = window.location.origin.replace("//admin.", "//parent.");
    try {
      await navigator.clipboard.writeText(`${base}/book`);
      setCopied(true);
      toast.success("Booking link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy the link. Try again.");
    }
  };

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Booking requests</PageTitle>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copy}
            className={cn(outline, "h-10 rounded-xl px-3.5")}
          >
            {copied ? (
              <Check className="size-4" />
            ) : (
              <Copy className="size-4" />
            )}
            {copied ? "Copied" : "Copy the booking link"}
          </button>
          <HeaderTools />
        </div>
      </PageHeader>

      {/* One sentence says where things stand. */}
      <div className="mt-7 max-w-[640px]">
        {waiting === undefined ? (
          <Shimmer className="h-12 w-80 rounded-xl" />
        ) : (
          <>
            <p className="font-heading text-[30px] leading-[1.12] font-semibold tracking-[-0.03em] text-ink sm:text-[38px]">
              {waiting.length === 0 ? (
                "Every request has an answer."
              ) : (
                <>
                  <span className="text-sunflower tabular-nums">
                    {waiting.length}
                  </span>{" "}
                  {waiting.length === 1 ? "family is" : "families are"} waiting
                  for a yes.
                </>
              )}
            </p>
            <p className="mt-2 -rotate-1 font-hand text-[24px] leading-none text-ink-soft">
              {waitNote(waiting)}
            </p>
          </>
        )}
      </div>

      <Pills
        label="Which requests"
        className="mt-9"
        value={tab}
        onChange={setTab}
        options={TABS.map((t) => ({
          ...t,
          count: piles[t.value]?.length,
        }))}
      />

      <div className="mt-6">
        {rows === undefined ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Shimmer className="h-[190px] rounded-2xl" />
            <Shimmer className="h-[190px] rounded-2xl" />
          </div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center">
            <p className="-rotate-2 font-hand text-[32px] leading-none text-ink">
              {tab === "new" ? "nobody waiting, all clear" : "nothing here yet"}
            </p>
            {tab === "new" && (
              <p className="mx-auto mt-4 max-w-[38ch] text-[14.5px] text-ink-soft">
                Bookings parents ask for with the link show up here.
              </p>
            )}
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => (
              <li key={r._id} className="min-w-0">
                <Ticket
                  r={r}
                  onOpen={() => {
                    setAccepting(false);
                    setOpenId(r._id);
                  }}
                  onYes={() => {
                    setAccepting(true);
                    setOpenId(r._id);
                  }}
                  onNo={() => setRefusing(r)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <Sure
        open={!!refusing}
        title={`Turn down ${refusing?.owner.name ?? "this"}'s request?`}
        yes="Turn down"
        danger
        busy={refusingBusy}
        onYes={() => refusing && void turnDown(refusing)}
        onClose={() => setRefusing(null)}
      />

      <Sheet
        open={open !== undefined}
        onOpenChange={(v) => !v && setOpenId(null)}
      >
        <SheetContent className="w-full gap-0 overflow-hidden border-line bg-app p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[520px]">
          {open && (
            <Detail
              key={open._id}
              r={open}
              accepting={accepting}
              onDone={() => setOpenId(null)}
            />
          )}
        </SheetContent>
      </Sheet>
    </main>
  );
}

/** One last ask before a request is accepted or turned down. */
function Sure({
  open,
  title,
  yes,
  danger,
  busy,
  onYes,
  onClose,
}: {
  open: boolean;
  title: string;
  yes: string;
  danger?: boolean;
  busy: boolean;
  onYes: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-md">
        <DialogHeader className="mb-5">
          <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
            {title}
          </DialogTitle>
          <DialogDescription className="text-[14px] text-ink-soft">
            This action can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={button.quiet}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onYes}
            className={danger ? button.danger : button.primary}
          >
            {yes}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** The handwritten line beside the big count. */
function waitNote(rows: Request[]): string {
  if (rows.length === 0) return "all answered, nice work";
  const oldest = Math.min(...rows.map((r) => r._creationTime));
  const days = Math.floor((Date.now() - oldest) / 86_400_000);
  const pets = plural(
    rows.reduce((n, r) => n + r.pets.length, 0),
    "pet",
  );
  if (days >= 1)
    return `${pets} in all, the oldest has waited ${plural(days, "day")}`;
  return `${pets} in all, every one came in today`;
}

/** The first pet's photo, or their initial. */
function Face({ r, size }: { r: Request; size: string }) {
  const url = r.pictures.find((p) => p.kind === "photo" && p.url)?.url;
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      className={cn(
        "shrink-0 rounded-full border border-line object-cover",
        size,
      )}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-sunflower/15 font-heading font-semibold text-sunflower",
        size,
      )}
    >
      {(r.pets[0]?.name ?? "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

/** "3 yrs" or "7 months", from a birthday. */
function ageOf(born: string): string {
  const [y, m] = born.split("-").map(Number);
  const [ty, tm] = today().split("-").map(Number);
  const months = Math.max(0, (ty - y) * 12 + (tm - m));
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"}`;
  const yrs = Math.floor(months / 12);
  return `${yrs} ${yrs === 1 ? "yr" : "yrs"}`;
}

/** Each thing they asked for, as a start and an end with what lies between. */
function asks(r: Request) {
  if (r.kind === "profile")
    return [{ Icon: UserRound, what: "Details only", a: "No dates yet" }];
  const { boarding: b, daycare: c, pool: s } = r.want;
  return [
    b && {
      Icon: Moon,
      what: "Boarding",
      a: dayMonth(b.from),
      b: dayMonth(b.to),
      mid: stayLabel(b.from, b.to, "night").split(", ").at(-1),
    },
    c && {
      Icon: Sun,
      what: "Day care",
      a: dayMonth(c.dates[0]),
      b: c.dates.length > 1 ? dayMonth(c.dates.at(-1)!) : undefined,
      mid: c.dates.length > 1 ? `${c.dates.length} days` : undefined,
    },
    s && {
      Icon: Waves,
      what: "Pool",
      a: `${dayMonth(s.date)}, ${timeLabel(s.time)}`,
    },
  ].filter((x) => !!x) as {
    Icon: typeof Moon;
    what: string;
    a: string;
    b?: string;
    mid?: string;
  }[];
}

/** One request, as a ticket: who, what they asked for, and how they pay. */
function Ticket({
  r,
  onOpen,
  onYes,
  onNo,
}: {
  r: Request;
  onOpen: () => void;
  onYes: () => void;
  onNo: () => void;
}) {
  const fresh = r.status === "new";
  const paid = r.paidPaise
    ? `Prepaid ₹${(r.paidPaise / 100).toLocaleString("en-IN")}`
    : r.pay === "now"
      ? "Chose prepaid, not paid yet"
      : // Older requests never chose: nothing was paid, so it is at the lounge.
        r.kind === "profile"
        ? ""
        : "Pays at the lounge";
  return (
    <div className="relative h-full">
      {fresh && (
        <span className="absolute top-4 right-4 z-[1] flex gap-1.5">
          <button
            type="button"
            onClick={onNo}
            aria-label={`Turn down ${r.owner.name}'s request`}
            title="Turn down"
            className="grid size-9 cursor-pointer place-items-center rounded-full border border-white/15 bg-white/[0.08] text-ink-soft hover:border-terracotta/60 hover:text-terracotta"
          >
            <X className="size-4" />
          </button>
          <button
            type="button"
            onClick={onYes}
            aria-label={`Accept ${r.owner.name}'s request`}
            title="Accept"
            className="grid size-9 cursor-pointer place-items-center rounded-full bg-lawn text-white hover:bg-[#449c40]"
          >
            <Check className="size-4" strokeWidth={2.5} />
          </button>
        </span>
      )}
      <button
        type="button"
        onClick={onOpen}
        className="group flex h-full w-full cursor-pointer flex-col rounded-3xl border border-white/10 bg-white/[0.05] text-left backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-sunflower/60 active:translate-y-0"
      >
        <span
          className={cn(
            "flex items-center gap-3 px-4 pt-4",
            fresh && "pr-[100px]",
          )}
        >
          <Face r={r} size="size-11 text-[17px]" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-heading text-[18px] leading-tight font-semibold tracking-[-0.015em] text-ink">
              {r.owner.name}
            </span>
            <span className="block truncate text-[13.5px] text-ink-soft">
              <span className="tabular-nums">{formatPhone(r.phone)}</span>
              {r.known ? ", regular" : ", new"}
            </span>
          </span>
        </span>

        {/* Who is coming: one quiet tile a pet, facts as small tags. */}
        <span className="mt-3.5 grid gap-2 px-4">
          {r.pets.map((p, i) => {
            const Kind = p.species === "dog" ? Dog : Cat;
            const age = p.birthDate ? ageOf(p.birthDate) : "";
            const about = [
              p.breed,
              p.sex,
              !/^0 /.test(age) && age,
              p.weightBand ?? (p.weightKg && `${p.weightKg} kg`),
              p.neutered === "yes" && "neutered",
              p.diet && { veg: "Veg", nonveg: "Non-veg", egg: "Egg" }[p.diet],
            ].filter(Boolean) as string[];
            const care = [
              p.allergies &&
                !/^(none|no|nil|na|n\/a)\.?$/i.test(p.allergies.trim()) &&
                `Allergy: ${p.allergies}`,
              p.meds.length > 0 &&
                `On ${p.meds.map((m) => m.name).join(", ")}`,
            ].filter(Boolean);
            return (
              <span
                key={i}
                className="grid gap-2 rounded-2xl bg-white/[0.045] px-3 py-2.5"
              >
                <span className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sunflower/14 text-sunflower">
                    <Kind className="size-4" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
                    {p.name}
                  </span>
                  <span className="shrink-0 text-[12px] font-medium tracking-wide text-ink-soft uppercase">
                    {p.species === "dog" ? "Dog" : "Cat"}
                  </span>
                </span>
                {about.length > 0 && (
                  <span className="flex flex-wrap gap-1.5">
                    {about.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-white/[0.07] px-2 py-[3px] text-[12px] leading-none whitespace-nowrap text-ink-soft inline-block first-letter:uppercase"
                      >
                        {t}
                      </span>
                    ))}
                  </span>
                )}
                {care.length > 0 && (
                  <span className="text-[12.5px] leading-snug text-terracotta">
                    {care.join(". ")}
                  </span>
                )}
              </span>
            );
          })}
        </span>

        <span className="mt-4 grid gap-3 px-4">
          {asks(r).map((x) => (
            <span key={x.what} className="grid gap-1.5">
              <span className="flex items-center gap-1.5 text-[12.5px] text-ink-soft">
                <x.Icon className="size-3.5" strokeWidth={1.75} />
                {x.what}
              </span>
              <span className="flex items-center gap-2 text-[15px] font-medium text-ink tabular-nums">
                {x.a}
                {x.b && (
                  <>
                    {/* A line each side of the label, so nothing has to hide the line. */}
                    <span className="h-px min-w-4 flex-1 bg-white/15" />
                    {x.mid && (
                      <span className="text-[12px] font-normal whitespace-nowrap text-ink-soft">
                        {x.mid}
                      </span>
                    )}
                    {x.mid && (
                      <span className="h-px min-w-4 flex-1 bg-white/15" />
                    )}
                    {x.b}
                  </>
                )}
              </span>
            </span>
          ))}
        </span>

        {/* The tear line, with what's owed on one side and when they asked on the other. */}
        <span className="mt-auto flex items-end justify-between gap-3 px-4 pt-4 pb-3.5">
          <span className="block w-full border-t border-dashed border-line pt-3">
            <span className="flex items-end justify-between gap-3">
              <span
                className={cn(
                  "rounded-full px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap",
                  !paid && "hidden",
                  r.paidPaise
                    ? "bg-lawn/14 text-lawn"
                    : r.pay === "now"
                      ? "bg-terracotta/14 text-terracotta"
                      : "bg-sunflower/14 text-sunflower",
                )}
              >
                {paid}
              </span>
              <span className="-rotate-2 font-hand text-[21px] leading-none whitespace-nowrap text-ink-soft group-hover:text-sunflower">
                {relativeDay(dayOf(r._creationTime)).toLowerCase()}
              </span>
            </span>
          </span>
        </span>
      </button>
    </div>
  );
}

function Detail({
  r,
  accepting,
  onDone,
}: {
  r: Request;
  /** Opened from the tick on the card: go straight to the accept steps. */
  accepting?: boolean;
  onDone: () => void;
}) {
  const accept = useMutation(api.bookingRequests.accept);
  const decline = useMutation(api.bookingRequests.decline);
  const remove = useMutation(api.bookingRequests.remove);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  // Accepting a visit walks through kennels and a last check first.
  const [onboard, setOnboard] = useState(
    () =>
      !!accepting &&
      r.status === "new" &&
      r.kind !== "profile" &&
      // A dog staying the night with no size yet needs that picked first.
      !r.pets.some(
        (p, i) =>
          p.species === "dog" &&
          (r.want.boarding?.pets.includes(i) ?? false) &&
          !r.sizes[i],
      ),
  );
  const [sizes, setSizes] = useState<(BoardSize | null)[]>(r.sizes);
  const { boarding: b, daycare: c, pool: s } = r.want;
  const o = r.owner;
  const who = (list: number[]) => names(list.map((i) => r.pets[i].name));
  const pic = (pet: number, kind: "photo") =>
    r.pictures.find((p) => p.pet === pet && p.kind === kind)?.url;
  // Boarding is priced by size, so dogs that stay the night need one.
  const sized = (i: number) =>
    r.pets[i].species === "dog" && (b?.pets.includes(i) ?? false);
  const unsized = r.pets.findIndex((_, i) => sized(i) && !sizes[i]);
  const start = [b?.from, s?.date, ...(c?.dates ?? [])]
    .filter((x): x is string => !!x)
    .sort()[0];

  const run = async (work: () => Promise<unknown>, done: () => void) => {
    setBusy(true);
    try {
      await work();
      done();
      onDone();
    } catch (err) {
      toast.error(errorText(err));
      setBusy(false);
    }
  };
  const yes = (kennels?: (Id<"rooms"> | null)[]) =>
    run(
      () => accept({ id: r._id, sizes, kennels }),
      () =>
        toast(
          r.kind === "profile"
            ? `${o.name} saved in Customers`
            : `${names(r.pets.map((p) => p.name))} booked. The bill is still to pay.`,
        ),
    );
  const no = () =>
    run(
      () => decline({ id: r._id }),
      () => toast(`${o.name}'s request turned down`),
    );
  // Accept and Turn down both ask once more: neither can be taken back.
  const [sure, setSure] = useState<
    { kind: "no" } | { kind: "yes"; kennels?: (Id<"rooms"> | null)[] } | null
  >(null);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-4 border-b border-line px-6 pt-6 pr-14 pb-5">
        <Face r={r} size="size-14 text-[22px]" />
        <div className="min-w-0">
          <SheetTitle className="font-heading text-[26px] leading-tight font-semibold tracking-[-0.025em] text-ink">
            {names(r.pets.map((p) => p.name))}
          </SheetTitle>
          <SheetDescription className="mt-0.5 text-[14px] text-ink-soft">
            {r.known
              ? `This number is ${r.known}'s in Customers. New details go on their record.`
              : "New customer"}
          </SheetDescription>
          <p className="mt-1.5 font-hand text-[20px] leading-none text-sunflower">
            asked {relativeDay(dayOf(r._creationTime)).toLowerCase()}
          </p>
        </div>
      </div>

      {onboard ? (
        <Onboard
          r={r}
          busy={busy}
          onBack={() => setOnboard(false)}
          onAccept={(kennels) => setSure({ kind: "yes", kennels })}
        />
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-6">
            <div className="grid gap-8">
              {r.pay && (
                <Part title="Payment">
                  <Row
                    a="Wants to"
                    b={
                      r.paidPaise
                        ? `Paid ₹${(r.paidPaise / 100).toLocaleString("en-IN")} online`
                        : r.pay === "now"
                          ? "Pay now, online. Not paid yet: send the pay link."
                          : r.pay === "dropoff"
                            ? "Pay at drop-off"
                            : "Pay at pick-up"
                    }
                  />
                </Part>
              )}
              {b && (
                <Part title="Boarding">
                  <Row a="For" b={who(b.pets)} />
                  <Row
                    a="Drop-off"
                    b={`${shortDay(b.from)}, ${timeLabel(b.inTime)}`}
                  />
                  <Row
                    a="Pick-up"
                    b={`${shortDay(b.to)}, ${timeLabel(b.outTime)}`}
                  />
                  <Row a="Stay" b={stayLabel(b.from, b.to, "night")} />
                  {b.pickup && <Row a="From home" b="Wants us to pick up" />}
                </Part>
              )}
              {c && (
                <Part title="Day care">
                  <Row a="For" b={who(c.pets)} />
                  <Row a="Days" b={c.dates.map(shortDay).join("; ")} />
                  <Row
                    a="Plan"
                    b={`${PLANS.find((x) => x.value === c.plan)!.label}, from ${timeLabel(c.time)}`}
                  />
                  {c.pickup && <Row a="From home" b="Wants us to pick up" />}
                </Part>
              )}
              {s && (
                <Part title="Pool">
                  <Row a="For" b={who(s.pets)} />
                  <Row
                    a="When"
                    b={`${shortDay(s.date)}, ${timeLabel(s.time)}`}
                  />
                </Part>
              )}
              <Part title="Parent">
                <Row a="Name" b={o.name} />
                <Row a="Phone" b={formatPhone(r.phone)} />
                <Row
                  a="Emergency"
                  b={`${o.emergencyName}, ${formatPhone(o.emergencyPhone)}`}
                />
                <Row
                  a="Address"
                  b={`${o.address}, ${o.city}, ${o.state} ${o.pincode}`}
                />
                <Row
                  a="Terms"
                  b={`Agreed on ${shortDay(dayOf(r._creationTime))}`}
                />
                {r.idUrl && <Pic url={r.idUrl} text="ID" />}
              </Part>
              {r.pets.map((p, i) => (
                <Part key={i} title={p.name}>
                  <Row
                    a={p.species === "dog" ? "Dog" : "Cat"}
                    b={[
                      p.breed,
                      p.sex,
                      p.neutered === "yes" && "neutered",
                      p.neutered === "no" && "not neutered",
                      p.weightBand ?? (p.weightKg && `${p.weightKg} kg`),
                      p.adopted && "adopted",
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  />
                  {p.birthDate && (
                    <Row
                      a="Born"
                      b={`${dayMonth(p.birthDate)} ${p.birthDate.slice(0, 4)}`}
                    />
                  )}
                  {(
                    [
                      ["Rabies", p.rabiesOn],
                      [coreVaccine(p.species), p.coreOn],
                      ["Corona", p.coronaOn],
                      ["Kennel cough", p.kennelCoughOn],
                      ["Dewormed", p.dewormedOn],
                    ] as const
                  ).map(
                    ([a, d]) =>
                      d && (
                        <Row
                          key={a}
                          a={a}
                          b={`${dayMonth(d)} ${d.slice(0, 4)}`}
                        />
                      ),
                  )}
                  {p.tick && <Row a="Ticks" b={p.tick} />}
                  {p.diet && (
                    <Row
                      a="Eats"
                      b={
                        { veg: "Veg", egg: "Veg and eggs", nonveg: "Non-veg" }[
                          p.diet
                        ]
                      }
                    />
                  )}
                  {p.meals.length > 0 && (
                    <Row
                      a="Meals"
                      b={p.meals
                        .map((m) =>
                          [m.food, m.qty, m.time].filter(Boolean).join(", "),
                        )
                        .join("; ")}
                    />
                  )}
                  {p.meds.length > 0 && (
                    <Row
                      a="Medicines"
                      b={p.meds
                        .map((m) =>
                          [m.name, m.dose, m.time].filter(Boolean).join(", "),
                        )
                        .join("; ")}
                    />
                  )}
                  {p.allergies && <Row a="Allergies" b={p.allergies} />}
                  {p.vetName && (
                    <Row
                      a="Vet"
                      b={[p.vetName, p.vetPhone].filter(Boolean).join(", ")}
                    />
                  )}
                  {p.bloodGroup && <Row a="Blood" b={p.bloodGroup} />}
                  {p.microchip && <Row a="Microchip" b={p.microchip} />}
                  {p.instagram && <Row a="Instagram" b={p.instagram} />}
                  <Row
                    a="Marketing"
                    b={p.photoConsent ? "Photos are fine" : "No photos"}
                  />
                  <div className="flex flex-wrap gap-4">
                    {pic(i, "photo") && (
                      <Pic url={pic(i, "photo")!} text="Photo" />
                    )}
                    {r.pictures
                      .filter(
                        (x) => x.pet === i && x.kind === "vaccine" && x.url,
                      )
                      .map((x, n, all) => (
                        <Pic
                          key={x.url}
                          url={x.url!}
                          text={
                            all.length > 1
                              ? `Vaccine booklet ${n + 1}`
                              : "Vaccine booklet"
                          }
                        />
                      ))}
                  </div>
                  {r.status === "new" && sized(i) && !r.sizes[i] && (
                    <div className="mt-2">
                      <p className="mb-2 text-[13.5px] text-ink">
                        No weight given. Which size is {p.name}?
                      </p>
                      <Choice
                        label={`${p.name}'s size`}
                        value={sizes[i] ?? undefined}
                        options={BOARD_SIZES}
                        onChange={(v) =>
                          setSizes((x) => x.map((y, n) => (n === i ? v : y)))
                        }
                      />
                    </div>
                  )}
                </Part>
              ))}
            </div>
          </div>

          <div className="border-t border-line px-6 py-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
            {r.status === "new" ? (
              <>
                {start && start < today() && (
                  <p className="mb-3 text-[13.5px] text-terracotta">
                    The first day has already passed.
                  </p>
                )}
                {unsized >= 0 && (
                  <p className="mb-3 text-[13.5px] text-ink-soft">
                    Pick {r.pets[unsized].name}&rsquo;s size above to accept.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSure({ kind: "no" })}
                    className={cn(button.danger, "h-11")}
                  >
                    Turn down
                  </button>
                  <button
                    type="button"
                    disabled={busy || unsized >= 0}
                    onClick={() =>
                      r.kind === "profile"
                        ? setSure({ kind: "yes" })
                        : setOnboard(true)
                    }
                    className={cn(button.primary, "h-11")}
                  >
                    {r.kind === "profile" ? "Save customer" : "Accept"}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex justify-between gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAsking(true)}
                  className={button.danger}
                >
                  Delete request
                </button>
              </div>
            )}
          </div>
        </>
      )}

      <Sure
        open={sure?.kind === "no"}
        title={`Turn down ${o.name}'s request?`}
        yes="Turn down"
        danger
        busy={busy}
        onYes={() => void no()}
        onClose={() => setSure(null)}
      />
      <Sure
        open={sure?.kind === "yes"}
        title={
          r.kind === "profile"
            ? `Save ${o.name} as a customer?`
            : `Accept ${o.name}'s request?`
        }
        yes={r.kind === "profile" ? "Save customer" : "Accept"}
        busy={busy}
        onYes={() =>
          void yes(sure?.kind === "yes" ? sure.kennels : undefined)
        }
        onClose={() => setSure(null)}
      />

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-md">
          <DialogHeader className="mb-5">
            <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
              Delete this request?
            </DialogTitle>
            <DialogDescription className="text-[14px] text-ink-soft">
              The form and its photos, the ID too, go for good.
              {r.status === "accepted" &&
                " The customer and bookings made from it stay."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAsking(false)}
              className={button.quiet}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(
                  () => remove({ id: r._id }),
                  () => toast("Request deleted"),
                )
              }
              className={button.danger}
            >
              Delete
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * What happens between pressing Accept and the booking being made: a kennel
 * for everyone staying the night, then one last look.
 */
function Onboard({
  r,
  busy,
  onBack,
  onAccept,
}: {
  r: Request;
  busy: boolean;
  onBack: () => void;
  onAccept: (kennels: (Id<"rooms"> | null)[]) => void;
}) {
  const b = r.want.boarding;
  const rooms = useQuery(
    api.rooms.freeFor,
    b ? { from: b.from, to: b.to, phone: r.owner.phone } : "skip",
  );
  const [step, setStep] = useState<"kennels" | "check">(
    b ? "kennels" : "check",
  );
  const [picked, setPicked] = useState<(Id<"rooms"> | null)[]>(() =>
    r.pets.map(() => null),
  );
  const nameOf = (id: Id<"rooms"> | null) =>
    rooms?.find((x) => x._id === id)?.name;
  // A kennel that already has a pet in it: asked about before it is picked.
  const [share, setShare] = useState<{
    pet: number;
    roomId: Id<"rooms">;
  } | null>(null);
  const pick = (pet: number, roomId: Id<"rooms"> | null) =>
    setPicked((all) => all.map((y, n) => (n === pet ? roomId : y)));
  // Everyone already in a kennel: other stays, and pets on this request.
  const inside = (roomId: Id<"rooms">, pet: number) => [
    ...(rooms?.find((x) => x._id === roomId)?.who ?? []),
    ...r.pets
      .filter((_, n) => n !== pet && picked[n] === roomId)
      .map((p) => p.name),
  ];

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-6">
        {step === "kennels" && b ? (
          <div className="grid gap-8">
            <p className="text-[14.5px] text-ink-soft">
              {stayLabel(b.from, b.to, "night")}, {shortDay(b.from)} to{" "}
              {shortDay(b.to)}. Pick a kennel for every pet. Kennels another
              family is in are not shown.
            </p>
            {b.pets.map((i) => {
              const p = r.pets[i];
              const mine = (rooms ?? []).filter((x) => x.species === p.species);
              return (
                <Part key={i} title={`${p.name}'s kennel`}>
                  {rooms === undefined ? (
                    <Shimmer className="h-24 rounded-xl" />
                  ) : mine.length === 0 ? (
                    <p className="text-[14px] text-ink-soft">
                      No {p.species} kennels are set up.
                    </p>
                  ) : (
                    <div className="grid grid-cols-7 gap-1.5">
                      {mine.map((x) => {
                        const on = picked[i] === x._id;
                        return (
                          <button
                            key={x._id}
                            type="button"
                            aria-pressed={on}
                            aria-label={
                              x.taken
                                ? `${x.name}, ${names(x.who)} already in it`
                                : x.name
                            }
                            title={
                              x.taken
                                ? `${names(x.who)} already in it`
                                : undefined
                            }
                            onClick={() => {
                              if (on) pick(i, null);
                              else if (inside(x._id, i).length > 0)
                                setShare({ pet: i, roomId: x._id });
                              else pick(i, x._id);
                            }}
                            className={cn(
                              "h-10 rounded-lg border text-[14px] font-medium tabular-nums transition-colors",
                              on
                                ? "border-sunflower bg-sunflower text-[#171717]"
                                : x.taken
                                  ? "cursor-pointer border-dashed border-terracotta/50 text-terracotta hover:border-terracotta"
                                  : "cursor-pointer border-line bg-surface text-ink hover:border-ink-soft",
                            )}
                          >
                            {x.name.replace(/^Kennel /, "")}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <p className="mt-1 text-[13px] text-ink-soft">
                    {picked[i]
                      ? `${nameOf(picked[i])}${
                          inside(picked[i]!, i).length > 0
                            ? `, sharing with ${names(inside(picked[i]!, i))}`
                            : ""
                        }`
                      : "No kennel yet"}
                  </p>
                </Part>
              );
            })}
          </div>
        ) : (
          <div className="grid gap-8">
            <Part title="Check and book">
              <Row
                a="Customer"
                b={
                  r.known
                    ? `${r.known}, already in Customers`
                    : `${r.owner.name}, new customer`
                }
              />
              <Row a="Pets" b={names(r.pets.map((p) => p.name))} />
              {wants(r).map((x) => (
                <Row key={x} a="Visit" b={x} />
              ))}
              {b?.pets.map((i) => (
                <Row
                  key={i}
                  a={`${r.pets[i].name}'s kennel`}
                  b={nameOf(picked[i]) ?? "To pick later in Lounge"}
                />
              ))}
              <Row
                a="Payment"
                b={
                  r.paidPaise
                    ? `Paid ₹${(r.paidPaise / 100).toLocaleString("en-IN")} online`
                    : r.pay === "now"
                      ? "Not paid yet. Send the pay link."
                      : "At drop-off"
                }
              />
            </Part>
            <p className="text-[14px] leading-relaxed text-ink-soft">
              Accepting saves the customer, the pets and their shots, books the
              visit and starts the bill.
            </p>
          </div>
        )}
      </div>
      <div className="border-t border-line px-6 py-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              step === "check" && b ? setStep("kennels") : onBack()
            }
            className={cn(button.secondary, "h-11")}
          >
            Back
          </button>
          {step === "kennels" ? (
            <button
              type="button"
              // Every pet gets a kennel before the request can be accepted.
              disabled={!b || b.pets.some((i) => !picked[i])}
              onClick={() => setStep("check")}
              className={cn(button.primary, "h-11 disabled:opacity-40")}
            >
              Next
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAccept(picked)}
              className={cn(button.primary, "h-11")}
            >
              Accept and book
            </button>
          )}
        </div>
      </div>
      <Dialog open={!!share} onOpenChange={(o) => !o && setShare(null)}>
        <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-md">
          {share && (
            <>
              <DialogHeader className="mb-5">
                <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
                  {names(inside(share.roomId, share.pet))}{" "}
                  {inside(share.roomId, share.pet).length > 1 ? "are" : "is"}{" "}
                  already in {nameOf(share.roomId)}
                </DialogTitle>
                <DialogDescription className="text-[14px] text-ink-soft">
                  Put {r.pets[share.pet].name} in the same kennel for these
                  nights?
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShare(null)}
                  className={button.quiet}
                >
                  Pick another
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pick(share.pet, share.roomId);
                    setShare(null);
                  }}
                  className={button.primary}
                >
                  Yes, together
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 flex items-center gap-2 font-heading text-[17px] font-semibold tracking-[-0.01em] text-ink">
        <span aria-hidden className="h-4 w-[3px] rounded-full bg-sunflower" />
        {title}
      </h3>
      <div className="grid gap-2">{children}</div>
    </section>
  );
}

function Row({ a, b }: { a: string; b: string }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 text-[14.5px]">
      <span className="text-ink-soft">{a}</span>
      <span className="min-w-0 break-words text-ink">{b}</span>
    </div>
  );
}

function Pic({ url, text }: { url: string; text: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-2 grid w-fit gap-1.5 text-[13px] text-ink-soft hover:text-ink"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        className="size-24 rounded-xl border border-line object-cover"
      />
      {text}
    </a>
  );
}
