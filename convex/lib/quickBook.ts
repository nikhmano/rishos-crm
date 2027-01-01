import { v, type Infer } from "convex/values";
import { addDays, diffDays, isIsoDate } from "./dates";
import { mobileOk, slots } from "./bookingForm";
import {
  BOARD_SIZES,
  PRICE_LIST,
  priceItem,
  stayQuote,
  type BoardSize,
} from "./prices";

// The short booking form at /book: who, dog or cat, which service, when, and
// how they pay. It asks only what the price needs. Shared by the page (to
// show the price and what's missing) and the server (which decides).

export const SERVICES = [
  { value: "boarding", label: "Boarding" },
  { value: "daycare", label: "Day care" },
  { value: "vaccination", label: "Vaccination" },
  { value: "grooming", label: "Grooming" },
  { value: "party", label: "Birthday party" },
] as const;
export type Service = (typeof SERVICES)[number]["value"];
export type Species = "dog" | "cat";

export const QUICK_PAY = [
  { value: "now", label: "Pay now" },
  { value: "lounge", label: "Pay at the lounge" },
] as const;

const sizeValidator = v.union(
  v.literal("small"),
  v.literal("medium"),
  v.literal("large"),
  v.literal("giant"),
);

export const quickValidator = v.object({
  name: v.string(),
  phone: v.string(),
  species: v.union(v.literal("dog"), v.literal("cat")),
  service: v.union(
    v.literal("boarding"),
    v.literal("daycare"),
    v.literal("vaccination"),
    v.literal("grooming"),
    v.literal("party"),
  ),
  // Dogs only, and only where the price goes by size.
  size: v.optional(sizeValidator),
  // Which plan, vaccine or groom: an id from the price list.
  option: v.optional(v.string()),
  date: v.string(), // YYYY-MM-DD: the day, or drop-off day for boarding
  to: v.optional(v.string()), // boarding: the pick-up day
  time: v.string(), // HH:MM
  pay: v.union(v.literal("now"), v.literal("lounge")),
});
export type QuickForm = Infer<typeof quickValidator>;

/** The form while it's being filled in. */
export type QuickDraft = {
  name: string;
  phone: string;
  species?: Species;
  service?: Service;
  size?: BoardSize;
  option?: string;
  date: string;
  to: string;
  time: string;
  pay?: QuickForm["pay"];
};

export const QUICK_TIMES = slots(10, 22);
export { BOARD_SIZES };

const GROUPS: Partial<Record<Service, (s: Species) => string>> = {
  daycare: () => "daycare",
  vaccination: () => "vaccination",
  grooming: (s) => (s === "cat" ? "cat_grooming" : "dog_grooming"),
};
// Play area by the hour isn't a day care booking.
const LEFT_OUT = new Set(["play_area"]);

/** "What kind?" for a service: plans, vaccines or grooms, with prices. */
export function optionsFor(service?: Service, species?: Species) {
  const group = service && species && GROUPS[service]?.(species);
  if (!group) return [];
  return (PRICE_LIST.find((g) => g.id === group)?.items ?? []).filter(
    (i) => !LEFT_OUT.has(i.id) && (!i.species || i.species === species),
  );
}

export const OPTION_ASK: Partial<Record<Service, string>> = {
  daycare: "Which plan?",
  vaccination: "Which vaccine?",
  grooming: "Which groom?",
};

/** A dog's size is asked only where it changes the price. */
export function needsSize(d: Pick<QuickDraft, "service" | "species">) {
  return (
    d.species === "dog" && (d.service === "boarding" || d.service === "grooming")
  );
}

/** Rupees for one thing on the price list, at this dog's size. */
export function optionPrice(id: string, size?: BoardSize): number | undefined {
  const p = priceItem(id)?.item.price;
  if (p === undefined) return undefined;
  if (typeof p === "number") return p;
  // Grooming has three sizes; a giant dog is priced as large.
  return size ? p[size === "giant" ? "large" : size] : undefined;
}

export type QuickQuote = {
  name: string;
  detail?: string;
  /** Before any saving. */
  full: number;
  savings: { name: string; rupees: number }[];
  total: number;
};

