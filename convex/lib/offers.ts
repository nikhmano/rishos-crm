// Offers the team sets up (Payments > Offers), worked out against a bill.
// Pure, so the bill panel shows the same discount the server charges.

import type { Line } from "./prices";

export type OfferRule = {
  _id: string;
  name: string;
  kind: "percent" | "flat" | "buy_get";
  percent?: number;
  flatPaise?: number;
  itemId?: string;
  buy?: number;
  get?: number;
  tag?: string;
  validFrom?: string;
  validTo?: string;
  active: boolean;
};

/** Why an offer can't go on this bill, or null if it can. */
export function offerBlocked(
  o: OfferRule,
  at: { today: string; tags?: string[] },
): string | null {
  if (!o.active) return `${o.name} is switched off.`;
  if (o.validFrom && at.today < o.validFrom) return `${o.name} hasn't started yet.`;
  if (o.validTo && at.today > o.validTo) return `${o.name} has ended.`;
  if (o.tag && !(at.tags ?? []).includes(o.tag))
    return `${o.name} is only for customers tagged "${o.tag}".`;
  return null;
}

/**
 * The discount line for an offer: a negative amount, in whole rupees.
 * Throws a plain message when the offer can't apply.
 */
export function offerLine(
  o: OfferRule,
  lines: Line[],
  at: { today: string; tags?: string[] },
): Line {
  const blocked = offerBlocked(o, at);
  if (blocked) throw new Error(blocked);

  const charged = lines.filter((l) => l.amountPaise > 0);
  const on = o.itemId ? charged.filter((l) => l.itemId === o.itemId) : charged;
  const base = on.reduce((s, l) => s + l.amountPaise, 0);
  if (base <= 0) throw new Error(`Nothing on this bill gets ${o.name}.`);

  let off = 0;
  if (o.kind === "percent") {
    const pct = o.percent ?? 0;
    if (pct <= 0 || pct > 100) throw new Error(`${o.name} has no percent set.`);
    off = (base * pct) / 100;
  } else if (o.kind === "flat") {
    off = Math.min(o.flatPaise ?? 0, base);
  } else {
    const buy = o.buy ?? 0;
    const get = o.get ?? 0;
    if (!o.itemId || buy < 1 || get < 1) throw new Error(`${o.name} isn't set up right.`);
    // Buy 2, get 1: every 3 of the item, 1 is free.
    let free = 0;
    let unit = 0;
    for (const l of on) {
      free += Math.floor(l.qty / (buy + get)) * get;
      unit = Math.max(unit, l.amountPaise / l.qty);
    }
    if (free === 0)
      throw new Error(`${o.name}: add ${buy + get} of the item to get ${get} free.`);
    off = free * unit;
  }

  const paise = Math.round(off / 100) * 100; // whole rupees, like every bill here
  if (paise <= 0) throw new Error(`Nothing on this bill gets ${o.name}.`);
  return { itemId: `offer:${o._id}`, name: o.name, qty: 1, amountPaise: -paise };
}

/** Short description, e.g. "10% off", "₹200 off", "Buy 2, get 1". */
export function offerSummary(o: Pick<OfferRule, "kind" | "percent" | "flatPaise" | "buy" | "get">): string {
  if (o.kind === "percent") return `${o.percent ?? 0}% off`;
  if (o.kind === "flat") return `₹${((o.flatPaise ?? 0) / 100).toLocaleString("en-IN")} off`;
  return `Buy ${o.buy ?? 0}, get ${o.get ?? 0}`;
}
