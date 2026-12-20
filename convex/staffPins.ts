import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireStaff } from "./lib/auth";
import { hashPasscode, hex, unhex } from "./parentLogin";

/**
 * Checks a team member's own PIN. "none" means they haven't picked one yet,
 * so the app checks their temporary PIN instead. Called only by the app's
 * server, with a token for the person signing in.
 */
export const verify = mutation({
  args: { pin: v.string() },
  handler: async (ctx, { pin }): Promise<"ok" | "wrong" | "none"> => {
    const me = await requireStaff(ctx);
    const row = await ctx.db
      .query("staffPins")
      .withIndex("by_staff", (q) => q.eq("staffId", me.id))
      .unique();
    if (!row) return "none";
    return (await hashPasscode(pin, unhex(row.salt))) === row.hash
      ? "ok"
      : "wrong";
  },
});

/** Saves a team member's own PIN in place of the temporary one. */
export const set = mutation({
  args: { pin: v.string() },
  handler: async (ctx, { pin }) => {
    const me = await requireStaff(ctx);
    if (!/^\d{4}$/.test(pin)) throw new Error("A PIN is 4 digits.");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const fields = { hash: await hashPasscode(pin, salt), salt: hex(salt) };
    const row = await ctx.db
      .query("staffPins")
      .withIndex("by_staff", (q) => q.eq("staffId", me.id))
      .unique();
    if (row) await ctx.db.patch("staffPins", row._id, fields);
    else await ctx.db.insert("staffPins", { staffId: me.id, ...fields });
  },
});
