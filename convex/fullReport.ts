import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./lib/auth";
import { addDays, isIsoDate } from "./lib/dates";

/** Midnight in India at the start of a day, in ms. */
const istStart = (day: string) => Date.parse(`${day}T00:00:00+05:30`);

const top = <T>(rows: T[], n: number) => rows.slice(0, n);

/**
 * Everything the full PDF needs past what the money report already gives:
 * one block per sidebar screen (Updates, People, Customers, Meds, Visits,
 * Leads, Send notifications, Invoices, Lounge movements), for the days
 * from..to. Admins only.
 */
export const extras = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireAdmin(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new ConvexError("Bad dates.");
    const start = istStart(from);
    const end = istStart(addDays(to, 1));

    const pets = new Map<Id<"pets">, Doc<"pets"> | null>();
    const petOf = async (id: Id<"pets">) => {
      if (!pets.has(id)) pets.set(id, await ctx.db.get("pets", id));
      return pets.get(id)!;
    };
    const customers = new Map<Id<"customers">, Doc<"customers"> | null>();
    const customerOf = async (id: Id<"customers">) => {
      if (!customers.has(id))
        customers.set(id, await ctx.db.get("customers", id));
      return customers.get(id)!;
    };

    /* Lounge: who came, who left, what was cancelled. ------------------ */
    const startingRows = await ctx.db
      .query("bookings")
      .withIndex("by_checkIn", (q) => q.gte("checkIn", from).lte("checkIn", to))
      .take(5000);
    const starting = startingRows.filter((b) => !b.unpaid);
    const lounge = {
      arrivals: starting.filter((b) => b.status !== "cancelled").length,
      cancelled: starting.filter((b) => b.status === "cancelled").length,
      stillBooked: starting.filter((b) => b.status === "booked").length,
      checkedOut: starting.filter((b) => b.status === "checked_out").length,
      extrasPaise: starting
        .filter((b) => b.status !== "cancelled")
        .reduce(
          (s, b) => s + (b.extras ?? []).reduce((t, e) => t + e.amountPaise, 0),
          0,
        ),
    };

    /* Updates sent to parents. ----------------------------------------- */
    const updateRows = await ctx.db
      .query("petUpdates")
      .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
      .take(5000);
    const bySender = new Map<string, number>();
    const byTag = new Map<string, number>();
    let photos = 0;
    let videos = 0;
    for (const u of updateRows) {
      bySender.set(u.sentByName, (bySender.get(u.sentByName) ?? 0) + 1);
      for (const t of u.tags) byTag.set(t, (byTag.get(t) ?? 0) + 1);
      for (const m of u.media ?? []) {
        if (m.kind === "video") videos += 1;
        else photos += 1;
      }
    }
    const updates = {
      sent: updateRows.length,
      photos,
      videos,
      stays: new Set(updateRows.map((u) => u.bookingId)).size,
      bySender: [...bySender.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      tags: top(
        [...byTag.entries()]
          .map(([tag, count]) => ({ tag, count }))
          .sort((a, b) => b.count - a.count),
        6,
      ),
    };

    /* People and attendance. ------------------------------------------- */
    const attendanceRows = await ctx.db
      .query("attendance")
      .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
      .take(5000);
    const people = new Map<
      string,
      { name: string; days: number; minutes: number; leaveDays: number }
    >();
    const personOf = (id: string, name: string) => {
      const p = people.get(id) ?? { name, days: 0, minutes: 0, leaveDays: 0 };
      people.set(id, p);
      return p;
    };
    for (const a of attendanceRows) {
      const p = personOf(a.staffId, a.staffName);
      p.days += 1;
      if (a.clockOut)
        p.minutes += Math.max(0, (a.clockOut - a.clockIn) / 60000);
    }
    const leaveRows = await ctx.db
      .query("leaves")
      .withIndex("by_from", (q) =>
        q.gte("from", addDays(from, -60)).lte("from", to),
      )
      .take(2000);
    let leavePending = 0;
    for (const l of leaveRows) {
      if (l.to < from) continue;
      if (l.status === "pending") leavePending += 1;
      if (l.status !== "approved") continue;
      // Only the leave days that fall inside the report.
      const a = l.from < from ? from : l.from;
      const b = l.to > to ? to : l.to;
      const days = Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;
      personOf(l.staffId, l.staffName).leaveDays += Math.max(0, days);
    }
    const salaryRows = await ctx.db
      .query("salaryPayments")
      .withIndex("by_month", (q) =>
        q.gte("month", from.slice(0, 7)).lte("month", to.slice(0, 7)),
      )
      .take(500);
    const team = {
      people: [...people.values()]
        .map((p) => ({ ...p, minutes: Math.round(p.minutes) }))
        .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)),
      leavePending,
      salaryPaise: salaryRows.reduce((s, r) => s + r.amountPaise, 0),
      salaryPaid: salaryRows.length,
    };

    /* Customers: new, returning, who spent the most. ------------------- */
    const newRows = await ctx.db
      .query("customers")
      .withIndex("by_creation_time", (q) =>
        q.gte("_creationTime", start).lt("_creationTime", end),
      )
      .take(2000);
    const newIds = new Set(newRows.map((c) => c._id));
    const came = new Set(
      starting.filter((b) => b.status !== "cancelled").map((b) => b.customerId),
    );
    let returning = 0;
    for (const id of came) {
      if (newIds.has(id)) continue;
      const earlier = await ctx.db
        .query("bookings")
        .withIndex("by_customer", (q) => q.eq("customerId", id))
        .take(50);
      if (earlier.some((b) => b.checkIn < from && b.status !== "cancelled"))
        returning += 1;
    }
    const paymentRows = await ctx.db
      .query("payments")
      .withIndex("by_paidOn", (q) => q.gte("paidOn", from).lte("paidOn", to))
      .take(5000);
    const spend = new Map<Id<"customers">, number>();
    for (const p of paymentRows) {
      if (p.method === "credit") continue;
      let id = p.customerId;
      if (!id && p.bookingId)
        id = (await ctx.db.get("bookings", p.bookingId))?.customerId;
      if (!id) continue;
      spend.set(id, (spend.get(id) ?? 0) + p.amountPaise);
    }
    const topSpenders = [];
    for (const [id, paise] of top(
      [...spend.entries()].sort((a, b) => b[1] - a[1]),
      5,
    )) {
      const c = await customerOf(id);
      if (c) topSpenders.push({ name: c.name, paise });
    }
    const customerBlock = {
      fresh: newRows.length,
      came: came.size,
      returning,
      topSpenders,
    };

    /* Meds and care. ---------------------------------------------------- */
    const careRows = await ctx.db
      .query("careLogs")
      .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
      .take(10000);
    const care = { meal: 0, walk: 0, medication: 0, note: 0, incident: 0 };
    for (const c of careRows) care[c.kind] += 1;
    const incidents = [];
    for (const c of top(
      careRows
        .filter((c) => c.kind === "incident")
        .sort((a, b) => b.date.localeCompare(a.date)),
      5,
    )) {
      const pet = await petOf(c.petId);
      incidents.push({
        date: c.date,
        pet: pet?.name ?? "A pet",
        note: c.note ?? "",
      });
    }
    const shots = await ctx.db
      .query("vaccineVisits")
      .withIndex("by_date", (q) => q.gte("date", from).lte("date", to))
      .take(2000);
    const dueSoon = await ctx.db
      .query("vaccinations")
      .withIndex("by_dueOn", (q) =>
        q.gte("dueOn", addDays(to, -30)).lte("dueOn", addDays(to, 30)),
      )
      .take(2000);
    const meds = {
      care,
      incidents,
      shotsGiven: shots.filter((s) => s.status === "given").length,
      shotsBooked: shots.filter((s) => s.status === "booked").length,
      overdue: dueSoon.filter((s) => s.dueOn! <= to).length,
      dueNext30: dueSoon.filter((s) => s.dueOn! > to).length,
    };

    /* Visits to see the place. ----------------------------------------- */
    const visitRows = await ctx.db
      .query("enquiries")
      .withIndex("by_visitDate", (q) =>
        q.gte("visitDate", from).lte("visitDate", to),
      )
      .take(2000);
    const visits = {
      total: visitRows.length,
      waiting: visitRows.filter((e) => e.visitStatus === "pending").length,
      came: visitRows.filter(
        (e) => e.stage === "visited" || e.stage === "booked",
      ).length,
      booked: visitRows.filter((e) => e.stage === "booked").length,
      lost: visitRows.filter((e) => e.stage === "lost").length,
    };

    /* Leads: how far they got, and why the lost ones went. ------------- */
    const leadRows = (
      await ctx.db
        .query("enquiries")
        .withIndex("by_creation_time", (q) => q.gte("_creationTime", start))
        .take(5000)
    ).filter((e) => {
      const t = e.askedAt ?? e._creationTime;
      return t >= start && t < end;
    });
    const stages = { new: 0, visited: 0, follow_up: 0, booked: 0, lost: 0 };
    const reasons = new Map<string, number>();
    for (const e of leadRows) {
      stages[e.stage] += 1;
      if (e.stage === "lost") {
        const r = e.lostReason?.trim() || "No reason given";
        reasons.set(r, (reasons.get(r) ?? 0) + 1);
      }
    }
    const leads = {
      stages,
      lostReasons: top(
        [...reasons.entries()]
          .map(([reason, count]) => ({ reason, count }))
          .sort((a, b) => b.count - a.count),
        4,
      ),
    };

    /* Notifications sent. ---------------------------------------------- */
    const sentRows = await ctx.db
      .query("broadcasts")
      .withIndex("by_creation_time", (q) =>
        q.gte("_creationTime", start).lt("_creationTime", end),
      )
      .order("desc")
      .take(500);
    const notifications = {
      sent: sentRows.length,
      parents: sentRows.reduce((s, b) => s + b.parents, 0),
      phones: sentRows.reduce((s, b) => s + (b.phones ?? 0), 0),
      latest: top(sentRows, 4).map((b) => ({
        title: b.title,
        when: b._creationTime,
        audience: b.audience,
        phones: b.phones ?? 0,
      })),
    };

    /* Invoices and prepaid packs. -------------------------------------- */
    const invoiceRows = await ctx.db
      .query("invoices")
      .withIndex("by_creation_time", (q) =>
        q.gte("_creationTime", start).lt("_creationTime", end),
      )
      .take(2000);
    const issued = invoiceRows.filter((i) => i.status === "issued");
    const packRows = (
      await ctx.db
        .query("packSales")
        .withIndex("by_creation_time", (q) =>
          q.gte("_creationTime", start).lt("_creationTime", end),
        )
        .take(2000)
    ).filter((p) => !p.cancelled);
    const invoices = {
      issued: issued.length,
      issuedPaise: issued.reduce((s, i) => s + i.totalPaise, 0),
      drafts: invoiceRows.filter((i) => i.status === "draft").length,
      voided: invoiceRows.filter((i) => i.status === "void").length,
      packs: packRows.length,
      packsPaise: packRows.reduce((s, p) => s + p.pricePaise, 0),
    };

    /* In the lounge right now, and the kennels. ------------------------ */
    const rooms = await ctx.db
      .query("rooms")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(200);
    const roomName = new Map(rooms.map((r) => [r._id, r.name]));
    const hereRows = await ctx.db
      .query("bookings")
      .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
      .take(500);
    const staying: {
      pet: string;
      species: string;
      owner: string;
      service: string;
      kennel: string;
      until: string;
    }[] = [];
    const used = new Set<Id<"rooms">>();
    for (const b of hereRows) {
      const owner = (await customerOf(b.customerId))?.name ?? "";
      const service = (await ctx.db.get("services", b.serviceId))?.name ?? "";
      for (const petId of b.petIds) {
        const pet = await petOf(petId);
        const room = b.rooms?.find((r) => r.petId === petId)?.roomId;
        if (room) used.add(room);
        staying.push({
          pet: pet?.name ?? "A pet",
          species: pet?.species ?? "other",
          owner,
          service,
          kennel: (room && roomName.get(room)) ?? "",
          until: b.checkOut,
        });
      }
    }
    staying.sort((a, b) => a.until.localeCompare(b.until));
    const dogRooms = rooms.filter((r) => r.species === "dog");
    const catRooms = rooms.filter((r) => r.species === "cat");
    const now = {
      staying,
      dogs: staying.filter((p) => p.species === "dog").length,
      cats: staying.filter((p) => p.species === "cat").length,
      kennels: dogRooms.length,
      kennelsUsed: dogRooms.filter((r) => used.has(r._id)).length,
      catSpaces: catRooms.length,
      catSpacesUsed: catRooms.filter((r) => used.has(r._id)).length,
    };

    /* Booking requests from the public link. --------------------------- */
    const requestRows = await ctx.db
      .query("bookingRequests")
      .withIndex("by_creation_time", (q) =>
        q.gte("_creationTime", start).lt("_creationTime", end),
      )
      .take(2000);
    const waiting = await ctx.db
      .query("bookingRequests")
      .withIndex("by_status", (q) => q.eq("status", "new"))
      .take(500);
    const paidOnline = requestRows.filter((r) => r.paidPaise);
    const requests = {
      received: requestRows.length,
      accepted: requestRows.filter((r) => r.status === "accepted").length,
      declined: requestRows.filter((r) => r.status === "declined").length,
      waitingNow: waiting.length,
      profileOnly: requestRows.filter((r) => r.kind === "profile").length,
      pets: requestRows.reduce((s, r) => s + r.pets.length, 0),
      paidOnline: paidOnline.length,
      paidOnlinePaise: paidOnline.reduce((s, r) => s + (r.paidPaise ?? 0), 0),
    };

    return {
      now,
      requests,
      lounge,
      updates,
      team,
      customers: customerBlock,
      meds,
      visits,
      leads,
      notifications,
      invoices,
    };
  },
});
