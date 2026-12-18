import { ConvexError, v } from "convex/values";
import { mutation, query, env } from "./_generated/server";
import { getCurrentUser, requireRole, requireUser } from "./lib/auth";

function ownerEmails(): string[] {
  return env.OWNER_EMAILS.split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Called by the client right after sign-in. Creates or refreshes the user's row
 * and decides their role:
 *  - email in OWNER_EMAILS (and verified) -> owner
 *  - a pending staff invite for the email (and verified) -> that role
 *  - otherwise -> customer
 * Roles are only ever raised here, never lowered; the owner manages demotions.
 */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("You need to sign in.");

    const email = (identity.email ?? "").toLowerCase();
    const verified = identity.emailVerified === true;
    const name =
      identity.name ??
      [identity.givenName, identity.familyName].filter(Boolean).join(" ") ??
      email;

    let role: "owner" | "staff" | "customer" = "customer";
    let inviteId = null;
    if (email && verified) {
      if (ownerEmails().includes(email)) {
        role = "owner";
      } else {
        const invite = await ctx.db
          .query("staffInvites")
          .withIndex("by_email", (q) => q.eq("email", email))
          .first();
        if (invite && invite.acceptedAt === undefined) {
          role = invite.role;
          inviteId = invite._id;
        }
      }
    }

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
      .unique();

    const rank = { customer: 0, staff: 1, owner: 2 } as const;

    if (existing) {
      const nextRole = rank[role] > rank[existing.role] ? role : existing.role;
      await ctx.db.patch("users", existing._id, {
        name: name || existing.name,
        email: email || existing.email,
        imageUrl: identity.pictureUrl ?? existing.imageUrl,
        role: nextRole,
      });
      if (inviteId && nextRole === role) {
        await ctx.db.patch("staffInvites", inviteId, { acceptedAt: Date.now() });
      }
      return existing._id;
    }

    const id = await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name: name || email || "New user",
      email,
      phone: identity.phoneNumber ?? undefined,
      imageUrl: identity.pictureUrl ?? undefined,
      role,
      active: true,
    });
    if (inviteId) {
      await ctx.db.patch("staffInvites", inviteId, { acceptedAt: Date.now() });
    }
    return id;
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    return await getCurrentUser(ctx);
  },
});

export const updateProfile = mutation({
  args: { name: v.string(), phone: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const name = args.name.trim();
    if (!name) throw new ConvexError("Name can't be empty.");
    await ctx.db.patch("users", user._id, {
      name,
      phone: args.phone?.trim() || undefined,
    });
  },
});

// ---------- Team (owner only) ----------

export const team = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["owner"]);
    const owners = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "owner"))
      .take(50);
    const staff = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "staff"))
      .take(200);
    const invites = (await ctx.db.query("staffInvites").order("desc").take(100)).filter(
      (i) => i.acceptedAt === undefined,
    );
    return { members: [...owners, ...staff], invites };
  },
});

export const invite = mutation({
  args: {
    email: v.string(),
    role: v.union(v.literal("owner"), v.literal("staff")),
  },
  handler: async (ctx, args) => {
    const me = await requireRole(ctx, ["owner"]);
    const email = args.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ConvexError("That doesn't look like an email address.");
    }

    // Already has an account? Promote directly.
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (user) {
      if (user.role === "owner" || user.role === args.role) {
        throw new ConvexError(`${email} is already on the team.`);
      }
      await ctx.db.patch("users", user._id, { role: args.role, active: true });
      return { promoted: true };
    }

    const pending = await ctx.db
      .query("staffInvites")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (pending && pending.acceptedAt === undefined) {
      await ctx.db.patch("staffInvites", pending._id, { role: args.role });
    } else {
      await ctx.db.insert("staffInvites", { email, role: args.role, invitedBy: me._id });
    }
    return { promoted: false };
  },
});

export const revokeInvite = mutation({
  args: { inviteId: v.id("staffInvites") },
  handler: async (ctx, args) => {
    await requireRole(ctx, ["owner"]);
    await ctx.db.delete("staffInvites", args.inviteId);
  },
});

export const setMemberAccess = mutation({
  args: {
    userId: v.id("users"),
    role: v.optional(v.union(v.literal("owner"), v.literal("staff"), v.literal("customer"))),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const me = await requireRole(ctx, ["owner"]);
    if (args.userId === me._id) {
      throw new ConvexError("You can't change your own access.");
    }
    const target = await ctx.db.get("users", args.userId);
    if (!target) throw new ConvexError("User not found.");
    await ctx.db.patch("users", target._id, {
      ...(args.role !== undefined ? { role: args.role } : {}),
      ...(args.active !== undefined ? { active: args.active } : {}),
    });
  },
});

// ---------- Customers (staff + owner) ----------

export const customers = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["owner", "staff"]);
    return await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "customer"))
      .order("desc")
      .take(500);
  },
});
