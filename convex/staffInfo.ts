import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireStaff } from "./lib/auth";
import { employees } from "../src/lib/staff";

/** Everyone's birthday and joining day, by staff id. */
export const all = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const rows = await ctx.db.query("staffInfo").take(100);
    return Object.fromEntries(
      rows.map((r) => [
        r.staffId,
        { birthday: r.birthday ?? null, joined: r.joined ?? null },
      ]),
    );
  },
});

/** An admin sets someone's birthday or joining day. Null clears it. */
export const set = mutation({
  args: {
    staffId: v.string(),
    birthday: v.optional(v.union(v.string(), v.null())),
    joined: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, { staffId, birthday, joined }) => {
    await requireAdmin(ctx);
    const added = ctx.db.normalizeId("teamMembers", staffId);
    if (
      !employees.some((e) => e.id === staffId) &&
      !(added && (await ctx.db.get("teamMembers", added))?.active)
    )
      throw new ConvexError("Not on the team.");
    if (birthday && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(birthday))
      throw new ConvexError("Pick a day and month.");
    if (joined && !/^\d{4}-\d{2}-\d{2}$/.test(joined))
      throw new ConvexError("Pick the day they joined.");
    const row = await ctx.db
      .query("staffInfo")
      .withIndex("by_staff", (q) => q.eq("staffId", staffId))
      .unique();
    const patch = {
      ...(birthday !== undefined && { birthday: birthday ?? undefined }),
      ...(joined !== undefined && { joined: joined ?? undefined }),
    };
    if (row) await ctx.db.patch("staffInfo", row._id, patch);
    else await ctx.db.insert("staffInfo", { staffId, ...patch });
  },
});
