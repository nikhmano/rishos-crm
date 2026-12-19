import { cookies } from "next/headers";
import {
  PARENT_COOKIE,
  PARENT_MAX_AGE_S,
  isLinkSecret,
} from "@/lib/parent-session";

// After a parent signs in with their Pet ID and passcode, the app hands over
// the fresh link secret and this keeps it in the same cookie a WhatsApp link
// would. Posted, so the secret never sits in the address bar or history.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    token?: unknown;
  } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  if (!isLinkSecret(token))
    return Response.json({ ok: false }, { status: 400 });
  (await cookies()).set(PARENT_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PARENT_MAX_AGE_S,
  });
  return Response.json({ ok: true });
}
