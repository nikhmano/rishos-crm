import { v, type Infer } from "convex/values";
import { addDays, diffDays, isIsoDate } from "./dates";

// The booking link's form: what it asks, and what counts as filled in. Shared
// by the public page (to show what's missing) and the server (which decides).

const day = v.string(); // YYYY-MM-DD
const time = v.string(); // HH:MM

export const ownerValidator = v.object({
  name: v.string(),
  phone: v.string(),
  emergencyName: v.string(),
  emergencyPhone: v.string(),
  address: v.string(),
  city: v.string(),
  state: v.string(),
  pincode: v.string(),
});

export const formPetValidator = v.object({
  name: v.string(),
  species: v.union(v.literal("dog"), v.literal("cat")),
  breed: v.string(),
  birthDate: v.optional(day),
  sex: v.optional(v.union(v.literal("male"), v.literal("female"))),
  neutered: v.optional(
    v.union(v.literal("yes"), v.literal("no"), v.literal("unsure")),
  ),
  adopted: v.optional(v.boolean()),
  // The form asks for a range now. Older requests have the exact weight.
  weightKg: v.optional(v.number()),
  weightBand: v.optional(v.string()),
  bloodGroup: v.optional(v.string()),
  microchip: v.optional(v.string()),
  instagram: v.optional(v.string()),
  photoConsent: v.boolean(),
  dewormedOn: v.optional(day),
  // Core is DHPPi for dogs and Tricat for cats.
  rabiesOn: v.optional(day),
  coreOn: v.optional(day),
  coronaOn: v.optional(day),
  kennelCoughOn: v.optional(day),
  tick: v.optional(v.string()),
  meds: v.array(
    v.object({ name: v.string(), dose: v.string(), time: v.string() }),
  ),
  diet: v.optional(
    v.union(v.literal("veg"), v.literal("nonveg"), v.literal("egg")),
  ),
  meals: v.array(
    v.object({ food: v.string(), time: v.string(), qty: v.string() }),
  ),
  allergies: v.optional(v.string()),
  vetName: v.optional(v.string()),
  vetPhone: v.optional(v.string()),
});

// Pets are pointed at by their place in the pets list.
export const payValidator = v.union(
  v.literal("now"),
  v.literal("dropoff"),
  // No longer offered. Kept so requests saved with it still load.
  v.literal("pickup"),
);
export const PAY_WAYS = [
  { value: "now", label: "Pay now", note: "Secured by Razorpay" },
  { value: "dropoff", label: "Pay at dropoff" },
] as const;
/** Booklet pages a parent can add for one pet. */
export const MAX_BOOKLET = 5;

export const wantValidator = v.object({
  boarding: v.optional(
    v.object({
      pets: v.array(v.number()),
      from: day,
      to: day,
      inTime: time,
      outTime: time,
      pickup: v.boolean(),
    }),
  ),
  daycare: v.optional(
    v.object({
      pets: v.array(v.number()),
      dates: v.array(day),
      time,
      plan: v.union(v.literal("full"), v.literal("half"), v.literal("pack10")),
      pickup: v.boolean(),
    }),
  ),
  pool: v.optional(v.object({ pets: v.array(v.number()), date: day, time })),
});

export const formValidator = v.object({
  kind: v.union(v.literal("visit"), v.literal("profile")),
  owner: ownerValidator,
  pets: v.array(formPetValidator),
  want: wantValidator,
  // How they would like to pay. Asked with a booking, not a profile.
  pay: v.optional(payValidator),
});

export type BookingForm = Infer<typeof formValidator>;
export type FormPet = Infer<typeof formPetValidator>;
export type Want = Infer<typeof wantValidator>;

