"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Cat, Dog, Eye, EyeOff, Sparkles } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { shortDay } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer } from "./kit";
import { Odometer } from "./odometer";
import {
  MonthNav,
  categoryLabel,
  monthEnd,
  monthName,
  monthStart,
  shiftMonth,
} from "./expenses/shared";

type Report = FunctionReturnType<typeof api.reports.month>;

// How money came in. Brightest for the usual one.
const CHANNELS = [
  { key: "upi", label: "UPI", color: "#f2c230" },
  { key: "cash", label: "Cash", color: "#e6e6ea" },
  { key: "links", label: "Payment links", color: "#3395ff" },
] as const;

const pct = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);
const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** "₹12,400 more than November" */
function moneyVs(now: number, before: number, prev: string) {
  if (now === 0 && before === 0) return undefined;
  const d = now - before;
  if (d === 0) return `Same as ${prev}`;
  return `${formatInr(Math.abs(d))} ${d > 0 ? "more" : "less"} than ${prev}`;
}
/** "13 more bookings than November" */
function countVs(now: number, before: number, prev: string, noun = "") {
  if (now === 0 && before === 0) return undefined;
  const d = now - before;
  if (d === 0) return `Same as ${prev}`;
  const what = noun ? ` ${noun}` : "";
  return `${Math.abs(d)} ${d > 0 ? "more" : "fewer"}${what} than ${prev}`;
}

/**
 * The month on one screen: money in and out, how people paid, where it went,
 * bookings and the busiest nights. Admins only. Amounts follow the eye button.
 */
export function MonthReport({
  date,
  shown,
  rolling,
  onShow,
}: {
  date: string;
  shown: boolean;
  /** True just after the eye is pressed: the amounts spin in. */
  rolling: boolean;
  onShow: () => void;
}) {
  const [month, setMonth] = useState(() => monthStart(date));
  const r = useQuery(api.reports.month, { from: month, to: monthEnd(month) });

  return (
    <section
      aria-labelledby="month-report"
      className="mt-16 border-t border-line pt-12"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2
          id="month-report"
          className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink"
        >
          Monthly report
        </h2>
        {/* One eye for every amount on Home: same switch as the one up top. */}
        <button
          type="button"
          onClick={onShow}
          aria-label={shown ? "Hide amounts" : "Show amounts"}
          title={shown ? "Hide amounts" : "Show amounts"}
          className="-ml-2 mr-auto grid size-9 cursor-pointer place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
        >
          {shown ? (
            <Eye className="size-[18px]" />
          ) : (
            <EyeOff className="size-[18px]" />
          )}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <MonthNav month={month} setMonth={setMonth} />
        </div>
      </div>

      {r === undefined ? (
        <div className="mt-8 grid gap-6">
          <Shimmer className="h-[120px] rounded-xl" />
          <div className="grid gap-6 lg:grid-cols-2">
            <Shimmer className="h-[240px] rounded-xl" />
            <Shimmer className="h-[240px] rounded-xl" />
          </div>
        </div>
      ) : (
        <Body r={r} month={month} shown={shown} rolling={rolling} />
      )}
    </section>
  );
}

