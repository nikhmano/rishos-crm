import { bandSize, type BookingForm } from "./bookingForm";
import { diffDays } from "./dates";
import { boardSizeFromKg, priceItem, stayQuote } from "./prices";

// What a booking form is likely to cost, at the menu's rates. The same sums
// the bill starts from when an owner accepts the request. Rupees.

export type Estimate = {
  lines: { name: string; detail: string; rupees: number }[];
  savings: { name: string; rupees: number }[];
  total: number;
  /** Things the total leaves out, in plain words. */
  notes: string[];
};

const flat = (id: string) => {
  const p = priceItem(id)?.item.price;
  return typeof p === "number" ? p : 0;
};
const many = (n: number, one: string, more = `${one}s`) =>
  `${n} ${n === 1 ? one : more}`;

export function estimate(form: Pick<BookingForm, "pets" | "want">): Estimate {
  const { boarding: b, daycare: c, pool: s } = form.want;
  const out: Estimate = { lines: [], savings: [], total: 0, notes: [] };
  // A swim during a stay is the guest price; on its own it's a pool session.
  const swimmers = new Set(s?.pets ?? []);
  let guestSwims = 0;
  const during = (pets: number[], from: string, to: string) => {
    if (!s || s.date < from || s.date > to) return;
    for (const i of pets) if (swimmers.delete(i)) guestSwims += 1;
  };

  if (b) {
    const nights = Math.max(1, diffDays(b.from, b.to));
    const pets = b.pets.map((i) => form.pets[i]).filter(Boolean);
    const q = stayQuote(
      "night",
      nights,
      pets.map((p) => ({
        species: p.species,
        // No weight yet: priced as a medium dog until we meet them.
        size: bandSize(p.weightBand) ?? boardSizeFromKg(p.weightKg) ?? "medium",
      })),
    );
    if (q) {
      out.lines.push({
        name: "Boarding",
        detail: `${many(nights, "night")}, ${many(pets.length, "pet")}`,
        rupees: q.fullPaise / 100,
      });
      for (const x of q.savings)
        out.savings.push({ name: x.name, rupees: x.paise / 100 });
    }
    during(b.pets, b.from, b.to);
  }
  if (c && c.dates.length > 0) {
    const pets = c.pets.length;
    const days = c.dates.length;
    if (c.plan === "pack10") {
      out.lines.push({
        name: "Day care, 10-day pack",
        detail: many(pets, "pet"),
        rupees: flat("daycare_pack_10") * pets,
      });
      if (days > 10) out.notes.push("Days past the tenth are billed apart.");
    } else {
      out.lines.push({
        name: c.plan === "half" ? "Day care, half day" : "Day care, full day",
        detail: `${many(days, "day")}, ${many(pets, "pet")}`,
        rupees: flat(c.plan === "half" ? "half_day" : "full_day") * days * pets,
      });
    }
    for (const d of c.dates) during(c.pets, d, d);
  }
  if (guestSwims > 0)
    out.lines.push({
      name: "Swim during the stay",
      detail: many(guestSwims, "swim"),
      rupees: flat("swim_guest") * guestSwims,
    });
  if (s && swimmers.size > 0) {
    const dow = new Date(`${s.date}T00:00:00Z`).getUTCDay();
    const weekend = dow === 0 || dow === 6;
    out.lines.push({
      name: "Pool session",
      detail: `${weekend ? "Weekend" : "Weekday"}, ${many(swimmers.size, "dog")}`,
      rupees: flat(weekend ? "swim_weekend" : "swim_weekday") * swimmers.size,
    });
  }
  if (b?.pickup || c?.pickup)
    out.notes.push("Pick-up from home is charged apart.");
  out.total =
    out.lines.reduce((t, l) => t + l.rupees, 0) -
    out.savings.reduce((t, l) => t + l.rupees, 0);
  return out;
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
