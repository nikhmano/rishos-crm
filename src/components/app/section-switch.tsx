"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { useMe } from "./me";

// Screens that sit under one sidebar item. The switch sits next to the page's title.
export const GROUPS = {
  customers: [
    { href: "/customers", label: "Customers", admin: false },
    { href: "/packs", label: "Packs", admin: false },
  ],
  meds: [
    { href: "/meds", label: "Meds", admin: false },
    { href: "/vaccinations", label: "Vaccinations", admin: false },
  ],
  invoice: [
    { href: "/invoices", label: "Invoices", admin: true },
    { href: "/refunds", label: "Refunds", admin: true },
    { href: "/offers", label: "Offers", admin: true },
  ],
} as const;

export type Group = keyof typeof GROUPS;

/** Whether a link is the page you're on. Ignores any ?view= part. */
export const isOn = (path: string, href: string) => {
  const base = href.split("?")[0];
  return path === base || path.startsWith(`${base}/`);
};

export function SectionSwitch({
  group,
  className,
}: {
  group: Group;
  className?: string;
}) {
  const path = usePathname();
  const view = useSearchParams().get("view");
  const me = useMe();
  const views = GROUPS[group].filter((v) => me.access === "admin" || !v.admin);
  if (views.length < 2) return null;
  return (
    <nav
      aria-label="Views"
      className={cn(
        "flex flex-wrap rounded-xl border border-line p-1",
        className,
      )}
    >
      {views.map((v) => {
        const wants = new URLSearchParams(v.href.split("?")[1]).get("view");
        const on = isOn(path, v.href) && wants === view;
        return (
          <Link
            key={v.href}
            href={v.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex h-8 items-center rounded-lg px-3.5 text-[13.5px] font-medium whitespace-nowrap transition-colors",
              on ? "bg-surface-2 text-ink" : "text-ink-soft hover:text-ink",
            )}
          >
            {v.label}
          </Link>
        );
      })}
    </nav>
  );
}
