import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { findStaff, type StaffMember } from "@/lib/staff";
import { addedMember } from "@/lib/members";

const COOKIE = "rpb_session";
const MAX_AGE_S = 60 * 60 * 12; // one shift

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32)
    throw new Error("SESSION_SECRET must be set (32+ chars) in .env.local");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function same(a: string, b: string): boolean {
  // Hash first so lengths always match and timing doesn't leak length.
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Reads STAFF_PINS ("id:1234,id:5678") from the environment. */
function pinFor(staffId: string): string | undefined {
  const raw = process.env.STAFF_PINS;
  if (!raw)
    throw new Error("STAFF_PINS must be set in .env.local (id:pin,id:pin)");
  for (const pair of raw.split(",")) {
    const [id, pin] = pair.trim().split(":");
    if (id === staffId && /^\d{4}$/.test(pin ?? "")) return pin;
  }
  return undefined;
}

export function pinMatches(staffId: string, input: string): boolean {
  const expected = pinFor(staffId);
  // Still run the comparison when someone has no PIN, so timing looks the same.
  return same(input, expected ?? "no-pin-set") && expected !== undefined;
}

export async function startSession(staffId: string) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_S;
  const payload = Buffer.from(JSON.stringify({ id: staffId, exp })).toString(
    "base64url",
  );
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_S,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentStaff(): Promise<StaffMember | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig || !same(sig, sign(payload))) return null;
  try {
    const { id, exp } = JSON.parse(
      Buffer.from(payload, "base64url").toString(),
    ) as {
      id: string;
      exp: number;
    };
    await io(); // tells Next the clock read below is per-request
    if (typeof exp !== "number" || exp < Date.now() / 1000) return null;
    return findStaff(id) ?? (await addedMember(id));
  } catch {
    return null;
  }
}
