import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./lib/auth";
import { addDays, isIsoDate, stayDates } from "./lib/dates";

/** First and last day of the month before the one `from` is in. */
function monthBefore(from: string) {
  const d = new Date(`${from.slice(0, 8)}01T00:00:00Z`);
  d.setUTCDate(0); // last day of the month before
  const to = d.toISOString().slice(0, 10);
  return { from: `${to.slice(0, 8)}01`, to };
}

/** Midnight in India at the start of a day, in ms. */
const istStart = (day: string) => Date.parse(`${day}T00:00:00+05:30`);

async function moneyIn(ctx: QueryCtx, from: string, to: string) {
  return ctx.db
    .query("payments")
    .withIndex("by_paidOn", (q) => q.gte("paidOn", from).lte("paidOn", to))
    .take(5000);
}

async function moneyOut(ctx: QueryCtx, from: string, to: string) {
  return ctx.db
    .query("expenses")
    .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
    .take(5000);
}

async function newCustomers(ctx: QueryCtx, from: string, to: string) {
  const rows = await ctx.db
    .query("customers")
    .withIndex("by_creation_time", (q) =>
      q
        .gte("_creationTime", istStart(from))
        .lt("_creationTime", istStart(addDays(to, 1))),
    )
    .take(2000);
  return rows.length;
}

/** Bookings that touch the days from..to, cancelled ones left out. */
async function bookingsAround(ctx: QueryCtx, from: string, to: string) {
  const rows = await ctx.db
    .query("bookings")
    .withIndex("by_checkIn", (q) =>
      q.gte("checkIn", addDays(from, -120)).lte("checkIn", to),
    )
    .take(5000);
  return rows.filter(
    (b) => b.status !== "cancelled" && !b.unpaid && b.checkOut >= from,
  );
}

/** Refunds and credit notes dated from..to. */
async function refundsIn(ctx: QueryCtx, from: string, to: string) {
  return ctx.db
    .query("refunds")
    .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
    .take(5000);
}

/** Payments that brought money in: credit-note payments move no money. */
const real = (rows: Doc<"payments">[]) =>
  rows.filter((p) => p.method !== "credit");
const refundsOnly = (rows: Doc<"refunds">[]) =>
  rows.filter((r) => r.kind === "refund");

const sum = (rows: { amountPaise: number }[]) =>
  rows.reduce((s, r) => s + r.amountPaise, 0);

/**
 * A month of business in plain numbers: money in and out, refunds paid out,
 * credit used, money still owed,
 * bookings, pets and new customers, with last month's totals to compare.
 * Admins only.
 */
