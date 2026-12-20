// The lounge's price list, from the printed menu (Kengeri, December 2026).
// Rupees here; everything else in the app works in paise.
// Shared by the server (which works out the real amount) and the payment panel.

export type Size = "small" | "medium" | "large";

export type PriceItem = {
  id: string;
  name: string;
  note?: string;
  /** One price, or one per dog size. */
  price: number | Record<Size, number>;
  /** For things charged per hour, week or guest. Shown next to the quantity. */
  per?: string;
  /** Least you can buy, e.g. Board & Train is two weeks at least. */
  minQty?: number;
  /** Only for this kind of pet. Left out means any. */
  species?: "dog" | "cat";
};

export type PriceGroup = {
  id: string;
  name: string;
  /** The grooming offers take a cut off these groups. */
  grooming?: boolean;
  items: PriceItem[];
};

export const SIZES: { value: Size; label: string; hint: string }[] = [
  { value: "small", label: "Small", hint: "up to 10 kg" },
  { value: "medium", label: "Medium", hint: "10 to 25 kg" },
  { value: "large", label: "Large", hint: "over 25 kg" },
];

export const PRICE_LIST: PriceGroup[] = [
  {
    id: "daycare",
    name: "Daycare",
    items: [
      { id: "half_day", name: "Half day", note: "Up to 5 hours", price: 450 },
      { id: "full_day", name: "Full day", price: 700 },
      {
        id: "daycare_pack_10",
        name: "10-day pack",
        note: "Valid 45 days",
        price: 6000,
      },
      {
        id: "play_area",
        name: "Play area access",
        price: 250,
        per: "hour",
      },
    ],
  },
  {
    id: "swimming",
    name: "Swimming pool",
    items: [
      {
        id: "swim_weekday",
        name: "Pool session, weekday",
        note: "Monday to Friday",
        price: 499,
        species: "dog",
      },
      {
        id: "swim_weekend",
        name: "Pool session, weekend",
        note: "Saturday and Sunday",
        price: 599,
        species: "dog",
      },
      {
        id: "swim_guest",
        name: "Swim for a daycare or boarding guest",
        price: 399,
        species: "dog",
      },
      {
        id: "splash_5",
        name: "Splash 5",
        note: "5 weekday sessions, valid 45 days",
        price: 2249,
        species: "dog",
      },
      {
        id: "swim_club_10",
        name: "Swim Club 10",
        note: "10 sessions any day, valid 60 days",
        price: 4799,
        species: "dog",
      },
      {
        id: "stay_splash",
        name: "Stay & Splash",
        note: "3 swims during a boarding stay",
        price: 999,
        species: "dog",
      },
    ],
  },
  {
    id: "dog_grooming",
    name: "Dog grooming",
    grooming: true,
    items: [
      {
        id: "rapid_refresher",
        name: "Rapid Refresher",
        note: "Puff bath, blow dry, combing and brushing",
        price: { small: 799, medium: 899, large: 999 },
        species: "dog",
      },
      {
        id: "signature_grooming",
        name: "Signature Grooming",
        note: "Rapid Refresher plus nails, paws, teeth, ears and eyes",
        price: { small: 1199, medium: 1349, large: 1499 },
        species: "dog",
      },
      {
        id: "complete_makeover",
        name: "Complete Makeover",
        note: "Signature plus full body trim and styling",
        price: { small: 1999, medium: 2199, large: 2399 },
        species: "dog",
      },
    ],
  },
  {
    id: "essentials",
    name: "Dog care essentials",
    grooming: true,
    items: [
      {
        id: "triple_treat",
        name: "Triple Treat bundle",
        note: "Nails, teeth and ears",
        price: 499,
        species: "dog",
      },
      {
        id: "nail_clipping",
        name: "Nail clipping",
        price: 199,
        species: "dog",
      },
      { id: "ear_cleaning", name: "Ear cleaning", price: 199, species: "dog" },
      {
        id: "under_paw",
        name: "Under-paw trimming",
        price: 199,
        species: "dog",
      },
      {
        id: "sanitary_trim",
        name: "Sanitary trimming",
        price: 199,
        species: "dog",
      },
      { id: "face_trim", name: "Face trimming", price: 199, species: "dog" },
      { id: "oil_massage", name: "Oil massage", price: 499, species: "dog" },
    ],
  },
  {
    id: "cat_grooming",
    name: "Cat grooming",
    grooming: true,
    items: [
      {
        id: "cat_basic",
        name: "Cat grooming, Basic",
        note: "Bath, blow dry, brushing and nail trim",
        price: 999,
        species: "cat",
      },
      {
        id: "cat_advanced",
        name: "Cat grooming, Advanced",
        note: "Basic plus ears, eyes, de-shedding and sanitary trim",
        price: 1499,
        species: "cat",
      },
      {
        id: "cat_styling",
        name: "Cat grooming, Styling",
        note: "Advanced plus full body trim and styling",
        price: 1999,
        species: "cat",
      },
    ],
  },
  {
    // "From" prices on the menu are for small dogs; bigger dogs follow the
    // same steps as the package each bundle is built on.
    id: "bundles",
    name: "Grooming bundles",
    grooming: true,
    items: [
      {
        id: "splash_fluff",
        name: "Splash & Fluff",
        note: "Pool session, then a Rapid Refresher",
        price: { small: 1149, medium: 1249, large: 1349 },
        species: "dog",
      },
      {
        id: "spa_day_out",
        name: "Spa Day Out",
        note: "Full-day daycare plus Signature Grooming",
        price: { small: 1699, medium: 1849, large: 1999 },
        species: "dog",
      },
      {
        id: "tick_buster",
        name: "Tick Buster",
        note: "Rapid Refresher with tick and flea bath, under-paw trim",
        price: { small: 1199, medium: 1299, large: 1399 },
        species: "dog",
      },
      {
        id: "puppy_first_groom",
        name: "Puppy's First Groom",
        note: "For puppies under 6 months",
        price: 699,
        species: "dog",
      },
      {
        id: "birthday_glow_up",
        name: "Birthday Glow-Up",
        note: "Complete Makeover plus bandana and a photo",
        price: { small: 2198, medium: 2398, large: 2598 },
        species: "dog",
      },
    ],
  },
  {
    id: "training",
    name: "Behaviour and training",
    items: [
      {
        id: "behaviour_consult",
        name: "Behaviour consultation",
        price: 1000,
        species: "dog",
      },
      {
        id: "puppy_starter",
        name: "Puppy starter",
        note: "Potty training and the basics",
        price: 6000,
        species: "dog",
      },
      {
        id: "basic_obedience",
        name: "Basic obedience course",
        price: 15000,
        species: "dog",
      },
      {
        id: "behaviour_correction",
        name: "Behaviour correction",
        note: "Aggression, anxiety or reactivity",
        price: 18000,
        species: "dog",
      },
      {
        id: "board_train",
        name: "Board & Train",
        note: "Boarding included. Large and giant breeds ₹12,000 a week",
        price: { small: 10000, medium: 10000, large: 12000 },
        per: "week",
        minQty: 2,
        species: "dog",
      },
    ],
  },
  {
    id: "vaccination",
    name: "Vaccination",
    items: [
      { id: "dhppi", name: "DHPPi", price: 1150, species: "dog" },
      {
        id: "dhppi_rabies",
        name: "DHPPi + Rabies",
        price: 1500,
        species: "dog",
      },
      { id: "rabies", name: "Rabies", price: 550, species: "dog" },
      { id: "kennel_cough", name: "Kennel Cough", price: 1100, species: "dog" },
      { id: "lepto", name: "Lepto", price: 1000, species: "dog" },
      { id: "tricat", name: "Tricat Trio", price: 1250, species: "cat" },
      {
        id: "tricat_rabies",
        name: "Tricat + Rabies",
        price: 1750,
        species: "cat",
      },
    ],
  },
  {
    id: "party",
    name: "Birthday party",
    items: [
      {
        id: "birthday_party",
        name: "Birthday party",
        note: "Any theme, 4 hours, up to 3 guest pets",
        price: 5000,
      },
      { id: "extra_guest", name: "Extra guest pet", price: 200, per: "pet" },
      { id: "party_pool", name: "Pool time at the party", price: 1500 },
    ],
  },
];

