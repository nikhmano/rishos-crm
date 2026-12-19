import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./lib/auth";
import { isIsoDate } from "./lib/dates";

type Species = "dog" | "cat" | "other";

/**
 * Money collected in a date range: every payment that came in, less refunds
 * paid back, split into dogs and cats by the pets it paid for. Money taken
 * out of a customer's credit isn't counted; it came in once already.
 * Admins only.
 */
export const total = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new ConvexError("Bad dates.");
    const [payments, refunds] = await Promise.all([
      ctx.db
        .query("payments")
        .withIndex("by_paidOn", (q) => q.gte("paidOn", from).lte("paidOn", to))
        .take(5000),
      ctx.db
        .query("refunds")
        .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
        .take(1000),
    ]);

    const speciesOf = new Map<Id<"pets">, Species>();
    async function petsFor(p: Doc<"payments">): Promise<Id<"pets">[]> {
      if (p.bookingId)
        return (await ctx.db.get("bookings", p.bookingId))?.petIds ?? [];
      if (p.invoiceId)
        return (await ctx.db.get("invoices", p.invoiceId))?.petIds ?? [];
      return [];
    }
    async function species(id: Id<"pets">) {
      if (!speciesOf.has(id))
        speciesOf.set(id, (await ctx.db.get("pets", id))?.species ?? "other");
      return speciesOf.get(id)!;
    }

    const split = { dog: 0, cat: 0, other: 0 };
    const pets = {
      dog: new Set<string>(),
      cat: new Set<string>(),
      other: new Set<string>(),
    };
    // A payment is shared equally between the pets it paid for.
    async function add(p: Doc<"payments">, paise: number) {
      const ids = await petsFor(p);
      if (ids.length === 0) {
        split.other += paise;
        return;
      }
      for (const id of ids) {
        const s = await species(id);
        split[s] += paise / ids.length;
        pets[s].add(id);
      }
    }

    // Money in, less refunds, day by day, for the revenue graph.
    const daily = new Map<string, number>();
    const onDay = (d: string, paise: number) =>
      daily.set(d, (daily.get(d) ?? 0) + paise);

    let receivedPaise = 0;
    for (const p of payments) {
      if (p.method === "credit") continue;
      receivedPaise += p.amountPaise;
      onDay(p.paidOn, p.amountPaise);
      await add(p, p.amountPaise);
    }
    let refundsPaise = 0;
    for (const r of refunds) {
      if (r.kind !== "refund") continue;
      refundsPaise += r.amountPaise;
      onDay(r.date, -r.amountPaise);
      const p = r.paymentId ? await ctx.db.get("payments", r.paymentId) : null;
      if (p) await add(p, -r.amountPaise);
      else split.other -= r.amountPaise;
    }

    const dogsPaise = Math.round(split.dog);
    const catsPaise = Math.round(split.cat);
    const otherPaise = Math.round(split.other);
    return {
      byDay: [...daily.entries()]
        .map(([date, paise]) => ({ date, paise }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      dogsPaise,
      catsPaise,
      otherPaise,
      totalPaise: dogsPaise + catsPaise + otherPaise,
      receivedPaise,
      refundsPaise,
      dogs: pets.dog.size,
      cats: pets.cat.size,
      otherPets: pets.other.size,
      pets: pets.dog.size + pets.cat.size + pets.other.size,
    };
  },
});
