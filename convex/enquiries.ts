import { ConvexError, v } from "convex/values";
import {
  internalMutation,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import {
  enquirySourceValidator,
  enquiryStageValidator,
  speciesValidator,
} from "./schema";
import { requireAdmin, requireStaff } from "./lib/auth";
import { requireName, requirePhone, tidy } from "./lib/clean";
import { isIsoDate, todayIst } from "./lib/dates";

const STAGES = ["new", "visited", "booked", "lost"] as const;

/** Adds the service's name, so screens don't need a second lookup. */
async function named(ctx: QueryCtx, rows: Doc<"enquiries">[]) {
  const services = await ctx.db.query("services").take(20);
  const name = new Map(services.map((s) => [s._id, s.name]));
  return rows.map((e) => ({
    ...e,
    serviceName: e.serviceId ? name.get(e.serviceId) : undefined,
  }));
}

/** Every enquiry, newest first, grouped by stage. */
export const board = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const groups = await Promise.all(
      STAGES.map((stage) =>
        ctx.db
          .query("enquiries")
          .withIndex("by_stage", (q) => q.eq("stage", stage))
          .order("desc")
          .take(300),
      ),
    );
    const [n, vis, b, l] = await Promise.all(groups.map((g) => named(ctx, g)));
    return { new: n, visited: vis, booked: b, lost: l };
  },
});

/** Visits booked between two days, for the calendar. */
export const visits = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    await requireStaff(ctx);
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new ConvexError("Bad dates.");
    const rows = await ctx.db
      .query("enquiries")
      .withIndex("by_visitDate", (q) =>
        q.gte("visitDate", from).lte("visitDate", to),
      )
      .take(500);
    // Requests still waiting for a tick show too, drawn as an outline.
    return await named(ctx, rows);
  },
});

/** Visit requests from the public form, waiting for a tick or a cross. */
export const approvals = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const rows = await ctx.db
      .query("enquiries")
      .withIndex("by_visitStatus", (q) => q.eq("visitStatus", "pending"))
      .take(200);
    return await named(ctx, rows);
  },
});

/** Tick: the visit is on. It shows on the calendar. */
export const approveVisit = mutation({
  args: { id: v.id("enquiries") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const e = await ctx.db.get("enquiries", id);
    if (!e?.visitDate) throw new ConvexError("That visit is gone.");
    await ctx.db.patch("enquiries", id, {
      visitStatus: "confirmed",
      visitMovedAt: undefined,
    });
  },
});

/** Cross: the visit is taken off. The person stays in Leads. */
export const rejectVisit = mutation({
  args: { id: v.id("enquiries") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get("enquiries", id))) {
      throw new ConvexError("That lead is gone.");
    }
    await ctx.db.patch("enquiries", id, {
      visitDate: undefined,
      visitTime: undefined,
      visitStatus: undefined,
      visitMovedAt: undefined,
    });
  },
});

/**
 * Offer a different visit time. The visit keeps waiting for a tick until the
 * person says yes on WhatsApp.
 */
export const rescheduleVisit = mutation({
  args: { id: v.id("enquiries"), visitDate: v.string(), visitTime: v.string() },
  handler: async (ctx, { id, visitDate, visitTime }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get("enquiries", id))) {
      throw new ConvexError("That lead is gone.");
    }
    if (!isIsoDate(visitDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(visitTime)) {
      throw new ConvexError("Pick a day and a time.");
    }
    if (visitDate < todayIst()) {
      throw new ConvexError("Pick a day from today on.");
    }
    await ctx.db.patch("enquiries", id, {
      visitDate,
      visitTime,
      visitStatus: "pending",
      visitMovedAt: Date.now(),
    });
  },
});

/** Undo for a tick or a cross: the request goes back to waiting. */
export const reopenVisit = mutation({
  args: { id: v.id("enquiries"), visitDate: v.string(), visitTime: v.string() },
  handler: async (ctx, { id, visitDate, visitTime }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get("enquiries", id))) {
      throw new ConvexError("That lead is gone.");
    }
    if (!isIsoDate(visitDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(visitTime)) {
      throw new ConvexError("Bad visit time.");
    }
    await ctx.db.patch("enquiries", id, {
      visitDate,
      visitTime,
      visitStatus: "pending",
    });
  },
});

/** One enquiry, for its side panel. Null once deleted. */
export const get = query({
  args: { id: v.id("enquiries") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    const e = await ctx.db.get("enquiries", id);
    return e ? (await named(ctx, [e]))[0] : null;
  },
});

