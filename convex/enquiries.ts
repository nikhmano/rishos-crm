import { ConvexError, v } from "convex/values";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  enquirySourceValidator,
  enquiryStageValidator,
  speciesValidator,
} from "./schema";
import { requireAdmin, requireStaff } from "./lib/auth";
import { requireName, requirePhone, tidy } from "./lib/clean";
import { isIsoDate, todayIst } from "./lib/dates";

/** Tells every team phone about a lead the moment it's saved. */
async function tellTeam(
  ctx: MutationCtx,
  id: Id<"enquiries">,
  kind: "lead" | "visit",
  by?: string,
) {
  await ctx.scheduler.runAfter(0, internal.push.newLead, { id, kind, by });
}

const STAGES = ["new", "visited", "follow_up", "lost"] as const;

type Shown = Exclude<Doc<"enquiries">["stage"], "booked">;

/**
 * Adds the service's name, so screens don't need a second lookup. Booked is
 * no longer a stage: old leads saved as booked read as New. The saved stage
 * is left alone.
 */
async function named(ctx: QueryCtx, rows: Doc<"enquiries">[]) {
  const services = await ctx.db.query("services").take(20);
  const name = new Map(services.map((s) => [s._id, s.name]));
  return rows.map((e) => ({
    ...e,
    stage: (e.stage === "booked" ? "new" : e.stage) as Shown,
    serviceName: e.serviceId ? name.get(e.serviceId) : undefined,
  }));
}

/**
 * Whether this lead has paid: money taken against the enquiry, or the parent
 * (same phone) has a paid stay or any payment. Paid leads are customers and
 * leave the Leads list. When a past customer asks again on the website, only
 * what they paid after asking counts, or the team would never see it.
 */
async function hasPaid(ctx: QueryCtx, e: Doc<"enquiries">) {
  const advance = await ctx.db
    .query("payments")
    .withIndex("by_enquiry", (q) => q.eq("enquiryId", e._id))
    .first();
  if (advance) return true;
  const since = e.websiteLeadId ? e._creationTime : 0;
  const customer = await ctx.db
    .query("customers")
    .withIndex("by_phone", (q) => q.eq("phone", e.phone))
    .first();
  if (!customer) return false;
  const paid = await ctx.db
    .query("payments")
    .withIndex("by_customer", (q) =>
      q.eq("customerId", customer._id).gt("_creationTime", since),
    )
    .first();
  if (paid) return true;
  const stays = await ctx.db
    .query("bookings")
    .withIndex("by_customer", (q) =>
      q.eq("customerId", customer._id).gt("_creationTime", since),
    )
    .take(50);
  return stays.some((b) => b.status !== "cancelled" && !b.unpaid);
}

/** Every enquiry, newest first, grouped by stage. */
export const board = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const groups = await Promise.all(
      [...STAGES, "booked" as const].map((stage) =>
        ctx.db
          .query("enquiries")
          .withIndex("by_stage", (q) => q.eq("stage", stage))
          .order("desc")
          .take(300),
      ),
    );
    // Leads who have paid are customers now, so they leave this list.
    const unpaid = await Promise.all(
      groups.map(async (g) => {
        const paid = await Promise.all(g.map((e) => hasPaid(ctx, e)));
        return g.filter((_, i) => !paid[i]);
      }),
    );
    const [n, vis, f, l, b] = await Promise.all(
      unpaid.map((g) => named(ctx, g)),
    );
    const fresh = [...n, ...b].sort(
      (x, y) => y._creationTime - x._creationTime,
    );
    return { new: fresh, visited: vis, follow_up: f, lost: l };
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
    const id = await ctx.db.insert("enquiries", {
      ...fields,
      // The team booked it themselves, so there's nothing to approve.
      visitStatus: fields.visitDate ? "confirmed" : undefined,
      stage: visited ? "visited" : "new",
      stageAt: Date.now(),
      createdBy: me.id,
    });
    await tellTeam(ctx, id, "lead", me.id);
    return id;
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

/**
 * One cell edited straight in the Leads sheet. The rest of the lead is kept
 * as it is and checked the same way as the full form.
 */
