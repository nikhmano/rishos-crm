"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import { EnquiriesPanel, primary, useLeadPanel } from "./shared";
import { PageHeader, PageTitle } from "@/components/app/page-header";
import { useMe } from "../me";

// Leads stands alone in the sidebar. Visits has the website's visit requests
// (Approvals) next to it, and opens on Approvals.
const VISIT_VIEWS = [
  { href: "/enquiries/approvals", label: "Approvals" },
  { href: "/enquiries/visits", label: "Visits" },
];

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
  const isAdmin = useMe().access === "admin";
  const { openNew } = useLeadPanel();
  // How many visit requests are waiting, shown on the Approvals button.
  const waiting =
    useQuery(api.enquiries.approvals, isAdmin ? {} : "skip")?.length ?? 0;
  const leads = path.startsWith("/enquiries/leads");
  return (
    <PageHeader className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <PageTitle>{leads ? "Leads" : "Visits"}</PageTitle>
        {!leads && (
          <nav
            aria-label="Enquiries"
            className="flex rounded-xl border border-line p-1"
          >
            {VISIT_VIEWS.filter(
              (v) => isAdmin || v.href !== "/enquiries/approvals",
            ).map((v) => {
              const on = path.startsWith(v.href);
              return (
                <Link
                  key={v.href}
                  href={v.href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex h-8 items-center rounded-lg px-3.5 text-[13.5px] font-medium transition-colors",
                    on
                      ? "bg-surface-2 text-ink"
                      : "text-ink-soft hover:text-ink",
                  )}
                >
                  {v.label}
                  {v.href.endsWith("approvals") && waiting > 0 && (
                    <span className="ml-2 grid h-5 min-w-5 place-items-center rounded-full bg-sunflower px-1.5 text-[11.5px] font-semibold text-black tabular-nums">
                      {waiting}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}
      </div>
      <button type="button" onClick={() => openNew()} className={primary}>
        <Plus className="size-4" strokeWidth={2.4} />
        New lead
      </button>
    </PageHeader>
  );
}