const fields = {
  name: v.string(),
  phone: v.string(),
  petName: v.optional(v.string()),
  species: v.optional(speciesValidator),
  breed: v.optional(v.string()),
  serviceId: v.optional(v.id("services")),
  from: v.optional(v.string()),
  to: v.optional(v.string()),
  visitDate: v.optional(v.string()),
  visitTime: v.optional(v.string()),
  source: enquirySourceValidator,
  note: v.optional(v.string()),
};

type Fields = {
  name: string;
  phone: string;
  petName?: string;
  species?: Doc<"enquiries">["species"];
  breed?: string;
  serviceId?: Doc<"enquiries">["serviceId"];
  from?: string;
  to?: string;
  visitDate?: string;
  visitTime?: string;
  source: Doc<"enquiries">["source"];
  note?: string;
};

/**
 * Checks and tidies the form. Every key is listed, even empty ones, so saving
 * a cleared field really clears it.
 */
function prepare(args: Fields) {
  const c = tidy(args);
  for (const d of [c.from, c.to, c.visitDate]) {
    if (d && !isIsoDate(d)) throw new ConvexError("Bad dates.");
  }
  if (c.from && c.to && c.from > c.to) {
    throw new ConvexError("The stay can't end before it starts.");
  }
  if (c.visitTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.visitTime)) {
    throw new ConvexError("Bad visit time.");
  }
  // The time is optional; a time with no day isn't.
  if (c.visitTime && !c.visitDate) {
    throw new ConvexError("Pick the day of the visit.");
  }
  if (c.note && c.note.length > 1000) {
    throw new ConvexError("That note is too long.");
  }
  return {
    name: requireName(args.name, "The owner"),
    phone: requirePhone(args.phone),
    petName: c.petName,
    species: c.species,
    breed: c.breed,
    serviceId: c.serviceId,
    from: c.from,
    // A single date is fine: it's a day care or an open-ended ask.
    to: c.to ?? c.from,
    visitDate: c.visitDate,
    visitTime: c.visitTime,
    source: c.source,
    note: c.note,
  };
}

export const create = mutation({
  // visited: they've already been to see the place, so it starts as Visited.
  args: { ...fields, visited: v.optional(v.boolean()) },
  handler: async (ctx, { visited, ...args }) => {
    const me = await requireStaff(ctx);
    const fields = prepare(args);
    return await ctx.db.insert("enquiries", {
      ...fields,
      // The team booked it themselves, so there's nothing to approve.
      visitStatus: fields.visitDate ? "confirmed" : undefined,
      stage: visited ? "visited" : "new",
      stageAt: Date.now(),
      createdBy: me.id,
    });
  },
});

export const update = mutation({
  args: { id: v.id("enquiries"), ...fields },
  handler: async (ctx, { id, ...args }) => {
    await requireStaff(ctx);
    const old = await ctx.db.get("enquiries", id);
    if (!old) throw new ConvexError("That enquiry is gone.");
    const fields = prepare(args);
    const sameVisit =
      fields.visitDate === old.visitDate && fields.visitTime === old.visitTime;
    await ctx.db.patch("enquiries", id, {
      ...fields,
      // An admin setting a new time is the approval. Untouched, it keeps its status.
      visitStatus: !fields.visitDate
        ? undefined
        : sameVisit
          ? old.visitStatus
          : "confirmed",
    });
  },
});

export const setStage = mutation({
  args: {
    id: v.id("enquiries"),
    stage: enquiryStageValidator,
    lostReason: v.optional(v.string()),
  },
  handler: async (ctx, { id, stage, lostReason }) => {
    await requireStaff(ctx);
    if (!(await ctx.db.get("enquiries", id))) {
      throw new ConvexError("That enquiry is gone.");
    }
    await ctx.db.patch("enquiries", id, {
      stage,
      stageAt: Date.now(),
      lostReason:
        stage === "lost" ? lostReason?.trim() || undefined : undefined,
    });
  },
});

export const remove = mutation({
  args: { id: v.id("enquiries") },
  handler: async (ctx, { id }) => {
    await requireStaff(ctx);
    await ctx.db.delete("enquiries", id);
  },
});

/* ------------------------------------------------------------------ */
/* The public enquiry form (no sign-in)                                */
/* ------------------------------------------------------------------ */

/**
 * A pet parent books a free visit from the public form. It lands in Leads
 * as New and on the Visits calendar.
 */
