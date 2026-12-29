"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft, ChevronDown, Download, Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { subState } from "../bookings/subscription";
import { dayMonth, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { HeaderTools } from "../header-tools";
import { CustomerValue } from "./value";
import { SendInvoice } from "../invoices/send";
import { PageHeader, PageTitle } from "../page-header";
import { Shimmer, button, field, formatPhone } from "../kit";
import { PRICE_LIST, isSized, type BoardSize } from "@/convex/lib/prices";

type Data = NonNullable<FunctionReturnType<typeof api.people.profile>>;
type Pet = Data["pets"][number];

const small =
  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 text-[13px] font-medium text-ink hover:bg-white/[0.12]";
const glass = "rounded-3xl border border-white/10 bg-[#16202b]/75";
const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-IN")}`;
const date = (d?: string) =>
  d ? dayMonth(d) + " " + d.slice(0, 4) : undefined;

const STATUS: Record<string, { label: string; tone: string }> = {
  booked: { label: "Booked", tone: "text-sunflower" },
  checked_in: { label: "Staying", tone: "text-lawn" },
  checked_out: { label: "Went home", tone: "text-ink-soft" },
};
const PAY: Record<string, string> = {
  now: "Pay now",
  dropoff: "Pay at dropoff",
  pickup: "Pay at pick up",
};
const DIET: Record<string, string> = {
  veg: "Veg",
  nonveg: "Non-veg",
  egg: "Veg and egg",
};

/** A customer's whole profile, on its own page at /customers/RPLC001. */
export function Profile({ id }: { id: string }) {
  const router = useRouter();
  const p = useQuery(api.people.profile, { today: today(), id });

  // Opened by a pet's name or an old link: settle on the customer ID.
  const code = p?.code;
  useEffect(() => {
    if (code && id.toUpperCase() !== code)
      router.replace(`/customers/${code}`, { scroll: false });
  }, [code, id, router]);

  return (
    <main className="mx-auto w-full max-w-[1180px] px-5 pt-4 pb-28 sm:px-8 lg:pt-8">
      <PageHeader keep className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link
          href="/customers"
          aria-label="Back to customers"
          className="grid size-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-ink hover:bg-white/[0.12]"
        >
          <ArrowLeft className="size-[18px]" />
        </Link>
        <PageTitle>{p ? p.name : "Customer"}</PageTitle>
        {p?.code && (
          <span className="rounded-full bg-sunflower px-3 py-1 text-[13px] font-semibold text-black tabular-nums">
            {p.code}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <HeaderTools />
        </div>
      </PageHeader>

      {p === undefined ? (
        <div className="mt-6 grid gap-3 lg:grid-cols-2">
          <Shimmer className="h-48 rounded-3xl" />
          <Shimmer className="h-48 rounded-3xl" />
        </div>
      ) : p === null ? (
        <p className="mt-10 text-[15px] text-ink-soft">
          Nobody has this customer ID.
        </p>
      ) : (
        <Body p={p} />
      )}
    </main>
  );
}

function Body({ p }: { p: Data }) {
  return (
    <>
      <p className="mt-5 -rotate-[0.6deg] font-hand text-[22px] leading-none text-ink-soft">
        {p.code ? "with us" : "on file"} since {date(p.since)}
      </p>

      <div className="mt-6">
        <CustomerValue
          payments={p.payments}
          refunds={p.refunds}
          visits={p.visits}
        />
      </div>

      {p.customerId && <Subs customerId={p.customerId as Id<"customers">} />}

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
        <section className={cn(glass, "px-6 py-5")}>
          <Heading>Parent</Heading>
          <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Fact label="Phone">{formatPhone(p.phone)}</Fact>
            <Fact label="Emergency contact name">{p.emergencyName}</Fact>
            <Fact label="Emergency phone">
              {p.emergencyPhone && formatPhone(p.emergencyPhone)}
            </Fact>
            <Fact label="Email">{p.email}</Fact>
            <Fact label="Address" wide>
              {p.address}
            </Fact>
            <Fact label="Parent app">
              {p.usesApp ? "Signed in" : "Not signed in yet"}
            </Fact>
            <Fact label="Chose to pay">
              {p.forms[0]?.pay && PAY[p.forms[0].pay]}
            </Fact>
            <Fact label="Agreed to the terms">
              {p.forms[0] && `Yes, ${date(p.forms[0].sent)}`}
            </Fact>
            <Fact label="Tags" wide>
              {p.tags.join(", ")}
            </Fact>
            <Fact label="Notes" wide>
              {p.notes}
            </Fact>
          </dl>
        </section>
        <section className={cn(glass, "px-6 py-5")}>
          <Heading>With the lounge</Heading>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
            <Big label="Times with us">{count(p.times, "visit", "visits")}</Big>
            <Big label="In all">{count(p.days, "day", "days")}</Big>
            <Big label="Billed">{rs(p.billedRupees)}</Big>
            <Big label="Paid">{rs(p.paidRupees)}</Big>
            <Big
              label="Still to pay"
              tone={p.dueRupees ? "text-terracotta" : undefined}
            >
              {rs(p.dueRupees)}
            </Big>
            <Big label="Pets">{String(p.pets.length)}</Big>
          </dl>
        </section>
      </div>

      <Heading className="mt-9">Pets</Heading>
      {p.pets.length === 0 ? (
        <p className="mt-2 text-[14.5px] text-ink-soft">No pet on file.</p>
      ) : (
        <div className="mt-3 grid gap-3">
          {p.pets.map((x) => (
            <PetCard key={x.id} x={x} lit={x.name === p.openedPet} />
          ))}
        </div>
      )}

      <div className="mt-9">
        <section>
          <Heading>Visits</Heading>
          <AddService p={p} />
          {p.visits.length === 0 ? (
            <p className="mt-2 text-[14.5px] text-ink-soft">No stay yet.</p>
          ) : (
            <ul className="mt-3 grid gap-2 lg:grid-cols-2">
              {p.visits.map((x) => (
                <li key={x.id} className={cn(glass, "rounded-2xl px-4 py-3")}>
                  <Row
                    left={`${dayMonth(x.from)}${x.to !== x.from ? ` to ${dayMonth(x.to)}` : ""}`}
                    right={STATUS[x.status]}
                  />
                  <p className="mt-0.5 text-[13.5px] text-ink-soft">
                    {x.service} · {x.pets.join(", ")} ·{" "}
                    {count(
                      x.days,
                      x.status === "checked_in" ? "day so far" : "day",
                      x.status === "checked_in" ? "days so far" : "days",
                    )}
                  </p>
                  {x.billRupees !== undefined && (
                    <p className="mt-1 text-[13.5px] text-ink tabular-nums">
                      Bill {rs(x.billRupees)} · paid {rs(x.paidRupees)}
                      {x.dueRupees ? (
                        <span className="text-terracotta">
                          {" "}
                          · {rs(x.dueRupees)} to pay
                        </span>
                      ) : null}
                    </p>
                  )}
                  {[
                    x.kennels.length && `Kennel: ${x.kennels.join(", ")}`,
                    x.addOns.length &&
                      `Add-ons: ${x.addOns.map((a) => `${a.name} (${rs(a.rupees)})`).join(", ")}`,
                    x.cameAt && `Checked in ${x.cameAt}`,
                    x.leftAt && `Checked out ${x.leftAt}`,
                    x.notes && `Note: ${x.notes}`,
                  ]
                    .filter(Boolean)
                    .map((line) => (
                      <p
                        key={String(line)}
                        className="mt-0.5 text-[12.5px] text-ink-soft"
                      >
                        {line}
                      </p>
                    ))}
                  <Desk x={x} />
                  <Story id={x.id} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="mt-9 grid gap-8 lg:grid-cols-2">
        <List
          title="Payments"
          none="No payment yet."
          rows={p.payments.map((x) => ({
            key: x.id,
            left: rs(x.rupees),
            right: {
              label: dayMonth(x.on) + " " + x.on.slice(0, 4),
              tone: "text-ink-soft",
            },
            lines: [
              [METHOD[x.method] ?? x.method, x.ref, x.by && `taken by ${x.by}`]
                .filter(Boolean)
                .join(" · "),
              x.note,
            ],
          }))}
        />
        <List
          title="Reminders"
          none="Nothing on the reminders board for them."
          rows={p.reminders.map((x) => ({
            key: x.key,
            left: x.item ?? x.title,
            right: {
              label: dayMonth(x.date),
              tone: x.date < today() ? "text-terracotta" : "text-ink-soft",
            },
            lines: [
              [x.pets.join(", "), STAGE[x.stage] ?? x.stage]
                .filter(Boolean)
                .join(" · "),
            ],
          }))}
        />
        <List
          title="Vaccine record"
          none="No shot saved on their pets' records."
          rows={p.shots.map((x) => ({
            key: x.id,
            left: `${x.vaccine}, ${x.pet}`,
            right: x.dueOn
              ? { label: `next ${date(x.dueOn)}`, tone: "text-sunflower" }
              : undefined,
            lines: [x.givenOn && `Given ${date(x.givenOn)}`, x.note],
          }))}
        />
        {p.packs.length > 0 && (
          <List
            title="Packs"
            none=""
            rows={p.packs.map((x) => ({
              key: x.id,
              left: `${x.name}, ${x.pet}`,
              right: { label: rs(x.rupees), tone: "text-ink-soft" },
              lines: [
                `${x.sessions} sessions · ${dayMonth(x.from)} to ${date(x.until)}`,
              ],
            }))}
          />
        )}
        {p.invoices.length > 0 && (
          <section>
            <Heading>Invoices</Heading>
            <ul className="mt-3 grid gap-2">
              {p.invoices.map((x) => (
                <li
                  key={x.id}
                  className={cn(
                    glass,
                    "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-3",
                  )}
                >
                  <Link
                    href={`/invoices/${x.id}`}
                    title="Open invoice"
                    className="min-w-0 flex-1 underline-offset-[3px] hover:underline"
                  >
                    <span className="text-[15px] font-semibold text-ink tabular-nums">
                      {x.number} · {rs(x.rupees)}
                    </span>
                    <span className="block text-[13px] text-ink-soft">
                      {x.status === "draft" ? "Draft" : "Issued"}
                      {x.on ? `, ${date(x.on)}` : ""}
                    </span>
                  </Link>
                  <Link href={`/invoices/${x.id}?download=1`} className={small}>
                    <Download className="size-4" />
                    Download
                  </Link>
                  <SendInvoice id={x.id} short className={small} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {p.refunds.length > 0 && (
          <List
            title="Refunds and credit notes"
            none=""
            rows={p.refunds.map((x) => ({
              key: x.id,
              left: `${x.kind === "credit" ? "Credit note" : "Refund"} · ${rs(x.rupees)}`,
              right: { label: date(x.on) ?? "", tone: "text-ink-soft" },
              lines: [x.reason],
            }))}
          />
        )}
      </div>
    </>
  );
}

const METHOD: Record<string, string> = {
  upi: "UPI",
  cash: "Cash",
  card: "Card",
  bank: "Bank transfer",
  credit: "From credit",
};
const STAGE: Record<string, string> = {
  pending: "Pending",
  sent: "Reminder sent",
  coming: "Client coming",
  done: "Done",
  no: "Client said no",
};

function List({
  title,
  none,
  rows,
}: {
  title: string;
  none: string;
  rows: {
    key: string;
    left: string;
    right?: { label: string; tone: string };
    lines: (string | false | undefined | null)[];
  }[];
}) {
  return (
    <section>
      <Heading>{title}</Heading>
      {rows.length === 0 ? (
        <p className="mt-2 text-[14.5px] text-ink-soft">{none}</p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {rows.map((r) => (
            <li key={r.key} className={cn(glass, "rounded-2xl px-4 py-3")}>
              <Row left={r.left} right={r.right} />
              {r.lines
                .filter((l): l is string => !!l)
                .map((l) => (
                  <p key={l} className="mt-0.5 text-[13.5px] text-ink-soft">
                    {l}
                  </p>
                ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PetCard({ x, lit }: { x: Pet; lit: boolean }) {
  const f = x.form;
  const weight = x.weightKg
    ? `${x.weightKg} kg`
    : f?.weightKg
      ? `${f.weightKg} kg`
      : f?.weightBand;
  const neutered =
    f?.neutered === "unsure"
      ? "Not sure"
      : (x.neutered ?? (f?.neutered ? f.neutered === "yes" : undefined)) ===
          undefined
        ? undefined
        : (x.neutered ?? f?.neutered === "yes")
          ? "Yes"
          : "No";
  return (
    <section
      className={cn(
        glass,
        "px-6 py-5",
        lit && "border-sunflower/50 bg-sunflower/[0.07]",
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-hand text-[30px] leading-none text-ink">
          {x.name}
        </h3>
        {x.code && (
          <span className="text-[12.5px] font-semibold text-sunflower tabular-nums">
            {x.code}
          </span>
        )}
        <span className="text-[14px] text-ink-soft">
          {[x.species === "cat" ? "Cat" : "Dog", x.breed || f?.breed]
            .filter(Boolean)
            .join(", ")}
        </span>
      </div>

      <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Birthday">{date(x.born ?? f?.birthDate)}</Fact>
        <Fact label="Sex">
          {(x.sex ?? f?.sex) === "male"
            ? "Male"
            : (x.sex ?? f?.sex) === "female"
              ? "Female"
              : undefined}
        </Fact>
        <Fact label="Neutered">{neutered}</Fact>
        <Fact label="Weight">{weight}</Fact>
        <Fact label="Adopted">
          {f?.adopted === undefined ? undefined : f.adopted ? "Yes" : "No"}
        </Fact>
        <Fact label="Blood group">{f?.bloodGroup}</Fact>
        <Fact label="Microchip">{f?.microchip}</Fact>
        <Fact label="Instagram">{f?.instagram}</Fact>
        <Fact label="Photos on our pages">
          {f ? (f.photoConsent ? "Allowed" : "Not allowed") : undefined}
        </Fact>
        <Fact label="Rabies">{date(f?.rabiesOn)}</Fact>
        <Fact label={x.species === "cat" ? "Tricat" : "DHPPi"}>
          {date(f?.coreOn)}
        </Fact>
        <Fact label="Kennel cough">{date(f?.kennelCoughOn)}</Fact>
        <Fact label="Dewormed">{date(x.dewormedOn ?? f?.dewormedOn)}</Fact>
        <Fact label="Tick and flea">
          {[f?.tick, date(x.tickTreatedOn)].filter(Boolean).join(", ")}
        </Fact>
        <Fact label="Food">{DIET[f?.diet ?? x.diet ?? ""]}</Fact>
        <Fact label="Allergies">{x.allergies ?? f?.allergies}</Fact>
        <Fact label="Vet">
          {[
            x.vetName ?? f?.vetName,
            (x.vetPhone ?? f?.vetPhone) &&
              formatPhone((x.vetPhone ?? f?.vetPhone)!),
          ]
            .filter(Boolean)
            .join(", ")}
        </Fact>
        <Fact label="Meals" wide>
          {f?.meals.length
            ? f.meals
                .map((m) => [m.time, m.food, m.qty].filter(Boolean).join(" "))
                .join(" · ")
            : x.feeding}
        </Fact>
        <Fact label="Medicines" wide>
          {f?.meds.length
            ? f.meds
                .map((m) => [m.name, m.dose, m.time].filter(Boolean).join(" "))
                .join(" · ")
            : x.medication}
        </Fact>
        <Fact label="Health notes" wide>
          {x.medicalNotes}
        </Fact>
        <Fact label="Vaccine notes" wide>
          {x.vaccinationNotes}
        </Fact>
        <Fact label="Behaviour" wide>
          {x.behaviourNotes}
        </Fact>
      </dl>

      {f && (f.photos.length > 0 || f.booklet.length > 0) && (
        <div className="mt-5 flex flex-wrap gap-5">
          <Pics label="Photos" urls={f.photos} alt={`${x.name}`} />
          <Pics
            label="Vaccine booklet"
            urls={f.booklet}
            alt={`${x.name}'s vaccine booklet`}
          />
        </div>
      )}
    </section>
  );
}

const CONDITION: Record<string, string> = {
  good: "Good",
  fair: "Fair",
  poor: "Poor",
};

/** Their repeat bookings on Razorpay autopay, with a way to stop one. */
function Subs({ customerId }: { customerId: Id<"customers"> }) {
  const list = useQuery(api.subscriptions.forCustomer, { customerId });
  const cancel = useMutation(api.subscriptions.cancel);
  const [asking, setAsking] = useState<string | null>(null);
  if (!list || list.length === 0) return null;
  return (
    <section className="mt-3">
      <ul className="grid gap-2 lg:grid-cols-2">
        {list.map((s) => {
          const state = subState(s.status);
          const live = !["cancelled", "ended", "failed"].includes(s.status);
          return (
            <li key={s.id} className={cn(glass, "rounded-2xl px-4 py-3")}>
              <Row
                left={`Subscription: ${s.repeat.toLowerCase()}`}
                right={{ label: state.label, tone: state.tone }}
              />
              <p className="mt-0.5 text-[13.5px] text-ink-soft tabular-nums">
                From {dayMonth(s.startsOn)}
                {s.ends
                  ? `, ends ${s.endsOn ? dayMonth(s.endsOn) : s.ends}`
                  : ""}
                {s.chargePaise !== null
                  ? `, autopay ${rs(s.chargePaise / 100)} ${s.charge}`
                  : ""}
                {s.paidCount ? `, paid ${s.paidCount} times` : ""}
              </p>
              {live && s.next.length > 0 && (
                <p className="mt-0.5 text-[12.5px] text-ink-soft">
                  Next visits: {s.next.map(dayMonth).join(", ")}
                </p>
              )}
              {s.problem && (
                <p className="mt-1 text-[13px] text-terracotta">{s.problem}</p>
              )}
              {live && (
                <div className="mt-2 flex items-center gap-3 text-[13px]">
                  {asking === s.id ? (
                    <>
                      <span className="text-ink-soft">
                        Stop it? Autopay ends. This can&apos;t be undone.
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          cancel({ id: s.id })
                            .then(() => setAsking(null))
                            .catch((err) => toast.error(errorText(err)))
                        }
                        className="cursor-pointer font-semibold text-terracotta underline-offset-[3px] hover:underline"
                      >
                        Yes, stop
                      </button>
                      <button
                        type="button"
                        onClick={() => setAsking(null)}
                        className="cursor-pointer text-ink-soft underline-offset-[3px] hover:underline"
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAsking(s.id)}
                      className="cursor-pointer text-ink-soft underline-offset-[3px] hover:text-terracotta hover:underline"
                    >
                      Stop subscription
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What the desk saved for a stay: photos, belongings, the doctor's report. */
function Desk({ x }: { x: Data["visits"][number] }) {
  if (!x.photos.length && !x.belongings.length && !x.reports.length)
    return null;
  const gone = x.status === "checked_out";
  return (
    <div className="mt-3 grid gap-3 border-t border-white/10 pt-3">
      {x.photos.length > 0 && (
        <div className="flex flex-wrap gap-2.5">
          {x.photos.map((ph) => (
            <figure key={ph.url} className="w-24">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={ph.url}
                alt={`${ph.pet} at check-${ph.at}`}
                draggable={false}
                className="size-24 rounded-2xl border border-white/10 object-cover"
              />
              <figcaption className="mt-1 truncate text-[11.5px] text-ink-soft">
                {ph.pet}, check-{ph.at}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {x.belongings.length > 0 && (
        <div>
          <p className="text-[11.5px] text-ink-soft">
            Came with
            {x.returnedBy ? `, all handed back by ${x.returnedBy}` : ""}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {x.belongings.map((b) => (
              <span
                key={b.name}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] leading-none",
                  b.back
                    ? "bg-lawn/14 text-lawn"
                    : gone
                      ? "bg-terracotta/14 text-terracotta"
                      : "bg-white/[0.07] text-ink",
                )}
              >
                {b.name}
                {b.back ? ", returned" : gone ? ", not returned" : ""}
              </span>
            ))}
          </div>
        </div>
      )}
      {x.reports.map((r) => (
        <div key={r.id} className="rounded-xl bg-white/[0.045] px-3.5 py-3">
          <p className="flex items-baseline justify-between gap-3">
            <span className="text-[14px] font-semibold text-ink">
              Medical report, {r.pet}
            </span>
            <span
              className={cn(
                "shrink-0 text-[12.5px]",
                r.signedAt ? "text-lawn" : "text-sunflower",
              )}
            >
              {r.signedAt ? "Signed" : "Not signed yet"}
            </span>
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            <Fact label="Weight">
              {r.weightKg ? `${r.weightKg} kg` : undefined}
            </Fact>
            <Fact label="Temperature">
              {r.temperature && /^[\d.]+$/.test(r.temperature)
                ? `${r.temperature} °C`
                : r.temperature}
            </Fact>
            <Fact label="Condition">
              {r.condition ? CONDITION[r.condition] : undefined}
            </Fact>
          </dl>
          <dl className="mt-2 grid gap-2">
            <Fact label="Findings">{r.findings}</Fact>
            <Fact label="Treatment given">{r.treatment}</Fact>
            <Fact label="Advice for home">{r.advice}</Fact>
            <Fact label="Sent to the parent">{r.parentNote}</Fact>
          </dl>
          <p className="mt-2 text-[12.5px] text-ink-soft">
            {r.signedAt
              ? `Signed digitally by ${r.signedBy}, ${new Date(
                  r.signedAt,
                ).toLocaleString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}`
              : `Written by ${r.writtenBy}`}
          </p>
        </div>
      ))}
    </div>
  );
}

/** An extra service the customer took, added to one of their stays. */
function AddService({ p }: { p: Data }) {
  const add = useMutation(api.desk.addService);
  const stays = p.visits.filter((x) => x.petIds.length > 0);
  const [open, setOpen] = useState(false);
  const [stayId, setStayId] = useState("");
  const [petId, setPetId] = useState("");
  const [itemId, setItemId] = useState("");
  const [size, setSize] = useState<BoardSize | "">("");
  const [busy, setBusy] = useState(false);
  if (stays.length === 0) return null;
  // The stay they are on now, else the latest one.
  const stay =
    stays.find((x) => x.id === stayId) ??
    stays.find((x) => x.status === "checked_in") ??
    stays[0];
  const pets = p.pets.filter((x) => stay.petIds.includes(x.id));
  const pet = pets.find((x) => x.id === petId) ?? pets[0];
  const groups = PRICE_LIST.map((g) => ({
    ...g,
    items: g.items.filter((i) => !i.species || i.species === pet?.species),
  })).filter((g) => g.items.length > 0);
  const item = groups.flatMap((g) => g.items).find((i) => i.id === itemId);
  const needSize = !!item && isSized(item) && !pet?.weightKg;
  const span = (x: (typeof stays)[number]) =>
    `${dayMonth(x.from)}${x.to !== x.from ? ` to ${dayMonth(x.to)}` : ""}, ${x.pets.join(", ")}`;

  async function go() {
    if (!pet || !itemId) return;
    setBusy(true);
    try {
      const done = await add({
        bookingId: stay.id as Id<"bookings">,
        petId: pet.id as Id<"pets">,
        itemId,
        size: needSize && size ? size : undefined,
      });
      toast(`${done.name} added, ${rs(done.rupees)} on the bill`);
      setItemId("");
      setOpen(false);
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(button.secondary, "mt-3")}
      >
        <Plus className="size-4" />
        Add a service
      </button>
    );
  return (
    <div className={cn(glass, "mt-3 grid gap-3 rounded-2xl px-4 py-3.5")}>
      <p className="text-[14px] font-semibold text-ink">
        Add a service they took
      </p>
      <div className="flex flex-wrap gap-2">
        {stays.length > 1 && (
          <select
            value={stay.id}
            onChange={(e) => {
              setStayId(e.target.value);
              setPetId("");
              setItemId("");
            }}
            aria-label="Which stay"
            className={cn(field, "w-auto")}
          >
            {stays.map((x) => (
              <option key={x.id} value={x.id}>
                {span(x)}
              </option>
            ))}
          </select>
        )}
        {pets.length > 1 && (
          <select
            value={pet?.id}
            onChange={(e) => {
              setPetId(e.target.value);
              setItemId("");
            }}
            aria-label="Which pet"
            className={cn(field, "w-auto")}
          >
            {pets.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
        <select
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
          aria-label="Service"
          className={cn(field, "min-w-0 flex-1")}
        >
          <option value="">Pick a service</option>
          {groups.map((g) => (
            <optgroup key={g.id} label={g.name}>
              {g.items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {needSize && (
          <select
            value={size}
            onChange={(e) => setSize(e.target.value as BoardSize)}
            aria-label="Dog's size"
            className={cn(field, "w-auto")}
          >
            <option value="">Size</option>
            <option value="small">Small</option>
            <option value="medium">Medium</option>
            <option value="large">Large</option>
          </select>
        )}
      </div>
      <p className="text-[12.5px] text-ink-soft">
        Goes on the bill for {stays.length > 1 ? "that stay" : span(stay)}, at
        the price list rate.
      </p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={button.quiet}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy || !itemId || (needSize && !size)}
          onClick={go}
          className={cn(button.primary, "disabled:opacity-40")}
        >
          Add to the bill
        </button>
      </div>
    </div>
  );
}

/**
 * The whole stay, opened on demand: who checked the pet in and out, each
 * day's care with who did it, what was sent to the parent, and the money.
 */
function Story({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const d = useQuery(
    api.people.stayStory,
    open ? { bookingId: id as Id<"bookings"> } : "skip",
  );
  const when = (at?: string) =>
    at ? `${dayMonth(at.slice(0, 10))}, ${at.slice(11)}` : "";
  const days = d ? [...new Set(d.ticks.map((t) => t.date))] : [];
  const empty =
    d &&
    !d.cameAt &&
    !d.leftAt &&
    !d.doctor &&
    d.ticks.length + d.updates.length + d.notes.length + d.payments.length ===
      0;
  const sub = "text-[11.5px] text-ink-soft";
  return (
    <div className="mt-3 border-t border-white/10 pt-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left text-[13.5px] font-medium text-sunflower"
      >
        Everything from this stay
        <ChevronDown
          className={cn("size-4 transition-transform", open && "rotate-180")}
          strokeWidth={2}
        />
      </button>
      {open && d === undefined && <Shimmer className="mt-3 h-16 rounded-xl" />}
      {open && empty && (
        <p className="mt-2 text-[13px] text-ink-soft">
          Nothing was recorded on this stay yet.
        </p>
      )}
      {open && d && !empty && (
        <div className="mt-3 grid gap-4">
          {(d.cameAt || d.leftAt || d.doctor) && (
            <div className="grid gap-0.5 text-[13px] text-ink">
              {d.cameAt && (
                <p>
                  Checked in {when(d.cameAt)}
                  {d.cameBy ? ` by ${d.cameBy}` : ""}
                </p>
              )}
              {d.doctor && (
                <p>
                  Sent to the doctor {when(d.doctor.at)} by {d.doctor.by}
                </p>
              )}
              {d.leftAt && (
                <p>
                  Checked out {when(d.leftAt)}
                  {d.leftBy ? ` by ${d.leftBy}` : ""}
                </p>
              )}
            </div>
          )}
          {days.length > 0 && (
            <div>
              <p className={sub}>Daily care</p>
              <div className="mt-1.5 grid gap-2.5">
                {days.map((day) => (
                  <div key={day}>
                    <p className="text-[13px] font-semibold text-ink">
                      {dayMonth(day)}
                    </p>
                    <ul className="mt-0.5 grid gap-0.5">
                      {d.ticks
                        .filter((t) => t.date === day)
                        .map((t) => (
                          <li
                            key={`${t.task}${t.pet}`}
                            className="flex items-baseline justify-between gap-3 text-[13px]"
                          >
                            <span className="text-ink">
                              {t.task}
                              {d.ticks.some((o) => o.pet !== t.pet)
                                ? `, ${t.pet}`
                                : ""}
                            </span>
                            <span className="shrink-0 text-[12px] text-ink-soft tabular-nums">
                              {t.by}
                              {t.at ? `, ${t.at}` : ""}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
          {d.updates.length > 0 && (
            <div>
              <p className={sub}>Sent to the parent</p>
              <ul className="mt-1.5 grid gap-2.5">
                {d.updates.map((u) => (
                  <li key={u.id}>
                    <p className="text-[13px] text-ink">{u.message}</p>
                    <p className="text-[12px] text-ink-soft">
                      {dayMonth(u.date)}, {u.pets.join(", ")}, by {u.by}
                    </p>
                    {u.media.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {u.media.map((m) =>
                          m.kind === "video" ? (
                            <video
                              key={m.url}
                              src={m.url}
                              poster={m.poster ?? undefined}
                              controls
                              controlsList="nodownload"
                              disablePictureInPicture
                              preload="none"
                              className="h-24 rounded-2xl border border-white/10"
                            />
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={m.url}
                              src={m.url}
                              alt={u.message}
                              draggable={false}
                              className="size-24 rounded-2xl border border-white/10 object-cover"
                            />
                          ),
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {d.notes.length > 0 && (
            <div>
              <p className={sub}>Care notes</p>
              <ul className="mt-1.5 grid gap-1">
                {d.notes.map((n) => (
                  <li key={n.id} className="text-[13px] text-ink">
                    {dayMonth(n.date)}, {n.pet}: {n.kind.replace(/_/g, " ")}
                    {n.note ? `, ${n.note}` : ""}
                    <span className="text-ink-soft"> by {n.by}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {d.payments.length > 0 && (
            <div>
              <p className={sub}>Payments</p>
              <ul className="mt-1.5 grid gap-0.5">
                {d.payments.map((pay) => (
                  <li
                    key={pay.id}
                    className="flex items-baseline justify-between gap-3 text-[13px]"
                  >
                    <span className="text-ink tabular-nums">
                      {rs(pay.rupees)} by {pay.method.replace(/_/g, " ")},{" "}
                      {dayMonth(pay.date)}
                    </span>
                    <span className="shrink-0 text-[12px] text-ink-soft tabular-nums">
                      {[pay.ref, pay.by].filter(Boolean).join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Pics({
  label,
  urls,
  alt,
}: {
  label: string;
  urls: string[];
  alt: string;
}) {
  if (urls.length === 0) return null;
  return (
    <div>
      <p className="text-[11.5px] text-ink-soft">{label}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {urls.map((u, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={u}
            src={u}
            alt={`${alt} ${i + 1}`}
            draggable={false}
            className="size-24 rounded-2xl border border-white/10 object-cover"
          />
        ))}
      </div>
    </div>
  );
}

function Heading({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <h2
      className={cn(
        "font-heading text-[17px] font-semibold tracking-[-0.01em] text-ink",
        className,
      )}
    >
      {children}
    </h2>
  );
}

function Row({
  left,
  right,
}: {
  left: string;
  right?: { label: string; tone: string };
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[15px] font-semibold text-ink tabular-nums">
        {left}
      </span>
      {right && (
        <span className={cn("shrink-0 text-[13px]", right.tone)}>
          {right.label}
        </span>
      )}
    </div>
  );
}

/** One answer. An unanswered one shows as "not given", so gaps are plain. */
function Fact({
  label,
  children,
  wide,
}: {
  label: string;
  children?: string | false;
  wide?: boolean;
}) {
  return (
    <div className={cn("min-w-0", wide && "sm:col-span-2")}>
      <dt className="text-[11.5px] text-ink-soft">{label}</dt>
      <dd
        className={cn(
          "text-[14.5px] break-words",
          children ? "font-medium text-ink" : "text-ink-soft/60",
        )}
      >
        {children || "not given"}
      </dd>
    </div>
  );
}

function Big({
  label,
  children,
  tone,
}: {
  label: string;
  children: string;
  tone?: string;
}) {
  return (
    <div>
      <dt className="text-[11.5px] text-ink-soft">{label}</dt>
      <dd
        className={cn(
          "font-heading text-[22px] font-semibold tracking-[-0.02em] tabular-nums",
          tone ?? "text-ink",
        )}
      >
        {children}
      </dd>
    </div>
  );
}
