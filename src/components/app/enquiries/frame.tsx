"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { EnquiriesPanel } from "./shared";
import { PageHeader, PageTitle } from "@/components/app/page-header";

/** Title, the Visits / Approvals switch, and the lead panel they all share. */
export function EnquiriesFrame({ children }: { children: ReactNode }) {
  return (
    <EnquiriesPanel>
      <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
        <Header />
        {children}
      </main>
    </EnquiriesPanel>
  );
}

function Header() {
  const path = usePathname();
  const leads = path.startsWith("/enquiries/leads");
  return (
    <PageHeader className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <PageTitle>{leads ? "Leads" : "Visits"}</PageTitle>
      </div>
    </PageHeader>
  );
}