export const MAX_PETS = 6;
export const TICK_WAYS = [
  "Spray or shampoo",
  "Bravecto",
  "Frontline",
  "Simparica",
  "Spot-on",
  "Tablet",
  "Home remedy",
  "None",
];
export const BLOOD_GROUPS = [
  "DEA 1.1 positive",
  "DEA 1.1 negative",
  "DEA 1.2",
  "DEA 3",
  "DEA 4",
  "DEA 5",
  "DEA 7",
  "Not sure",
];
export const PLANS = [
  { value: "full" as const, label: "Full day" },
  { value: "half" as const, label: "Half day, 5 hours" },
  { value: "pack10" as const, label: "10-day pack" },
];
/** The weight ranges offered. A dog's range is its boarding size. */
const DOG_BANDS = [
  { label: "Up to 10 kg", size: "small" },
  { label: "10 to 25 kg", size: "medium" },
  { label: "25 to 40 kg", size: "large" },
  { label: "Over 40 kg", size: "giant" },
] as const;
const CAT_BANDS = [
  { label: "Up to 4 kg", size: undefined },
  { label: "4 to 6 kg", size: undefined },
  { label: "Over 6 kg", size: undefined },
] as const;
export const weightBands = (species?: "dog" | "cat") =>
  species === "cat" ? CAT_BANDS : DOG_BANDS;
/** The boarding size a dog's weight range stands for. */
export const bandSize = (band?: string) =>
  DOG_BANDS.find((b) => b.label === band)?.size;

export const coreVaccine = (species: "dog" | "cat") =>
  species === "cat" ? "Tricat" : "DHPPi";

/** Every half hour between two hours, "HH:MM". */
export const slots = (fromHour: number, toHour: number) =>
  Array.from({ length: (toHour - fromHour) * 2 + 1 }, (_, i) => {
    const m = fromHour * 60 + i * 30;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  });
export const STAY_TIMES = slots(10, 22);
export const POOL_TIMES = slots(10, 19);

export const digits = (raw: string) => {
  const d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return d.slice(1);
  return d;
};
export const mobileOk = (raw: string) => /^[6-9]\d{9}$/.test(digits(raw));

/** What's missing or wrong, by box: "owner.name", "pet.0.breed"... */
export type Problems = Record<string, string>;

export function ownerProblems(o: BookingForm["owner"]): Problems {
  const p: Problems = {};
  if (!mobileOk(o.phone)) p["owner.phone"] = "Enter a 10-digit mobile number.";
  if (!o.name.trim()) p["owner.name"] = "Tell us your name.";
  if (!o.emergencyName.trim())
    p["owner.emergencyName"] = "Who can we call if you don't pick up?";
  if (!mobileOk(o.emergencyPhone))
    p["owner.emergencyPhone"] = "Enter a 10-digit mobile number.";
  else if (digits(o.emergencyPhone) === digits(o.phone))
    p["owner.emergencyPhone"] = "Use a different number from yours.";
  for (const [k, max] of [
    ["name", 80],
    ["emergencyName", 80],
    ["address", 300],
    ["city", 60],
    ["state", 60],
    ["pincode", 12],
    ["phone", 20],
    ["emergencyPhone", 20],
  ] as const)
    if (o[k].length > max) p[`owner.${k}`] = "That's too long.";
  return p;
}

