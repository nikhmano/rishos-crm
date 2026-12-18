import { ConvexError } from "convex/values";

/** Trims every string and turns empty ones into undefined. */
export function tidy<T extends Record<string, unknown>>(fields: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(fields)) {
    out[k] = typeof val === "string" ? val.trim() || undefined : val;
  }
  return out as T;
}

/** Digits only, without +91 or a leading 0, so the same number always matches. */
export function normalizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export function requirePhone(raw: string): string {
  const phone = normalizePhone(raw);
  if (phone.length < 7 || phone.length > 15) {
    throw new ConvexError("That phone number looks wrong.");
  }
  return phone;
}

export function requireName(raw: string, what: string): string {
  const name = raw.trim();
  if (!name) throw new ConvexError(`${what} needs a name.`);
  if (name.length > 80) throw new ConvexError(`${what}'s name is too long.`);
  return name;
}
