// Small building blocks shared by the signed-in screens.
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { photoFor } from "@/lib/breed-photo";

export const button = {
  primary:
    "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl whitespace-nowrap bg-sunflower px-4 text-[14px] font-semibold text-black transition-colors hover:bg-[#e0b320] active:translate-y-px disabled:cursor-default disabled:opacity-50 disabled:active:translate-y-0",
  secondary:
    "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl whitespace-nowrap border border-line bg-surface px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-surface-2 active:translate-y-px disabled:cursor-default disabled:opacity-50",
  quiet:
    "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-50",
  danger:
    "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl whitespace-nowrap border border-terracotta/25 bg-surface px-4 text-[14px] font-semibold text-terracotta transition-colors hover:bg-terracotta/10 active:translate-y-px disabled:opacity-50",
  go: "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl whitespace-nowrap bg-lawn px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#449c40] active:translate-y-px disabled:opacity-50",
};

export const field =
  "h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-[15px] text-ink outline-none transition-[border-color,box-shadow] placeholder:text-[#6b6b73] focus:border-sunflower/70 focus:ring-3 focus:ring-sunflower/15 aria-invalid:border-terracotta";

export function Page({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <main
      className={cn(
        "animate-in fade-in mx-auto w-full max-w-[1120px] px-4 pt-6 pb-12 duration-300 sm:px-6 lg:px-10 lg:pt-10 lg:pb-14",
        className,
      )}
    >
      {children}
    </main>
  );
}

export function PageTitle({
  title,
  sub,
  action,
  back,
}: {
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="mb-6 lg:mb-8">
      {back && (
        <Link
          href={back.href}
          className="mb-3 inline-flex items-center gap-1 text-[13.5px] font-medium text-ink-soft hover:text-ink"
        >
          <span aria-hidden>←</span> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-[26px] leading-tight font-semibold tracking-[-0.02em] text-ink sm:text-[32px]">
            {title}
          </h2>
          {sub && <p className="mt-1.5 text-[15px] text-ink-soft">{sub}</p>}
        </div>
        {action && (
          <div className="flex shrink-0 items-center gap-2">{action}</div>
        )}
      </div>
    </div>
  );
}

export function Panel({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "rounded-[20px] border border-line bg-surface shadow-[0_1px_2px_rgb(16_24_40/0.04),0_8px_24px_-12px_rgb(16_24_40/0.08)]",
        className,
      )}
      {...props}
    />
  );
}

export function SectionTitle({
  children,
  count,
  action,
}: {
  children: ReactNode;
  count?: number;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-ink">
        {children}
        {count !== undefined && (
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-semibold text-ink-soft">
            {count}
          </span>
        )}
      </h3>
      {action}
    </div>
  );
}

export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-[20px] border border-dashed border-[#2c2c30] bg-surface/80 px-6 py-10 text-center">
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {body && (
        <p className="mx-auto mt-1 max-w-sm text-[14px] text-ink-soft">
          {body}
        </p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Shimmer({ className }: { className?: string }) {
  return (
    <div className={cn("animate-pulse rounded-2xl bg-surface-2", className)} />
  );
}

const SPECIES_TONE = {
  dog: "bg-pillar/15 text-pillar-ink",
  cat: "bg-terracotta/15 text-terracotta",
  other: "bg-lawn/15 text-lawn",
} as const;

/** A pet's initial in a soft disc. Colour by species, so dogs and cats read apart. */
export function PetMark({
  name,
  species,
  breed,
  size = 40,
}: {
  name: string;
  species: keyof typeof SPECIES_TONE;
  /** With a breed, shows a photo of that breed when there is one. */
  breed?: string;
  size?: number;
}) {
  const photo = breed
    ? photoFor(breed, species === "other" ? undefined : species)
    : undefined;
  if (photo)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photo}
        alt=""
        aria-hidden
        draggable={false}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-full bg-surface-2 object-cover"
      />
    );
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-heading font-semibold",
        SPECIES_TONE[species],
      )}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

const STATUS = {
  booked: { label: "Booked", tone: "bg-pillar/15 text-pillar-ink" },
  checked_in: { label: "Here", tone: "bg-lawn/15 text-lawn" },
  checked_out: { label: "Went home", tone: "bg-surface-2 text-ink-soft" },
  cancelled: { label: "Cancelled", tone: "bg-terracotta/15 text-terracotta" },
} as const;

export function StatusPill({ status }: { status: keyof typeof STATUS }) {
  const s = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap",
        s.tone,
      )}
    >
      {s.label}
    </span>
  );
}

export function Label({
  children,
  hint,
  htmlFor,
}: {
  children: ReactNode;
  hint?: string;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 flex items-baseline justify-between gap-2 text-[13.5px] font-medium text-ink"
    >
      {children}
      {hint && (
        <span className="text-[12.5px] font-normal text-ink-soft">{hint}</span>
      )}
    </label>
  );
}

/** Pill-style choice between a few options. */
export function Choice<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-10 cursor-pointer rounded-xl border px-4 text-[14px] font-medium transition-colors",
            value === o.value
              ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
              : "border-line bg-surface text-ink hover:bg-surface-2",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** "98765 43210" */
export function formatPhone(digits: string): string {
  return digits.length === 10
    ? `${digits.slice(0, 5)} ${digits.slice(5)}`
    : digits;
}
