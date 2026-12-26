import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { offerKindValidator } from "./schema";
import { requireAdmin, requireStaff } from "./lib/auth";
import { isIsoDate, todayIst } from "./lib/dates";
import { PRICE_LIST } from "./lib/prices";
import { cleanTag } from "./lib/tags";
import type { OfferRule } from "./lib/offers";

const ITEM_IDS = new Set(PRICE_LIST.flatMap((g) => g.items.map((i) => i.id)));

const offerFields = {
  name: v.string(),
  kind: offerKindValidator,
  percent: v.optional(v.number()),
  flatPaise: v.optional(v.number()),
  itemId: v.optional(v.string()),
  buy: v.optional(v.number()),
  get: v.optional(v.number()),
  tag: v.optional(v.string()),
  validFrom: v.optional(v.string()),
  validTo: v.optional(v.string()),
};

type OfferInput = {
  name: string;
  kind: Doc<"offers">["kind"];
  percent?: number;
  flatPaise?: number;
  itemId?: string;
  buy?: number;
  get?: number;
  tag?: string;
  validFrom?: string;
  validTo?: string;
};

const whole = (n: number | undefined, min: number, max: number) =>
  n !== undefined && Number.isInteger(n) && n >= min && n <= max;

/** Checks an offer and keeps only the fields its kind uses. */
function prepare(a: OfferInput) {
  const name = a.name.trim();
  if (!name) throw new ConvexError("Give the offer a name.");
  if (name.length > 60)
    throw new ConvexError("Keep the name under 60 letters.");

  const itemId = a.itemId?.trim() || undefined;
  if (itemId && !ITEM_IDS.has(itemId))
    throw new ConvexError("Pick something from the price list.");

  const tag = a.tag?.trim() ? cleanTag(a.tag) : undefined;
  const validFrom = a.validFrom?.trim() || undefined;
  const validTo = a.validTo?.trim() || undefined;
  if (validFrom && !isIsoDate(validFrom))
    throw new ConvexError("The start date looks wrong.");
  if (validTo && !isIsoDate(validTo))
    throw new ConvexError("The end date looks wrong.");
  if (validFrom && validTo && validTo < validFrom)
    throw new ConvexError("The offer can't end before it starts.");

  const base = { name, kind: a.kind, itemId, tag, validFrom, validTo };
  if (a.kind === "percent") {
    if (!whole(a.percent, 1, 100))
      throw new ConvexError("Pick a percent from 1 to 100.");
    return { ...base, percent: a.percent };
  }
  if (a.kind === "flat") {
    if (!whole(a.flatPaise, 1, 10_000_000))
      throw new ConvexError("Enter an amount above zero.");
    return { ...base, flatPaise: a.flatPaise };
  }
  if (!itemId) throw new ConvexError("Pick the item for buy and get.");
  if (!whole(a.buy, 1, 50))
    throw new ConvexError("Buy needs to be at least 1.");
  if (!whole(a.get, 1, 50))
    throw new ConvexError("Get needs to be at least 1.");
  return { ...base, buy: a.buy, get: a.get };
}

function rule(o: Doc<"offers">) {
  return {
    _id: o._id,
    name: o.name,
    kind: o.kind,
    percent: o.percent,
    flatPaise: o.flatPaise,
    itemId: o.itemId,
    buy: o.buy,
    get: o.get,
    tag: o.tag,
    validFrom: o.validFrom,
    validTo: o.validTo,
    active: o.active,
  } satisfies OfferRule;
}

/** Every offer, newest first. Admins only. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("offers").order("desc").take(200);
  },
});

/** Offers switched on and in date today, for the bill. Admins only: it's pricing. */
export const active = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const today = todayIst();
    const all = await ctx.db.query("offers").order("desc").take(200);
    return all
      .filter(
        (o) =>
          o.active &&
          (!o.validFrom || o.validFrom <= today) &&
          (!o.validTo || o.validTo >= today),
      )
      .map(rule);
  },
});

/** The tags on the owner of a booking, so the bill knows which offers fit. */
export const tagsForBooking = query({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    await requireStaff(ctx);
    const b = await ctx.db.get("bookings", bookingId);
    if (!b) return [];
    const c = await ctx.db.get("customers", b.customerId);
    return c?.tags ?? [];
  },
});

export const create = mutation({
  args: offerFields,
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    return await ctx.db.insert("offers", {
      ...prepare(args),
      active: true,
      createdBy: me.id,
    });
  },
});

export const update = mutation({
  args: { id: v.id("offers"), ...offerFields },
  handler: async (ctx, { id, ...args }) => {
    await requireAdmin(ctx);
    const old = await ctx.db.get("offers", id);
    if (!old) throw new ConvexError("That offer is gone.");
    await ctx.db.replace("offers", id, {
      ...prepare(args),
      active: old.active,
      createdBy: old.createdBy,
    });
  },
});

export const setActive = mutation({
  args: { id: v.id("offers"), active: v.boolean() },
  handler: async (ctx, { id, active }) => {
    await requireAdmin(ctx);
    const old = await ctx.db.get("offers", id);
    if (!old) throw new ConvexError("That offer is gone.");
    await ctx.db.patch("offers", id, { active });
  },
});

export const remove = mutation({
  args: { id: v.id("offers") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const old = await ctx.db.get("offers", id);
    if (!old) return;
    await ctx.db.delete("offers", id);
  },
});