function Body({
  r,
  month,
  shown,
  rolling,
}: {
  r: Report;
  month: string;
  shown: boolean;
  rolling: boolean;
}) {
  // Amounts spin in like the big number when the eye is pressed.
  const spin = (paise: number, sign = "") => {
    const text = `${sign}${formatInr(paise)}`;
    return <Odometer moving still={!rolling} value={text} label={text} />;
  };
  // Where an amount would be while money is hidden.
  const eye = (
    <span className="-ml-[3px] font-hand text-[24px] font-medium text-ink-soft">
      hidden :)
    </span>
  );
  const prev = monthName(shiftMonth(month, -1), false);
  const out = r.outPaise + r.refundPaise;
  const left = r.inPaise - out;
  const prevLeft = r.prev.inPaise - r.prev.outPaise - r.prev.refundPaise;
  const money = (p: number): ReactNode => (shown ? spin(p) : eye);

  const methods = CHANNELS.map((c) => ({
    ...c,
    value: r.byChannel[c.key],
  }));
  const inTotal = methods.reduce((n, m) => n + m.value, 0);
  const spends = r.byCategory;
  const spentTotal = r.byCategory.reduce((n, c) => n + c.amountPaise, 0);
  const topSpend = spends[0]?.amountPaise ?? 0;

  return (
    <div className="mt-8 grid gap-6">
      {/* In, out, left. */}
      <div className="grid overflow-hidden rounded-xl border border-line sm:grid-cols-3 sm:divide-x sm:divide-line max-sm:divide-y max-sm:divide-line">
        <Figure
          label="Money in"
          value={money(r.inPaise)}
          sub={shown ? moneyVs(r.inPaise, r.prev.inPaise, prev) : undefined}
        />
        {/* Money out, split in two: what went back to parents, and what we spent. */}
        <div className="px-5 py-5">
          <p className="text-[14px] text-ink-soft">Money out</p>
          <div className="mt-2 grid grid-cols-2 gap-5">
            <OutPart
              label="Refunds"
              value={shown ? spin(r.refundPaise) : eye}
              sub={
                shown
                  ? moneyVs(r.refundPaise, r.prev.refundPaise, prev)
                  : undefined
              }
            />
            <OutPart
              label="Spendings"
              value={shown ? spin(r.outPaise) : eye}
              sub={
                shown ? moneyVs(r.outPaise, r.prev.outPaise, prev) : undefined
              }
            />
          </div>
        </div>
        <Figure
          label="What's left"
          value={shown ? spin(Math.abs(left), left < 0 ? "−" : "") : eye}
          tone={
            !shown
              ? "text-ink-soft"
              : left < 0
                ? "text-terracotta"
                : left > 0
                  ? "text-lawn"
                  : undefined
          }
          sub={shown ? moneyVs(left, prevLeft, prev) : undefined}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Money in by method">
          {inTotal === 0 ? (
            <Quiet>No payments this month.</Quiet>
          ) : (
            <>
              {/* One bar, split by how people paid. */}
              <div className="flex h-3 gap-1">
                {methods
                  .filter((m) => m.value > 0)
                  .map((m) => (
                    <span
                      key={m.key}
                      className="rounded-full"
                      style={{
                        flexGrow: m.value,
                        background: m.color,
                      }}
                    />
                  ))}
              </div>
              <ul className="mt-5 grid gap-3">
                {methods.map((m) => (
                  <li
                    key={m.key}
                    className="flex items-center gap-3 text-[14.5px]"
                  >
                    <span
                      aria-hidden
                      className="size-2.5 shrink-0 rounded-[3px]"
                      style={{ background: m.color }}
                    />
                    <span className="text-ink">{m.label}</span>
                    <span className="text-ink-soft tabular-nums">
                      {pct(m.value, inTotal)}%
                    </span>
                    {shown && (
                      <span className="ml-auto font-semibold text-ink tabular-nums">
                        {spin(m.value)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <Card
          title="Top spends"
          count={spends.length}
          href="/expenses"
          right={shown && spentTotal > 0 ? spin(spentTotal) : undefined}
        >
          {spends.length === 0 ? (
            <Quiet>Nothing spent this month.</Quiet>
          ) : (
            // Four show in full; past that the list scrolls inside the card,
            // like Visits approval.
            <ol
              className={cn(
                "-my-1.5",
                spends.length > 4 && "max-h-[208px] overflow-y-auto pr-1",
              )}
            >
              {spends.map((c, i) => (
                <li
                  key={c.category}
                  className="grid h-[52px] grid-cols-[1.5rem_minmax(0,1fr)] content-center gap-x-2"
                >
                  <span className="font-heading text-[15px] font-semibold text-ink-soft tabular-nums">
                    {i + 1}
                  </span>
                  <div>
                    <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
                      <span className="truncate text-ink">
                        {categoryLabel(c.category)}
                      </span>
                      <span className="shrink-0 font-semibold text-ink tabular-nums">
                        {shown
                          ? spin(c.amountPaise)
                          : `${pct(c.amountPaise, spentTotal)}%`}
                      </span>
                    </div>
                    <Bar
                      width={c.amountPaise / topSpend}
                      tone="bg-terracotta"
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card
          title="Bookings"
          right={countVs(r.bookings, r.prev.bookings, prev, "bookings")}
        >
          {r.bookings === 0 ? (
            <Quiet>No bookings this month.</Quiet>
          ) : (
            <>
              <p className="flex items-baseline gap-2">
                <Big>{r.bookings}</Big>
                <span className="text-[14px] text-ink-soft">
                  {r.bookings === 1 ? "booking" : "bookings"} for{" "}
                  {plural(r.pets, "pet", "pets")},{" "}
                  {plural(r.nights, "pet night", "pet nights")}
                </span>
              </p>
              <ServiceTree total={r.bookings} services={r.byService} />
            </>
          )}
        </Card>

        <Card title="Busiest nights" tag={<AiTag />}>
          {r.busiest.length === 0 ? (
            <Quiet>No pets stayed this month.</Quiet>
          ) : (
            <>
              <p className="flex items-baseline gap-2">
                <Big>{r.avgPets.toFixed(1)}</Big>
                <span className="text-[14px] text-ink-soft">
                  pets a night on average
                </span>
              </p>
              <ol className="mt-5 grid gap-3">
                {r.busiest.map((d, i) => (
                  <li
                    key={d.date}
                    className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-x-2 text-[14.5px]"
                  >
                    <span className="font-heading font-semibold text-ink-soft tabular-nums">
                      {i + 1}
                    </span>
                    <span className="text-ink">{shortDay(d.date)}</span>
                    <span className="font-semibold text-ink tabular-nums">
                      {plural(d.pets, "pet", "pets")}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </Card>
      </div>

      <Occupancy r={r} />

      <Leads r={r} prev={prev} />
    </div>
  );
}

// Space at the lounge.
const KENNELS = 28;
const CAT_ROOMS = 4;

/** How full the dog kennels and cat rooms were across the month. */
function Occupancy({ r }: { r: Report }) {
  const spaces = [
    {
      key: "dogs",
      label: "Dog kennels",
      icon: Dog,
      size: KENNELS,
      o: r.occupancy.dogs,
    },
    {
      key: "cats",
      label: "Cat rooms",
      icon: Cat,
      size: CAT_ROOMS,
      o: r.occupancy.cats,
    },
  ] as const;
  return (
    <Card title="Occupancy">
      <div className="grid gap-8 sm:grid-cols-2 sm:gap-12">
        {spaces.map(({ key, label, icon: Icon, size, o }) => {
          const rate =
            r.nightsInRange > 0 ? o.used / (size * r.nightsInRange) : 0;
          const pct = Math.min(100, Math.round(rate * 100));
          const peak = Math.min(o.peak.count, size);
          return (
            <div key={key}>
              <div className="flex items-center gap-2 text-[14px] text-ink-soft">
                <Icon className="size-4" strokeWidth={1.75} />
                {label}
                <span className="text-ink-soft/70">({size})</span>
              </div>
              <p className="mt-3 flex items-baseline gap-2">
                <Big>{pct}%</Big>
                <span className="text-[14px] text-ink-soft">
                  full on average
                </span>
              </p>
              {/* One cell per kennel or room, lit for the busiest night. */}
              <div
                className="mt-4 grid gap-1"
                style={{
                  gridTemplateColumns: `repeat(${Math.min(size, 14)}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: size }, (_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-5 rounded-[4px]",
                      i < peak ? "bg-sunflower" : "bg-surface-2",
                    )}
                  />
                ))}
              </div>
              <p className="mt-3 text-[13px] text-ink-soft">
                {o.peak.count > 0
                  ? `Busiest: ${peak} of ${size} on ${shortDay(o.peak.date)}`
                  : "No overnight stays this month"}
              </p>
            </div>
          );
        })}
      </div>
      <Trend r={r} />
    </Card>
  );
}

/**
 * Night-by-night occupancy for the month, as a line each for kennels and
 * cat rooms. Only printed: it shows in the downloaded PDF, not on screen.
 */
function Trend({ r }: { r: Report }) {
  const pts = r.occupancy.series;
  if (pts.length < 2) return null;
  const W = 640;
  const H = 160;
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (share: number) => H - Math.min(1, share) * H;
  const line = (get: (p: (typeof pts)[number]) => number) =>
    pts
      .map(
        (p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(get(p)).toFixed(1)}`,
      )
      .join(" ");
  const dogs = line((p) => p.dogs / KENNELS);
  const cats = line((p) => p.cats / CAT_ROOMS);
  const every = Math.ceil(pts.length / 8);
  return (
    <div className="mt-8 hidden break-inside-avoid border-t border-line pt-6 print:block">
      <div className="flex items-center gap-5 text-[13px] text-ink-soft">
        <span className="font-medium text-ink">Occupancy trend</span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-sunflower" /> Dog kennels
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-[#ff5fa2]" /> Cat rooms
        </span>
      </div>
      <div className="mt-4 grid grid-cols-[2.5rem_minmax(0,1fr)]">
        <div className="flex h-[160px] flex-col justify-between text-[11px] text-ink-soft tabular-nums">
          <span>100%</span>
          <span>50%</span>
          <span>0%</span>
        </div>
        <div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="h-[160px] w-full overflow-visible"
            aria-hidden
          >
            {[0, 0.5, 1].map((g) => (
              <line
                key={g}
                x1="0"
                x2={W}
                y1={y(g)}
                y2={y(g)}
                className="stroke-line"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path
              d={`${dogs} L${W} ${H} L0 ${H} Z`}
              fill="#f2c230"
              fillOpacity="0.12"
            />
            <path
              d={dogs}
              fill="none"
              stroke="#f2c230"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
            <path
              d={cats}
              fill="none"
              stroke="#ff5fa2"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
          </svg>
          <div className="relative mt-2 h-4 text-[11px] text-ink-soft tabular-nums">
            {pts.map((p, i) =>
              i % every === 0 || i === pts.length - 1 ? (
                <span
                  key={p.date}
                  className="absolute -translate-x-1/2"
                  style={{ left: `${(i / (pts.length - 1)) * 100}%` }}
                >
                  {Number(p.date.slice(8))}
                </span>
              ) : null,
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const LEAD_SOURCES = [
  { key: "google_search", label: "Google Search", color: "#f2c230" },
  { key: "meta_ads", label: "Meta Ads", color: "#5b8cff" },
  { key: "instagram_bio", label: "Instagram Bio", color: "#ff5fa2" },
  { key: "google_business", label: "Google My Business", color: "#4fae4a" },
  { key: "walk_in", label: "Walk In", color: "#e6e6ea" },
  { key: "referral", label: "Referral", color: "#ff8a4c" },
] as const;

/** How many leads came in this month, and where they heard about us. */
function Leads({ r, prev }: { r: Report; prev: string }) {
  // Busiest source first; ones with nothing yet sit quietly at the end.
  const rows = LEAD_SOURCES.map((s) => ({
    ...s,
    n: r.leadSources[s.key],
  })).sort((a, b) => b.n - a.n);
  // Every source tied for the top spot, joined up: "A, B and C".
  const topN = rows[0]?.n ?? 0;
  const tied = rows.filter((s) => s.n === topN).map((s) => s.label);
  const best =
    topN > 0
      ? tied.length > 1
        ? `${tied.slice(0, -1).join(", ")} and ${tied[tied.length - 1]}`
        : tied[0]
      : null;

  // Ring: each source takes its share of the circle, with a small gap.
  const R = 54;
  const C = 2 * Math.PI * R;
  const live = rows.filter((s) => s.n > 0);
  const gap = live.length > 1 ? 4 : 0;
  const arcs = live.map((s, i) => {
    const before = live.slice(0, i).reduce((t, x) => t + x.n, 0);
    const len = (s.n / r.leads) * C;
    return {
      ...s,
      len: Math.max(len - gap, 1),
      offset: -(before / r.leads) * C,
    };
  });

  return (
    <Card
      title="Leads"
      href="/enquiries/leads"
      right={countVs(r.leads, r.prevLeads, prev, "leads")}
    >
      {r.leads === 0 ? (
        <Quiet>No leads this month.</Quiet>
      ) : (
        <div className="grid items-center gap-8 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-12">
          <div className="relative mx-auto size-[148px]">
            <svg
              viewBox="0 0 128 128"
              className="size-full -rotate-90"
              aria-hidden
            >
              <circle
                cx="64"
                cy="64"
                r={R}
                fill="none"
                className="stroke-surface-2"
                strokeWidth="12"
              />
              {arcs.map((a) => (
                <circle
                  key={a.key}
                  cx="64"
                  cy="64"
                  r={R}
                  fill="none"
                  stroke={a.color}
                  strokeWidth="12"
                  strokeDasharray={`${a.len} ${C}`}
                  strokeDashoffset={a.offset}
                  strokeLinecap="butt"
                />
              ))}
            </svg>
            <div className="absolute inset-0 grid place-content-center text-center">
              <span className="font-heading text-[34px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums">
                {r.leads}
              </span>
              <span className="mt-1 text-[12.5px] text-ink-soft">
                {r.leads === 1 ? "lead" : "leads"}
              </span>
            </div>
          </div>

          <div>
            {best && (
              <p className="-rotate-1 font-hand text-[22px] leading-tight text-sunflower">
                Most came from {best}
              </p>
            )}
            <ul className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {rows.map((s) => (
                <li
                  key={s.key}
                  className={cn(
                    "flex items-center gap-3 text-[14.5px]",
                    s.n === 0 && "opacity-45",
                  )}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="min-w-0 flex-1 truncate text-ink">
                    {s.label}
                  </span>
                  <span className="font-semibold text-ink tabular-nums">
                    {s.n}
                  </span>
                  <span className="w-9 text-right text-[12.5px] text-ink-soft tabular-nums">
                    {Math.round((s.n / r.leads) * 100)}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
}

function Figure({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  tone?: string;
}) {
  return (
    <div className="px-5 py-5">
      <p className="text-[14px] text-ink-soft">{label}</p>
      {/* Same value row as the Money out halves, so all four line up. */}
      <p
        className={cn(
          "mt-2 flex h-9 items-center font-heading text-[30px] leading-none font-semibold tracking-[-0.02em] whitespace-nowrap tabular-nums",
          tone ?? "text-ink",
        )}
      >
        {value}
      </p>
      <p className="mt-2 text-[13px] text-ink-soft">{sub ?? ""}</p>
    </div>
  );
}

function OutPart({
  label,
  value,
  sub,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="flex h-9 items-center font-heading text-[30px] leading-none font-semibold tracking-[-0.02em] whitespace-nowrap tabular-nums text-ink">
        {value}
      </p>
      <p className="mt-2 text-[13px] text-ink-soft">
        <span>{label}</span>
        {sub && <span className="block">{sub}</span>}
      </p>
    </div>
  );
}

function Card({
  title,
  count,
  tag,
  right,
  href,
  children,
}: {
  title: string;
  /** Yellow badge after the title, like Visits approval. */
  count?: number;
  /** Small label after the title. */
  tag?: ReactNode;
  right?: ReactNode;
  /** Adds a "See all" link on the right. */
  href?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-line">
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-5">
        <h3 className="text-[14px] font-medium text-ink-soft">
          {title}
          {tag}
          {count !== undefined && count > 0 && (
            <span className="ml-2 inline-grid h-5 min-w-5 place-items-center rounded-full bg-sunflower px-1.5 align-middle text-[12px] leading-none font-semibold text-black tabular-nums">
              {count}
            </span>
          )}
        </h3>
        <div className="flex items-center gap-4">
          {right && (
            <span className="text-[13.5px] text-ink-soft tabular-nums max-sm:hidden">
              {right}
            </span>
          )}
          {href && (
            <Link
              href={href}
              className="text-[14px] text-ink-soft hover:text-ink"
            >
              See all
            </Link>
          )}
        </div>
      </div>
      <div className="px-5 py-5">{children}</div>
    </section>
  );
}

function Big({ children, tone }: { children: ReactNode; tone?: string }) {
  return (
    <span
      className={cn(
        "font-heading text-[28px] leading-none font-semibold tabular-nums",
        tone ?? "text-ink",
      )}
    >
      {children}
    </span>
  );
}

function Bar({ width, tone }: { width: number; tone: string }) {
  return (
    <div className="mt-2 h-1.5 rounded-full bg-surface-2">
      <div
        className={cn("h-full rounded-full", tone)}
        style={{ width: `${Math.max(width * 100, 2)}%` }}
      />
    </div>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => (
  <p className="text-[14px] text-ink-soft">{children}</p>
);

// One colour per service, in the order they come (busiest first).
const SERVICE_COLOR = ["#f2c230", "#e6e6ea", "#8e8e96", "#4a4a52"];

/** The month's bookings branching out into each service, like the pets tree. */
function ServiceTree({
  total,
  services,
}: {
  total: number;
  services: { name: string; count: number }[];
}) {
  // Each box sits at (i + 0.5) / n of the way down; its line ends there.
  const mid = (i: number) => ((i + 0.5) / services.length) * 100;
  return (
    <div className="mt-5 grid grid-cols-[auto_minmax(40px,1fr)_minmax(0,1.4fr)] items-center">
      <div className="rounded-xl border border-line px-4 py-3">
        <p className="font-heading text-[26px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums">
          {total}
        </p>
        <p className="mt-1.5 text-[12.5px] text-ink-soft">
          {total === 1 ? "booking" : "bookings"}
        </p>
      </div>

      <div className="relative self-stretch">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          fill="none"
          aria-hidden
        >
          {services.map((sv, i) => (
            <path
              key={sv.name}
              d={`M0 50 C 45 50, 50 ${mid(i)}, 100 ${mid(i)}`}
              stroke={SERVICE_COLOR[i % SERVICE_COLOR.length]}
              strokeOpacity={0.9}
              strokeWidth={1.75}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>

      <ul className="grid auto-rows-fr">
        {services.map((sv, i) => (
          <li key={sv.name} className="py-1">
            <div className="flex h-full items-center gap-3 rounded-xl border border-line px-3.5 py-2">
              <span
                className="h-7 w-1 shrink-0 rounded-full"
                style={{
                  backgroundColor: SERVICE_COLOR[i % SERVICE_COLOR.length],
                }}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] text-ink-soft">
                  {sv.name}
                </p>
                <p className="mt-0.5 font-semibold text-ink tabular-nums">
                  {sv.count}
                  <span className="ml-1.5 text-[12px] font-normal text-ink-soft">
                    {Math.round((sv.count / total) * 100)}%
                  </span>
                </p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AiTag() {
  return (
    <span className="ml-2 inline-flex h-5 items-center gap-1 rounded-md bg-gradient-to-r from-[#f2c230] via-[#ff8a4c] to-[#ff5fa2] px-1.5 align-middle text-[11.5px] leading-none font-semibold text-black">
      <Sparkles className="size-3" strokeWidth={2.25} />
      AI Analytics
    </span>
  );
}