export function petProblems(x: FormPet, i: number, today: string): Problems {
  const p: Problems = {};
  const at = `pet.${i}`;
  if (!x.name.trim()) p[`${at}.name`] = "What's their name?";
  if (!x.breed.trim()) p[`${at}.breed`] = "Pick the breed.";
  if (!x.sex) p[`${at}.sex`] = "Pick one.";
  if (!x.rabiesOn) p[`${at}.rabiesOn`] = "Add the date of the last shot.";
  if (!x.coreOn) p[`${at}.coreOn`] = "Add the date of the last shot.";
  // Every question is asked of everyone. Where there's nothing to say, the
  // form offers "None" or "Not sure" to pick or type.
  if (!x.birthDate) p[`${at}.birthDate`] = "Add the birthday, or the age.";
  const bandOk = weightBands(x.species).some((b) => b.label === x.weightBand);
  // A range that isn't one of ours is refused even with a weight given.
  if (x.weightBand !== undefined ? !bandOk : x.weightKg === undefined)
    p[`${at}.weightBand`] = "Pick the weight.";
  if (!x.dewormedOn) p[`${at}.dewormedOn`] = "Add the date.";
  if (x.species === "dog") {
    if (!x.kennelCoughOn)
      p[`${at}.kennelCoughOn`] = "Add the date of the last shot.";
  }
  if (!x.tick?.trim()) p[`${at}.tick`] = "Pick one.";
  if (!x.allergies?.trim()) p[`${at}.allergies`] = "List them, or type None.";
  if (!x.diet) p[`${at}.diet`] = "Pick one.";
  // Meals are optional. A meal that is added still has to say what it is.
  if (x.meals.some((m) => !m.food.trim()))
    p[`${at}.meals`] = "Say what the meal is, or remove it.";
  for (const k of [
    "birthDate",
    "dewormedOn",
    "rabiesOn",
    "coreOn",
    "coronaOn",
    "kennelCoughOn",
  ] as const) {
    const d = x[k];
    if (d && (!isIsoDate(d) || d > today || d < "1990-01-01"))
      p[`${at}.${k}`] = "Check this date.";
  }
  if (
    x.weightKg !== undefined &&
    !(Number.isFinite(x.weightKg) && x.weightKg > 0 && x.weightKg <= 120)
  )
    p[`${at}.weightKg`] = "Check the weight.";
  if (x.vetPhone && digits(x.vetPhone).length < 7)
    p[`${at}.vetPhone`] = "Check this number.";
  for (const [k, max] of [
    ["name", 80],
    ["breed", 80],
    ["bloodGroup", 40],
    ["microchip", 40],
    ["instagram", 60],
    ["tick", 60],
    ["allergies", 400],
    ["vetName", 80],
    ["vetPhone", 20],
  ] as const)
    if ((x[k] ?? "").length > max) p[`${at}.${k}`] = "That's too long.";
  if (
    x.meds.length > 10 ||
    x.meds.some((m) => `${m.name}${m.dose}${m.time}`.length > 160)
  )
    p[`${at}.meds`] = "Keep the medicines shorter.";
  if (
    x.meals.length > 6 ||
    x.meals.some((m) => `${m.food}${m.time}${m.qty}`.length > 160)
  )
    p[`${at}.meals`] = "Keep the meals shorter.";
  return p;
}

export function wantProblems(
  w: Want,
  pets: { name: string; species: "dog" | "cat" }[],
  today: string,
): Problems {
  const p: Problems = {};
  const last = addDays(today, 365);
  const petsBad = (list: number[]) =>
    list.length === 0 ||
    new Set(list).size !== list.length ||
    list.some((i) => !pets[i]);
  const dayBad = (d: string) => !isIsoDate(d) || d < today || d > last;

  if (!w.boarding && !w.daycare && !w.pool)
    p["want"] = "Pick at least one service.";
  const b = w.boarding;
  if (b) {
    if (petsBad(b.pets)) p["boarding.pets"] = "Pick who's staying.";
    if (dayBad(b.from) || !isIsoDate(b.to) || diffDays(b.from, b.to) < 1)
      p["boarding.dates"] = "Pick the first and last day, one night at least.";
    else if (diffDays(b.from, b.to) > 120)
      p["boarding.dates"] = "Stays can be 120 days at most.";
    if (!STAY_TIMES.includes(b.inTime)) p["boarding.inTime"] = "Pick a time.";
    if (!STAY_TIMES.includes(b.outTime)) p["boarding.outTime"] = "Pick a time.";
  }
  const c = w.daycare;
  if (c) {
    if (petsBad(c.pets)) p["daycare.pets"] = "Pick who's coming.";
    if (
      c.dates.length === 0 ||
      c.dates.length > 31 ||
      new Set(c.dates).size !== c.dates.length ||
      c.dates.some(dayBad)
    )
      p["daycare.dates"] = "Pick the days, 31 at most.";
    else if (
      b &&
      c.pets.some((i) => b.pets.includes(i)) &&
      c.dates.some((d) => d >= b.from && d <= b.to)
    )
      p["daycare.dates"] = "These days are already in the boarding stay.";
    if (!STAY_TIMES.includes(c.time)) p["daycare.time"] = "Pick a time.";
  }
  const s = w.pool;
  if (s) {
    if (petsBad(s.pets)) p["pool.pets"] = "Pick who's swimming.";
    else if (s.pets.some((i) => pets[i].species !== "dog"))
      p["pool.pets"] = "The pool is for dogs only.";
    if (dayBad(s.date)) p["pool.date"] = "Pick a day.";
    if (!POOL_TIMES.includes(s.time)) p["pool.time"] = "Pick a time.";
  }
  return p;
}

