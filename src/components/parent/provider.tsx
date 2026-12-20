"use client";

import { useCallback, useMemo, type ReactNode } from "react";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!url)
  throw new Error("NEXT_PUBLIC_CONVEX_URL is missing. Run `npm run convex`.");
// Its own connection: a pet parent's token, never a staff one.
const convex = new ConvexReactClient(url);

// The parent's link lives in an httpOnly cookie; this swaps it for a
// short-lived database token. No cookie means no token, and the app shows
// the "ask us for your link" screen.
function useParentAuth() {
  const fetchAccessToken = useCallback(async () => {
    const res = await fetch("/api/parent-token", { cache: "no-store" });
    if (!res.ok) return null;
    const { token } = (await res.json()) as { token: string | null };
    return token;
  }, []);
  return useMemo(
    () => ({ isLoading: false, isAuthenticated: true, fetchAccessToken }),
    [fetchAccessToken],
  );
}

export function ParentConvex({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithAuth client={convex} useAuth={useParentAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}