/** What it costs, in rupees. Null until enough is filled in to know. */
export function quickQuote(d: QuickDraft): QuickQuote | null {
  if (!d.species || !d.service) return null;
  const one = (name: string, rupees?: number, detail?: string) =>
    rupees === undefined
      ? null
      : { name, detail, full: rupees, savings: [], total: rupees };
  if (d.service === "boarding") {
    if (!isIsoDate(d.date) || !isIsoDate(d.to)) return null;
    const nights = diffDays(d.date, d.to);
    if (nights < 1) return null;
    const q = stayQuote("night", nights, [
      { species: d.species, size: d.size },
    ]);
    if (!q) return null;
    return {
      name: "Boarding",
      detail: `${nights} ${nights === 1 ? "night" : "nights"}, meals included`,
      full: q.fullPaise / 100,
      savings: q.savings.map((s) => ({ name: s.name, rupees: s.paise / 100 })),
      total: q.totalPaise / 100,
    };
  }
  if (d.service === "party") {
    const party = priceItem("birthday_party")?.item;
    return one(
      "Birthday party",
      typeof party?.price === "number" ? party.price : undefined,
      party?.note,
    );
  }
  const item = optionsFor(d.service, d.species).find((i) => i.id === d.option);
  if (!item) return null;
  return one(
    d.service === "daycare" ? `Day care, ${item.name.toLowerCase()}` : item.name,
    optionPrice(item.id, d.size),
    item.note,
  );
}

export type QuickProblems = Partial<
  Record<
    | "name"
    | "phone"
    | "species"
    | "service"
    | "size"
    | "option"
    | "date"
    | "to"
    | "time"
    | "pay",
    string
  >
>;

/** What's missing or wrong, by question. Empty means it can be sent. */
export function quickProblems(d: QuickDraft, today: string): QuickProblems {
  const p: QuickProblems = {};
  const name = d.name.trim();
  if (!name) p.name = "Tell us your name.";
  else if (name.length > 80) p.name = "That's too long.";
  if (!mobileOk(d.phone)) p.phone = "Enter a 10-digit mobile number.";
  if (!d.species) p.species = "Dog or cat?";
  if (!d.service) p.service = "Pick a service.";
  if (needsSize(d) && !BOARD_SIZES.some((s) => s.value === d.size))
    p.size = "Pick your dog's size.";
  if (
    d.service &&
    d.species &&
    OPTION_ASK[d.service] &&
    !optionsFor(d.service, d.species).some((i) => i.id === d.option)
  )
    p.option = "Pick one.";

  const boarding = d.service === "boarding";
  const last = addDays(today, 365);
  if (!isIsoDate(d.date)) p.date = "Pick a day.";
  else if (d.date < today) p.date = "That day has gone by.";
  else if (d.date > last) p.date = "That's more than a year away.";
  if (boarding) {
    if (!isIsoDate(d.to)) p.to = "Pick the pick-up day.";
    else if (!p.date && d.to <= d.date)
      p.to = "Pick-up has to be after drop-off.";
    else if (!p.date && diffDays(d.date, d.to) > 90)
      p.to = "For stays over 90 nights, please call us.";
  }
  if (!QUICK_TIMES.includes(d.time)) p.time = "Pick a time.";
  if (!QUICK_PAY.some((w) => w.value === d.pay)) p.pay = "Pick how you'll pay.";
  return p;
}

/** The draft as it's sent, with answers that don't apply left out. */
export function toQuick(d: QuickDraft): QuickForm | null {
  if (!d.species || !d.service || !d.pay) return null;
  return {
    name: d.name.trim(),
    phone: d.phone,
    species: d.species,
    service: d.service,
    size: needsSize(d) ? d.size : undefined,
    option: OPTION_ASK[d.service] ? d.option : undefined,
    date: d.date,
    to: d.service === "boarding" ? d.to : undefined,
    time: d.time,
    pay: d.pay,
  };
}

export const fromQuick = (f: QuickForm): QuickDraft => ({
  ...f,
  to: f.to ?? "",
});

/** "14:30" → "2:30 pm". */
export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** "Sat 3 Jan" */
export const dayText = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export const rupeeText = (n: number) => `₹${n.toLocaleString("en-IN")}`;