export function formProblems(f: BookingForm, today: string): Problems {
  const p: Problems = {
    ...ownerProblems(f.owner),
    ...(f.kind === "visit" ? wantProblems(f.want, f.pets, today) : {}),
  };
  if (f.pets.length === 0) p["pets"] = "Add at least one pet.";
  if (f.pets.length > MAX_PETS)
    p["pets"] = `Add ${MAX_PETS} pets at most. Call us if you have more.`;
  f.pets.forEach((x, i) => Object.assign(p, petProblems(x, i, today)));
  return p;
}

/** Days in a row become one stay: 1, 2, 3 and 7 Jan make two. */
export function runs(dates: string[]): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (const d of [...dates].sort()) {
    const end = out.at(-1);
    if (end && addDays(end.to, 1) === d) end.to = d;
    else out.push({ from: d, to: d });
  }
  return out;
}

// Bump the date when the words change, so each request says what was agreed.
export const AGREEMENT_DATE = "2026-12-27";
export const AGREEMENT: { title: string; points: string[] }[] = [
  {
    title: "Health",
    points: [
      "Your pet is healthy, has no contagious illness and is up to date on vaccines. We need to see the vaccine record before check-in.",
      "You've told us about any illness, behaviour worries, allergies, diet and medicines.",
      "We can say no to a stay, or end one, if a pet may be a risk to our team or to other pets.",
    ],
  },
  {
    title: "The stay",
    points: [
      "Bring what your pet needs: their food if it's special, medicines with instructions, and bedding or toys they like.",
      "Please drop off and pick up at the time you booked. Late pick-ups may cost extra.",
    ],
  },
  {
    title: "If your pet falls ill",
    points: [
      "We'll call you straight away, then your emergency contact.",
      "If it's urgent and we can't reach either of you, you allow us to take your pet to the nearest vet.",
      "You pay for the vet, medicines and travel.",
      "A pet who is ill, or has ticks or fleas, may be kept apart from the others or need to be picked up early.",
      "Age, hidden conditions and stress can cause health problems during or after a stay, even with good care.",
    ],
  },
  {
    title: "Behaviour",
    points: [
      "If a pet is aggressive or can't settle safely, we may keep them apart or ask you to pick them up.",
      "There's no refund if a stay ends early for this reason.",
    ],
  },
  {
    title: "Booking and payment",
    points: [
      "Sending this form is a request. Your booking is confirmed once we've accepted it and the payment agreed with us is made.",
      "We'll tell you the cancellation terms for your dates when we confirm.",
      "If you don't arrive and we can't reach you, we may give the place to someone else.",
    ],
  },
  {
    title: "Damage and responsibility",
    points: [
      "Pets playing together carries some risk. We're not responsible for illness, injury or escape unless it was caused by our proven negligence.",
      "You cover damage or injury your pet causes to people, other pets or property.",
    ],
  },
  {
    title: "Photos",
    points: [
      "We take photos and videos to send you updates and for safety. We use them for marketing only if you ticked that box for your pet.",
    ],
  },
];
