"use client";

import { useState, type ComponentType } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Cake,
  Check,
  IndianRupee,
  MessageCircle,
  Syringe,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { dayMonth, diffDays, relativeDay, today as todayIst } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Empty, Shimmer, formatPhone } from "../kit";
import { useMe } from "../me";
import { outline } from "../enquiries/shared";
import { LinkedTitle } from "@/components/app/pet-link";

type Reminder = FunctionReturnType<typeof api.reminders.list>[number];
type Kind = Reminder["kind"];
type Filter = "all" | Kind;

const KINDS: {
  value: Kind;
  label: string;
  icon: ComponentType<{ className?: string }>;
  tone: string;
  admin?: boolean;
}[] = [
  {
    value: "vaccine",
    label: "Vaccines",
    icon: Syringe,
    tone: "bg-lawn/15 text-lawn",
  },
  {
    value: "birthday",
    label: "Birthdays",
    icon: Cake,
    tone: "bg-sunflower/15 text-sunflower",
  },
  {
    value: "payment",
    label: "Payments",
    icon: IndianRupee,
    tone: "bg-terracotta/15 text-terracotta",
    admin: true,
  },
  {
    value: "enquiry",
    label: "Enquiries",
    icon: UserRound,
    tone: "bg-surface-2 text-ink-soft",
  },
];

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const petsText = (pets: string[]) =>
  pets.length <= 2
    ? pets.join(" and ")
    : `${pets.slice(0, -1).join(", ")} and ${pets.at(-1)}`;

/** A friendly WhatsApp message for the reminder, in the lounge's voice. */
function message(r: Reminder, today: string): string {
  const hi = `Hi ${firstName(r.owner)},`;
  const pet = petsText(r.pets) || "your pet";
  const day = dayMonth(r.date);
  const late = r.date < today;
  const sign = "Risho's Paw Lounge";
  switch (r.kind) {
    case "vaccine":
      return late
        ? `${hi} ${pet} was due for the ${r.vaccine} vaccine on ${day}. We can give it here at the lounge. Reply to book a slot. ${sign}`
        : `${hi} ${pet} is due for the ${r.vaccine} vaccine on ${day}. We can give it here at the lounge. Reply to book a slot. ${sign}`;
    case "birthday":
      return late
        ? `${hi} belated birthday wishes to ${pet} from all of us. Hope ${pet} had a lovely day full of treats. ${sign}`
        : `${hi} happy birthday to ${pet} from all of us. Hope ${pet} has a lovely day full of treats. ${sign}`;
    case "payment": {
      const amount = formatInr(r.amountPaise ?? 0);
      return r.when === "before"
        ? `${hi} looking forward to having ${pet} with us on ${day}. ${amount} is due for the stay. You can pay by UPI or at check-in. ${sign}`
        : `${hi} a gentle reminder that ${amount} is still due for ${pet}'s stay with us. You can pay by UPI or at the lounge. ${sign}`;
    }
    case "enquiry":
      return `${hi} this is ${sign}. You had asked about a stay${r.pets.length ? ` for ${pet}` : ""}. Would you like to come and see the place? Reply with a day that suits you.`;
  }
}

export function Reminders() {
  const me = useMe();
  const isAdmin = me.access === "admin";
  const [today] = useState(() => todayIst());
  const [filter, setFilter] = useState<Filter>("all");
  const rows = useQuery(api.reminders.list, { today });

  const done = useMutation(api.reminders.done).withOptimisticUpdate(
    (store, { key }) => {
      const cur = store.getQuery(api.reminders.list, { today });
      if (cur)
        store.setQuery(
          api.reminders.list,
          { today },
          cur.filter((r) => r.key !== key),
        );
    },
  );
  const undo = useMutation(api.reminders.undo);

  const markDone = async (r: Reminder) => {
    try {
      await done({ key: r.key });
      toast("Marked done", {
        action: {
          label: "Undo",
          onClick: () => {
            undo({ key: r.key }).catch((err) => toast.error(errorText(err)));
          },
        },
      });
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const kinds = KINDS.filter((k) => !k.admin || isAdmin);
  const all = rows ?? [];
  const shown = filter === "all" ? all : all.filter((r) => r.kind === filter);
  const missed = shown.filter((r) => r.date < today).reverse();
  const now = shown.filter((r) => r.date === today);
  const ahead = shown.filter((r) => r.date > today);

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-10 pb-20 duration-500 sm:px-8 lg:pt-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <h1 className="font-heading text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[34px]">
            Notifications
          </h1>
        </div>
        <div className="flex items-baseline gap-6 pb-1">
          <Figure
            value={rows && all.filter((r) => r.date < today).length}
            label="missed"
            tone="text-terracotta"
          />
          <Figure
            value={rows && all.filter((r) => r.date === today).length}
            label="today"
            tone="text-sunflower"
          />
          <Figure
            value={rows && all.filter((r) => r.date > today).length}
            label="coming up"
            tone="text-ink"
          />
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="Show"
        className="mt-8 flex flex-wrap gap-2"
      >
        <Chip
          on={filter === "all"}
          onClick={() => setFilter("all")}
          label="All"
          count={rows?.length}
        />
        {kinds.map((k) => (
          <Chip
            key={k.value}
            on={filter === k.value}
            onClick={() => setFilter(k.value)}
            label={k.label}
            count={rows && all.filter((r) => r.kind === k.value).length}
          />
        ))}
      </div>

      {rows === undefined ? (
        <div className="mt-10 grid gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Shimmer key={i} className="h-[68px]" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="mt-10">
          <Empty
            title="All caught up"
            body={
              filter === "all"
                ? "Nothing missed and nothing due in the next 30 days."
                : "Nothing of this kind right now."
            }
          />
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-12">
          <Section
            title="Missed"
            rows={missed}
            today={today}
            onDone={markDone}
            byDay
          />
          <Section title="Today" rows={now} today={today} onDone={markDone} />
          <Section
            title="Coming up"
            rows={ahead}
            today={today}
            onDone={markDone}
            byDay
          />
        </div>
      )}
    </main>
  );
}

function Figure({
  value,
  label,
  tone,
}: {
  value?: number;
  label: string;
  tone: string;
}) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span
        className={cn(
          "font-heading text-[20px] font-semibold tabular-nums",
          value ? tone : "text-ink-soft",
        )}
      >
        {value === undefined ? "–" : value}
      </span>
      <span className="text-[13.5px] text-ink-soft">{label}</span>
    </span>
  );
}

