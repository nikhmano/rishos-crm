import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalQuery, mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { todayIst } from "./lib/dates";
import { employees, findStaff } from "../src/lib/staff";
import { formatInr } from "../src/lib/inr";

// "Salary paid" for the month. The employee hears about it on their phone a
// few seconds later, so a wrong tap can still be undone before it goes out.

const NOTIFY_AFTER_MS = 15_000;
const monthOf = (iso: string) => iso.slice(0, 7);
const monthName = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", {
    month: "long",
    timeZone: "UTC",
  });

/** Who has been paid this month. Admins only. */
export const thisMonth = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const month = monthOf(todayIst());
    const rows = await ctx.db
      .query("salaryPayments")
      .withIndex("by_month", (q) => q.eq("month", month))
      .take(100);
    return {
      month,
      paid: Object.fromEntries(
        rows.map((r) => [
          r.staffId,
          {
            id: r._id,
            at: r._creationTime,
            by: r.paidByName,
            amountPaise: r.amountPaise,
          },
        ]),
      ),
    };
  },
});

export const markPaid = mutation({
  args: { staffId: v.string() },
  handler: async (ctx, { staffId }) => {
    const admin = await requireAdmin(ctx);
    const person = findStaff(staffId);
    if (!person || !employees.some((e) => e.id === staffId))
      throw new ConvexError("Not on the team.");
    const salary = await ctx.db
      .query("salaries")
      .withIndex("by_staff", (q) => q.eq("staffId", staffId))
      .unique();
    if (!salary || salary.monthlyPaise <= 0)
      throw new ConvexError(`Add ${person.name}'s salary first.`);
    const month = monthOf(todayIst());
    const done = await ctx.db
      .query("salaryPayments")
      .withIndex("by_staff_month", (q) =>
        q.eq("staffId", staffId).eq("month", month),
      )
      .unique();
    if (done)
      throw new ConvexError(
        `${person.name} is already paid for ${monthName(month)}.`,
      );
    // Salary is money going out, so it shows in Expense too.
    const expenseId = await ctx.db.insert("expenses", {
      date: todayIst(),
      title: `${person.name}'s salary, ${monthName(month)}`,
      category: "salary",
      amountPaise: salary.monthlyPaise,
      method: "bank",
      createdBy: admin.id,
      createdByName: admin.name,
    });
    const id = await ctx.db.insert("salaryPayments", {
      staffId,
      month,
      amountPaise: salary.monthlyPaise,
      paidBy: admin.id,
      paidByName: admin.name,
      expenseId,
    });
    await ctx.scheduler.runAfter(NOTIFY_AFTER_MS, internal.push.salaryPaid, {
      paymentId: id,
    });
    return id;
  },
});

/** Undo a wrong tap. After the notification has gone, it still takes the record back. */
export const unmark = mutation({
  args: { id: v.id("salaryPayments") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const p = await ctx.db.get("salaryPayments", id);
    if (!p) return;
    if (p.expenseId && (await ctx.db.get("expenses", p.expenseId)))
      await ctx.db.delete("expenses", p.expenseId);
    await ctx.db.delete("salaryPayments", id);
  },
});

/** Every salary paid to one person, newest first. Admins only. */
export const history = query({
  args: { staffId: v.string() },
  handler: async (ctx, { staffId }) => {
    await requireAdmin(ctx);
    const rows = await ctx.db
      .query("salaryPayments")
      .withIndex("by_staff_month", (q) => q.eq("staffId", staffId))
      .order("desc")
      .take(600);
    return rows.map((r) => ({
      id: r._id,
      month: r.month,
      amountPaise: r.amountPaise,
      at: r._creationTime,
      by: r.paidByName,
    }));
  },
});

/** For push.salaryPaid: the employee's phones and the message. */
export const paidJob = internalQuery({
  args: { paymentId: v.id("salaryPayments") },
  handler: async (ctx, { paymentId }) => {
    const p = await ctx.db.get("salaryPayments", paymentId);
    if (!p) return null; // undone in time
    const subs = (
      await ctx.db
        .query("pushSubs")
        .withIndex("by_staff", (q) => q.eq("staffId", p.staffId))
        .take(20)
    ).map((s) => ({
      _id: s._id,
      endpoint: s.endpoint,
      p256dh: s.p256dh,
      auth: s.auth,
    }));
    if (subs.length === 0) return null;
    return {
      subs,
      title: "Salary paid",
      body: `${formatInr(p.amountPaise)} for ${monthName(p.month)} has been paid. Thank you for all you do.`,
      tag: `salary-${p.month}`,
    };
  },
});