/** Money off the grooming part of the bill. Only one at a time. */
export const OFFERS = [
  {
    id: "checkout_fresh",
    name: "Check-out Fresh",
    note: "Groom on the last day of a 5+ night stay",
    percent: 15,
  },
  {
    id: "sibling_spa",
    name: "Sibling Spa",
    note: "Two pets from one home, groomed the same day",
    percent: 10,
  },
] as const;
export type OfferId = (typeof OFFERS)[number]["id"];

const ITEMS = new Map(
  PRICE_LIST.flatMap((g) => g.items.map((i) => [i.id, { item: i, group: g }])),
);

export const isSized = (i: PriceItem) => typeof i.price !== "number";

/** An item picked; with two or more dogs, a groom is one line per dog. */
export type Picked = { id: string; qty: number; size?: Size; pet?: string };
export type Line = {
  itemId: string;
  name: string;
  qty: number;
  size?: Size;
  amountPaise: number;
};

/**
 * What the chosen things cost, line by line, in paise. Throws a plain message
 * when something doesn't add up, so the panel and the server agree.
 */
export function priceLines(args: {
  items: Picked[];
  size?: Size;
  offer?: OfferId;
  stayPaise?: number; // what's left on the stay, when it's being paid too
  customPaise?: number; // any other amount the team typed in
}): { lines: Line[]; totalPaise: number } {
  const lines: Line[] = [];
  let groomingPaise = 0;
  const seen = new Set<string>();

  if (args.stayPaise && args.stayPaise > 0) {
    lines.push({
      itemId: "stay",
      name: "Stay bill",
      qty: 1,
      amountPaise: args.stayPaise,
    });
  }
  for (const p of args.items) {
    const found = ITEMS.get(p.id);
    if (!found)
      throw new Error("Something on the list isn't on the price list.");
    const key = `${p.id}|${p.pet ?? ""}`;
    if (seen.has(key)) throw new Error("Something is on the list twice.");
    seen.add(key);
    const { item, group } = found;
    const min = item.minQty ?? 1;
    if (!Number.isInteger(p.qty) || p.qty < min || p.qty > 99) {
      throw new Error(`${item.name}: pick at least ${min}.`);
    }
    let rupees: number;
    let size: Size | undefined;
    if (typeof item.price === "number") {
      rupees = item.price;
    } else {
      size = p.size ?? args.size;
      if (!size)
        throw new Error(
          p.pet ? `Pick ${p.pet}'s size.` : "Pick the dog's size.",
        );
      rupees = item.price[size];
    }
    const amountPaise = rupees * 100 * p.qty;
    if (group.grooming) groomingPaise += amountPaise;
    lines.push({
      itemId: item.id,
      name: p.pet ? `${item.name}, ${p.pet}` : item.name,
      qty: p.qty,
      size,
      amountPaise,
    });
  }
  if (args.offer) {
    const offer = OFFERS.find((o) => o.id === args.offer);
    if (!offer) throw new Error("That offer doesn't exist.");
    if (groomingPaise === 0) {
      throw new Error(`${offer.name} only takes money off grooming.`);
    }
    lines.push({
      itemId: offer.id,
      name: `${offer.name}, ${offer.percent}% off grooming`,
      qty: 1,
      // Whole rupees off, so bills never end in paise.
      amountPaise:
        -Math.round((groomingPaise * offer.percent) / 100 / 100) * 100,
    });
  }
  if (args.customPaise && args.customPaise > 0) {
    lines.push({
      itemId: "custom",
      name: "Other",
      qty: 1,
      amountPaise: args.customPaise,
    });
  }
  const totalPaise = lines.reduce((s, l) => s + l.amountPaise, 0);
  return { lines, totalPaise };
}

