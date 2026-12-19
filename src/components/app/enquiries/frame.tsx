"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import { EnquiriesPanel, primary, useLeadPanel } from "./shared";

// Leads stands alone in the sidebar. Visits has the website's visit requests
// (Approvals) next to it.
const VISIT_VIEWS = [
  { href: "/enquiries/visits", label: "Visits" },
  { href: "/enquiries/approvals", label: "Approvals" },
];

/** Title, the Visits / Approvals switch, and the lead panel they all share. */
export function EnquiriesFrame({ children }: { children: ReactNode }) {
  return (
    <EnquiriesPanel>
      <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-10 pb-20 duration-500 sm:px-8 lg:pt-14">
        <Header />
        {children}
      </main>
    </EnquiriesPanel>
  );
}

function Header() {
  const path = usePathname();
  const { openNew } = useLeadPanel();
  // How many visit requests are waiting, shown on the Approvals button.
  const waiting = useQuery(api.enquiries.approvals)?.length ?? 0;
  const leads = path.startsWith("/enquiries/leads");
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="font-heading text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[34px]">
          {leads ? "Leads" : "Visits"}
        </h1>
        {!leads && (
          <nav
            aria-label="Enquiries"
            className="flex rounded-xl border border-line p-1"
          >
            {VISIT_VIEWS.map((v) => {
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
    </div>
  );
}
