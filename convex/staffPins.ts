import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireStaff } from "./lib/auth";
import { hashPasscode, hex, unhex } from "./parentLogin";

const TRIES = 5;
// A 4-digit PIN has 10,000 options. Each lock in a row lasts longer, so
// guessing through them takes weeks, while a slip of the finger costs a minute.
const LOCK_MINUTES = [1, 5, 15, 30];

/**
 * Checks a team member's PIN and counts the wrong ones. `temporary` is
 * whether it matches the temporary PIN, which only the app's server knows; it
 * counts only until they pick their own. Called only by the app's server,
 * with a token for the person signing in.
 */
export const check = mutation({
  args: { pin: v.string(), temporary: v.boolean() },
  handler: async (
    ctx,
    { pin, temporary },
  ): Promise<
    | { result: "ok"; own: boolean }
    | { result: "wrong" }
    | { result: "locked"; seconds: number }
  > => {
    const me = await requireStaff(ctx);
    const now = Date.now();
    const tries = await ctx.db
      .query("staffPinTries")
      .withIndex("by_staff", (q) => q.eq("staffId", me.id))
      .unique();
    if (tries?.lockedUntil && tries.lockedUntil > now)
      return {
        result: "locked",
        seconds: Math.ceil((tries.lockedUntil - now) / 1000),
      };

    const row = await ctx.db
      .query("staffPins")
      .withIndex("by_staff", (q) => q.eq("staffId", me.id))
      .unique();
    const right = row
      ? (await hashPasscode(pin, unhex(row.salt))) === row.hash
      : temporary;
    if (right) {
      if (tries) await ctx.db.delete("staffPinTries", tries._id);
      return { result: "ok", own: row !== null };
    }

    const fails = (tries?.fails ?? 0) + 1;
    const locks = tries?.locks ?? 0;
    const lock = fails >= TRIES;
    const ms = LOCK_MINUTES[Math.min(locks, LOCK_MINUTES.length - 1)] * 60_000;
    const next = {
      fails: lock ? 0 : fails,
      locks: lock ? locks + 1 : locks,
      lockedUntil: lock ? now + ms : undefined,
    };
    if (tries) await ctx.db.patch("staffPinTries", tries._id, next);
    else await ctx.db.insert("staffPinTries", { staffId: me.id, ...next });
    return lock
      ? { result: "locked", seconds: ms / 1000 }
      : { result: "wrong" };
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
