"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  clearWrongPins,
  endSession,
  lockedFor,
  noteWrongPin,
  pinMatches,
  startSession,
} from "@/lib/session";
import { findStaff } from "@/lib/staff";
import { addedMember } from "@/lib/members";
import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { convexTokenFor } from "@/lib/convex-token";

export type SignInResult =
  | { ok: true; name: string }
  | {
      ok: false;
      reason: "no-staff" | "empty" | "wrong" | "locked" | "change" | "bad-new";
      message: string;
    };

/**
 * Checks the person's PIN and starts the session. The PIN in STAFF_PINS is
 * only a temporary one: the first time it's used, the person must pick
 * their own (sent as newPin), and from then on only their own works. It returns instead of
 * redirecting so the login screen can play its animation first.
 */
export async function signIn(
  staffId: string,
  pin: string,
  newPin?: string,
): Promise<SignInResult> {
  // The fixed team first, then anyone added from the People page.
  const member = findStaff(staffId) ?? (await addedMember(staffId));
  if (!member)
    return { ok: false, reason: "no-staff", message: "Pick who's signing in." };
  if (!/^\d{4}$/.test(pin))
    return { ok: false, reason: "empty", message: "Enter your 4-digit PIN." };

  const now = Date.now();
  const wait = lockedFor(member.id, now);
  if (wait > 0)
    return {
      ok: false,
      reason: "locked",
      message: `Too many tries. Wait ${wait}s.`,
    };

  const token = convexTokenFor(member, Math.floor(now / 1000));
  const own = await fetchMutation(api.staffPins.verify, { pin }, { token });
  const right = own === "none" ? pinMatches(member.id, pin) : own === "ok";
  if (!right) {
    const left = noteWrongPin(member.id, now);
    return left === 0
      ? {
          ok: false,
          reason: "locked",
          message: "Too many tries. Wait a minute.",
        }
      : {
          ok: false,
          reason: "wrong",
          message: "Thrown out. That's not your PIN.",
        };
  }
  clearWrongPins(member.id);

  if (own === "none") {
    if (newPin === undefined)
      return {
        ok: false,
        reason: "change",
        message: "That was your temporary PIN. Pick your own.",
      };
    if (!/^\d{4}$/.test(newPin) || newPin === pin)
      return {
        ok: false,
        reason: "bad-new",
        message: "Pick 4 digits that aren't your temporary PIN.",
      };
    await fetchMutation(api.staffPins.set, { pin: newPin }, { token });
  }

  await startSession(member.id);
  // Drop every page the browser kept from whoever was signed in before.
  revalidatePath("/", "layout");
  return { ok: true, name: member.name };
}

export async function signOut() {
  await endSession();
  revalidatePath("/", "layout");
  redirect("/");
}
