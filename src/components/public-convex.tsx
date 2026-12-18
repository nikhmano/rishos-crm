"use client";

import type { ReactNode } from "react";
import { ConvexProvider, ConvexReactClient } from "convex/react";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!url)
  throw new Error("NEXT_PUBLIC_CONVEX_URL is missing. Run `npm run convex`.");
// A separate connection with no sign-in, for pages the public can open.
const convex = new ConvexReactClient(url);

export function PublicConvex({ children }: { children: ReactNode }) {
  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}