export const editCell = mutation({
  args: {
    id: v.id("enquiries"),
    field: v.union(
      v.literal("name"),
      v.literal("phone"),
      v.literal("email"),
      v.literal("petName"),
      v.literal("species"),
      v.literal("breed"),
      v.literal("serviceId"),
      v.literal("from"),
      v.literal("to"),
      v.literal("visitDate"),
      v.literal("visitTime"),
      v.literal("source"),
      v.literal("note"),
      v.literal("lostReason"),
    ),
    value: v.string(),
  },
  handler: async (ctx, { id, field, value }) => {
    await requireStaff(ctx);
    const old = await ctx.db.get("enquiries", id);
    if (!old) throw new ConvexError("That lead is gone.");
    const text = value.trim();

    if (field === "email") {
      if (text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
        throw new ConvexError("That email doesn't look right.");
      }
      if (text.length > 200) throw new ConvexError("That email is too long.");
      await ctx.db.patch("enquiries", id, { email: text || undefined });
      return;
    }
    if (field === "lostReason") {
      if (text.length > 300) throw new ConvexError("That's too long.");
      await ctx.db.patch("enquiries", id, { lostReason: text || undefined });
      return;
    }

    const next: Fields = {
      name: old.name,
      phone: old.phone,
      petName: old.petName,
      species: old.species,
      breed: old.breed,
      serviceId: old.serviceId,
      from: old.from,
      to: old.to,
      visitDate: old.visitDate,
      visitTime: old.visitTime,
      source: old.source,
      note: old.note,
    };
    switch (field) {
      case "species":
        if (text && text !== "dog" && text !== "cat" && text !== "other") {
          throw new ConvexError("Pick dog, cat or other.");
        }
        next.species = (text || undefined) as Fields["species"];
        break;
      case "serviceId": {
        const sid = text ? ctx.db.normalizeId("services", text) : null;
        if (text && !sid) throw new ConvexError("Pick a service.");
        next.serviceId = sid ?? undefined;
        break;
      }
      case "source": {
        const ok = [
          "google_search",
          "meta_ads",
          "instagram_bio",
          "google_business",
          "call",
          "walk_in",
          "whatsapp",
          "instagram",
          "google",
          "referral",
          "website",
          "other",
        ];
        if (!ok.includes(text))
          throw new ConvexError("Pick where they came from.");
        next.source = text as Fields["source"];
        break;
      }
      case "visitDate":
        next.visitDate = text || undefined;
        // No day means no time either.
        if (!text) next.visitTime = undefined;
        break;
      case "to":
        next.to = text || undefined;
        break;
      case "name":
      case "phone":
        next[field] = text;
        break;
      default:
        next[field] = text || undefined;
    }
    if (field === "name" && !text) throw new ConvexError("Give a name.");
    if (field === "phone" && !text)
      throw new ConvexError("Give a phone number.");

    const fields = prepare(next);
    const sameVisit =
      fields.visitDate === old.visitDate && fields.visitTime === old.visitTime;
    await ctx.db.patch("enquiries", id, {
      ...fields,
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
    const id = await ctx.db.insert("enquiries", {
      ...fields,
      visitStatus: "pending", // waits for an admin's tick
      stage: "new",
      stageAt: Date.now(),
      createdBy: "form",
    });
    await tellTeam(ctx, id, "lead");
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

/** Kuldeep's short breed names, as the breed list here spells them. */
const BREED_NAMES: Record<string, string> = {
  indie: "Indie (Indian Pariah)",
  labrador: "Labrador Retriever",
  golden: "Golden Retriever",
  husky: "Siberian Husky",
};

const CHAT_LINE = "Kuldeep: ";

/**
 * Keeps what Kuldeep heard on one line of the note. New things are added to
 * it, and whatever the team wrote stays as it is.
 */
function withChatLine(note: string | undefined, about: string[]) {
  const lines = (note ?? "").split("\n").filter(Boolean);
  const at = lines.findIndex((l) => l.startsWith(CHAT_LINE));
  const known = at < 0 ? [] : lines[at].slice(CHAT_LINE.length).split(" · ");
  const parts = [...new Set([...known, ...about])];
  if (!parts.length) return note;
  const others = lines.filter((_, i) => i !== at);
  // A note can be 1000 characters at most. The team's own words come first.
  const room = 1000 - others.join("\n").length - 1;
  while (parts.length && (CHAT_LINE + parts.join(" · ")).length > room)
    parts.shift();
  if (!parts.length) return note;
  return [CHAT_LINE + parts.join(" · "), ...others].join("\n");
}

/**
 * The website saves a lead when the parent leaves their details, and again
 * when they pick a visit slot or tell Kuldeep more. It all lands on the same
 * lead, one per pet.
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
    breed: v.optional(v.string()),
    service: v.optional(v.string()), // "boarding" or "daycare"
    stayFrom: v.optional(v.string()), // YYYY-MM-DD
    stayTo: v.optional(v.string()), // YYYY-MM-DD
    about: v.optional(v.string()), // what Kuldeep heard, one thing a line
    page: v.optional(v.string()),
    utmSource: v.optional(v.string()),
    utmMedium: v.optional(v.string()),
    utmCampaign: v.optional(v.string()),
    visitDate: v.optional(v.string()), // YYYY-MM-DD, IST
    visitTime: v.optional(v.string()), // HH:MM, 24-hour
  },
  handler: async (ctx, a) => {
    const petName = a.petName?.trim().slice(0, 60) || undefined;
    const typedBreed = a.breed?.trim().slice(0, 80) || undefined;
    const breed =
      typedBreed && (BREED_NAMES[typedBreed.toLowerCase()] ?? typedBreed);
    const species =
      a.petType === "dog" || a.petType === "cat"
        ? a.petType
        : a.petType
          ? ("other" as const)
          : undefined;

    const from = a.stayFrom && isIsoDate(a.stayFrom) ? a.stayFrom : undefined;
    const to =
      from && a.stayTo && isIsoDate(a.stayTo) && a.stayTo >= from
        ? a.stayTo
        : undefined;
    const serviceName =
      a.service === "boarding"
        ? "Boarding"
        : a.service === "daycare"
          ? "Day care"
          : undefined;
    const service = serviceName
      ? (await ctx.db.query("services").take(20)).find(
          (s) => s.name === serviceName,
        )
      : undefined;
    // Dates and service go together: new dates replace the old ones whole.
    const stay = from ? { from, to, serviceId: service?._id } : {};

    const about = (a.about ?? "")
      .split("\n")
      .map((l) => l.replace(/ · /g, ", ").trim())
      .filter(Boolean);

    const visit =
      a.visitDate &&
      isIsoDate(a.visitDate) &&
      a.visitTime &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(a.visitTime)
        ? {
            visitDate: a.visitDate,
            visitTime: a.visitTime,
            visitStatus: "pending" as const,
            visitMovedAt: undefined,
          }
        : {};

    const rows = await ctx.db
      .query("enquiries")
      .withIndex("by_websiteLead", (q) => q.eq("websiteLeadId", a.leadId))
      .order("desc")
      .take(20);
    const samePet = (e: Doc<"enquiries">) =>
      !petName ||
      !e.petName ||
      e.petName.trim().toLowerCase() === petName.toLowerCase();
    let found = rows.find(samePet);
    // Paid for the last stay and now asking for other dates: a new lead.
    if (found && from && from !== found.from && (await hasPaid(ctx, found)))
      found = undefined;

    if (found) {
      const sameVisit =
        found.visitDate === a.visitDate && found.visitTime === a.visitTime;
      const news = !!from || !!about.length || !!a.visitDate;
      await ctx.db.patch("enquiries", found._id, {
        // Names and breed only fill gaps, so the team's corrections stay.
        petName: found.petName ?? petName,
        species: found.species ?? species,
        breed: found.breed ?? breed,
        note: withChatLine(found.note, about),
        ...stay,
        ...(sameVisit ? {} : visit),
        // They came back, so a lost lead is worth another call.
        ...(found.stage === "lost" && news
          ? { stage: "new" as const, stageAt: Date.now() }
          : {}),
      });
      // A new slot, or a lost lead asking again. Small additions stay quiet.
      if (visit.visitDate && !sameVisit)
        await tellTeam(ctx, found._id, "visit");
      else if (found.stage === "lost" && news)
        await tellTeam(ctx, found._id, "lead");
      return found._id;
    }
    if (!a.phone || !a.parentName) return null;
    const note = [
      // Kuldeep puts the weight in with everything else he heard.
      a.petWeight && !about.length ? `Weight: ${a.petWeight}` : "",
      a.utmCampaign ? `Campaign: ${a.utmCampaign}` : "",
      a.page && a.page !== "home" && !about.length ? `Page: ${a.page}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const id = await ctx.db.insert("enquiries", {
      name: a.parentName.trim().slice(0, 80),
      phone: a.phone.replace(/\D/g, "").slice(-10),
      email: a.email?.trim().toLowerCase().slice(0, 120) || undefined,
      petName,
      species,
      breed,
      source: sourceOf(a.utmSource, a.utmMedium),
      note: withChatLine(note || undefined, about),
      stage: "new",
      stageAt: Date.now(),
      askedAt: Date.now(),
      websiteLeadId: a.leadId,
      createdBy: "website",
      ...stay,
      ...visit,
    });
    await tellTeam(ctx, id, "lead");
    return id;
  },
});
