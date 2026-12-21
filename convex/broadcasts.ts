import { ConvexError, v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./lib/auth";

const audienceValidator = v.union(
  v.literal("all"),
  v.literal("staying"),
  v.literal("one"),
);
type Audience = "all" | "staying" | "one";

/** "Asha, Ravi and 3 more", for parents picked by hand. */
async function pickedNames(ctx: QueryCtx, ids: Id<"customers">[]) {
  const names = (
    await Promise.all(ids.slice(0, 2).map((id) => ctx.db.get("customers", id)))
  ).flatMap((c) => (c ? [c.name] : []));
  if (names.length === 0) return "Picked parents";
  const more = ids.length - names.length;
  if (more > 0) return `${names.join(", ")} and ${more} more`;
  return names.join(" and ");
}

/** Parents with a phone number WhatsApp can reach, for each audience. */
async function whatsappCounts(ctx: QueryCtx, picked: Id<"customers">[]) {
  const everyone = await ctx.db.query("customers").take(5000);
  const reachable = everyone.filter((c) => c.phone.length >= 10);
  const here = await ctx.db
    .query("bookings")
    .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
    .take(300);
  const staying = new Set(here.map((b) => b.customerId));
  const chosen = new Set(picked);
  return {
    all: reachable.length,
    staying: reachable.filter((c) => staying.has(c._id)).length,
    one: reachable.filter((c) => chosen.has(c._id)).length,
  };
}

/** Parents with the app on at least one phone, for an audience. */
async function parentsFor(
  ctx: QueryCtx,
  audience: Audience,
  picked: Id<"customers">[] = [],
) {
  const subs = await ctx.db.query("pushSubs").take(5000);
  let ids = new Set(subs.flatMap((s) => (s.customerId ? [s.customerId] : [])));
  if (audience === "one") ids = new Set(picked.filter((id) => ids.has(id)));
  if (audience === "staying") {
    const here = await ctx.db
      .query("bookings")
      .withIndex("by_status_checkIn", (q) => q.eq("status", "checked_in"))
      .take(300);
    const staying = new Set(here.map((b) => b.customerId));
    ids = new Set([...ids].filter((id) => staying.has(id)));
  }
  return {
    ids: [...ids],
    subs: subs.filter((s) => s.customerId && ids.has(s.customerId)),
  };
}

/** How many parents each audience reaches, and the messages sent so far. */
export const page = query({
  args: { customerIds: v.optional(v.array(v.id("customers"))) },
  handler: async (ctx, { customerIds }) => {
    await requireAdmin(ctx);
    const picked = (customerIds ?? []).slice(0, 200);
    const [all, staying, one, sent, whatsapp] = await Promise.all([
      parentsFor(ctx, "all"),
      parentsFor(ctx, "staying"),
      parentsFor(ctx, "one", picked),
      ctx.db.query("broadcasts").order("desc").take(50),
      whatsappCounts(ctx, picked),
    ]);
    const history = await Promise.all(
      sent.map(async (b) => ({
        ...b,
        to:
          b.audience === "all"
            ? "Every parent"
            : b.audience === "staying"
              ? "Parents of pets staying"
              : await pickedNames(
                  ctx,
                  b.customerIds ?? (b.customerId ? [b.customerId] : []),
                ),
      })),
    );
    return {
      counts: {
        all: all.ids.length,
        staying: staying.ids.length,
        one: one.ids.length,
      },
      whatsapp,
      history,
    };
  },
});

export const send = mutation({
  args: {
    title: v.string(),
    body: v.string(),
    audience: audienceValidator,
    customerIds: v.optional(v.array(v.id("customers"))),
  },
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    const title = args.title.trim();
    const body = args.body.trim();
    if (!title) throw new ConvexError("Add a heading.");
    if (title.length > 60)
      throw new ConvexError("Keep the heading under 60 letters.");
    if (!body) throw new ConvexError("Write the message.");
    if (body.length > 240)
      throw new ConvexError("Keep the message under 240 letters.");
    const picked = [...new Set(args.customerIds ?? [])].slice(0, 200);
    if (args.audience === "one" && picked.length === 0)
      throw new ConvexError("Pick at least one parent.");
    const { ids } = await parentsFor(ctx, args.audience, picked);
    if (ids.length === 0)
      throw new ConvexError("Nobody in that group has the app yet.");
    const id = await ctx.db.insert("broadcasts", {
      title,
      body,
      audience: args.audience,
      customerIds: args.audience === "one" ? ids : undefined,
      parents: ids.length,
      sentBy: me.id,
      sentByName: me.name,
    });
    await ctx.scheduler.runAfter(0, internal.push.broadcast, {
      broadcastId: id,
    });
    return id;
  },
});

export const forPush = internalQuery({
  args: { broadcastId: v.id("broadcasts") },
  handler: async (ctx, { broadcastId }) => {
    const b = await ctx.db.get("broadcasts", broadcastId);
    if (!b) return null;
    const { subs } = await parentsFor(
      ctx,
      b.audience,
      b.customerIds ?? (b.customerId ? [b.customerId] : []),
    );
    return {
      title: b.title,
      body: b.body,
      subs: subs.map((s) => ({
        _id: s._id,
        endpoint: s.endpoint,
        p256dh: s.p256dh,
        auth: s.auth,
      })),
    };
  },
});

export const reached = internalMutation({
  args: { broadcastId: v.id("broadcasts"), phones: v.number() },
  handler: async (ctx, { broadcastId, phones }) => {
    await ctx.db.patch("broadcasts", broadcastId, { phones });
  },
});