export const month = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new ConvexError("Bad dates.");
    const prev = monthBefore(from);

    const [
      allPayments,
      expenses,
      prevAll,
      prevExpenses,
      refundRows,
      prevRefundRows,
    ] = await Promise.all([
      moneyIn(ctx, from, to),
      moneyOut(ctx, from, to),
      moneyIn(ctx, prev.from, prev.to),
      moneyOut(ctx, prev.from, prev.to),
      refundsIn(ctx, from, to),
      refundsIn(ctx, prev.from, prev.to),
    ]);
    const payments = real(allPayments);
    const prevPayments = real(prevAll);
    const refunds = refundsOnly(refundRows);
    const credits = refundRows.filter((r) => r.kind === "credit");

    const byMethod = { upi: 0, cash: 0, card: 0, bank: 0, credit: 0 };
    for (const p of allPayments) byMethod[p.method] += p.amountPaise;
    // How the money reached us: UPI to our number, cash at the desk, or
    // online through a Razorpay link or QR. Card and bank typed in by hand
    // were paid online too, so they count as payment links.
    const byChannel = { upi: 0, cash: 0, links: 0 };
    for (const p of allPayments) {
      if (p.method === "credit") continue; // no money moved
      if (p.razorpayPaymentId) byChannel.links += p.amountPaise;
      else if (p.method === "upi") byChannel.upi += p.amountPaise;
      else if (p.method === "cash") byChannel.cash += p.amountPaise;
      else byChannel.links += p.amountPaise;
    }

    const byCategory = new Map<Doc<"expenses">["category"], number>();
    for (const e of expenses)
      byCategory.set(
        e.category,
        (byCategory.get(e.category) ?? 0) + e.amountPaise,
      );

    // Services, loaded once each.
    const services = new Map<Id<"services">, Doc<"services"> | null>();
    const serviceOf = async (id: Id<"services">) => {
      if (!services.has(id)) services.set(id, await ctx.db.get("services", id));
      return services.get(id)!;
    };

    // Bookings made for this month: the ones that start in it.
    const around = await bookingsAround(ctx, from, to);
    const starting = around.filter((b) => b.checkIn >= from);
    const byService = new Map<string, { name: string; count: number }>();
    const pets = new Set<string>();
    let nights = 0;
    for (const b of starting) {
      const s = await serviceOf(b.serviceId);
      const key = s?._id ?? "gone";
      const row = byService.get(key) ?? { name: s?.name ?? "Stay", count: 0 };
      row.count += 1;
      byService.set(key, row);
      for (const id of b.petIds) pets.add(id);
      if ((s?.unit ?? "night") === "night") nights += b.units * b.petIds.length;
    }

    // Pets on site each day of the month, from every stay that overlaps it.
    const perDay = new Map<string, number>();
    // Overnight stays only, split by kind, for kennel and cat room use.
    const dogNights = new Map<string, number>();
    const catNights = new Map<string, number>();
    const petDocs = new Map<Id<"pets">, Doc<"pets"> | null>();
    for (const b of around) {
      const s = await serviceOf(b.serviceId);
      const unit = s?.unit ?? "night";
      let dogs = 0;
      let cats = 0;
      if (unit === "night") {
        for (const id of b.petIds) {
          if (!petDocs.has(id)) petDocs.set(id, await ctx.db.get("pets", id));
          if (petDocs.get(id)?.species === "cat") cats += 1;
          else dogs += 1;
        }
      }
      for (const d of stayDates(b.checkIn, b.checkOut, unit)) {
        if (d < from || d > to) continue;
        perDay.set(d, (perDay.get(d) ?? 0) + b.petIds.length);
        if (dogs) dogNights.set(d, (dogNights.get(d) ?? 0) + dogs);
        if (cats) catNights.set(d, (catNights.get(d) ?? 0) + cats);
      }
    }
    // How full each space was: nights used over nights there were.
    const fill = (nights: Map<string, number>) => {
      let used = 0;
      let peak = { date: "", count: 0 };
      for (const [date, count] of nights) {
        used += count;
        if (count > peak.count || (count === peak.count && date < peak.date))
          peak = { date, count };
      }
      return { used, peak };
    };
    // Night by night, for the trend graph in the PDF.
    const series: { date: string; dogs: number; cats: number }[] = [];
    for (
      let t = Date.parse(`${from}T00:00:00Z`);
      t <= Date.parse(`${to}T00:00:00Z`);
      t += 86_400_000
    ) {
      const date = new Date(t).toISOString().slice(0, 10);
      series.push({
        date,
        dogs: dogNights.get(date) ?? 0,
        cats: catNights.get(date) ?? 0,
      });
    }
    const occupancy = {
      dogs: fill(dogNights),
      cats: fill(catNights),
      series,
    };
    const days = [...perDay.entries()]
      .map(([date, count]) => ({ date, pets: count }))
      .sort((a, b) => b.pets - a.pets || a.date.localeCompare(b.date));
    const span =
      Math.round(
        (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
          86_400_000,
      ) + 1;
    const petNights = days.reduce((s, d) => s + d.pets, 0);

    // What's still owed on stays, from recent bookings, as on Payments > Due.
    const recent = await ctx.db
      .query("bookings")
      .withIndex("by_checkIn")
      .order("desc")
      .take(1000);
    let owedPaise = 0;
    let owing = 0;
    for (const b of recent) {
      if (b.status === "cancelled" || b.unpaid || b.totalPaise === undefined)
        continue;
      const paid = await ctx.db
        .query("payments")
        .withIndex("by_booking", (q) => q.eq("bookingId", b._id))
        .take(200);
      const due = b.totalPaise - sum(paid);
      if (due > 0) {
        owedPaise += due;
        owing += 1;
      }
    }

    const prevAround = await bookingsAround(ctx, prev.from, prev.to);

    // Leads that first asked this month (or last month, to compare).
    const leadsIn = async (a: string, b: string) => {
      const start = Date.parse(`${a}T00:00:00+05:30`);
      const end = Date.parse(`${b}T23:59:59.999+05:30`);
      // askedAt is never after the row was made, so anything that asked in
      // the range was made on or after its start.
      const rows = await ctx.db
        .query("enquiries")
        .withIndex("by_creation_time", (q) => q.gte("_creationTime", start))
        .collect();
      return rows.filter((e) => {
        const t = e.askedAt ?? e._creationTime;
        return t >= start && t <= end;
      });
    };
    const [leadRows, prevLeadRows] = await Promise.all([
      leadsIn(from, to),
      leadsIn(prev.from, prev.to),
    ]);
    // Every lead lands in one of the six.
    const LEAD_SOURCE = {
      google_search: "google_search",
      google: "google_search",
      meta_ads: "meta_ads",
      instagram_bio: "instagram_bio",
      instagram: "instagram_bio",
      google_business: "google_business",
      walk_in: "walk_in",
      referral: "referral",
      // Typed in by hand means they walked in.
      call: "walk_in",
      whatsapp: "walk_in",
      other: "walk_in",
      // The website form: they found the site through search.
      website: "google_search",
    } as const;
    const leadSources = {
      google_search: 0,
      meta_ads: 0,
      instagram_bio: 0,
      google_business: 0,
      walk_in: 0,
      referral: 0,
    };
    for (const e of leadRows) leadSources[LEAD_SOURCE[e.source]] += 1;

    return {
      leads: leadRows.length,
      leadSources,
      prevLeads: prevLeadRows.length,
      inPaise: sum(payments),
      outPaise: sum(expenses),
      payments: payments.length,
      // Paid from a credit note: settles a bill, but no new money came in.
      creditUsedPaise: byMethod.credit,
      creditUsed: allPayments.length - payments.length,
      // Money given back to customers. Comes off what's left.
      refundPaise: sum(refunds),
      refunds: refunds.length,
      // Credit notes written this month (money kept for later, not paid out).
      creditIssuedPaise: sum(credits),
      creditIssued: credits.length,
      expenses: expenses.length,
      byMethod,
      byChannel,
      byCategory: [...byCategory.entries()]
        .map(([category, amountPaise]) => ({ category, amountPaise }))
        .sort((a, b) => b.amountPaise - a.amountPaise),
      owedPaise,
      owing,
      bookings: starting.length,
      byService: [...byService.values()].sort((a, b) => b.count - a.count),
      pets: pets.size,
      nights,
      busiest: days.slice(0, 3),
      avgPets: span > 0 ? petNights / span : 0,
      occupancy,
      nightsInRange: span,
      newCustomers: await newCustomers(ctx, from, to),
      prev: {
        inPaise: sum(prevPayments),
        outPaise: sum(prevExpenses),
        refundPaise: sum(refundsOnly(prevRefundRows)),
        bookings: prevAround.filter((b) => b.checkIn >= prev.from).length,
        newCustomers: await newCustomers(ctx, prev.from, prev.to),
      },
    };
  },
});
