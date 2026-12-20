import type { Doc } from "@/convex/_generated/dataModel";
import { PRICE_LIST } from "@/convex/lib/prices";
import { dayMonth } from "@/lib/day";

export type Offer = Doc<"offers">;
export type Kind = Offer["kind"];

export const KINDS: { value: Kind; label: string }[] = [
  { value: "percent", label: "% off" },
  { value: "flat", label: "₹ off" },
  { value: "buy_get", label: "Buy and get free" },
];

const ITEM_NAME = new Map(
  PRICE_LIST.flatMap((g) => g.items.map((i) => [i.id, i.name])),
);
export const itemName = (id?: string) => (id ? ITEM_NAME.get(id) : undefined);

/** What the panel starts with. Templates fill some of it in. */
export type Draft = {
  id?: Offer["_id"];
  name: string;
  kind: Kind;
  percent: string;
  flat: string; // rupees, as typed
  itemId: string; // "" means anything on the bill
  buy: string;
  get: string;
  tag: string;
  validFrom: string; // "" means no start
  validTo: string; // "" means no end
};

export const blankDraft: Draft = {
  name: "",
  kind: "percent",
  percent: "10",
  flat: "",
  itemId: "",
  buy: "2",
  get: "1",
  tag: "",
  validFrom: "",
  validTo: "",
};

export const TEMPLATES: {
  key: string;
  title: string;
  body: string;
  draft: Draft;
  focusTag?: boolean;
}[] = [
  {
    key: "buy_get",
    title: "Buy 2, get 1",
    body: "On a product you choose, like baths or swims.",
    draft: { ...blankDraft, name: "Buy 2, get 1", kind: "buy_get" },
  },
  {
    key: "tag",
    title: "Discount for a tag",
    body: "Always on for tagged customers, like regulars.",
    draft: { ...blankDraft, name: "Regulars", kind: "percent", tag: "regular" },
    focusTag: true,
  },
];

export function draftOf(o: Offer): Draft {
  return {
    id: o._id,
    name: o.name,
    kind: o.kind,
    percent: o.percent !== undefined ? String(o.percent) : "10",
    flat: o.flatPaise !== undefined ? String(o.flatPaise / 100) : "",
    itemId: o.itemId ?? "",
    buy: o.buy !== undefined ? String(o.buy) : "2",
    get: o.get !== undefined ? String(o.get) : "1",
    tag: o.tag ?? "",
    validFrom: o.validFrom ?? "",
    validTo: o.validTo ?? "",
  };
}

/** "Always", "From 20 Dec", "Until 31 Dec" or "20 Dec to 31 Dec". */
export function datesText(o: Pick<Offer, "validFrom" | "validTo">): string {
  if (o.validFrom && o.validTo)
    return `${dayMonth(o.validFrom)} to ${dayMonth(o.validTo)}`;
  if (o.validFrom) return `From ${dayMonth(o.validFrom)}`;
  if (o.validTo) return `Until ${dayMonth(o.validTo)}`;
  return "Always";
}
