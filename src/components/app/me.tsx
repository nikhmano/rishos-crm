"use client";

import { createContext, use, type ReactNode } from "react";
import type { Access } from "@/lib/staff";

export type Me = { id: string; name: string; role: string; access: Access };

const MeContext = createContext<Me | null>(null);

export function MeProvider({ me, children }: { me: Me; children: ReactNode }) {
  return <MeContext value={me}>{children}</MeContext>;
}

/** The signed-in team member. Only used under the signed-in layout. */
export function useMe(): Me {
  const me = use(MeContext);
  if (!me) throw new Error("useMe() outside the signed-in layout");
  return me;
}
