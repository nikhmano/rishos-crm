import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { hashToken, newToken } from "./lib/parentAuth";

/** Whether a pet parent has app access, and when they last opened it. */
export const status = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    await requireAdmin(ctx);
    const links = await ctx.db
      .query("parentLinks")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .take(50);
    const live = links.filter((l) => !l.revoked);
    const seen = live
      .map((l) => l.lastSeenAt ?? 0)
      .reduce((a, b) => Math.max(a, b), 0);
    return {
      active: live.length > 0,
      sentAt:
        live.length > 0
          ? Math.max(...live.map((l) => l._creationTime))
          : undefined,
      lastSeenAt: seen || undefined,
    };
  },
});

/**
 * A new private link for a pet parent. Returns the secret once; only its
 * hash is kept, so it can't be read back later. Older links keep working
 * (the parent may have it on two phones) until access is turned off.
 */
export const create = mutation({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const me = await requireAdmin(ctx);
    const customer = await ctx.db.get("customers", customerId);
    if (!customer) throw new ConvexError("That customer is gone.");
    const token = newToken();
    await ctx.db.insert("parentLinks", {
      customerId,
      tokenHash: await hashToken(token),
      createdBy: me.id,
      revoked: false,
    });
    // Sending a link turns their access back on.
    if (customer.appOff)
      await ctx.db.patch("customers", customerId, { appOff: undefined });
    return token;
  },
});

/** Turns off every link for this parent and forgets their phones for push. */
export const revoke = mutation({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    await requireAdmin(ctx);
    const links = await ctx.db
      .query("parentLinks")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .take(50);
    for (const l of links)
      if (!l.revoked)
        await ctx.db.patch("parentLinks", l._id, { revoked: true });
    const subs = await ctx.db
      .query("pushSubs")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .take(50);
    for (const s of subs) await ctx.db.delete("pushSubs", s._id);
    await ctx.db.patch("customers", customerId, { appOff: true });
  },
});

/** Forgot their passcode: back to the first-time one, to change on sign-in. */
export const resetPasscode = mutation({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    await requireAdmin(ctx);
    await ctx.db.patch("customers", customerId, {
      passHash: undefined,
      passSalt: undefined,
      passFails: undefined,
      passLockedUntil: undefined,
    });
  },
});
