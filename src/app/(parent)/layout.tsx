import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { ParentConvex } from "@/components/parent/provider";
import { ParentShell } from "@/components/parent/shell";

// The pet parents' app. Its own manifest (start_url /pet, id /pet) so it
// installs as a separate app from the team's CRM, and a light look.
export const metadata: Metadata = {
  title: "Risho's Paw Lounge",
  description: "Your pet's day at Risho's Paw Lounge.",
  manifest: "/parent.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Paw Lounge", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#fafaf7",
};

export default function ParentLayout({ children }: { children: ReactNode }) {
  return (
    <ParentConvex>
      <ParentShell>{children}</ParentShell>
    </ParentConvex>
  );
}
