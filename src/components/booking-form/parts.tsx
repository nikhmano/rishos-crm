"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, Camera, Check, PawPrint, X } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { shrinkPhoto } from "@/lib/media/photo";
import { cn } from "@/lib/utils";
import { Label, field } from "../app/kit";
import { timeLabel, toDate, toIso } from "../app/enquiries/shared";

/** A label, its box, and what's wrong with it. */
export function Field({
  id,
  label,
  hint,
  error,
  className,
  children,
}: {
  id?: string;
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className} data-bad={error ? "" : undefined}>
      <Label htmlFor={id} hint={hint}>
        {label}
      </Label>
      {children}
      <Wrong text={error} />
    </div>
  );
}

export function Wrong({ text }: { text?: string }) {
  if (!text) return null;
  return <p className="mt-1.5 text-[13px] text-[#c4502e]">{text}</p>;
}

export function TextBox({
  id,
  label,
  hint,
  error,
  value,
  onChange,
  className,
  max = 80,
  ...rest
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
  max?: number;
} & Pick<
  React.ComponentProps<"input">,
  "inputMode" | "autoComplete" | "type" | "list" | "placeholder" | "autoFocus"
>) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      className={className}
    >
      <input
        id={id}
        className={cn(field, rest.inputMode && "tabular-nums")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={max}
        aria-invalid={error ? true : undefined}
        {...rest}
      />
    </Field>
  );
}

