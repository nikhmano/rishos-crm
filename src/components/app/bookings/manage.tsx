"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Camera, Cat, Dog, Package, Pill, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SCHEDULE, mediaOf } from "@/convex/lib/schedule";
import { MediaAskDialog, type MediaAsk } from "./media-ask";
import { BelongingsDialog, type BelongingsFor } from "./belongings";
import { cn } from "@/lib/utils";
import { Moving } from "@/components/still";
import { DrawnTick } from "../enquiries/decided";
import { PetLink } from "@/components/app/pet-link";
import Image from "next/image";
import { photoFor } from "@/lib/breed-photo";

type Board = FunctionReturnType<typeof api.rooms.board>;
type Stay = Board["stays"][number];

// Minutes after midnight in India, to light up the slot that's on now.
function nowIst() {
  const d = new Date(Date.now() + 330 * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * The day's schedule as a sheet: a row per pet in the lounge, a column per
 * slot. Staff tick each one off as it's done.
 */
export function Manage({
  data,
  date,
  onOpen,
}: {
  data: Board | undefined;
  date: string;
  onOpen: (key: string) => void;
}) {
  const checks = useQuery(api.checks.day, { date });
  const toggle = useMutation(api.checks.toggle);
  // A slot that needs a photo or video, just ticked: ask for it.
  const [ask, setAsk] = useState<MediaAsk | null>(null);
  const [items, setItems] = useState<BelongingsFor | null>(null);
  // Boxes ticked on this visit: their tick draws itself; older ones sit still.
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  // The clock, checked every half minute so the slot that's on moves by itself.
  const [now, setNow] = useState(nowIst);
  useEffect(() => {
    const t = setInterval(() => setNow(nowIst()), 30_000);
    return () => clearInterval(t);
  }, []);
  // The slot that's on now: the last one that has started.
  const current = [...SCHEDULE].reverse().find((t) => t.at <= now)?.key;
  // Bring that slot to the middle of the sheet whenever it changes.
  const sheet = useRef<HTMLDivElement>(null);
  const ready = Boolean(data && checks);
  useEffect(() => {
    const box = sheet.current;
    if (!box || !current) return;
    const col = box.querySelector<HTMLElement>(`[data-slot="${current}"]`);
    const pet = box.querySelector<HTMLElement>("[data-pet-col]");
    if (!col) return;
    // Centred in the room right of the pinned Pet column.
    const left = pet?.offsetWidth ?? 0;
    const room = box.clientWidth - left;
    box.scrollLeft = Math.max(
      0,
      col.offsetLeft - left - (room - col.offsetWidth) / 2,
    );
  }, [current, ready]);

  // The sheet's height: from where it starts down to the bottom of the
  // screen, less a small margin. Worked out again when the window resizes.
  // The page's own bottom padding is taken back, so the sheet can run to
  // 20px off the bottom edge without the page growing a scroll.
  const [fit, setFit] = useState<number | undefined>(undefined);
  const [pull, setPull] = useState(0);
  useEffect(() => {
    const box = sheet.current;
    if (!box) return;
    const measure = () => {
      const main = box.closest("main");
      setPull(main ? parseFloat(getComputedStyle(main).paddingBottom) : 0);
      setFit(
        Math.max(
          320,
          window.innerHeight - box.getBoundingClientRect().top - 20,
        ),
      );
    };
    measure();
    // Also when the part above changes height (a line wrapping on a
    // narrower screen, the sidebar folding away).
    const watch = new ResizeObserver(measure);
    const main = box.closest("main");
    if (main) watch.observe(main);
    window.addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ready]);

  if (!data || !checks)
    return <div className="mt-10 h-[420px] rounded-xl bg-white/[0.05]" />;

  const roomName = new Map(data.rooms.map((r) => [r._id, r.name]));
  const order = new Map(
    [...data.rooms]
      .sort(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          a.name.localeCompare(b.name, undefined, { numeric: true }),
      )
      .map((r, i) => [r._id as string, i]),
  );
  const place = (id: string | null) =>
    (id ? order.get(id) : undefined) ?? Number.MAX_SAFE_INTEGER;

  const pets = data.stays
    .filter(
      (s) => s.status === "checked_in" && s.checkIn <= date && s.until >= date,
    )
    // Walk the building in order: Kennel 1 to 28, then the cat rooms.
    // Pets without a kennel yet come last.
    .sort(
      (a, b) =>
        place(a.roomId) - place(b.roomId) || a.petName.localeCompare(b.petName),
    );

  const done = new Map(checks.map((c) => [`${c.petId}:${c.task}`, c]));

  const tick = (s: Stay, task: string) => {
    const k = `${s.petId}:${task}`;
    setFresh((f) => {
      const next = new Set(f);
      if (done.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
    return toggle({
      bookingId: s.bookingId as Id<"bookings">,
      petId: s.petId as Id<"pets">,
      date,
      task,
    })
      .then((on) => {
        const kind = mediaOf(task);
        if (!on || !kind) return;
        setAsk({
          bookingId: s.bookingId as Id<"bookings">,
          petId: s.petId as Id<"pets">,
          petName: s.petName,
          date,
          slot: SCHEDULE.find((t) => t.key === task)?.title ?? "This",
          kind,
          tag:
            task === "breakfast" || task === "dinner"
              ? "Meal"
              : task === "play_pm"
                ? "Playtime"
                : "Walk",
        });
      })
      .catch((e: unknown) =>
        toast.error(e instanceof Error ? e.message : "Couldn't save that."),
      );
  };

  if (pets.length === 0)
    return (
      <p className="mt-10 rounded-xl border border-white/10 px-5 py-10 text-center text-[14.5px] text-ink-soft">
        No pets checked in today. Pets show here once they&apos;re checked in.
      </p>
    );

  // The day so far, for the line above the sheet.
  const nowSlot = SCHEDULE.find((t) => t.key === current);
  const nowDone = current
    ? pets.filter((s) => done.has(`${s.petId}:${current}`)).length
    : 0;
  const passed = SCHEDULE.filter((t) => t.at <= now);
  const dayDone = pets.reduce(
    (n, s) => n + passed.filter((t) => done.has(`${s.petId}:${t.key}`)).length,
    0,
  );
  const dayDue = pets.length * passed.length;
  const isPast = (t: (typeof SCHEDULE)[number]) =>
    t.at <= now && t.key !== current;
  // The column that's on now: a soft yellow wash, brightest at the top.
  const nowCol =
    "bg-[linear-gradient(180deg,rgba(242,194,48,0.11),rgba(242,194,48,0.035))]";

  return (
    <section
      aria-label="Today's schedule"
      className="mt-10"
      style={{ marginBottom: -pull }}
    >
      {/* What's on now, and how the day is going, in one line. */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        {nowSlot ? (
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[12.5px] font-medium text-sunflower">
              <span className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-sunflower/60" />
                <span className="relative size-2 rounded-full bg-sunflower" />
              </span>
              On now, {nowSlot.time}
            </p>
            <p className="mt-1 font-heading text-[22px] font-semibold tracking-[-0.015em] text-ink">
              {nowSlot.title}
            </p>
            <p className="mt-1 text-[12.5px] text-ink-soft">
              Tap a circle when it&apos;s done. Dashed ones are slots already
              past.
            </p>
          </div>
        ) : (
          <p className="text-[14px] text-ink-soft">
            The day starts at 6:30 AM.
          </p>
        )}
        <div className="flex items-end gap-10">
          {nowSlot && (
            <Tally label="Done this slot" n={nowDone} of={pets.length} />
          )}
          <Tally label="Done today so far" n={dayDone} of={dayDue} />
        </div>
      </div>

      <div
        ref={sheet}
        // Runs down to the bottom of the screen (see the effect above), and
        // scrolling inside stops at its ends instead of pulling the page.
        style={{ maxHeight: fit }}
        className="isolate min-h-[320px] overflow-auto overscroll-contain rounded-3xl border border-white/10 bg-[#16202b]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl"
      >
        <table className="w-max min-w-full border-separate border-spacing-0 text-[13.5px]">
          <thead>
            <tr>
              <th
                data-pet-col
                className="sticky top-0 left-0 z-30 min-w-[200px] border-r border-b border-white/10 bg-[#16202b] px-5 py-4 text-left align-bottom text-[12.5px] font-medium text-ink-soft"
              >
                {pets.length} {pets.length === 1 ? "pet" : "pets"} in
              </th>
              {SCHEDULE.map((t) => {
                const on = t.key === current;
                return (
                  <th
                    key={t.key}
                    data-slot={t.key}
                    title={t.detail}
                    className={cn(
                      "sticky top-0 z-20 w-[120px] min-w-[120px] border-b border-white/10 bg-[#16202b] px-3 pt-4 pb-3.5 text-center align-top font-normal",
                    )}
                  >
                    {on && (
                      <>
                        <span
                          aria-hidden
                          className={cn("absolute inset-0 -z-10", nowCol)}
                        />
                        <span
                          aria-hidden
                          className="absolute inset-x-3 top-0 h-[2px] rounded-b-full bg-sunflower"
                        />
                      </>
                    )}
                    <span
                      className={cn(
                        "block text-[12px] font-semibold tabular-nums",
                        on
                          ? "text-sunflower"
                          : isPast(t)
                            ? "text-ink-soft/50"
                            : "text-ink-soft",
                      )}
                    >
                      {t.time}
                    </span>
                    <span
                      className={cn(
                        "mt-1 block leading-snug",
                        on
                          ? "font-medium text-ink"
                          : isPast(t)
                            ? "text-ink-soft/70"
                            : "text-ink",
                      )}
                    >
                      {t.title}
                    </span>
                    {mediaOf(t.key) && (
                      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-sunflower/12 px-2 py-0.5 text-[11px] font-medium text-sunflower">
                        {mediaOf(t.key) === "video" ? (
                          <Video className="size-3" strokeWidth={2} />
                        ) : (
                          <Camera className="size-3" strokeWidth={2} />
                        )}
                        {mediaOf(t.key) === "video" ? "Video" : "Photo"}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pets.map((s) => {
              const photo = s.breed
                ? photoFor(s.breed, s.species === "cat" ? "cat" : "dog")
                : undefined;
              const Icon = s.species === "cat" ? Cat : Dog;
              return (
                <tr key={s.key} className="group">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-r border-b border-white/10 bg-[#16202b] px-5 py-3 text-left font-normal transition-colors group-hover:bg-[#1d2935]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpen(s.key)}
                      className="flex w-full cursor-pointer items-center gap-3 text-left"
                    >
                      <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-white/[0.08] ring-1 ring-white/10">
                        {photo ? (
                          <Image
                            src={photo}
                            alt=""
                            width={72}
                            height={72}
                            draggable={false}
                            className="size-full object-cover"
                          />
                        ) : (
                          <Icon
                            aria-hidden
                            className="size-4 text-ink-soft"
                            strokeWidth={1.75}
                          />
                        )}
                      </span>
                      <span className="min-w-0">
                        <PetLink
                          petId={s.petId}
                          className="block truncate text-[14.5px] font-semibold text-ink"
                        >
                          {s.petName}
                        </PetLink>
                        <span className="block truncate text-[12px] text-ink-soft tabular-nums">
                          {s.roomId ? roomName.get(s.roomId) : "No kennel yet"}
                        </span>
                      </span>
                    </button>
                    <PetNotes
                      s={s}
                      onItems={() =>
                        setItems({
                          bookingId: s.bookingId as Id<"bookings">,
                          petId: s.petId as Id<"pets">,
                          petName: s.petName,
                        })
                      }
                    />
                  </th>
                  {SCHEDULE.map((t) => {
                    const c = done.get(`${s.petId}:${t.key}`);
                    const on = t.key === current;
                    return (
                      <td
                        key={t.key}
                        className={cn(
                          "border-b border-white/10 px-3 py-3 transition-colors group-hover:bg-white/[0.018]",
                          on && nowCol,
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => void tick(s, t.key)}
                          aria-pressed={!!c}
                          aria-label={`${t.title} for ${s.petName}`}
                          title={c ? `Done by ${c.staffName}` : t.detail}
                          className={cn(
                            "mx-auto grid size-8 cursor-pointer place-items-center rounded-full transition-[border-color,background-color,transform] active:scale-95",
                            c
                              ? "border-0"
                              : on
                                ? "border-[1.5px] border-sunflower/55 bg-sunflower/[0.06] hover:border-sunflower hover:bg-sunflower/12"
                                : isPast(t)
                                  ? "border border-dashed border-white/10 hover:border-ink-soft/60"
                                  : "border border-white/10 hover:border-ink-soft/60",
                          )}
                        >
                          {c && (
                            <Moving>
                              <DrawnTick
                                fresh={fresh.has(`${s.petId}:${t.key}`)}
                                className="size-8"
                              />
                            </Moving>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky bottom-0 left-0 z-30 border-t border-r border-white/10 bg-[#16202b] px-5 py-3.5 text-[12.5px] text-ink-soft">
                Done
              </td>
              {SCHEDULE.map((t) => {
                const n = pets.filter((s) =>
                  done.has(`${s.petId}:${t.key}`),
                ).length;
                const full = n === pets.length;
                return (
                  <td
                    key={t.key}
                    className="sticky bottom-0 z-20 border-t border-white/10 bg-[#16202b] px-3 py-3.5"
                  >
                    {t.key === current && (
                      <span
                        aria-hidden
                        className={cn("absolute inset-0 -z-10", nowCol)}
                      />
                    )}
                    <span
                      className={cn(
                        "block text-center text-[12.5px] tabular-nums",
                        full ? "text-lawn" : "text-ink-soft",
                      )}
                    >
                      {n}/{pets.length}
                    </span>
                    <span
                      aria-hidden
                      className="mx-auto mt-1.5 block h-[3px] w-12 overflow-hidden rounded-full bg-line/70"
                    >
                      <span
                        className={cn(
                          "block h-full rounded-full transition-[width] duration-500",
                          full ? "bg-lawn" : "bg-sunflower",
                        )}
                        style={{
                          width: `${pets.length ? (n / pets.length) * 100 : 0}%`,
                        }}
                      />
                    </span>
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
      <MediaAskDialog ask={ask} onClose={() => setAsk(null)} />
      <BelongingsDialog open={items} onClose={() => setItems(null)} />
    </section>
  );
}

/** "Done this slot  3/15", with a thin bar under it. */
function Tally({ label, n, of }: { label: string; n: number; of: number }) {
  const pct = of ? Math.round((n / of) * 100) : 0;
  return (
    <div className="w-36">
      <p className="text-[12.5px] text-ink-soft">{label}</p>
      <p className="mt-1 flex items-baseline gap-1.5 tabular-nums">
        <span className="font-heading text-[22px] font-semibold text-ink">
          {n}
        </span>
        <span className="text-[13px] text-ink-soft">of {of}</span>
      </p>
      <span
        aria-hidden
        className="mt-2 block h-[3px] overflow-hidden rounded-full bg-line/70"
      >
        <span
          className={cn(
            "block h-full rounded-full transition-[width] duration-500",
            pct === 100 ? "bg-lawn" : "bg-sunflower",
          )}
          style={{ width: `${pct}%` }}
        />
      </span>
    </div>
  );
}

/**
 * Always in view next to the pet: veg or non-veg (the Indian food mark),
 * medicines, and what they came with.
 */
function PetNotes({ s, onItems }: { s: Stay; onItems: () => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-12">
      {s.diet && (
        <span
          title={s.feeding ?? undefined}
          className="inline-flex h-6 items-center gap-1.5 rounded-full bg-white/[0.08] px-2 text-[11.5px] font-medium text-ink"
        >
          <span
            aria-hidden
            className={cn(
              "grid size-3 place-items-center rounded-[2px] border",
              s.diet === "veg" ? "border-lawn" : "border-[#c0392b]",
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                s.diet === "veg" ? "bg-lawn" : "bg-[#c0392b]",
              )}
            />
          </span>
          {s.diet === "veg" ? "Veg" : "Non-veg"}
        </span>
      )}
      {s.medication && (
        <span
          title={s.medication}
          className="inline-flex h-6 max-w-[150px] items-center gap-1 rounded-full bg-terracotta/12 px-2 text-[11.5px] font-medium text-terracotta"
        >
          <Pill className="size-3 shrink-0" strokeWidth={2} />
          <span className="truncate">{s.medication}</span>
        </span>
      )}
      <button
        type="button"
        onClick={onItems}
        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full bg-white/[0.08] px-2 text-[11.5px] font-medium text-ink-soft hover:text-ink"
      >
        <Package className="size-3" strokeWidth={2} />
        {s.belongings
          ? `${s.belongings} ${s.belongings === 1 ? "item" : "items"}`
          : "Items"}
      </button>
    </div>
  );
}