/** Dog size from weight, as the menu's size guide puts it. */
export function sizeFromKg(kg?: number): Size | undefined {
  if (kg === undefined) return undefined;
  return kg <= 10 ? "small" : kg <= 25 ? "medium" : "large";
}

/** Boarding sizes from the boarding page, which adds Giant (over 40 kg). */
export type BoardSize = "small" | "medium" | "large" | "giant";

export const BOARD_SIZES: { value: BoardSize; label: string; hint: string }[] =
  [
    { value: "small", label: "Small", hint: "up to 10 kg" },
    { value: "medium", label: "Medium", hint: "10 to 25 kg" },
    { value: "large", label: "Large", hint: "25 to 40 kg" },
    { value: "giant", label: "Giant", hint: "over 40 kg" },
  ];

/** Per night, from the boarding page (page 03). Meals included. */
const BOARDING_DOG: Record<BoardSize, number> = {
  small: 750,
  medium: 850,
  large: 1000,
  giant: 1200,
};
const BOARDING_CAT = 700;

export function boardSizeFromKg(kg?: number): BoardSize | undefined {
  if (kg === undefined) return undefined;
  return kg <= 10
    ? "small"
    : kg <= 25
      ? "medium"
      : kg <= 40
        ? "large"
        : "giant";
}

/**
 * The usual rate for a stay, per pet, in rupees: per night for boarding,
 * per day for day care (the menu's full day). Undefined when a dog's size
 * isn't known yet.
 */
export function stayRate(
  unit: "night" | "day",
  species: "dog" | "cat" | "other",
  size?: BoardSize,
): number | undefined {
  if (unit === "day") {
    const full = PRICE_LIST.flatMap((g) => g.items).find(
      (i) => i.id === "full_day",
    );
    return typeof full?.price === "number" ? full.price : undefined;
  }
  if (species === "cat") return BOARDING_CAT;
  return size ? BOARDING_DOG[size] : undefined;
}

