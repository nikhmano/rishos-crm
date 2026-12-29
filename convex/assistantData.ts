import { v } from "convex/values";
import { env, internalQuery, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { addDays, isIsoDate } from "./lib/dates";
import { board } from "./reminders";

const rupees = (paise: number | undefined) => Math.round((paise ?? 0) / 100);
const BACK_DAYS = 120;

/** Whether the assistant has its key yet. The screen says so when it doesn't. */
export const ready = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return !!env.ANTHROPIC_API_KEY;
  },
});

/**
 * What the assistant is given to answer from: the last four months and what
 * is coming up, as plain rows. No phone numbers, emails or addresses go in.
 */
export const snapshot = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    if (!isIsoDate(today)) throw new Error("Bad date.");
    const from = addDays(today, -BACK_DAYS);

    const customers = await ctx.db.query("customers").take(5000);
    const ownerOf = new Map(customers.map((c) => [c._id, c.name]));
    const pets = await ctx.db.query("pets").take(8000);
    const petOf = new Map(pets.map((p) => [p._id, p]));
    const services = await ctx.db.query("services").take(100);
    const serviceOf = new Map(services.map((s) => [s._id, s.name]));
    const rooms = await ctx.db
      .query("rooms")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(200);
    const roomOf = new Map(rooms.map((r) => [r._id, r.name]));

    const stays = (
      await ctx.db
        .query("bookings")
        .withIndex("by_checkIn", (q) => q.gte("checkIn", addDays(from, -30)))
        .take(3000)
    )
      .filter((b) => b.checkOut >= from)
      .map((b) => ({
        owner: ownerOf.get(b.customerId) ?? "Unknown",
        pets: b.petIds.map((id) => petOf.get(id)?.name ?? "Unknown"),
        service: serviceOf.get(b.serviceId) ?? "Unknown",
        in: b.checkIn,
        out: b.checkOut,
        status: b.status,
        billRupees: rupees(b.totalPaise),
        kennels: (b.rooms ?? []).map((r) => roomOf.get(r.roomId) ?? "?"),
        addOns: (b.extras ?? []).map((e) => e.name),
      }));

    const payments = (
      await ctx.db
        .query("payments")
        .withIndex("by_paidOn", (q) => q.gte("paidOn", from))
        .take(4000)
    ).map((p) => ({
      date: p.paidOn,
      rupees: rupees(p.amountPaise),
      method: p.method,
      from: p.customerId ? (ownerOf.get(p.customerId) ?? "Unknown") : undefined,
    }));

    const expenses = (
      await ctx.db
        .query("expenses")
        .withIndex("by_date", (q) => q.gte("date", from))
        .take(3000)
    ).map((e) => ({
      date: e.date,
      what: e.title,
      category: e.category,
      rupees: rupees(e.amountPaise),
    }));

    const requests = (
      await ctx.db.query("bookingRequests").order("desc").take(200)
    ).map((r) => ({
      owner: r.owner.name,
      pets: r.pets.map((p) => `${p.name} (${p.species})`),
      status: r.status,
      asked: new Date(r._creationTime).toISOString().slice(0, 10),
      boarding: r.want.boarding && {
        from: r.want.boarding.from,
        to: r.want.boarding.to,
      },
      dayCare: r.want.daycare?.dates,
      swim: r.want.pool?.date,
      pay: r.paidPaise
        ? `prepaid ${rupees(r.paidPaise)}`
        : r.pay === "now"
          ? "chose prepaid, not paid yet"
          : "pays at the lounge",
    }));

    const leads = (await ctx.db.query("enquiries").order("desc").take(300)).map(
      (e) => ({
        name: e.name,
        pet: e.petName,
        stage: e.stage,
        source: e.source,
        came: new Date(e.askedAt ?? e._creationTime).toISOString().slice(0, 10),
        visit: e.visitDate,
        lostWhy: e.lostReason,
      }),
    );

    const reminders = (await board(ctx, today)).map((r) => ({
      what: r.title,
      kind: r.kind,
      due: r.date,
      column: r.stage,
      owner: r.owner,
    }));

    const tasks = (
      await ctx.db
        .query("tasks")
        .withIndex("by_date", (q) =>
          q.gte("date", addDays(today, -14)).lte("date", addDays(today, 7)),
        )
        .take(1500)
    ).map((t) => ({
      date: t.date,
      what: t.title,
      kind: t.kind,
      pet: t.petId ? petOf.get(t.petId)?.name : undefined,
      time: t.time,
      status: t.status,
      doneBy: t.doneByName,
    }));

    const attendance = (
      await ctx.db
        .query("attendance")
        .withIndex("by_date", (q) => q.gte("date", addDays(today, -30)))
        .take(1500)
    ).map((a) => ({
      who: a.staffName,
      date: a.date,
      hours: a.clockOut
        ? Math.round(((a.clockOut - a.clockIn) / 36e5) * 10) / 10
        : "still clocked in",
    }));

    const leaves = (
      await ctx.db
        .query("leaves")
        .withIndex("by_from", (q) => q.gte("from", addDays(today, -30)))
        .take(300)
    ).map((l) => ({
      who: l.staffName,
      from: l.from,
      to: l.to,
      days: l.days,
      kind: l.kind,
      status: l.status,
    }));

    const broadcasts = (
      await ctx.db.query("broadcasts").order("desc").take(40)
    ).map((b) => ({
      sent: new Date(b._creationTime).toISOString().slice(0, 10),
      title: b.title,
      message: b.body,
      to: b.audience,
      parents: b.parents,
      phonesReached: b.phones,
      by: b.sentByName,
    }));

    const petList = pets
      .filter((p) => !p.archived)
      .map((p) => ({
        name: p.name,
        species: p.species,
        breed: p.breed,
        owner: ownerOf.get(p.customerId) ?? "Unknown",
      }));

    return {
      today,
      covers: `${from} to today, plus what is booked ahead`,
      customers: customers.length,
      pets: petList,
      kennels: rooms.map((r) => ({
        name: r.name,
        for: r.species,
        holds: r.capacity,
      })),
      stays,
      payments,
      expenses,
      bookingRequests: requests,
      leads,
      reminders,
      teamTasks: tasks,
      attendance,
      leaves,
      broadcasts,
    };
  },
});
