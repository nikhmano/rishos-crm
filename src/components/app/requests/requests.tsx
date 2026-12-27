"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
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
import { dayMonth, relativeDay, shortDay, stayLabel, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { PageHeader, PageTitle } from "../page-header";
import { Choice, Empty, Shimmer, button, formatPhone } from "../kit";
import { dayOf, outline, timeLabel } from "../enquiries/shared";

type Request = FunctionReturnType<typeof api.bookingRequests.board>[number];
type Status = Request["status"];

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
  const [tab, setTab] = useState<Status>("new");
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = useQuery(api.bookingRequests.board, { status: tab });
  const open = rows?.find((r) => r._id === openId);

  const share = () => {
    // The parents' address, even when this is opened from the team's one.
    const base = window.location.origin.replace("//admin.", "//parent.");
    window.open(
      `https://wa.me/?text=${encodeURIComponent(`Book a stay at Risho's Paw Lounge: ${base}/book`)}`,
      "_blank",
      "noopener",
    );
  };

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pb-20 duration-500 sm:px-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>Booking requests</PageTitle>
        <button
          type="button"
          onClick={share}
          className={cn(outline, "h-10 rounded-xl px-3.5")}
        >
          <Send className="size-4" /> Send the booking link
        </button>
      </PageHeader>

      <div className="mt-4 mb-6">
        <Choice
          label="Which ones"
          value={tab}
          options={TABS}
          onChange={setTab}
        />
      </div>

      {rows === undefined ? (
        <div className="grid gap-3">
          <Shimmer className="h-16" />
          <Shimmer className="h-16" />
        </div>
      ) : rows.length === 0 ? (
        <Empty
          title={tab === "new" ? "Nobody waiting" : "Nothing here yet"}
          body={
            tab === "new"
              ? "Bookings parents ask for with the link show up here."
              : undefined
          }
        />
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map((r) => (
            <li key={r._id}>
              <button
                type="button"
                onClick={() => setOpenId(r._id)}
                className="grid w-full cursor-pointer gap-x-6 gap-y-1 px-2 py-4 text-left transition-colors hover:bg-surface sm:grid-cols-[1fr_1.3fr_auto] sm:items-center"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[15.5px] font-semibold text-ink">
                    {names(r.pets.map((p) => p.name))}
                  </span>
                  <span className="block truncate text-[13.5px] text-ink-soft">
                    {r.owner.name}
                    {r.known ? ", customer already" : ""}
                  </span>
                </span>
                <span className="grid text-[14px] text-ink">
                  {wants(r).map((x) => (
                    <span key={x}>{x}</span>
                  ))}
                </span>
                <span className="text-[13px] text-ink-soft">
                  {relativeDay(dayOf(r._creationTime))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Sheet
        open={open !== undefined}
        onOpenChange={(v) => !v && setOpenId(null)}
      >
        <SheetContent className="w-full gap-0 overflow-hidden border-line bg-app p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[520px]">
          {open && (
            <Detail key={open._id} r={open} onDone={() => setOpenId(null)} />
          )}
        </SheetContent>
      </Sheet>
    </main>
  );
}

function Detail({ r, onDone }: { r: Request; onDone: () => void }) {
  const accept = useMutation(api.bookingRequests.accept);
  const decline = useMutation(api.bookingRequests.decline);
  const reopen = useMutation(api.bookingRequests.reopen);
  const remove = useMutation(api.bookingRequests.remove);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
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
  const yes = () =>
    run(
      () => accept({ id: r._id, sizes }),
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
      () =>
        toast(`${o.name}'s request turned down`, {
          action: {
            label: "Undo",
            onClick: () =>
              void reopen({ id: r._id }).catch((e) =>
                toast.error(errorText(e)),
              ),
          },
        }),
    );

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-6 pt-6 pb-4 pr-14">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          {names(r.pets.map((p) => p.name))}
        </SheetTitle>
        <SheetDescription className="mt-1 text-[14px] text-ink-soft">
          {r.known
            ? `This number is ${r.known}'s in Customers. New details go on their record.`
            : "New customer"}
        </SheetDescription>
      </div>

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
              <Row a="When" b={`${shortDay(s.date)}, ${timeLabel(s.time)}`} />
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
                    <Row key={a} a={a} b={`${dayMonth(d)} ${d.slice(0, 4)}`} />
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
                {pic(i, "photo") && <Pic url={pic(i, "photo")!} text="Photo" />}
                {r.pictures
                  .filter((x) => x.pet === i && x.kind === "vaccine" && x.url)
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
                onClick={() => void no()}
                className={cn(button.danger, "h-11")}
              >
                Turn down
              </button>
              <button
                type="button"
                disabled={busy || unsized >= 0}
                onClick={() => void yes()}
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
            {r.status === "declined" && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => reopen({ id: r._id }),
                    () => toast(`${o.name}'s request is back in New`),
                  )
                }
                className={button.secondary}
              >
                Put back in New
              </button>
            )}
          </div>
        )}
      </div>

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

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 text-[16px] font-semibold text-ink">{title}</h3>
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
