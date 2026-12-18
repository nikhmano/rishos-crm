import { convexTokenFor } from "@/lib/convex-token";
import { currentStaff } from "@/lib/session";

// The browser asks here for a fresh database token. It only gets one while
// the PIN session cookie is valid.
export async function GET() {
  const me = await currentStaff();
  const headers = { "Cache-Control": "no-store" };
  if (!me) return Response.json({ token: null }, { status: 401, headers });
  return Response.json(
    { token: convexTokenFor(me, Math.floor(Date.now() / 1000)) },
    { headers },
  );
}
