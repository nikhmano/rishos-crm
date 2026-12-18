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

export type SignInResult =
  | { ok: true; name: string }
  | {
      ok: false;
      reason: "no-staff" | "empty" | "wrong" | "locked";
      message: string;
    };

/**
 * Checks the person's PIN and starts the session. It returns instead of
 * redirecting so the login screen can play its animation first.
 */
export async function signIn(
  staffId: string,
  pin: string,
): Promise<SignInResult> {
  const member = findStaff(staffId);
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

  if (!pinMatches(member.id, pin)) {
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
