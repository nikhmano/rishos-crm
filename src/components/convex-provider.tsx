"use client";

import { useCallback, useMemo, type ReactNode } from "react";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { useRouter } from "next/navigation";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!url)
  throw new Error("NEXT_PUBLIC_CONVEX_URL is missing. Run `npm run convex`.");
const convex = new ConvexReactClient(url);

// Staff are already signed in (the server checked the PIN cookie before
// rendering), so the only job here is handing Convex a fresh token.
function useStaffAuth() {
  const router = useRouter();
  const fetchAccessToken = useCallback(async () => {
    const res = await fetch("/api/convex-token", { cache: "no-store" });
    if (res.status === 401) {
      router.replace("/"); // shift over: back to the faces
      return null;
    }
    if (!res.ok) return null;
    const { token } = (await res.json()) as { token: string | null };
    return token;
  }, [router]);
  return useMemo(
    () => ({ isLoading: false, isAuthenticated: true, fetchAccessToken }),
    [fetchAccessToken],
  );
}

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithAuth client={convex} useAuth={useStaffAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}