/** A day that's already gone by: a shot, a birthday. */
export function PastDay({
  id,
  label,
  hint,
  error,
  value,
  now,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  value?: string;
  now: string;
  onChange: (v?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const today = toDate(now);
  const pick = (d?: Date) => {
    onChange(d ? toIso(d) : undefined);
    setOpen(false);
  };
  // The calendar opens in the page, right under its own box, and pushes
  // the rest down. It never floats over the form or jumps above.
  useEffect(() => {
    if (!open) return;
    panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      {/* A container, so the calendar can size its days to this column. */}
      <div ref={wrap} className="@container">
        <button
          type="button"
          id={id}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={cn(
            field,
            "flex cursor-pointer items-center justify-between gap-2 text-left",
            !value && "text-ink-soft",
            open && "border-[#171717]",
          )}
        >
          {value
            ? toDate(value).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : "Pick the date"}
          <CalendarDays className="size-4.5 shrink-0 text-ink-soft" />
        </button>
        {open && (
          <div
            ref={panel}
            data-slot="date-panel"
            className="mt-2 w-fit max-w-full scroll-mb-6 rounded-[20px] border-2 border-[#171717] bg-[#fffdf6] p-3"
          >
            {/* Month and year are pickers, so a birthday years back is two taps. */}
            <Calendar
              mode="single"
              captionLayout="dropdown"
              selected={value ? toDate(value) : undefined}
              onSelect={pick}
              defaultMonth={value ? toDate(value) : today}
              startMonth={new Date(1990, 0)}
              endMonth={today}
              disabled={{ after: today }}
              showOutsideDays={false}
              className="bg-transparent [--cell-radius:999px] [--cell-size:min(2.5rem,calc((100cqw-3.25rem)/7))] [--primary-foreground:#171717] [--primary:#f2c230]"
            />
            <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
              <button
                type="button"
                onClick={() => pick(today)}
                className="h-9 cursor-pointer rounded-full px-3 text-[14px] font-semibold text-ink hover:bg-sunflower/40"
              >
                Today
              </button>
              {value && (
                <button
                  type="button"
                  onClick={() => pick(undefined)}
                  className="h-9 cursor-pointer rounded-full px-3 text-[14px] font-medium text-ink-soft hover:text-ink"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </Field>
  );
}

export function TimeBox({
  id,
  label,
  hint,
  error,
  value,
  times,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  value: string;
  times: string[];
  onChange: (v: string) => void;
}) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <select
        id={id}
        className={cn(field, "cursor-pointer", !value && "text-ink-soft")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
      >
        <option value="" disabled>
          Pick a time
        </option>
        {times.map((t) => (
          <option key={t} value={t}>
            {timeLabel(t)}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Pick one from a few, in a row. Tapping the picked one again clears it. */
export function Pick<T extends string>({
  label,
  hint,
  error,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  error?: string;
  value?: T;
  /** `rainbow` gives the "nothing to add" choice its own border. */
  options: { value: T; label: string; rainbow?: boolean }[];
  onChange: (v?: T) => void;
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(value === o.value ? undefined : o.value)}
            className={chip(value === o.value, o.rainbow)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </Field>
  );
}

export const chip = (on: boolean, rainbow = false) =>
  cn(
    "h-11 cursor-pointer rounded-full border-2 px-4.5 text-[14.5px] font-medium text-ink transition-colors active:translate-y-px",
    on
      ? "border-[#171717] bg-sunflower"
      : rainbow
        ? // Brand colours round the edge, the usual white inside.
          "border-transparent [background:linear-gradient(#fff,#fff)_padding-box,linear-gradient(100deg,#f2c230,#e2734f_55%,#4fae4a)_border-box]"
        : "border-line bg-surface hover:border-[#171717]",
  );

export function Tick({
  on,
  onChange,
  disabled,
  children,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex items-start gap-3 text-[15px] leading-snug text-ink",
        disabled ? "text-ink-soft" : "cursor-pointer",
      )}
    >
      <input
        type="checkbox"
        className="peer sr-only"
        checked={on}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden
        className={cn(
          "mt-px grid size-6 shrink-0 place-items-center rounded-lg border-2 transition-colors peer-focus-visible:ring-3 peer-focus-visible:ring-sunflower/40",
          on
            ? "border-[#171717] bg-sunflower text-black"
            : "border-[#8f8873] bg-surface",
          disabled && "opacity-50",
        )}
      >
        {on && <Check className="size-4" strokeWidth={3} />}
      </span>
      <span>{children}</span>
    </label>
  );
}

export type Shot = { blob: Blob; url: string };

/** Add one photo. It's made small on the phone right away. */
export function PhotoBox({
  label,
  hint,
  note,
  value,
  onChange,
  error: missing,
}: {
  label: string;
  hint?: string;
  note?: string;
  error?: string;
  value?: Shot;
  onChange: (s?: Shot) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const take = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      const { blob } = await shrinkPhoto(file);
      onChange({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setError("Couldn't open that. Add a photo (JPG or PNG).");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Field label={label} hint={hint} error={error ?? missing}>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {value ? (
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value.url}
            alt=""
            className="size-20 rounded-xl border border-line object-cover"
          />
          <button
            type="button"
            onClick={() => {
              URL.revokeObjectURL(value.url);
              onChange(undefined);
            }}
            className="inline-flex h-11 cursor-pointer items-center gap-1.5 text-[14px] font-medium text-ink-soft hover:text-ink"
          >
            <X className="size-4" /> Take it off
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#b9b29c] bg-surface text-[14.5px] font-medium text-ink transition-colors hover:bg-surface-2 disabled:opacity-60"
        >
          <Camera className="size-4.5" />
          {busy ? "Say cheese..." : "Add a photo"}
        </button>
      )}
      {note && (
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
          {note}
        </p>
      )}
    </Field>
  );
}

/** Up to `max` photos in a row, each with its own cross. */
export function PhotosBox({
  label,
  note,
  value,
  max,
  onChange,
  error: missing,
}: {
  label: string;
  note?: string;
  error?: string;
  value: Shot[];
  max: number;
  onChange: (s: Shot[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const take = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setError(undefined);
    const got: Shot[] = [];
    for (const file of files.slice(0, max - value.length)) {
      try {
        const { blob } = await shrinkPhoto(file);
        got.push({ blob, url: URL.createObjectURL(blob) });
      } catch {
        setError("Couldn't open one of those. Add photos (JPG or PNG).");
      }
    }
    if (files.length > max - value.length)
      setError(`Only ${max} fit here. The first ones are in.`);
    onChange([...value, ...got]);
    setBusy(false);
  };
  return (
    <Field
      label={label}
      hint={value.length ? `${value.length} of ${max}` : undefined}
      error={error ?? missing}
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(e) => {
          void take([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-3">
        {value.map((s, n) => (
          <div key={s.url} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={s.url}
              alt=""
              className="size-20 rounded-xl border border-line object-cover"
            />
            <button
              type="button"
              aria-label={`Take off photo ${n + 1}`}
              onClick={() => {
                URL.revokeObjectURL(s.url);
                onChange(value.filter((_, x) => x !== n));
              }}
              className="absolute -top-2 -right-2 grid size-7 cursor-pointer place-items-center rounded-full border-2 border-[#171717] bg-white text-ink hover:bg-sunflower"
            >
              <X className="size-3.5" strokeWidth={2.5} />
            </button>
          </div>
        ))}
        {value.length < max && (
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className={cn(
              "flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#b9b29c] bg-surface text-[14.5px] font-medium text-ink transition-colors hover:bg-surface-2 disabled:opacity-60",
              value.length
                ? "size-20 flex-col gap-1 text-[12.5px]"
                : "h-14 w-full",
            )}
          >
            <Camera className="size-4.5" />
            {busy ? "Say cheese..." : value.length ? "Add more" : "Add photos"}
          </button>
        )}
      </div>
      {note && (
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
          {note}
        </p>
      )}
    </Field>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="grid min-w-0 gap-4">
      <legend className="mb-4 w-full border-b-2 border-line pb-3 font-heading text-[20px] font-semibold tracking-[-0.01em] text-ink">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

/**
 * Whatever they type or paste, keep only the 10 digits of an Indian mobile.
 * A leading 0 or a +91 in front is dropped; an 11th digit is ignored.
 */
export const tenDigits = (v: string) => {
  let n = v.replace(/\D/g, "").replace(/^0+/, "");
  // Longer than 10 and starting 91 with a real mobile after it (6 to 9):
  // that 91 is the country code.
  if (n.length > 10 && /^91[6-9]/.test(n)) n = n.slice(2);
  return n.slice(0, 10);
};

/**
 * The mobile number as ten slots that fill up one by one, with a count
 * beside the label. One real input sits on top, so typing, pasting and the
 * phone's own number suggestion all work as usual.
 */
export function PhoneBox({
  id,
  label,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const [on, setOn] = useState(false);
  const digits = tenDigits(value);
  const left = 10 - digits.length;
  return (
    <Field
      id={id}
      label={label}
      hint={
        left === 0
          ? "All 10. Good hooman."
          : left === 10
            ? "WhatsApp is best"
            : `${left} to go`
      }
      error={error}
    >
      <div className="relative">
        <input
          id={id}
          inputMode="numeric"
          autoComplete="tel-national"
          value={digits}
          onChange={(e) => onChange(tenDigits(e.target.value))}
          onFocus={() => setOn(true)}
          onBlur={() => setOn(false)}
          aria-invalid={error ? true : undefined}
          className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
        />
        {/* One line, like the tag on a collar. A paw lights up per digit. */}
        <div
          aria-hidden
          className={cn(
            "flex h-16 items-center overflow-hidden rounded-full border-2 border-[#171717] bg-white transition-shadow",
            on && "ring-4 ring-sunflower/50",
          )}
        >
          <span className="grid h-full shrink-0 place-items-center bg-[#171717] pr-3.5 pl-5 font-heading text-[17px] font-semibold text-sunflower">
            +91
          </span>
          <span className="flex min-w-0 flex-1 items-center justify-center font-heading text-[25px] font-semibold tracking-[0.06em] text-[#171717] tabular-nums sm:text-[28px]">
            {Array.from({ length: 10 }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "inline-block w-[0.72em] text-center",
                  i === 5 && "ml-[0.4em]",
                  !digits[i] && "text-[#cfc8b4]",
                  on && i === digits.length && "animate-pulse text-[#171717]",
                )}
              >
                {digits[i] ?? "_"}
              </span>
            ))}
          </span>
        </div>
        <div
          aria-hidden
          className="mt-3 flex items-center justify-between px-3"
        >
          {Array.from({ length: 10 }, (_, i) => (
            <PawPrint
              key={i}
              className={cn(
                "size-5 transition-all duration-200",
                i % 2 ? "rotate-12" : "-rotate-12",
                digits[i]
                  ? "scale-110 fill-terracotta text-terracotta"
                  : "text-[#d9d2be]",
              )}
              strokeWidth={2}
            />
          ))}
        </div>
      </div>
    </Field>
  );
}
