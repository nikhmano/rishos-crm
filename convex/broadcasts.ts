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

/** Parents with the app on at least one phone, for an audience. */
async function parentsFor(
  ctx: QueryCtx,
  audience: Audience,
  customerId?: Id<"customers">,
) {
  const subs = await ctx.db.query("pushSubs").take(5000);
  let ids = new Set(subs.flatMap((s) => (s.customerId ? [s.customerId] : [])));
  if (audience === "one")
    ids = new Set(customerId && ids.has(customerId) ? [customerId] : []);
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
  args: { customerId: v.optional(v.id("customers")) },
  handler: async (ctx, { customerId }) => {
    await requireAdmin(ctx);
    const [all, staying, one, sent] = await Promise.all([
      parentsFor(ctx, "all"),
      parentsFor(ctx, "staying"),
      parentsFor(ctx, "one", customerId),
      ctx.db.query("broadcasts").order("desc").take(50),
    ]);
    const history = await Promise.all(
      sent.map(async (b) => ({
        ...b,
        to:
          b.audience === "all"
            ? "Every parent"
            : b.audience === "staying"
              ? "Parents of pets staying"
              : ((b.customerId &&
                  (await ctx.db.get("customers", b.customerId))?.name) ??
                "One parent"),
      })),
    );
    return {
      counts: {
        all: all.ids.length,
        staying: staying.ids.length,
        one: one.ids.length,
      },
      history,
    };
  },
});

export const send = mutation({
  args: {
    title: v.string(),
    body: v.string(),
    audience: audienceValidator,
    customerId: v.optional(v.id("customers")),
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
    if (args.audience === "one" && !args.customerId)
      throw new ConvexError("Pick the parent.");
    const { ids } = await parentsFor(ctx, args.audience, args.customerId);
    if (ids.length === 0)
      throw new ConvexError("Nobody in that group has the app yet.");
    const id = await ctx.db.insert("broadcasts", {
      title,
      body,
      audience: args.audience,
      customerId: args.audience === "one" ? args.customerId : undefined,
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
    const { subs } = await parentsFor(ctx, b.audience, b.customerId);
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
