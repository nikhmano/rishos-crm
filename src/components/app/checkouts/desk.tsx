"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import QRCode from "qrcode";
import { Camera, Check, Plus, QrCode, ShieldCheck, X } from "lucide-react";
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
  onClose,
}: {
  bookingId: Id<"bookings"> | null;
  coming: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!bookingId} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto rounded-3xl p-0 sm:max-w-2xl">
        {bookingId && (
          <Steps bookingId={bookingId} coming={coming} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Steps({
  bookingId,
  coming,
  onClose,
}: {
  bookingId: Id<"bookings">;
  coming: boolean;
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
          {coming ? "Check in" : "Check out"} {who}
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
      ) : (
        <div className="grid gap-7 px-6 py-6">
          <Part n={1} title="Pet photo" note="one of each pet, as they are now">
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
              >
                <Back bookingId={bookingId} d={d} />
              </Part>
              <Part n={3} title="Pending dues">
                <Dues bookingId={bookingId} left={d.leftPaise} />
              </Part>
              <Part
                n={4}
                title="Medical report"
                note="written and signed by the doctor"
              >
                <div className="grid gap-3">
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
          {held
            ? `Still to hand back: ${names(waiting.map((x) => x.name))}.`
            : noPic.length > 0
              ? `No photo yet for ${names(noPic.map((p) => p.name))}.`
              : coming
                ? "They will show as staying from now."
                : "This action can't be undone."}
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={onClose} className={button.quiet}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !d || held}
            onClick={go}
            className={cn(
              coming ? button.primary : button.go,
              "disabled:opacity-40",
            )}
          >
            {coming ? "Check in" : "Check out"}
          </button>
        </div>
      </div>
    </>
  );
}

function Part({
  n,
  title,
  note,
  children,
}: {
  n: number;
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="mb-3 flex items-baseline gap-2.5">
        <span className="grid size-6 shrink-0 translate-y-[3px] place-items-center rounded-full bg-sunflower text-[12.5px] font-semibold text-black">
          {n}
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
  const r = pet.report;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    weightKg: r?.weightKg ? String(r.weightKg) : "",
    temperature: r?.temperature ?? "",
    condition: (r?.condition ?? "") as keyof typeof CONDITION | "",
    findings: r?.findings ?? "",
    treatment: r?.treatment ?? "",
    advice: r?.advice ?? "",
  });
  const signed = !!r?.signedAt;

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
          {line("Temperature", r.temperature)}
          {line("Condition", r.condition && CONDITION[r.condition])}
          {line("Findings", r.findings)}
          {line("Treatment given", r.treatment)}
          {line("Advice for home", r.advice)}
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
        <div className="mt-4 grid gap-3 border-t border-white/10 pt-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-[13px] text-ink-soft">
              Weight, kg
              <input
                inputMode="decimal"
                value={f.weightKg}
                onChange={(e) =>
                  setF({
                    ...f,
                    weightKg: e.target.value.replace(/[^\d.]/g, ""),
                  })
                }
                className={field}
              />
            </label>
            <label className="grid gap-1.5 text-[13px] text-ink-soft">
              Temperature
              <input
                value={f.temperature}
                maxLength={20}
                onChange={(e) => setF({ ...f, temperature: e.target.value })}
                className={field}
              />
            </label>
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
              disabled={busy || !f.condition || !f.findings.trim()}
              onClick={() => write(true)}
              className={cn(button.go, "disabled:opacity-40")}
            >
              <ShieldCheck className="size-4" />
              Sign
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