/**
 * A stay at the menu's rates, in paise, with the boarding page's savings:
 * 15% off every pet after the first from the same home (the dearest pays in
 * full), then 10% off stays of 7+ nights or 15% off 15+ nights. Day care has
 * no savings. Whole rupees only.
 */
export function stayQuote(
  unit: "night" | "day",
  units: number,
  pets: { species: "dog" | "cat" | "other"; size?: BoardSize }[],
):
  | {
      totalPaise: number;
      fullPaise: number;
      savings: { name: string; paise: number }[];
    }
  | undefined {
  const rates = pets.map((p) => stayRate(unit, p.species, p.size));
  if (pets.length === 0 || units <= 0 || rates.some((r) => r === undefined)) {
    return undefined;
  }
  const sorted = (rates as number[]).slice().sort((a, b) => b - a);
  const full = sorted.reduce((s, r) => s + r * units, 0);
  if (unit === "day")
    return { totalPaise: full * 100, fullPaise: full * 100, savings: [] };

  const savings: { name: string; paise: number }[] = [];
  const extra = sorted.slice(1).reduce((s, r) => s + r * units, 0);
  const sibling = Math.round(extra * 0.15);
  if (sibling > 0)
    savings.push({ name: "15% off the second pet", paise: sibling * 100 });
  const afterSibling = full - sibling;
  const longPct = units >= 15 ? 15 : units >= 7 ? 10 : 0;
  const long = Math.round((afterSibling * longPct) / 100);
  if (long > 0) {
    savings.push({
      name: `${longPct}% off ${longPct === 15 ? "15+" : "7+"} nights`,
      paise: long * 100,
    });
  }
  return {
    totalPaise: (afterSibling - long) * 100,
    fullPaise: full * 100,
    savings,
  };
}

/** Price list groups whose items are for the whole booking, not each pet. */
export const PER_BOOKING_GROUPS = ["party"];

export const priceItem = (id: string) => ITEMS.get(id);

/**
 * Add-ons for a booking, in paise, line by line, with the grooming offer
 * that fits applied by itself: Check-out Fresh (15%) when the stay is 5+
 * nights of boarding, else Sibling Spa (10%) when two or more pets are
 * groomed. Dogs priced by size use the grooming sizes (Giant counts as Large).
 */
export function extrasQuote(
  picks: {
    itemId: string;
    qty: number;
    pet?: number;
    species?: "dog" | "cat" | "other";
    size?: BoardSize;
  }[],
  boardingNights: number,
): {
  lines: {
    itemId: string;
    name: string;
    qty: number;
    pet?: number;
    amountPaise: number;
  }[];
  totalPaise: number;
} {
  const lines: {
    itemId: string;
    name: string;
    qty: number;
    pet?: number;
    amountPaise: number;
  }[] = [];
  let grooming = 0;
  const groomed = new Set<number>();
  for (const p of picks) {
    const found = ITEMS.get(p.itemId);
    if (!found) throw new Error("Something picked isn't on the price list.");
    const { item, group } = found;
    if (item.species && p.species && item.species !== p.species) {
      throw new Error(`${item.name} is only for ${item.species}s.`);
    }
    const min = item.minQty ?? 1;
    if (!Number.isInteger(p.qty) || p.qty < min || p.qty > 99) {
      throw new Error(`${item.name}: pick at least ${min}.`);
    }
    let rupees: number;
    if (typeof item.price === "number") rupees = item.price;
    else {
      if (!p.size) throw new Error(`Pick the dog's size for ${item.name}.`);
      rupees = item.price[p.size === "giant" ? "large" : p.size];
    }
    const amountPaise = rupees * 100 * p.qty;
    if (group.grooming) {
      grooming += amountPaise;
      if (p.pet !== undefined) groomed.add(p.pet);
    }
    lines.push({
      itemId: item.id,
      name: item.name,
      qty: p.qty,
      pet: p.pet,
      amountPaise,
    });
  }
  const offer =
    grooming > 0 && boardingNights >= 5
      ? OFFERS.find((o) => o.id === "checkout_fresh")
      : grooming > 0 && groomed.size >= 2
        ? OFFERS.find((o) => o.id === "sibling_spa")
        : undefined;
  if (offer) {
    lines.push({
      itemId: offer.id,
      name: `${offer.name}, ${offer.percent}% off grooming`,
      qty: 1,
      amountPaise: -Math.round((grooming * offer.percent) / 100 / 100) * 100,
    });
  }
  return { lines, totalPaise: lines.reduce((s, l) => s + l.amountPaise, 0) };
}
