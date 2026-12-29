import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireStaff } from "./lib/auth";
import { todayIst } from "./lib/dates";
import { hashPasscode, hex } from "./parentLogin";

const monthName = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", {
    month: "long",
    timeZone: "UTC",
  });

/** Everyone added from the People page and still with us. Pay for admins only. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireStaff(ctx);
    const rows = await ctx.db.query("teamMembers").take(200);
    return await Promise.all(
      rows
        .filter((r) => r.active)
        .map(async (r) => ({
          id: r._id,
          name: r.name,
          role: r.role,
          kind: r.kind,
          payUnit: r.payUnit,
          payPaise: me.access === "admin" ? r.payPaise : null,
          phone: r.phone ?? null,
          photo: r.photoId ? await ctx.storage.getUrl(r.photoId) : null,
        })),
    );
  },
});

export const add = mutation({
  args: {
    name: v.string(),
    role: v.string(),
    kind: v.union(v.literal("full_time"), v.literal("freelancer")),
    payPaise: v.number(),
    payUnit: v.union(v.literal("month"), v.literal("day"), v.literal("job")),
    phone: v.string(),
    photoId: v.optional(v.id("_storage")),
    birthday: v.string(), // MM-DD
    // Left out for someone who doesn't use the app: they can't sign in.
    pin: v.optional(v.string()),
    access: v.union(v.literal("admin"), v.literal("staff")),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const name = args.name.trim();
    const role = args.role.trim();
    if (!name) throw new ConvexError("Add their name.");
    if (!role) throw new ConvexError("Add what they do.");
    if (!(args.payPaise > 0)) throw new ConvexError("Add their pay.");
    if (args.kind === "full_time" && args.payUnit !== "month")
      throw new ConvexError("Full timers are paid by the month.");
    if (args.kind === "freelancer" && args.payUnit === "month")
      throw new ConvexError("Freelancers are paid by the day or the job.");
    if (args.pin !== undefined && !/^\d{4}$/.test(args.pin))
      throw new ConvexError("Their PIN is 4 digits.");
    if (!/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(args.birthday))
      throw new ConvexError("Pick their birthday.");
    const phone = args.phone.replace(/\D/g, "").slice(-10);
    if (phone.length !== 10) throw new ConvexError("Add their 10-digit phone.");
    const id = await ctx.db.insert("teamMembers", {
      name,
      role,
      kind: args.kind,
      payPaise: Math.round(args.payPaise),
      payUnit: args.payUnit,
      phone,
      photoId: args.photoId,
      access: args.access,
      active: true,
      createdBy: admin.id,
    });
    // Their own PIN from day one, if they use the app. Only a hash is kept.
    if (args.pin !== undefined) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      await ctx.db.insert("staffPins", {
        staffId: id,
        hash: await hashPasscode(args.pin, salt),
        salt: hex(salt),
      });
    }
    await ctx.db.insert("staffInfo", { staffId: id, birthday: args.birthday });
    return id;
  },
});

/** A photo for a new team member: where the browser posts it. */
export const photoUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Takes someone off the team. Their PIN stops working straight away; their
 * past pay stays in Expense.
 */
export const remove = mutation({
  args: { id: v.id("teamMembers") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    await ctx.db.patch("teamMembers", id, { active: false });
    const pin = await ctx.db
      .query("staffPins")
      .withIndex("by_staff", (q) => q.eq("staffId", id))
      .unique();
    if (pin) await ctx.db.delete("staffPins", pin._id);
  },
});

/**
 * Faces for the sign-in screen: who was added here and can sign in. Only
 * what the screen already shows for everyone else: name, job and photo.
 */
export const faces = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("teamMembers").take(200);
    return await Promise.all(
      rows
        .filter((r) => r.active)
        .map(async (r) => ({
          id: r._id as string,
          name: r.name,
          role: r.role,
          photo: r.photoId ? await ctx.storage.getUrl(r.photoId) : null,
        })),
    );
  },
});

/** One face, for the app's server when someone signs in or opens a page. */
export const face = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const docId = ctx.db.normalizeId("teamMembers", id);
    if (!docId) return null;
    const r = await ctx.db.get("teamMembers", docId);
    if (!r || !r.active) return null;
    return {
      id: r._id as string,
      name: r.name,
      role: r.role,
      access: r.access ?? "staff",
      photo: r.photoId ? await ctx.storage.getUrl(r.photoId) : null,
    };
  },
});

/**
 * Pays someone added here. Full timers: this month's salary, once, shown as
 * paid like the rest of the team. Freelancers: however many days or jobs,
 * as an Expense line.
 */
export const pay = mutation({
  args: { id: v.id("teamMembers"), units: v.optional(v.number()) },
  handler: async (ctx, { id, units }) => {
    const admin = await requireAdmin(ctx);
    const m = await ctx.db.get("teamMembers", id);
    if (!m || !m.active) throw new ConvexError("They're not on the team.");
    const month = todayIst().slice(0, 7);
    if (m.kind === "full_time") {
      const done = await ctx.db
        .query("salaryPayments")
        .withIndex("by_staff_month", (q) =>
          q.eq("staffId", id).eq("month", month),
        )
        .unique();
      if (done)
        throw new ConvexError(
          `${m.name} is already paid for ${monthName(month)}.`,
        );
      const expenseId = await ctx.db.insert("expenses", {
        date: todayIst(),
        title: `${m.name}'s salary, ${monthName(month)}`,
        category: "salary",
        amountPaise: m.payPaise,
        method: "bank",
        createdBy: admin.id,
        createdByName: admin.name,
      });
      return {
        kind: "salary" as const,
        id: await ctx.db.insert("salaryPayments", {
          staffId: id,
          month,
          amountPaise: m.payPaise,
          paidBy: admin.id,
          paidByName: admin.name,
          expenseId,
        }),
      };
    }
    const n = Math.round(units ?? 1);
    if (n < 1 || n > 100) throw new ConvexError("Pick how many.");
    const word = m.payUnit === "day" ? "day" : "job";
    const expenseId = await ctx.db.insert("expenses", {
      date: todayIst(),
      title: `${m.name} (${m.role}), ${n} ${n === 1 ? word : `${word}s`}`,
      category: "salary",
      amountPaise: m.payPaise * n,
      method: "bank",
      createdBy: admin.id,
      createdByName: admin.name,
    });
    return { kind: "expense" as const, id: expenseId };
  },
});

/** Undo a freelancer payment made by mistake. */
export const unpay = mutation({
  args: { expenseId: v.id("expenses") },
  handler: async (ctx, { expenseId }) => {
    await requireAdmin(ctx);
    if (await ctx.db.get("expenses", expenseId))
      await ctx.db.delete("expenses", expenseId);
  },
});