function Chip({
  on,
  onClick,
  label,
  count,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-[13.5px] font-medium transition-colors",
        on
          ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
          : "border-line text-ink-soft hover:bg-surface-2 hover:text-ink",
      )}
    >
      {label}
      <span className="min-w-[1ch] tabular-nums opacity-80">
        {count ?? "–"}
      </span>
    </button>
  );
}

function Section({
  title,
  rows,
  today,
  onDone,
  byDay = false,
}: {
  title: string;
  rows: Reminder[];
  today: string;
  onDone: (r: Reminder) => void;
  byDay?: boolean;
}) {
  if (rows.length === 0) return null;
  const days: { date: string; rows: Reminder[] }[] = [];
  for (const r of rows) {
    const last = days.at(-1);
    if (byDay && last?.date === r.date) last.rows.push(r);
    else if (byDay) days.push({ date: r.date, rows: [r] });
    else if (last) last.rows.push(r);
    else days.push({ date: r.date, rows: [r] });
  }

  return (
    <section aria-label={title}>
      <h2 className="mb-2 flex items-baseline gap-2 text-[17px] font-semibold tracking-[-0.01em] text-ink">
        {title}
        <span className="text-[13.5px] font-medium text-ink-soft tabular-nums">
          {rows.length}
        </span>
      </h2>
      {days.map((d) => (
        <div key={d.date} className="mt-4 first:mt-0">
          {byDay && (
            <p className="pt-2 pb-1 text-[13px] font-medium text-ink-soft">
              {dayLabel(d.date, today)}
            </p>
          )}
          <ul>
            {d.rows.map((r) => (
              <Row key={r.key} r={r} today={today} onDone={onDone} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function dayLabel(date: string, today: string): string {
  const rel = relativeDay(date, today);
  const gap = diffDays(date, today);
  if (gap > 1) return `${rel}, ${gap} days ago`;
  return rel;
}

function Row({
  r,
  today,
  onDone,
}: {
  r: Reminder;
  today: string;
  onDone: (r: Reminder) => void;
}) {
  const kind = KINDS.find((k) => k.value === r.kind)!;
  const Icon = kind.icon;
  const wa = r.phone
    ? `https://wa.me/91${r.phone}?text=${encodeURIComponent(message(r, today))}`
    : undefined;

  return (
    <li className="flex min-h-[68px] items-center gap-3 sm:gap-4 border-b border-line py-3 last:border-0">
      <span
        aria-hidden
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-full",
          kind.tone,
        )}
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14.5px] font-medium text-ink">
          <LinkedTitle text={r.title} names={r.pets} ids={r.petIds} />
        </p>
        <p className="mt-0.5 truncate text-[13px] text-ink-soft">
          {r.owner}
          {r.phone && (
            <span className="tabular-nums">, {formatPhone(r.phone)}</span>
          )}
        </p>
      </div>
      <span
        className={cn(
          "hidden w-20 shrink-0 text-right text-[13px] tabular-nums sm:block",
          r.date < today ? "text-terracotta" : "text-ink-soft",
        )}
      >
        {r.date === today ? "Today" : dayMonth(r.date)}
      </span>
      <div className="flex shrink-0 items-center gap-2">
        {wa && (
          <a href={wa} target="_blank" rel="noreferrer" className={outline}>
            <MessageCircle className="size-3.5" />
            <span className="hidden sm:inline">WhatsApp</span>
          </a>
        )}
        <button
          type="button"
          onClick={() => onDone(r)}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13.5px] font-medium text-ink-soft transition-colors hover:bg-lawn/12 hover:text-lawn"
        >
          <Check className="size-3.5" />
          Done
        </button>
      </div>
    </li>
  );
}