export const submit = mutation({
  args: {
    name: v.string(),
    phone: v.string(),
    petName: v.optional(v.string()),
    species: v.optional(speciesValidator),
    breed: v.optional(v.string()),
    serviceId: v.optional(v.id("services")),
    from: v.optional(v.string()),
    to: v.optional(v.string()),
    visitDate: v.optional(v.string()),
    visitTime: v.optional(v.string()),
    note: v.optional(v.string()),
    // Hidden field people never see. Bots fill it in.
    website: v.optional(v.string()),
  },
  handler: async (ctx, { website, ...args }) => {
    if (website) return null; // quietly ignore bots
    // The form books a free visit, so a day and time are a must.
    if (!args.visitDate || !args.visitTime) {
      throw new ConvexError("Pick a day and time for your visit.");
    }
    if (!args.species) throw new ConvexError("Say if it's a dog or a cat.");
    if (!args.breed?.trim()) throw new ConvexError("Pick your pet's breed.");
    for (const t of [args.petName, args.breed]) {
      if (t && t.length > 80) throw new ConvexError("That's too long.");
    }
    const fields = prepare({ ...args, source: "website" });
    const now = todayIst();
    if (fields.visitDate && fields.visitDate < now) {
      throw new ConvexError("Pick a visit day from today on.");
    }
    if (fields.from && fields.from < now) {
      throw new ConvexError("Pick stay dates from today on.");
    }
    if (fields.serviceId) {
      const service = await ctx.db.get("services", fields.serviceId);
      if (!service?.active) throw new ConvexError("Pick a service.");
    }
    // One enquiry per number every 10 minutes, so double taps don't pile up.
    const last = await ctx.db
      .query("enquiries")
      .withIndex("by_phone", (q) => q.eq("phone", fields.phone))
      .order("desc")
      .first();
    if (last && Date.now() - last._creationTime < 10 * 60_000) {
      throw new ConvexError(
        "We already have your enquiry. We'll call you soon.",
      );
    }
    await ctx.db.insert("enquiries", {
      ...fields,
      visitStatus: "pending", // waits for an admin's tick
      stage: "new",
      stageAt: Date.now(),
      createdBy: "form",
    });
    return { ok: true };
  },
});

/* ------------------------------------------------------------------ */
/* Leads from the website (rishospawlounge's own free-visit form)      */
/* ------------------------------------------------------------------ */

/** Where an ad click came from, in the CRM's own words. */
function sourceOf(utmSource?: string, utmMedium?: string) {
  const s = `${utmSource ?? ""} ${utmMedium ?? ""}`.toLowerCase();
  if (/facebook|\bfb\b|instagram|\big\b|meta/.test(s))
    return "meta_ads" as const;
  if (/google/.test(s))
    return /cpc|ads|paid/.test(s)
      ? ("google_search" as const)
      : ("google_business" as const);
  return "website" as const;
}

/**
 * The website saves a lead when the parent leaves their details, and again
 * when they pick a visit slot. Both land on the same lead in the CRM.
 */
export const fromWebsite = internalMutation({
  args: {
    leadId: v.string(),
    parentName: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    petName: v.optional(v.string()),
    petType: v.optional(v.string()),
    petWeight: v.optional(v.string()),
    page: v.optional(v.string()),
    utmSource: v.optional(v.string()),
    utmMedium: v.optional(v.string()),
    utmCampaign: v.optional(v.string()),
    visitDate: v.optional(v.string()), // YYYY-MM-DD, IST
    visitTime: v.optional(v.string()), // HH:MM, 24-hour
  },
  handler: async (ctx, a) => {
    const found = await ctx.db
      .query("enquiries")
      .withIndex("by_websiteLead", (q) => q.eq("websiteLeadId", a.leadId))
      .first();
    const visit =
      a.visitDate &&
      isIsoDate(a.visitDate) &&
      a.visitTime &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(a.visitTime)
        ? {
            visitDate: a.visitDate,
            visitTime: a.visitTime,
            visitStatus: "pending" as const,
          }
        : {};
    if (found) {
      await ctx.db.patch("enquiries", found._id, visit);
      return found._id;
    }
    if (!a.phone || !a.parentName) return null;
    const species =
      a.petType === "dog" || a.petType === "cat"
        ? a.petType
        : a.petType
          ? "other"
          : undefined;
    const note = [
      a.petWeight ? `Weight: ${a.petWeight}` : "",
      a.utmCampaign ? `Campaign: ${a.utmCampaign}` : "",
      a.page && a.page !== "home" ? `Page: ${a.page}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    return await ctx.db.insert("enquiries", {
      name: a.parentName.trim().slice(0, 80),
      phone: a.phone.replace(/\D/g, "").slice(-10),
      email: a.email?.trim().toLowerCase().slice(0, 120) || undefined,
      petName: a.petName?.trim().slice(0, 60) || undefined,
      species,
      source: sourceOf(a.utmSource, a.utmMedium),
      note: note || undefined,
      stage: "new",
      stageAt: Date.now(),
      askedAt: Date.now(),
      websiteLeadId: a.leadId,
      createdBy: "website",
      ...visit,
    });
  },
});
