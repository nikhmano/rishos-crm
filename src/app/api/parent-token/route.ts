import { parentConvexToken } from "@/lib/convex-token";
import { parentSecret } from "@/lib/parent-session";

// The parent app asks here for a fresh database token. Whether the link is
// still switched on is checked by Convex on every call, not here.
export async function GET() {
  const secret = await parentSecret();
  const headers = { "Cache-Control": "no-store" };
  if (!secret) return Response.json({ token: null }, { status: 401, headers });
  return Response.json(
    { token: parentConvexToken(secret, Math.floor(Date.now() / 1000)) },
    { headers },
  );
}
