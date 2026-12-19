"use client";

import { useEffect, type ReactNode } from "react";
import {
  GateFrame,
  InstallGate,
  isPhone,
  isStandalone,
  useBrowser,
} from "./parent/gate";

/**
 * On a phone the team's app only opens once it's installed to the Home
 * Screen. A computer opens it in the browser as usual.
 */
export function PhoneInstall({ children }: { children: ReactNode }) {
  const blocked = useBrowser<boolean | null>(
    () => isPhone() && !isStandalone(),
    null,
  );
  // Lets Android offer "Install app".
  useEffect(() => {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  if (blocked === null) return null;
  if (blocked)
    return (
      <GateFrame>
        <InstallGate line="On a phone, Paw Lounge opens from your Home Screen. Add it there, then open it to sign in." />
      </GateFrame>
    );
  return children;
}
