import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { normalizePhone } from "./lib/clean";
import { hashToken, newToken } from "./lib/parentAuth";

// Everyone's first passcode used to be this, so it's too easy to guess now.
const OLD_FIRST_PASSCODE = "8888";
const TRIES = 5; // wrong passcodes or phone numbers in a row before a pause
const PAUSE_MS = 10 * 60 * 1000;

export const hex = (b: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join(
    "",
  );
export const unhex = (h: string) =>
  new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));

/** PBKDF2-SHA256 of a passcode with its own salt, so a copy of the data can't be read back. */
export async function hashPasscode(
  passcode: string,
  salt: Uint8Array,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passcode),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt as BufferSource,
      iterations: 60_000,
    },
    key,
    256,
  );
  return hex(bits);
}

/** Whether it's one of the full phone numbers we have for this family. */
function isTheirs(
  typed: string,
  customer: { phone: string; altPhone?: string },
) {
  const n = normalizePhone(typed);
  return (
    n.length >= 10 &&
    [customer.phone, customer.altPhone ?? ""].some(
      (p) => normalizePhone(p) === n,
    )
  );
}

type Result =
  | { ok: true; token: string }
  | {
      ok: false;
      reason: "wrong" | "locked" | "off" | "first" | "change" | "bad-new";
      message: string;
    };

const WRONG = "That Pet ID and passcode don't match.";
const WRONG_PHONE = "That's not the number we have for this pet.";

/**
 * Parent sign-in: a pet's ID (RPL001) and the family's 4-digit passcode.
 * Any of the family's pets' IDs works. Pet IDs run in order and are easy to
 * guess, so the first time they also give the phone number we have on file,
 * then pick a passcode. On success it makes a fresh private link, which the
 * app keeps in a cookie like a WhatsApp link.
 */
export const signIn = mutation({
  args: {
    petId: v.string(),
    passcode: v.optional(v.string()),
    // First time only, instead of a passcode.
    phone: v.optional(v.string()),
    newPasscode: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { petId, passcode = "", phone, newPasscode },
  ): Promise<Result> => {
    const wrong = phone === undefined ? WRONG : WRONG_PHONE;
    const m = /^\s*(?:RPL)?\s*0*(\d{1,6})\s*$/i.exec(petId);
    if (!m || (phone === undefined && !/^\d{4}$/.test(passcode)))
      return { ok: false, reason: "wrong", message: wrong };
    const pet = await ctx.db
      .query("pets")
      .withIndex("by_num", (q) => q.eq("num", Number(m[1])))
      .first();
    const customer = pet ? await ctx.db.get("customers", pet.customerId) : null;
    if (!pet || !customer)
      return { ok: false, reason: "wrong", message: wrong };

    const now = Date.now();
    if ((customer.passLockedUntil ?? 0) > now) {
      const mins = Math.ceil((customer.passLockedUntil! - now) / 60_000);
      return {
        ok: false,
        reason: "locked",
        message: `Too many tries. Wait ${mins} ${mins === 1 ? "minute" : "minutes"}.`,
      };
    }
    if (customer.appOff)
      return {
        ok: false,
        reason: "off",
        message: "Your app access is off. Message us to turn it back on.",
      };

    const first = !customer.passHash || !customer.passSalt;
    if (first && phone === undefined)
      return {
        ok: false,
        reason: "first",
        message: "First time here? Enter your phone number.",
      };
    const right =
      phone !== undefined
        ? isTheirs(phone, customer)
        : (await hashPasscode(passcode, unhex(customer.passSalt!))) ===
          customer.passHash;

    if (!right) {
      const fails = (customer.passFails ?? 0) + 1;
      const locked = fails >= TRIES;
      await ctx.db.patch("customers", customer._id, {
        passFails: locked ? 0 : fails,
        passLockedUntil: locked ? now + PAUSE_MS : undefined,
      });
      return locked
        ? {
            ok: false,
            reason: "locked",
            message: "Too many tries. Wait 10 minutes.",
          }
        : { ok: false, reason: "wrong", message: wrong };
    }
    if (!first && phone !== undefined)
      return {
        ok: false,
        reason: "wrong",
        message: "You already have a passcode. Go back and enter it.",
      };

    if (first) {
      if (newPasscode === undefined)
        return {
          ok: false,
          reason: "change",
          message: "Pick your own passcode.",
        };
      if (!/^\d{4}$/.test(newPasscode) || newPasscode === OLD_FIRST_PASSCODE)
        return {
          ok: false,
          reason: "bad-new",
          message: "Pick 4 digits that aren't 8888.",
        };
      const salt = crypto.getRandomValues(new Uint8Array(16));
      await ctx.db.patch("customers", customer._id, {
        passSalt: hex(salt),
        passHash: await hashPasscode(newPasscode, salt),
      });
    }

    await ctx.db.patch("customers", customer._id, {
      passFails: undefined,
      passLockedUntil: undefined,
    });
    const token = newToken();
    await ctx.db.insert("parentLinks", {
      customerId: customer._id,
      tokenHash: await hashToken(token),
      createdBy: "parent",
      revoked: false,
    });
    return { ok: true, token };
  },
});
