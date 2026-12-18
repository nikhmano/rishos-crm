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
      { id: "nail_clipping", name: "Nail clipping", price: 199, species: "dog" },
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

export type Picked = { id: string; qty: number };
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
    if (!found) throw new Error("Something on the list isn't on the price list.");
    if (seen.has(p.id)) throw new Error("Something is on the list twice.");
    seen.add(p.id);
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
      if (!args.size) throw new Error("Pick the dog's size.");
      size = args.size;
      rupees = item.price[size];
    }
    const amountPaise = rupees * 100 * p.qty;
    if (group.grooming) groomingPaise += amountPaise;
    lines.push({ itemId: item.id, name: item.name, qty: p.qty, size, amountPaise });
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
      amountPaise: -Math.round((groomingPaise * offer.percent) / 100 / 100) * 100,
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
