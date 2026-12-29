"use client";

import { useEffect, type ReactNode } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { longDay, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { useMe } from "../me";
import { outline, primary } from "../enquiries/shared";
import { METHODS } from "../payments/record";
import { categoryLabel, monthStart } from "../expenses/shared";

type Month = FunctionReturnType<typeof api.reports.month>;
type Extras = FunctionReturnType<typeof api.fullReport.extras>;

const INK = "#111111";
const SOFT = "#6b6b73";
const LINE = "#e4e4e4";
const YELLOW = "#f2c230";

const MONTHS = [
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
const dayMonth = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const fullDay = (iso: string) => `${dayMonth(iso)} ${iso.slice(0, 4)}`;

const money = (paise: number) =>
  `${paise < 0 ? "−" : ""}${formatInr(Math.abs(paise))}`;
const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
const hours = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
/** The change against the month before, as "+12%" or "−4%". */
const change = (now: number, before: number) => {
  if (before === 0) return now === 0 ? "Same as before" : "New this time";
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return "Same as before";
  return `${pct > 0 ? "+" : "−"}${Math.abs(pct)}% on the month before`;
};

const SOURCE_LABEL: Record<keyof Month["leadSources"], string> = {
  website: "Website",
  booking_form: "Booking form",
  google_search: "Google Search",
  meta_ads: "Meta Ads",
  instagram_bio: "Instagram Bio",
  google_business: "Google My Business",
  walk_in: "Walk in",
  referral: "Referral",
};

const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** The days the report covers, from the address. This month if missing. */
function rangeFrom(params: URLSearchParams) {
  const t = today();
  const from = params.get("from");
  const to = params.get("to");
  if (from && to && isIsoDate(from) && isIsoDate(to) && from <= to)
    return { from, to };
  return { from: monthStart(t), to: t };
}

/**
 * The whole business on paper: one section for every screen in the sidebar,
 * for the days picked on Home. Laid out for A4 and opens the print sheet once
 * the numbers are in, so it can be saved as a PDF.
 */
export function FullReport() {
  const me = useMe();
  const router = useRouter();
  const isAdmin = me.access === "admin";
  useEffect(() => {
    if (!isAdmin) router.replace("/home");
  }, [isAdmin, router]);

  const params = useSearchParams();
  const { from, to } = rangeFrom(params);
  const label = params.get("label") ?? "";
  const m = useQuery(api.reports.month, isAdmin ? { from, to } : "skip");
  const x = useQuery(api.fullReport.extras, isAdmin ? { from, to } : "skip");
  const ready = m !== undefined && x !== undefined;

  if (!isAdmin) return null;

  return (
    <main className="mx-auto w-full max-w-[880px] px-4 pt-8 pb-16 sm:px-8 print:max-w-none print:p-0">
      {/* No page margin: the paper is all white, the cover runs edge to edge,
          and the browser has no room to stamp the address on each page.
          The report keeps its own white space inside. */}
      <style>
        {
          "@page { size: A4; margin: 0; } @media print { html, body { background: #fff !important; } }"
        }
      </style>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={() => router.push("/home")}
          className={cn(outline, "gap-2")}
        >
          <ArrowLeft className="size-4" />
          Home
        </button>
        <button
          type="button"
          disabled={!ready}
          onClick={() => window.print()}
          className={cn(primary, "gap-2")}
        >
          <Printer className="size-4" />
          Save as PDF
        </button>
      </div>

      <article
        className="overflow-hidden rounded-2xl bg-white text-[#1d1d1f] shadow-[0_20px_60px_-30px_rgb(0_0_0/0.6)] [print-color-adjust:exact] print:overflow-visible print:rounded-none print:shadow-none"
        style={{ color: INK }}
      >
        <Cover from={from} to={to} label={label} by={me.name} />
        <div className="px-6 pb-10 sm:px-12 print:px-[16mm] print:pb-[12mm]">
          {!ready ? (
            <div className="grid gap-4 py-10">
              <div className="h-24 animate-pulse rounded-xl bg-[#f2f2f2]" />
              <div className="h-56 animate-pulse rounded-xl bg-[#f2f2f2]" />
            </div>
          ) : (
            <Body m={m} x={x} />
          )}
        </div>
      </article>
    </main>
  );
}

function Cover({
  from,
  to,
  label,
  by,
}: {
  from: string;
  to: string;
  label: string;
  by: string;
}) {
  return (
    <header className="relative bg-black px-6 pt-9 pb-8 text-white sm:px-12 print:px-[16mm] print:pt-[16mm]">
      <div className="flex items-center gap-3">
        <Image
          src="/brand/mark.png"
          alt=""
          width={40}
          height={40}
          className="size-10 rounded-lg bg-white p-1"
        />
        <div>
          <p className="font-heading text-[17px] font-semibold tracking-[-0.01em]">
            Risho&rsquo;s Paw Lounge
          </p>
          <p className="text-[12px] text-white/60">Kengeri, Bengaluru</p>
        </div>
      </div>
      <p className="mt-10 text-[13px] text-white/60">Business report</p>
      <h1 className="mt-1 font-heading text-[40px] leading-[1.05] font-semibold tracking-[-0.03em]">
        {from === to ? fullDay(from) : `${dayMonth(from)} to ${fullDay(to)}`}
      </h1>
      <div
        className="mt-4 h-1 w-16 rounded-full"
        style={{ background: YELLOW }}
      />
      <p className="mt-4 text-[12.5px] text-white/60">
        {label ? `${label}. ` : ""}Made on {longDay(today())} by {by}
      </p>
    </header>
  );
}

function Body({ m, x }: { m: Month; x: Extras }) {
  const left = m.inPaise - m.outPaise - m.refundPaise;
  const prevLeft = m.prev.inPaise - m.prev.outPaise - m.prev.refundPaise;
  const leadTotal = Object.values(m.leadSources).reduce((s, n) => s + n, 0);

  return (
    <>
      {/* Home ------------------------------------------------------------ */}
      <Part title="At a glance">
        <div className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4 print:grid-cols-4">
          <Big
            label="Money in"
            value={money(m.inPaise)}
            note={change(m.inPaise, m.prev.inPaise)}
          />
          <Big
            label="Spent"
            value={money(m.outPaise)}
            note={change(m.outPaise, m.prev.outPaise)}
          />
          <Big
            label="What's left"
            value={money(left)}
            note={change(left, prevLeft)}
            strong
          />
          <Big
            label="Still owed"
            value={money(m.owedPaise)}
            note={
              m.owing === 0
                ? "Nobody owes anything"
                : `On ${plural(m.owing, "stay")}, all time`
            }
          />
          <Big
            label="Bookings"
            value={String(m.bookings)}
            note={change(m.bookings, m.prev.bookings)}
          />
          <Big
            label="Pets looked after"
            value={String(m.pets)}
            note={`${m.avgPets.toFixed(1)} a night on average`}
          />
          <Big
            label="New customers"
            value={String(m.newCustomers)}
            note={change(m.newCustomers, m.prev.newCustomers)}
          />
          <Big
            label="Leads"
            value={String(m.leads)}
            note={change(m.leads, m.prevLeads)}
          />
        </div>
      </Part>

      {/* In the lounge now ---------------------------------------------- */}
      <Part
        title="In the lounge now"
        lead="Every pet on site as this report was made, and the kennels in use."
      >
        <Split>
          <Rows
            rows={[
              ["Pets on site", String(x.now.staying.length)],
              ["Dogs", String(x.now.dogs)],
              ["Cats", String(x.now.cats)],
            ]}
          />
          <Rows
            rows={[
              [
                "Dog kennels in use",
                `${x.now.kennelsUsed} of ${x.now.kennels}`,
              ],
              [
                "Cat spaces in use",
                `${x.now.catSpacesUsed} of ${x.now.catSpaces}`,
              ],
              [
                "Pets with no kennel set",
                String(x.now.staying.filter((p) => !p.kennel).length),
              ],
            ]}
          />
        </Split>
        {x.now.staying.length === 0 ? (
          <Quiet>No pets on site right now.</Quiet>
        ) : (
          <div className="mt-5">
            <Grid
              head={["Pet", "Parent", "Service", "Kennel", "Until"]}
              rows={x.now.staying.map((p) => [
                p.pet,
                p.owner,
                p.service,
                p.kennel || "Not set",
                dayMonth(p.until),
              ])}
            />
          </div>
        )}
      </Part>

      {/* Booking requests ------------------------------------------------ */}
      <Part
        title="Booking requests"
        lead="Forms sent from the booking link in these days."
      >
        <Split>
          <Rows
            rows={[
              ["Requests received", String(x.requests.received)],
              ["Pets on those forms", String(x.requests.pets)],
              ["Accepted", String(x.requests.accepted)],
              ["Declined", String(x.requests.declined)],
            ]}
          />
          <Rows
            rows={[
              ["Waiting for an answer now", String(x.requests.waitingNow)],
              ["Profile only, no dates", String(x.requests.profileOnly)],
              [
                "Paid online with the form",
                `${money(x.requests.paidOnlinePaise)} (${x.requests.paidOnline})`,
              ],
            ]}
          />
        </Split>
      </Part>

      {/* Lounge ---------------------------------------------------------- */}
      <Part
        title="Lounge"
        lead="Stays starting in these days, and how full the kennels and cat rooms were."
      >
        <Split>
          <Rows
            rows={[
              ["Stays starting", String(x.lounge.arrivals)],
              ["Still to arrive", String(x.lounge.stillBooked)],
              ["Finished and gone home", String(x.lounge.checkedOut)],
              ["Cancelled", String(x.lounge.cancelled)],
              ["Pet nights booked", String(m.nights)],
              [
                "Add-ons sold (grooming, swims...)",
                money(x.lounge.extrasPaise),
              ],
            ]}
          />
          <div>
            <Small>By service</Small>
            {m.byService.length === 0 ? (
              <Quiet>No stays started.</Quiet>
            ) : (
              <Bars
                rows={m.byService.map((s) => ({
                  label: s.name,
                  value: s.count,
                }))}
                show={(n) => String(n)}
              />
            )}
            {m.busiest.length > 0 && (
              <p className="mt-4 text-[12.5px]" style={{ color: SOFT }}>
                Busiest:{" "}
                {m.busiest
                  .map((d) => `${dayMonth(d.date)} (${plural(d.pets, "pet")})`)
                  .join(", ")}
              </p>
            )}
          </div>
        </Split>
        <Occupancy m={m} />
      </Part>

      {/* Updates --------------------------------------------------------- */}
      <Part
        title="Updates"
        lead="Messages, photos and videos sent to pet parents during stays."
      >
        <Split>
          <Rows
            rows={[
              ["Updates sent", String(x.updates.sent)],
              ["Photos", String(x.updates.photos)],
              ["Videos", String(x.updates.videos)],
              ["Stays that got updates", String(x.updates.stays)],
            ]}
          />
          <div>
            <Small>Sent by</Small>
            {x.updates.bySender.length === 0 ? (
              <Quiet>No updates sent.</Quiet>
            ) : (
              <Bars
                rows={x.updates.bySender.map((s) => ({
                  label: s.name,
                  value: s.count,
                }))}
                show={(n) => String(n)}
              />
            )}
            {x.updates.tags.length > 0 && (
              <p className="mt-4 text-[12.5px]" style={{ color: SOFT }}>
                Most sent:{" "}
                {x.updates.tags.map((t) => `${t.tag} (${t.count})`).join(", ")}
              </p>
            )}
          </div>
        </Split>
      </Part>

      {/* People and attendance ------------------------------------------- */}
      <Part
        title="People and attendance"
        lead="Days each person clocked in, time on site, and approved leave."
      >
        {x.team.people.length === 0 ? (
          <Quiet>Nobody clocked in on these days.</Quiet>
        ) : (
          <Grid
            head={["", "Days in", "Time on site", "Leave days"]}
            rows={x.team.people.map((p) => [
              p.name,
              String(p.days),
              p.minutes ? hours(p.minutes) : "–",
              p.leaveDays ? String(p.leaveDays) : "–",
            ])}
          />
        )}
        <p className="mt-4 text-[12.5px]" style={{ color: SOFT }}>
          {x.team.salaryPaid > 0
            ? `${money(x.team.salaryPaise)} paid in salaries (${plural(x.team.salaryPaid, "person", "people")}).`
            : "No salaries marked paid for these months."}
          {x.team.leavePending > 0 &&
            ` ${plural(x.team.leavePending, "leave request")} still waiting for a decision.`}
        </p>
      </Part>

      {/* Customers ------------------------------------------------------- */}
      <Part title="Customers">
        <Split>
          <Rows
            rows={[
              ["New customers", String(x.customers.fresh)],
              ["Customers with a stay", String(x.customers.came)],
              ["Came back again", String(x.customers.returning)],
              [
                "Repeat rate",
                x.customers.came
                  ? `${Math.round((x.customers.returning / x.customers.came) * 100)}%`
                  : "–",
              ],
            ]}
          />
          <div>
            <Small>Paid the most</Small>
            {x.customers.topSpenders.length === 0 ? (
              <Quiet>No payments yet.</Quiet>
            ) : (
              <Bars
                rows={x.customers.topSpenders.map((c) => ({
                  label: c.name,
                  value: c.paise,
                }))}
                show={money}
              />
            )}
          </div>
        </Split>
      </Part>

      {/* Meds ------------------------------------------------------------ */}
      <Part
        title="Meds and care"
        lead="What the team logged for the pets, and vaccinations."
      >
        <Split>
          <Rows
            rows={[
              ["Meds given", String(x.meds.care.medication)],
              ["Meals logged", String(x.meds.care.meal)],
              ["Walks logged", String(x.meds.care.walk)],
              ["Notes", String(x.meds.care.note)],
              ["Incidents", String(x.meds.care.incident)],
            ]}
          />
          <Rows
            rows={[
              ["Vaccinations given", String(x.meds.shotsGiven)],
              ["Vaccinations still booked", String(x.meds.shotsBooked)],
              ["Shots overdue (last 30 days)", String(x.meds.overdue)],
              ["Shots due in the next 30 days", String(x.meds.dueNext30)],
            ]}
          />
        </Split>
        {x.meds.incidents.length > 0 && (
          <div className="mt-5">
            <Small>Incidents</Small>
            <ul className="grid gap-1.5 text-[13px]">
              {x.meds.incidents.map((i, k) => (
                <li key={k} className="flex gap-3">
                  <span
                    className="w-14 shrink-0 tabular-nums"
                    style={{ color: SOFT }}
                  >
                    {dayMonth(i.date)}
                  </span>
                  <span>
                    <span className="font-semibold">{i.pet}.</span> {i.note}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Part>

      {/* Visits ---------------------------------------------------------- */}
      <Part
        title="Visits"
        lead="People who came, or asked to come, and see the place."
      >
        <Funnel
          steps={[
            { label: "Visits booked", value: x.visits.total },
            { label: "Came to see", value: x.visits.came },
            { label: "Booked a stay", value: x.visits.booked },
          ]}
        />
        <p className="mt-4 text-[12.5px]" style={{ color: SOFT }}>
          {x.visits.waiting > 0
            ? `${plural(x.visits.waiting, "visit request")} still waiting for approval. `
            : ""}
          {x.visits.lost > 0 ? `${x.visits.lost} marked lost.` : ""}
        </p>
      </Part>

      {/* Leads ----------------------------------------------------------- */}
      <Part
        title="Leads"
        lead="New people who asked about a stay, where they found us, and how far they got."
      >
        <Split>
          <div>
            <Small>Where they came from</Small>
            {leadTotal === 0 ? (
              <Quiet>No new leads.</Quiet>
            ) : (
              <Bars
                rows={(
                  Object.keys(SOURCE_LABEL) as (keyof Month["leadSources"])[]
                )
                  .map((k) => ({
                    label: SOURCE_LABEL[k],
                    value: m.leadSources[k],
                  }))
                  .filter((r) => r.value > 0)
                  .sort((a, b) => b.value - a.value)}
                show={(n) => String(n)}
              />
            )}
          </div>
          <div>
            <Rows
              rows={[
                ["Still new", String(x.leads.stages.new)],
                ["Visited", String(x.leads.stages.visited)],
                ["Booked", String(x.leads.stages.booked)],
                ["Lost", String(x.leads.stages.lost)],
                [
                  "Turned into bookings",
                  m.leads
                    ? `${Math.round((x.leads.stages.booked / m.leads) * 100)}%`
                    : "–",
                ],
              ]}
            />
            {x.leads.lostReasons.length > 0 && (
              <p className="mt-3 text-[12.5px]" style={{ color: SOFT }}>
                Why they were lost:{" "}
                {x.leads.lostReasons
                  .map((r) => `${r.reason} (${r.count})`)
                  .join(", ")}
              </p>
            )}
          </div>
        </Split>
      </Part>

      {/* Send notifications ---------------------------------------------- */}
      <Part title="Send notifications">
        <Split>
          <Rows
            rows={[
              ["Notifications sent", String(x.notifications.sent)],
              ["Parents they were for", String(x.notifications.parents)],
              ["Phones they reached", String(x.notifications.phones)],
            ]}
          />
          <div>
            <Small>Latest</Small>
            {x.notifications.latest.length === 0 ? (
              <Quiet>Nothing sent.</Quiet>
            ) : (
              <ul className="grid gap-1.5 text-[13px]">
                {x.notifications.latest.map((n, k) => (
                  <li key={k} className="flex justify-between gap-3">
                    <span className="truncate">{n.title}</span>
                    <span
                      className="shrink-0 tabular-nums"
                      style={{ color: SOFT }}
                    >
                      {plural(n.phones, "phone")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Split>
      </Part>

      {/* Expense --------------------------------------------------------- */}
      <Part title="Expense">
        {m.byCategory.length === 0 ? (
          <Quiet>Nothing spent.</Quiet>
        ) : (
          <Bars
            rows={m.byCategory.map((c) => ({
              label: categoryLabel(c.category),
              value: c.amountPaise,
            }))}
            show={money}
            total={["Spent", money(m.outPaise)]}
          />
        )}
      </Part>

      {/* Payments -------------------------------------------------------- */}
      <Part title="Payments">
        <Split>
          <div>
            <Small>How it was paid</Small>
            <Bars
              rows={METHODS.map((k) => ({
                label: k.label,
                value: m.byMethod[k.value],
              })).filter((r) => r.value > 0)}
              show={money}
              total={["Money in", money(m.inPaise)]}
            />
          </div>
          <Rows
            rows={[
              ["Payments taken", String(m.payments)],
              ["Through payment links and QR", money(m.byChannel.links)],
              ["Refunds paid out", `${money(m.refundPaise)} (${m.refunds})`],
              [
                "Credit notes given",
                `${money(m.creditIssuedPaise)} (${m.creditIssued})`,
              ],
              [
                "Paid from credit",
                `${money(m.creditUsedPaise)} (${m.creditUsed})`,
              ],
            ]}
          />
        </Split>
      </Part>

      {/* Invoice --------------------------------------------------------- */}
      <Part title="Invoices and packs">
        <Rows
          rows={[
            [
              "Invoices issued",
              `${x.invoices.issued} for ${money(x.invoices.issuedPaise)}`,
            ],
            ["Drafts not issued yet", String(x.invoices.drafts)],
            ["Voided", String(x.invoices.voided)],
            [
              "Prepaid packs sold",
              `${x.invoices.packs} for ${money(x.invoices.packsPaise)}`,
            ],
          ]}
        />
      </Part>

      <p className="pt-8 text-center text-[11.5px]" style={{ color: SOFT }}>
        Risho&rsquo;s Paw Lounge, Kengeri, Bengaluru. Figures in Indian rupees.
        Comparisons are with the month before the report starts.
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

function Part({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children: ReactNode;
}) {
  return (
    <section
      className="break-inside-avoid border-b py-8 last:border-0 print:py-[10mm]"
      style={{ borderColor: LINE }}
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="h-5 w-1 rounded-full" style={{ background: YELLOW }} />
        <h2 className="font-heading text-[19px] font-semibold tracking-[-0.02em]">
          {title}
        </h2>
      </div>
      {lead && (
        <p className="-mt-3 mb-5 text-[13px]" style={{ color: SOFT }}>
          {lead}
        </p>
      )}
      {children}
    </section>
  );
}

const Split = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2 print:grid-cols-2">
    {children}
  </div>
);

const Small = ({ children }: { children: ReactNode }) => (
  <p className="mb-2 text-[12px] font-medium" style={{ color: SOFT }}>
    {children}
  </p>
);

const Quiet = ({ children }: { children: ReactNode }) => (
  <p className="text-[13px]" style={{ color: SOFT }}>
    {children}
  </p>
);

function Big({
  label,
  value,
  note,
  strong,
}: {
  label: string;
  value: string;
  note: string;
  strong?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[12px]" style={{ color: SOFT }}>
        {label}
      </p>
      <p
        className={cn(
          "mt-1 truncate font-heading text-[22px] font-semibold tracking-[-0.02em] tabular-nums",
          strong && "underline decoration-[3px] underline-offset-[6px]",
        )}
        style={strong ? { textDecorationColor: YELLOW } : undefined}
      >
        {value}
      </p>
      <p className="mt-1.5 text-[11.5px]" style={{ color: SOFT }}>
        {note}
      </p>
    </div>
  );
}

/** Two columns: what, and how much. */
function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <tbody>
        {rows.map(([a, b]) => (
          <tr
            key={a}
            className="border-b last:border-0"
            style={{ borderColor: "#f0f0f0" }}
          >
            <td className="py-2 pr-3">{a}</td>
            <td className="py-2 text-right font-semibold tabular-nums">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A small table with a heading row, for one line per person. */
function Grid({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="border-b" style={{ borderColor: LINE, color: SOFT }}>
          {head.map((h, i) => (
            <th
              key={i}
              scope="col"
              className={cn(
                "py-2 font-medium",
                i === 0 ? "text-left" : "text-right",
              )}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, k) => (
          <tr
            key={k}
            className="border-b last:border-0"
            style={{ borderColor: "#f0f0f0" }}
          >
            {r.map((c, i) => (
              <td
                key={i}
                className={cn(
                  "py-2",
                  i === 0 ? "pr-3 font-semibold" : "text-right tabular-nums",
                )}
              >
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One line per thing, with a yellow bar showing its share of the biggest. */
function Bars({
  rows,
  show,
  total,
}: {
  rows: { label: string; value: number }[];
  show: (n: number) => string;
  total?: [string, string];
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="grid gap-2.5">
      {rows.map((r) => (
        <div
          key={r.label}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 text-[13px]"
        >
          <span className="truncate">{r.label}</span>
          <span className="font-semibold tabular-nums">{show(r.value)}</span>
          <span
            className="col-span-2 mt-1 h-1.5 rounded-full"
            style={{
              width: `${Math.max(2, (r.value / max) * 100)}%`,
              background: YELLOW,
            }}
          />
        </div>
      ))}
      {total && (
        <div
          className="mt-1 flex justify-between border-t pt-2 text-[13px] font-semibold"
          style={{ borderColor: LINE }}
        >
          <span>{total[0]}</span>
          <span className="tabular-nums">{total[1]}</span>
        </div>
      )}
    </div>
  );
}

/** Steps that narrow down, each as a share of the first. */
function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const first = Math.max(1, steps[0]?.value ?? 1);
  return (
    <div className="grid gap-3">
      {steps.map((s, i) => (
        <div
          key={s.label}
          className="grid grid-cols-[10rem_minmax(0,1fr)] items-center gap-4 text-[13px]"
        >
          <span>{s.label}</span>
          <div className="flex items-center gap-3">
            <span
              className="h-7 rounded-md"
              style={{
                width: `${Math.max(3, (s.value / first) * 100)}%`,
                background: i === 0 ? INK : YELLOW,
                opacity: i === 0 ? 1 : 1 - i * 0.2,
              }}
            />
            <span className="font-semibold tabular-nums">{s.value}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Dogs and cats staying overnight, one column a night. */
function Occupancy({ m }: { m: Month }) {
  const s = m.occupancy.series;
  if (s.length < 2) return null;
  const max = Math.max(1, ...s.map((d) => d.dogs + d.cats));
  const W = 700;
  const H = 120;
  const gap = s.length > 60 ? 0.5 : 2;
  const bw = W / s.length - gap;
  const every = Math.ceil(s.length / 8);
  return (
    <div className="mt-8">
      <div className="mb-2 flex items-center justify-between">
        <Small>Pets staying overnight</Small>
        <p
          className="flex items-center gap-4 text-[11.5px]"
          style={{ color: SOFT }}
        >
          <span className="flex items-center gap-1.5">
            <span
              className="size-2 rounded-[2px]"
              style={{ background: YELLOW }}
            />{" "}
            Dogs
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="size-2 rounded-[2px]"
              style={{ background: INK }}
            />{" "}
            Cats
          </span>
          <span>Most on one night: {max}</span>
        </p>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-[120px] w-full"
        preserveAspectRatio="none"
      >
        <line x1="0" x2={W} y1={H} y2={H} stroke={LINE} />
        {s.map((d, i) => {
          const x = i * (W / s.length);
          const dh = (d.dogs / max) * (H - 4);
          const ch = (d.cats / max) * (H - 4);
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={H - dh}
                width={bw}
                height={dh}
                fill={YELLOW}
                rx="1"
              />
              <rect
                x={x}
                y={H - dh - ch}
                width={bw}
                height={ch}
                fill={INK}
                rx="1"
              />
            </g>
          );
        })}
      </svg>
      <div
        className="relative mt-1.5 h-4 text-[10.5px] tabular-nums"
        style={{ color: SOFT }}
      >
        {s.map((d, i) =>
          i % every === 0 ? (
            <span
              key={d.date}
              className="absolute -translate-x-0"
              style={{ left: `${(i / s.length) * 100}%` }}
            >
              {dayMonth(d.date)}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
