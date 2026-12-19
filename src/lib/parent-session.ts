import "server-only";
import { cookies } from "next/headers";

// A pet parent's private link secret, kept in a cookie after they open
// /p/<secret> once. No passwords: the link is the key.
export const PARENT_COOKIE = "rpl_parent";
export const PARENT_MAX_AGE_S = 60 * 60 * 24 * 180;
const SHAPE = /^[A-Za-z0-9_-]{43}$/;

export const isLinkSecret = (s: string) => SHAPE.test(s);

export async function parentSecret(): Promise<string | null> {
  const raw = (await cookies()).get(PARENT_COOKIE)?.value;
  return raw && isLinkSecret(raw) ? raw : null;
}
