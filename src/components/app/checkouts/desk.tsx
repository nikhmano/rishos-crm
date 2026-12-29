"use client";

import { useEffect, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import QRCode from "qrcode";
import {
  Camera,
  Check,
  Plus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Lock,
  Stethoscope,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { PRICE_LIST, isSized, type BoardSize } from "@/convex/lib/prices";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorText } from "@/lib/convex-error";
import { dayMonth, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { shrinkPhoto } from "@/lib/media/photo";
import { cn } from "@/lib/utils";
import { button, field } from "../kit";

type Data = NonNullable<FunctionReturnType<typeof api.desk.stay>>;
type Pet = Data["pets"][number];

const USUAL = ["Food", "Bowl", "Leash", "Bed", "Toys", "Medicines", "Blanket"];
const METHODS = [
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank", label: "Bank transfer" },
] as const;

const names = (list: string[]) =>
  list.length < 2
    ? (list[0] ?? "")
    : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

/**
 * The desk steps for one stay. Checking in asks for each pet's photo, what
 * they brought and any add-ons. Checking out asks for a photo, a tick that
 * everything went home, the money still owed and the doctor's report.
 */
export function Desk({
  bookingId,
  coming,
  reportOnly,
  onClose,
}: {
  bookingId: Id<"bookings"> | null;
  coming: boolean;
  /** The doctor's view: just the medical report, no desk steps. */
  reportOnly?: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!bookingId} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto rounded-3xl p-0 sm:max-w-2xl">
        {bookingId && (
          <Steps
            bookingId={bookingId}
            coming={coming}
            reportOnly={reportOnly}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Steps({
  bookingId,
  coming,
  reportOnly,
  onClose,
}: {
  bookingId: Id<"bookings">;
  coming: boolean;
  reportOnly?: boolean;
  onClose: () => void;
}) {
  const d = useQuery(api.desk.stay, { bookingId });
  const checkIn = useMutation(api.bookings.checkIn);
  const checkOut = useMutation(api.bookings.checkOut);
  const [busy, setBusy] = useState(false);
  const who = d ? names(d.pets.map((p) => p.name)) : "";
  const day = today();
  const at = coming ? "in" : "out";
  const noPic = d?.pets.filter((p) => !(coming ? p.picIn : p.picOut)) ?? [];
  // Going home needs the tick that everything went back.
  const waiting = d?.belongings.filter((x) => !x.back) ?? [];
  const held = !coming && waiting.length > 0;
  // Going home can wait on the doctor: once pushed, it opens when they sign.
  const pushDoctor = useMutation(api.desk.pushToDoctor);
  const pullDoctor = useMutation(api.desk.pullFromDoctor);
  const signedAll = !!d && d.pets.every((p) => p.report?.signedAt);
  const withDoctor = !coming && !!d?.doctorAsk && !signedAll;
  // Going home: every step is a must, in order. The first one still open.
  const stuck = coming
    ? 0
    : noPic.length > 0
      ? 1
      : held
        ? 2
        : (d?.leftPaise ?? 0) > 0
          ? 3
          : !signedAll
            ? 4
            : 0;
  const shut = (n: number) => (stuck > 0 && stuck < n ? stuck : undefined);
  const [peek, setPeek] = useState(false);
  const wasWaiting = useRef(false);
  useEffect(() => {
    if (withDoctor) wasWaiting.current = true;
    else if (wasWaiting.current && signedAll) {
      wasWaiting.current = false;
      toast("The doctor signed. Ready to check out.");
    }
  }, [withDoctor, signedAll]);

  // The doctor's screen: once the desk takes the stay back, it closes.
  const tookBack = !!reportOnly && !!d && !d.doctorAsk && !signedAll;
  useEffect(() => {
    if (!tookBack) return;
    toast("The desk took this one back.");
    onClose();
  }, [tookBack, onClose]);

  async function toDoctor() {
    setBusy(true);
    try {
      await pushDoctor({ bookingId });
      setPeek(false);
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }

  async function go() {
    setBusy(true);
    try {
      if (coming) await checkIn({ bookingId });
      else await checkOut({ bookingId });
      toast(`${who} checked ${coming ? "in" : "out"}`);
      onClose();
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }

  return (
    <>
      <DialogHeader className="border-b border-white/10 px-6 pt-6 pb-4">
        <DialogTitle className="font-heading text-[22px] font-semibold text-ink">
          {reportOnly
            ? "Medical report for"
            : coming
              ? "Check in"
              : "Check out"}{" "}
          {who}
        </DialogTitle>
        <DialogDescription className="text-[14px] text-ink-soft">
          {d
            ? coming && d.checkIn > day
              ? `Booked from ${dayMonth(d.checkIn)}, coming early.`
              : !coming && d.checkOut > day
                ? `Booked till ${dayMonth(d.checkOut)}, leaving early.`
                : `${dayMonth(d.checkIn)} to ${dayMonth(d.checkOut)}`
            : "Opening the stay"}
        </DialogDescription>
      </DialogHeader>

      {d === undefined ? (
        <p className="px-6 py-10 text-[14.5px] text-ink-soft">Loading…</p>
      ) : d === null ? (
        <p className="px-6 py-10 text-[14.5px] text-ink-soft">
          This stay is gone.
        </p>
      ) : reportOnly ? (
        <div className="grid gap-3 px-6 py-6">
          {d.pets.map((p) => (
            <Report
              key={p.id}
              bookingId={bookingId}
              pet={p}
              doctor={d.doctor}
            />
          ))}
        </div>
      ) : withDoctor && !d.doctor && !peek ? (
        <DoctorWait
          d={d}
          onPeek={() => setPeek(true)}
          onPull={() =>
            void pullDoctor({ bookingId }).catch((err) =>
              toast.error(errorText(err)),
            )
          }
        />
      ) : (
        <div className="grid gap-7 px-6 py-6">
          <Part
            n={1}
            title="Pet photo"
            note="one of each pet, as they are now"
            done={!coming && noPic.length === 0}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {d.pets.map((p) => (
                <Photo key={p.id} bookingId={bookingId} pet={p} at={at} />
              ))}
            </div>
          </Part>

          {coming ? (
            <>
              <Part
                n={2}
                title="What they brought"
                note="tap everything that came with them"
              >
                <Belongings bookingId={bookingId} have={d.belongings} />
              </Part>
              <Part
                n={3}
                title="Add-on services"
                note="goes on this stay's bill"
              >
                <Extras bookingId={bookingId} d={d} />
              </Part>
            </>
          ) : (
            <>
              <Part
                n={2}
                title="Belongings"
                note="tick each one as it goes home"
                after={shut(2)}
                done={stuck === 0 || stuck > 2}
              >
                <Back bookingId={bookingId} d={d} />
              </Part>
              <Part
                n={3}
                title="Pending dues"
                after={shut(3)}
                done={stuck === 0 || stuck > 3}
              >
                <Dues bookingId={bookingId} left={d.leftPaise} />
              </Part>
              <Part
                n={4}
                title="Medical report"
                note="written and signed by the doctor"
                after={shut(4)}
                done={stuck === 0}
              >
                <div className="grid gap-3">
                  {!d.doctor && !signedAll && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/[0.045] p-4">
                      <p className="min-w-0 text-[14px] text-ink-soft">
                        {d.doctorAsk
                          ? `Pushed to the doctor by ${d.doctorAsk.byName}.`
                          : "Send this check-out to the doctor for the report."}
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={d.doctorAsk ? () => setPeek(false) : toDoctor}
                        className={button.primary}
                      >
                        <Stethoscope className="size-4" strokeWidth={2} />
                        {d.doctorAsk ? "Back to waiting" : "Push to doctor"}
                      </button>
                    </div>
                  )}
                  {d.pets.map((p) => (
                    <Report
                      key={p.id}
                      bookingId={bookingId}
                      pet={p}
                      doctor={d.doctor}
                    />
                  ))}
                </div>
              </Part>
            </>
          )}
        </div>
      )}

      <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-white/10 bg-[#141b24]/95 px-6 py-4 backdrop-blur">
        <p className="min-w-0 text-[13px] text-ink-soft">
          {reportOnly
            ? "The desk's screen opens by itself once you sign."
            : withDoctor
              ? "Waiting for the doctor to sign."
              : noPic.length > 0
                ? `No photo yet for ${names(noPic.map((p) => p.name))}.`
                : held
                  ? `Still to hand back: ${names(waiting.map((x) => x.name))}.`
                  : stuck === 3
                    ? "The dues have to be cleared first."
                    : stuck === 4
                      ? "The doctor has to sign the report first."
                      : coming
                        ? "They will show as staying from now."
                        : "All four steps done. This can't be undone."}
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={onClose} className={button.quiet}>
            {reportOnly ? "Close" : "Cancel"}
          </button>
          {!reportOnly && (
            <button
              type="button"
              disabled={busy || !d || stuck > 0 || withDoctor}
              onClick={go}
              className={cn(
                coming ? button.primary : button.go,
                "disabled:opacity-40",
              )}
            >
              {coming ? "Check in" : "Check out"}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

const ago = (ms: number) => {
  const min = Math.floor(ms / 60_000);
  return min < 1
    ? "just now"
    : min < 60
      ? `${min} min ago`
      : `${Math.floor(min / 60)} h ${min % 60} min ago`;
};

/**
 * Shown at the desk after a check-out is pushed to the doctor. It watches the
 * reports and goes away by itself the moment the last one is signed.
 */
function DoctorWait({
  d,
  onPeek,
  onPull,
}: {
  d: Data;
  onPeek: () => void;
  onPull: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(t);
  }, []);
  const ask = d.doctorAsk!;
  const done = d.pets.filter((p) => p.report?.signedAt).length;
  const who =
    d.doctors.length > 0 ? names(d.doctors.slice(0, 2)) : "the doctor";

  return (
    <div className="flex flex-col items-center px-6 pt-10 pb-8 text-center">
      <div className="relative grid size-24 place-items-center">
        <span className="absolute inset-0 rounded-full bg-sunflower/15 motion-safe:animate-ping motion-safe:[animation-duration:2.4s]" />
        <span className="absolute inset-3 rounded-full bg-sunflower/15" />
        <span className="relative grid size-16 place-items-center rounded-full bg-sunflower text-black">
          <Stethoscope className="size-7" strokeWidth={1.9} />
        </span>
      </div>

      <svg
        viewBox="0 0 320 48"
        aria-hidden
        className="mt-6 h-12 w-full max-w-sm text-sunflower"
      >
        <path
          d="M0 24h92l10-14 12 30 12-36 12 28 8-8h46l8-10 10 20 10-10h88"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.18"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M0 24h92l10-14 12 30 12-36 12 28 8-8h46l8-10 10 20 10-10h88"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="120 520"
          className="motion-safe:animate-[ecg_2.6s_linear_infinite]"
        />
      </svg>

      <p className="mt-5 font-heading text-[24px] font-semibold tracking-[-0.02em] text-ink">
        With {who}
      </p>
      <p className="mt-1 font-hand text-[22px] leading-tight text-ink-soft">
        this opens by itself once the report is signed
      </p>

      <ul className="mt-6 grid w-full max-w-sm gap-2 text-left">
        {d.pets.map((p) => {
          const signed = !!p.report?.signedAt;
          return (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-2xl bg-white/[0.045] px-4 py-3"
            >
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full",
                  signed
                    ? "bg-lawn/20 text-lawn"
                    : "bg-white/[0.07] text-ink-soft",
                )}
              >
                {signed ? (
                  <Check className="size-4" strokeWidth={2.5} />
                ) : (
                  <span className="size-2 rounded-full bg-sunflower motion-safe:animate-pulse" />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
                {p.name}
              </span>
              <span
                className={cn(
                  "shrink-0 text-[13px]",
                  signed ? "text-lawn" : "text-ink-soft",
                )}
              >
                {signed ? "Signed" : p.report ? "Being written" : "Waiting"}
              </span>
            </li>
          );
        })}
      </ul>

      <p className="mt-5 text-[13px] text-ink-soft tabular-nums">
        Pushed by {ask.byName}, {ago(now - ask.at)}
        {d.pets.length > 1 ? `. ${done} of ${d.pets.length} signed.` : "."}
      </p>

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onPeek} className={button.secondary}>
          Back to the steps
        </button>
        <button type="button" onClick={onPull} className={button.quiet}>
          Take it back from the doctor
        </button>
      </div>
    </div>
  );
}

function Part({
  n,
  title,
  note,
  after,
  done,
  children,
}: {
  n: number;
  title: string;
  note?: string;
  /** Set to the step that has to be finished first: this one stays shut. */
  after?: number;
  done?: boolean;
  children: React.ReactNode;
}) {
  if (after)
    return (
      <section className="opacity-45">
        <h3 className="flex items-baseline gap-2.5">
          <span className="grid size-6 shrink-0 translate-y-[3px] place-items-center rounded-full bg-white/12 text-[12.5px] font-semibold text-ink-soft">
            {n}
          </span>
          <span className="font-heading text-[16.5px] font-semibold text-ink">
            {title}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] text-ink-soft">
            <Lock className="size-3.5" strokeWidth={2} />
            finish step {after} first
          </span>
        </h3>
      </section>
    );
  return (
    <section>
      <h3 className="mb-3 flex items-baseline gap-2.5">
        <span
          className={cn(
            "grid size-6 shrink-0 translate-y-[3px] place-items-center rounded-full text-[12.5px] font-semibold",
            done ? "bg-lawn text-white" : "bg-sunflower text-black",
          )}
        >
          {done ? <Check className="size-3.5" strokeWidth={3} /> : n}
        </span>
        <span className="font-heading text-[16.5px] font-semibold text-ink">
          {title}
        </span>
        {note && (
          <span className="font-hand text-[19px] leading-none text-ink-soft">
            {note}
          </span>
        )}
      </h3>
      {children}
    </section>
  );
}

/** One pet's photo. A phone opens its camera; a computer shows a QR code. */
function Photo({
  bookingId,
  pet,
  at,
}: {
  bookingId: Id<"bookings">;
  pet: Pet;
  at: "in" | "out";
}) {
  const uploadUrl = useMutation(api.media.uploadUrl);
  const setPic = useMutation(api.desk.setPic);
  const newSnap = useMutation(api.desk.newSnap);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // The code, and the photo that was there when it was made: once a new
  // photo arrives from the phone the code has done its job and goes away.
  const [code, setQr] = useState<{ img: string; was: string | null } | null>(
    null,
  );
  const url = at === "in" ? pet.picIn : pet.picOut;

  const qr = code && code.was === url ? code.img : null;

  async function send(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const { blob } = await shrinkPhoto(file);
      const res = await fetch(await uploadUrl({}), {
        method: "POST",
        headers: { "Content-Type": blob.type },
        body: blob,
      });
      if (!res.ok) throw new Error("The photo didn't upload. Try again.");
      const { storageId } = await res.json();
      await setPic({ bookingId, petId: pet.id, at, photoId: storageId });
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }

  async function take() {
    // A phone or tablet has the camera right here.
    if (window.matchMedia("(pointer: coarse)").matches)
      return input.current?.click();
    setBusy(true);
    try {
      const token = await newSnap({ bookingId, petId: pet.id, at });
      setQr({
        img: await QRCode.toDataURL(`${location.origin}/snap/${token}`, {
          margin: 1,
          width: 360,
        }),
        was: url,
      });
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }

  return (
    <div className="rounded-2xl bg-white/[0.045] p-3">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void send(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {qr ? (
        <div className="grid place-items-center gap-2.5 py-1 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qr}
            alt={`QR code to take ${pet.name}'s photo`}
            className="size-40 rounded-xl bg-white p-1.5"
          />
          <p className="text-[13px] leading-snug text-ink-soft">
            Scan with a phone and take {pet.name}&apos;s photo.
            <br />
            It shows up here by itself.
          </p>
          <button
            type="button"
            onClick={() => setQr(null)}
            className="cursor-pointer text-[13px] font-medium text-ink-soft underline-offset-[3px] hover:text-ink hover:underline"
          >
            Hide the code
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <span className="grid size-[72px] shrink-0 place-items-center overflow-hidden rounded-xl bg-white/[0.06] text-ink-soft">
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt="" className="size-full object-cover" />
            ) : (
              <Camera className="size-6" strokeWidth={1.6} />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold text-ink">
              {pet.name}
            </span>
            <span className="block text-[12.5px] text-ink-soft">
              {url ? "Photo taken" : "No photo yet"}
            </span>
            <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
              <button
                type="button"
                disabled={busy}
                onClick={take}
                className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-sunflower underline-offset-[3px] hover:underline disabled:opacity-50"
              >
                <QrCode className="size-3.5" />
                {busy ? "One moment" : url ? "Take again" : "Take photo"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  input.current?.removeAttribute("capture");
                  input.current?.click();
                  input.current?.setAttribute("capture", "environment");
                }}
                className="cursor-pointer text-[13px] font-medium text-ink-soft underline-offset-[3px] hover:text-ink hover:underline max-sm:hidden"
              >
                Pick a file
              </button>
            </span>
          </span>
        </div>
      )}
    </div>
  );
}

const chip = (on: boolean) =>
  cn(
    "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-medium transition-colors",
    on
      ? "border-sunflower bg-sunflower text-black"
      : "border-white/12 bg-white/[0.05] text-ink-soft hover:text-ink",
  );

function Belongings({
  bookingId,
  have,
}: {
  bookingId: Id<"bookings">;
  have: Data["belongings"];
}) {
  const set = useMutation(api.desk.setBelongings);
  const [other, setOther] = useState("");
  const list = have.map((x) => x.name);
  const has = (n: string) =>
    list.some((x) => x.toLowerCase() === n.toLowerCase());
  const save = (next: string[]) =>
    set({ bookingId, names: next }).catch((err) => toast.error(errorText(err)));
  const extra = list.filter(
    (n) => !USUAL.some((u) => u.toLowerCase() === n.toLowerCase()),
  );
  const add = () => {
    const n = other.trim();
    if (!n) return;
    setOther("");
    if (!has(n)) void save([...list, n]);
  };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {[...USUAL, ...extra].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={has(n)}
            onClick={() =>
              save(
                has(n)
                  ? list.filter((x) => x.toLowerCase() !== n.toLowerCase())
                  : [...list, n],
              )
            }
            className={chip(has(n))}
          >
            {has(n) && <Check className="size-3.5" strokeWidth={2.5} />}
            {n}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={other}
          onChange={(e) => setOther(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          maxLength={80}
          placeholder="Anything else, like a crate or a jacket"
          aria-label="Another belonging"
          className={cn(field, "flex-1")}
        />
        <button type="button" onClick={add} className={button.secondary}>
          <Plus className="size-4" />
          Add
        </button>
      </div>
    </div>
  );
}

function Back({ bookingId, d }: { bookingId: Id<"bookings">; d: Data }) {
  const tick = useMutation(api.desk.tickBelonging);
  if (d.belongings.length === 0)
    return (
      <p className="text-[13.5px] text-ink-soft">
        Nothing was noted at check-in, so there is nothing to hand back.
      </p>
    );
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {d.belongings.map((x) => (
        <button
          key={x.id}
          type="button"
          role="checkbox"
          aria-checked={x.back}
          onClick={() =>
            tick({ bookingId, id: x.id, back: !x.back }).catch((err) =>
              toast.error(errorText(err)),
            )
          }
          className={cn(
            "flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left text-[14.5px] font-medium transition-colors",
            x.back
              ? "border-lawn/60 bg-lawn/12 text-ink"
              : "border-white/12 bg-white/[0.045] text-ink-soft hover:text-ink",
          )}
        >
          <span
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-md border",
              x.back ? "border-lawn bg-lawn text-white" : "border-white/25",
            )}
          >
            {x.back && <Check className="size-4" strokeWidth={3} />}
          </span>
          <span className="min-w-0 truncate">{x.name}</span>
        </button>
      ))}
    </div>
  );
}

function Extras({ bookingId, d }: { bookingId: Id<"bookings">; d: Data }) {
  const add = useMutation(api.desk.addExtra);
  const remove = useMutation(api.desk.removeExtra);
  const [petId, setPetId] = useState(d.pets[0]?.id);
  const [itemId, setItemId] = useState("");
  const [size, setSize] = useState<BoardSize | "">("");
  const [busy, setBusy] = useState(false);
  const pet = d.pets.find((p) => p.id === petId) ?? d.pets[0];
  const groups = PRICE_LIST.map((g) => ({
    ...g,
    items: g.items.filter((i) => !i.species || i.species === pet?.species),
  })).filter((g) => g.items.length > 0);
  const item = groups.flatMap((g) => g.items).find((i) => i.id === itemId);
  const needSize = !!item && isSized(item) && !pet?.size;

  async function go() {
    if (!pet || !itemId) return;
    setBusy(true);
    try {
      await add({
        bookingId,
        petId: pet.id,
        itemId,
        size: needSize && size ? size : undefined,
      });
      setItemId("");
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }

  return (
    <div className="grid gap-3">
      {d.extras.length > 0 && (
        <ul className="grid gap-1.5">
          {d.extras.map((x) => (
            <li
              key={x.at}
              className="flex items-center gap-3 rounded-xl bg-white/[0.045] px-3.5 py-2 text-[14px]"
            >
              <span className="min-w-0 flex-1 truncate text-ink">
                {x.name}
                {x.pet && d.pets.length > 1 && (
                  <span className="text-ink-soft">, {x.pet}</span>
                )}
              </span>
              {x.paise !== null && (
                <span className="shrink-0 text-ink-soft tabular-nums">
                  {formatInr(x.paise)}
                </span>
              )}
              <button
                type="button"
                aria-label={`Remove ${x.name}`}
                onClick={() =>
                  remove({ bookingId, at: x.at }).catch((err) =>
                    toast.error(errorText(err)),
                  )
                }
                className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-soft hover:text-terracotta"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {d.pets.length > 1 && (
          <select
            value={pet?.id}
            onChange={(e) => {
              setPetId(e.target.value as Id<"pets">);
              setItemId("");
            }}
            aria-label="Which pet"
            className={cn(field, "w-auto")}
          >
            {d.pets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <select
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
          aria-label="Add-on service"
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
        <button
          type="button"
          disabled={busy || !itemId || (needSize && !size)}
          onClick={go}
          className={cn(button.secondary, "disabled:opacity-40")}
        >
          <Plus className="size-4" />
          Add
        </button>
      </div>
    </div>
  );
}

function Dues({
  bookingId,
  left,
}: {
  bookingId: Id<"bookings">;
  left: number | null;
}) {
  const record = useMutation(api.payments.record);
  const [method, setMethod] =
    useState<(typeof METHODS)[number]["value"]>("upi");
  const [transId, setTransId] = useState("");
  const [busy, setBusy] = useState(false);
  if (left === null)
    return (
      <p className="text-[13.5px] text-ink-soft">
        An admin sees and collects what is owed.
      </p>
    );
  if (left === 0)
    return (
      <p className="inline-flex items-center gap-2 rounded-full bg-lawn/14 px-3.5 py-1.5 text-[14px] font-medium text-lawn">
        <Check className="size-4" strokeWidth={2.5} />
        Paid in full
      </p>
    );
  return (
    <div className="grid gap-3 rounded-2xl bg-white/[0.045] p-4">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] text-ink-soft">Still to pay</span>
        <span className="font-heading text-[24px] font-semibold text-terracotta tabular-nums">
          {formatInr(left)}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        {METHODS.map((m) => (
          <button
            key={m.value}
            type="button"
            aria-pressed={method === m.value}
            onClick={() => setMethod(m.value)}
            className={chip(method === m.value)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {method !== "cash" && (
        <input
          value={transId}
          onChange={(e) => setTransId(e.target.value)}
          maxLength={60}
          placeholder="Transaction ID from their receipt, if you have it"
          aria-label="Transaction ID"
          className={field}
        />
      )}
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await record({
              bookingId,
              amountPaise: left,
              method,
              paidOn: today(),
              transId: method === "cash" ? undefined : transId || undefined,
            });
            toast(`${formatInr(left)} received`);
          } catch (err) {
            toast.error(errorText(err));
          }
          setBusy(false);
        }}
        className={cn(button.go, "disabled:opacity-40")}
      >
        Mark {formatInr(left)} received
      </button>
    </div>
  );
}

/** A bare reading is in Celsius; older ones may carry their own unit. */
const degrees = (t?: string) =>
  t && /^[\d.]+$/.test(t.trim()) ? `${t.trim()} °C` : t;

/**
 * Anything in the report that looks wrong. "stop" can't be true of a living
 * pet and blocks signing; "check" is unusual and asks the doctor to look again.
 */
function oddities(
  f: { weightKg: string; temperature: string; findings: string },
  species: string,
) {
  const out: { level: "stop" | "check"; text: string }[] = [];
  const t = f.temperature ? Number(f.temperature) : null;
  if (t !== null) {
    if (!Number.isFinite(t) || t < 25 || t > 45)
      out.push({
        level: "stop",
        text: `${f.temperature} °C is not possible. A healthy ${species} is around 38 to 39.2 °C.`,
      });
    else if (t < 37.2 || t > 39.5)
      out.push({
        level: "check",
        text: `${t} °C is ${t < 37.2 ? "low" : "a fever"} for a ${species}. Normal is 38 to 39.2 °C.`,
      });
  }
  const w = f.weightKg ? Number(f.weightKg) : null;
  const top = species === "cat" ? 12 : 90;
  if (w !== null) {
    if (!Number.isFinite(w) || w <= 0 || w >= 150)
      out.push({ level: "stop", text: `${f.weightKg} kg is not possible.` });
    else if (w < 0.8 || w > top)
      out.push({
        level: "check",
        text: `${w} kg is unusual for a ${species}.`,
      });
  }
  const words = f.findings.trim().split(/\s+/).filter(Boolean);
  if (words.length > 0 && (words.length < 2 || !/[aeiou]/i.test(f.findings)))
    out.push({
      level: "check",
      text: "The findings don't read like a sentence yet.",
    });
  return out;
}

const CONDITION = { good: "Good", fair: "Fair", poor: "Poor" } as const;

/** One pet's medical report. Only the doctor can write and sign it. */
function Report({
  bookingId,
  pet,
  doctor,
}: {
  bookingId: Id<"bookings">;
  pet: Pet;
  doctor: boolean;
}) {
  const save = useMutation(api.desk.saveReport);
  const sign = useMutation(api.desk.signReport);
  const draft = useAction(api.reportAi.draft);
  const [thinking, setThinking] = useState(false);
  const r = pet.report;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    weightKg: r?.weightKg ? String(r.weightKg) : "",
    temperature: (r?.temperature ?? "").replace(/[^\d.]/g, ""),
    condition: (r?.condition ?? "") as keyof typeof CONDITION | "",
    findings: r?.findings ?? "",
    treatment: r?.treatment ?? "",
    advice: r?.advice ?? "",
    plain: r?.plain ?? "",
    parentNote: r?.parentNote ?? "",
  });
  const signed = !!r?.signedAt;
  // What the AI found odd in the doctor's own words, and what we can see
  // in the boxes. Signing with something unusual takes a second press.
  const [aiFlags, setAiFlags] = useState<string[]>([]);
  const [sure, setSure] = useState(false);
  const odd = [
    ...oddities(f, pet.species),
    ...aiFlags.map((text) => ({ level: "check" as const, text })),
  ];
  const blocked = odd.some((o) => o.level === "stop");

  async function write(andSign: boolean) {
    setBusy(true);
    try {
      const id = await save({
        bookingId,
        petId: pet.id,
        weightKg: f.weightKg ? Number(f.weightKg) : undefined,
        temperature: f.temperature,
        condition: f.condition || undefined,
        findings: f.findings,
        treatment: f.treatment,
        advice: f.advice,
        plain: f.plain,
        parentNote: f.parentNote,
      });
      if (andSign) {
        await sign({ id });
        toast(`${pet.name}'s report signed`);
        setOpen(false);
      } else toast("Report saved, not signed yet");
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }

  // Plain words in, the laid-out report back. The doctor still reads and signs.
  async function writeIt() {
    setThinking(true);
    try {
      const d = await draft({ bookingId, petId: pet.id, notes: f.plain });
      setF((old) => ({
        ...old,
        weightKg: d.weightKg ? String(d.weightKg) : old.weightKg,
        temperature: d.temperature || old.temperature,
        condition: d.condition ?? old.condition,
        findings: d.findings,
        treatment: d.treatment,
        advice: d.advice,
        parentNote: d.parentNote,
      }));
      setAiFlags(d.flags);
      setSure(false);
      toast("Report written. Read it once, then sign.");
    } catch (err) {
      toast.error(errorText(err));
    }
    setThinking(false);
  }

  const line = (label: string, value?: string | number) =>
    value ? (
      <p className="text-[14px] leading-snug">
        <span className="text-ink-soft">{label}: </span>
        <span className="whitespace-pre-wrap text-ink">{value}</span>
      </p>
    ) : null;

  return (
    <div className="rounded-2xl bg-white/[0.045] p-4">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">
            {pet.name}
          </span>
          <span
            className={cn(
              "block text-[13px]",
              signed ? "text-lawn" : "text-ink-soft",
            )}
          >
            {signed
              ? `Signed by ${r!.signedByName}`
              : r
                ? "Written, waiting for the doctor's signature"
                : doctor
                  ? "Not written yet"
                  : "Waiting for the doctor"}
          </span>
        </span>
        {(r || doctor) && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className={button.secondary}
          >
            {open ? "Close" : signed || !doctor ? "View" : r ? "Edit" : "Write"}
          </button>
        )}
      </div>

      {open && (signed || !doctor) && r && (
        <div className="mt-4 grid gap-1.5 border-t border-white/10 pt-4">
          {line("Weight", r.weightKg && `${r.weightKg} kg`)}
          {line("Temperature", degrees(r.temperature))}
          {line("Condition", r.condition && CONDITION[r.condition])}
          {line("Findings", r.findings)}
          {line("Treatment given", r.treatment)}
          {line("Advice for home", r.advice)}
          {line("Sent to the parent", r.parentNote)}
          {signed && (
            <p className="mt-2 inline-flex items-center gap-2 text-[13.5px] font-medium text-lawn">
              <ShieldCheck className="size-4" />
              Signed digitally by {r.signedByName},{" "}
              {new Date(r.signedAt!).toLocaleString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </p>
          )}
        </div>
      )}

      {open && doctor && !signed && (
        <div
          aria-busy={thinking}
          className={cn(
            "mt-4 grid gap-3 border-t border-white/10 pt-4",
            thinking && "ai-filling",
          )}
        >
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["weightKg", "Weight", "kg"],
                ["temperature", "Temperature", "°C"],
              ] as const
            ).map(([k, label, unit]) => (
              <label key={k} className="grid gap-1.5 text-[13px] text-ink-soft">
                {label}
                <span className="relative">
                  <input
                    inputMode="decimal"
                    maxLength={6}
                    value={f[k]}
                    onChange={(e) =>
                      setF({ ...f, [k]: e.target.value.replace(/[^\d.]/g, "") })
                    }
                    aria-invalid={odd.some(
                      (o) => o.level === "stop" && o.text.includes(unit),
                    )}
                    className={cn(field, "pr-12 tabular-nums")}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[14px] font-semibold text-ink-soft">
                    {unit}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <div className="grid gap-1.5 text-[13px] text-ink-soft">
            Condition
            <div className="flex gap-2">
              {(Object.keys(CONDITION) as (keyof typeof CONDITION)[]).map(
                (c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={f.condition === c}
                    onClick={() => setF({ ...f, condition: c })}
                    className={chip(f.condition === c)}
                  >
                    {CONDITION[c]}
                  </button>
                ),
              )}
            </div>
          </div>
          {(
            [
              ["findings", "Findings"],
              ["treatment", "Treatment given"],
              ["advice", "Advice for home"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="grid gap-1.5 text-[13px] text-ink-soft">
              {label}
              <textarea
                rows={2}
                maxLength={1500}
                value={f[k]}
                onChange={(e) => setF({ ...f, [k]: e.target.value })}
                className={cn(field, "h-auto py-2")}
              />
            </label>
          ))}
          <div
            className={cn(
              "grid gap-2 rounded-2xl bg-sunflower/[0.07] p-3.5",
              thinking && "ai-writing",
            )}
          >
            <label className="grid gap-1.5 text-[13px] text-ink-soft">
              <span className="flex items-baseline gap-2">
                <span className="font-semibold text-ink">
                  Say it in your own words
                </span>
                <span className="font-hand text-[18px] leading-none">
                  the AI lays out the report
                </span>
              </span>
              <textarea
                rows={3}
                maxLength={4000}
                value={f.plain}
                placeholder={`${pet.name} ate well, small tick on the left ear removed, weight 12.4, deworming due next week`}
                onChange={(e) => setF({ ...f, plain: e.target.value })}
                className={cn(field, "h-auto py-2")}
              />
            </label>
            <button
              type="button"
              disabled={thinking || busy || f.plain.trim().length < 8}
              onClick={writeIt}
              className={cn(button.primary, "justify-self-start")}
            >
              <Sparkles
                className={cn(
                  "size-4",
                  thinking && "motion-safe:animate-pulse",
                )}
                strokeWidth={2}
              />
              {thinking ? "Writing the report" : "Write the report"}
            </button>
          </div>
          {/* Only the AI writes this, from the doctor's own words above. */}
          <div className="grid gap-1.5 text-[13px] text-ink-soft">
            Message for the parent, written by the AI and sent when you sign
            <p
              className={cn(
                "min-h-11 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-[15px] leading-snug",
                f.parentNote ? "text-ink" : "text-ink-soft",
                thinking && "ai-writing",
              )}
            >
              {f.parentNote ||
                "Nothing yet. Say it in your own words above and press Write the report."}
            </p>
          </div>
          {odd.length > 0 && (
            <div
              role="alert"
              className="grid gap-1.5 rounded-2xl border border-terracotta/40 bg-terracotta/10 px-4 py-3"
            >
              <p className="flex items-center gap-2 text-[13.5px] font-semibold text-terracotta">
                <TriangleAlert className="size-4" strokeWidth={2} />
                {blocked ? "Fix this before signing" : "Look at this once"}
              </p>
              <ul className="grid gap-1 text-[14px] leading-snug text-ink">
                {odd.map((o) => (
                  <li key={o.text}>{o.text}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => write(false)}
              className={button.secondary}
            >
              Save
            </button>
            <button
              type="button"
              disabled={busy || blocked || !f.condition || !f.findings.trim()}
              onClick={() =>
                odd.length > 0 && !sure ? setSure(true) : write(true)
              }
              className={cn(button.go, "disabled:opacity-40")}
            >
              <ShieldCheck className="size-4" />
              {odd.length > 0 && sure && !blocked ? "Sign anyway" : "Sign"}
            </button>
          </div>
          <p className="text-[12.5px] text-ink-soft">
            Signing locks the report. It can&apos;t be changed after.
          </p>
        </div>
      )}
    </div>
  );
}
