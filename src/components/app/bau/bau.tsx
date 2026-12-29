"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Image from "next/image";
import QRCode from "qrcode";
import { Camera, Cat, Check, ChevronDown, Dog, Video } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SCHEDULE, mediaOf } from "@/convex/lib/schedule";
import { HeaderTools } from "@/components/app/header-tools";
import { PetLink } from "@/components/app/pet-link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { photoFor } from "@/lib/breed-photo";
import { errorText } from "@/lib/convex-error";
import { today } from "@/lib/day";
import { kindOf, prepare } from "@/lib/media";
import { cn } from "@/lib/utils";
import { PageHeader, PageTitle } from "../page-header";

type Board = FunctionReturnType<typeof api.rooms.board>;
type Stay = Board["stays"][number];
type Slot = (typeof SCHEDULE)[number];

// Minutes after midnight in India, to mark the slot that's on now.
function nowIst() {
  const d = new Date(Date.now() + 330 * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

const MEALS = ["breakfast", "dinner"];

/**
 * Business as usual: the day as a list of slots. A slot opens to show every
 * pet staying, each with a tick. A slot that needs a photo ticks itself once
 * the photo is in, and the photo goes to the parent's app.
 */
export function Bau() {
  const day = today();
  const data = useQuery(api.rooms.board, { from: day, to: day });
  const checks = useQuery(api.checks.day, { date: day });
  const [now, setNow] = useState(nowIst);
  useEffect(() => {
    const t = setInterval(() => setNow(nowIst()), 30_000);
    return () => clearInterval(t);
  }, []);
  const current = [...SCHEDULE].reverse().find((t) => t.at <= now)?.key;
  // Which slots are open. The one that's on now starts open.
  const [open, setOpen] = useState<Set<string> | null>(null);
  const shown = open ?? new Set(current ? [current] : []);
  const [snap, setSnap] = useState<{ s: Stay; slot: Slot } | null>(null);
  // The slot that's on now sits in the middle of the screen: when the page
  // opens, and again when the clock moves on to the next slot.
  const nowRow = useRef<HTMLButtonElement>(null);
  const loaded = data !== undefined && checks !== undefined;
  useEffect(() => {
    if (!loaded || !current) return;
    const t = setTimeout(
      () =>
        nowRow.current?.scrollIntoView({ block: "center", behavior: "smooth" }),
      80,
    );
    return () => clearTimeout(t);
  }, [loaded, current]);

  const order = new Map(
    [...(data?.rooms ?? [])]
      .sort(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          a.name.localeCompare(b.name, undefined, { numeric: true }),
      )
      .map((r, i) => [r._id as string, { i, name: r.name }]),
  );
  const pets = (data?.stays ?? [])
    .filter(
      (s) => s.status === "checked_in" && s.checkIn <= day && s.until >= day,
    )
    .sort(
      (a, b) =>
        (order.get(a.roomId ?? "")?.i ?? 1e9) -
          (order.get(b.roomId ?? "")?.i ?? 1e9) ||
        a.petName.localeCompare(b.petName),
    );
  const done = new Map((checks ?? []).map((c) => [`${c.petId}:${c.task}`, c]));
  const ready = !!data && !!checks;
  const passed = SCHEDULE.filter((t) => t.at <= now);
  const dayDone = pets.reduce(
    (n, s) => n + passed.filter((t) => done.has(`${s.petId}:${t.key}`)).length,
    0,
  );

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[980px] px-5 pt-4 pb-24 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>BAU</PageTitle>
        <div className="flex items-center gap-2">
          <HeaderTools />
        </div>
      </PageHeader>

      <div className="mt-7">
        <h2 className="font-heading text-[clamp(28px,4vw,40px)] leading-[1.05] font-semibold tracking-[-0.03em] text-ink">
          {!ready ? (
            "Opening the day"
          ) : pets.length === 0 ? (
            "No pets checked in today."
          ) : (
            <>
              <span className="text-sunflower">{dayDone}</span> of{" "}
              {pets.length * passed.length} done so far.
            </>
          )}
        </h2>
        <p className="mt-2 -rotate-1 font-hand text-[23px] leading-none text-ink-soft">
          {pets.length === 0 && ready
            ? "pets show here once they are checked in"
            : "open a slot, tick each pet as it is done"}
        </p>
      </div>

      <ul className="mt-7 grid gap-2.5">
        {SCHEDULE.map((t) => {
          const isOpen = shown.has(t.key);
          const n = pets.filter((s) => done.has(`${s.petId}:${t.key}`)).length;
          const on = t.key === current;
          const all = pets.length > 0 && n === pets.length;
          return (
            <li
              key={t.key}
              className={cn(
                "overflow-hidden rounded-3xl border bg-white/[0.05] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl",
                on ? "border-sunflower/45" : "border-white/10",
              )}
            >
              <button
                type="button"
                ref={on ? nowRow : undefined}
                aria-expanded={isOpen}
                onClick={() => {
                  const next = new Set(shown);
                  if (isOpen) next.delete(t.key);
                  else next.add(t.key);
                  setOpen(next);
                }}
                className="flex w-full cursor-pointer items-center gap-3 px-5 py-4 text-left"
              >
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-ink-soft transition-transform",
                    !isOpen && "-rotate-90",
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-heading text-[18px] font-semibold tracking-[-0.01em] text-ink">
                      {t.title}
                    </span>
                    {on && (
                      <span className="rounded-full bg-sunflower px-2 py-[3px] text-[11.5px] leading-none font-semibold text-black">
                        On now
                      </span>
                    )}
                    {mediaOf(t.key) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2 py-[3px] text-[11.5px] leading-none text-ink-soft">
                        {mediaOf(t.key) === "video" ? (
                          <Video className="size-3" />
                        ) : (
                          <Camera className="size-3" />
                        )}
                        {mediaOf(t.key) === "video" ? "Video" : "Photo"} needed
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-ink-soft tabular-nums">
                    {t.time}, {t.detail.toLowerCase()}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium tabular-nums",
                    all
                      ? "bg-lawn/15 text-lawn"
                      : "bg-white/[0.07] text-ink-soft",
                  )}
                >
                  {n} of {pets.length}
                </span>
              </button>
              {isOpen && (
                <ul className="grid gap-px border-t border-white/10 bg-white/[0.04]">
                  {pets.length === 0 && (
                    <li className="px-5 py-5 text-[14px] text-ink-soft">
                      {ready ? "Nobody is staying today." : "Loading…"}
                    </li>
                  )}
                  {pets.map((s) => (
                    <Row
                      key={s.key}
                      s={s}
                      slot={t}
                      day={day}
                      kennel={order.get(s.roomId ?? "")?.name}
                      by={done.get(`${s.petId}:${t.key}`)?.staffName}
                      onQr={() => setSnap({ s, slot: t })}
                    />
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      <QrAsk
        ask={
          snap && !done.has(`${snap.s.petId}:${snap.slot.key}`) ? snap : null
        }
        day={day}
        onClose={() => setSnap(null)}
      />
    </main>
  );
}

/** One pet in one slot: who they are, what to know, and the tick. */
function Row({
  s,
  slot,
  day,
  kennel,
  by,
  onQr,
}: {
  s: Stay;
  slot: Slot;
  day: string;
  kennel?: string;
  by?: string;
  onQr: () => void;
}) {
  const toggle = useMutation(api.checks.toggle);
  const uploadUrl = useMutation(api.media.uploadUrl);
  const tickPhoto = useMutation(api.checks.tickPhoto);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const kind = mediaOf(slot.key) ?? "photo";
  const needsPhoto = !!mediaOf(slot.key);
  const ticked = by !== undefined;
  const id = {
    bookingId: s.bookingId as Id<"bookings">,
    petId: s.petId as Id<"pets">,
    date: day,
    task: slot.key,
  };
  const photo = s.breed
    ? photoFor(s.breed, s.species === "cat" ? "cat" : "dog")
    : undefined;
  const Kind = s.species === "cat" ? Cat : Dog;
  const meal = MEALS.includes(slot.key);

  async function send(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      if (kindOf(file) !== kind) throw new Error(`This slot needs a ${kind}.`);
      const media = await prepare(file, kind, {
        uploadUrl: () => uploadUrl({}),
      });
      await tickPhoto({ ...id, media });
      toast(
        `${kind === "video" ? "Video" : "Photo"} sent to ${s.petName}'s parent`,
      );
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }

  function press() {
    if (ticked || !needsPhoto)
      return void toggle(id).catch((err) => toast.error(errorText(err)));
    // A phone or tablet has the camera right here; a computer shows a code.
    if (window.matchMedia("(pointer: coarse)").matches) input.current?.click();
    else onQr();
  }

  return (
    <li className="flex items-center gap-3.5 bg-[#16202b]/70 px-5 py-3">
      <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-white/[0.08]">
        {photo ? (
          <Image
            src={photo}
            alt=""
            width={80}
            height={80}
            draggable={false}
            className="size-full object-cover"
          />
        ) : (
          <Kind className="size-4 text-ink-soft" strokeWidth={1.75} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <PetLink
            petId={s.petId}
            className="text-[15px] font-semibold text-ink"
          >
            {s.petName}
          </PetLink>
          <span className="text-[12.5px] text-ink-soft tabular-nums">
            {kennel ?? "No kennel yet"}
          </span>
          {meal && s.diet && (
            <span
              className={cn(
                "rounded-full px-2 py-[3px] text-[11.5px] leading-none font-semibold",
                s.diet === "veg"
                  ? "bg-lawn/16 text-lawn"
                  : "bg-terracotta/16 text-terracotta",
              )}
            >
              {s.diet === "veg" ? "Veg" : "Non-veg"}
            </span>
          )}
        </span>
        {meal &&
          [
            s.feeding && ["Food", s.feeding],
            s.allergies && ["Allergy", s.allergies],
            s.medication && ["Medicine", s.medication],
          ].map(
            (x) =>
              x && (
                <span
                  key={x[0]}
                  className={cn(
                    "mt-0.5 block text-[13px] leading-snug",
                    x[0] === "Allergy" ? "text-terracotta" : "text-ink-soft",
                  )}
                >
                  {x[0]}: {x[1]}
                </span>
              ),
          )}
        {ticked && (
          <span className="mt-0.5 block text-[12px] text-ink-soft/80">
            Done by {by}
          </span>
        )}
      </span>
      {needsPhoto && (
        <input
          ref={input}
          type="file"
          accept={kind === "video" ? "video/*" : "image/*"}
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void send(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      )}
      <button
        type="button"
        role="checkbox"
        aria-checked={ticked}
        aria-label={`${slot.title} for ${s.petName}`}
        disabled={busy}
        onClick={press}
        className={cn(
          "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full text-[13.5px] font-semibold transition-colors active:scale-[0.97] disabled:opacity-50",
          "w-10",
          ticked
            ? "bg-lawn text-white"
            : needsPhoto
              ? "border border-sunflower/50 text-sunflower/70 hover:border-sunflower hover:text-sunflower"
              : "border border-white/25 hover:border-white/60",
        )}
        title={
          ticked
            ? "Tap to undo"
            : needsPhoto
              ? `Ticks once the ${kind} is taken`
              : undefined
        }
      >
        {ticked ? (
          <Check className="size-5" strokeWidth={3} />
        ) : needsPhoto ? (
          kind === "video" ? (
            <Video className="size-4" />
          ) : (
            <Camera className="size-4" />
          )
        ) : null}
      </button>
    </li>
  );
}

/** On a computer: a code a phone scans to take the slot's photo. */
function QrAsk({
  ask,
  day,
  onClose,
}: {
  ask: { s: Stay; slot: Slot } | null;
  day: string;
  onClose: () => void;
}) {
  const newSnap = useMutation(api.desk.newSlotSnap);
  const uploadUrl = useMutation(api.media.uploadUrl);
  const tickPhoto = useMutation(api.checks.tickPhoto);
  const input = useRef<HTMLInputElement>(null);
  const [qr, setQr] = useState<{ key: string; img: string } | null>(null);
  const key = ask ? `${ask.s.key}:${ask.slot.key}` : null;
  const kind = (ask && mediaOf(ask.slot.key)) || "photo";
  const id = ask && {
    bookingId: ask.s.bookingId as Id<"bookings">,
    petId: ask.s.petId as Id<"pets">,
    date: day,
    task: ask.slot.key,
  };
  useEffect(() => {
    if (!key || !id) return;
    let live = true;
    newSnap(id)
      .then((token) =>
        QRCode.toDataURL(`${location.origin}/snap/${token}`, {
          margin: 1,
          width: 400,
        }),
      )
      .then((img) => live && setQr({ key, img }))
      .catch((err) => toast.error(errorText(err)));
    return () => {
      live = false;
    };
    // One code per pet and slot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function file(f: File | undefined) {
    if (!f || !id) return;
    try {
      if (kindOf(f) !== kind) throw new Error(`This slot needs a ${kind}.`);
      const media = await prepare(f, kind, {
        uploadUrl: () => uploadUrl({}),
      });
      await tickPhoto({ ...id, media });
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <Dialog open={!!ask} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="gap-0 rounded-3xl p-6 text-center sm:max-w-[380px]">
        <DialogTitle className="font-heading text-[21px] font-semibold text-ink">
          {ask?.s.petName}&apos;s {kind}
        </DialogTitle>
        <DialogDescription className="mt-1 text-[14px] text-ink-soft">
          {ask?.slot.title}. Scan with a phone and take the {kind}. It goes to
          the parent&apos;s app and the tick appears here by itself.
        </DialogDescription>
        <div className="mx-auto mt-5 grid size-52 place-items-center rounded-2xl bg-white p-2">
          {qr && qr.key === key ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr.img} alt="QR code" className="size-full" />
          ) : (
            <span className="text-[13px] text-black/50">Making the code</span>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept={kind === "video" ? "video/*" : "image/*"}
          className="hidden"
          onChange={(e) => {
            void file(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="mx-auto mt-4 cursor-pointer text-[13.5px] font-medium text-ink-soft underline-offset-[3px] hover:text-ink hover:underline"
        >
          Or pick a {kind} from this computer
        </button>
      </DialogContent>
    </Dialog>
  );
}
