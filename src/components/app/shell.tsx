"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { animate } from "motion/react";
import { LogOut } from "lucide-react";
import { Toaster } from "sonner";
import { signOut } from "@/app/actions";
import { StaffAvatar } from "@/components/staff-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ARRIVE_KEY } from "@/lib/arrive";
import { findStaff } from "@/lib/staff";
import { MeProvider, type Me } from "./me";

/** Today's date as the lounge sees it, e.g. "Saturday, 19 December". */
function todayLine(): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

export function AppShell({ me, children }: { me: Me; children: ReactNode }) {
  const [date] = useState(todayLine);
  return (
    <MeProvider me={me}>
      {/* One thin line: who we are on the left, today and you on the right. */}
      <header className="sticky top-0 z-20 border-b border-line bg-app/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex min-w-0 items-center gap-6 sm:gap-9">
            <Link
              href="/home"
              className="flex min-w-0 items-center gap-2.5 rounded-lg"
            >
              <Image
                src="/brand/mark.png"
                alt=""
                width={28}
                height={28}
                priority
              />
              <span className="hidden font-heading text-[15px] font-semibold tracking-[-0.01em] whitespace-nowrap text-ink sm:inline">
                Risho&rsquo;s Paw Lounge
              </span>
            </Link>
            {/* Staff only have Home, so they get no tabs at all. */}
            <Tabs admin={me.access === "admin"} />
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden text-[13.5px] text-ink-soft sm:inline">
              {date}
            </span>
            <ProfileMenu me={me} />
          </div>
        </div>
      </header>

      {children}

      <Toaster position="top-center" theme="dark" />
    </MeProvider>
  );
}

const TABS = [
  { href: "/home", label: "Home", admin: false },
  { href: "/bookings", label: "Bookings", admin: false },
  { href: "/enquiries", label: "Enquiries", admin: true },
  { href: "/payments", label: "Payments", admin: true },
];

function Tabs({ admin }: { admin: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex h-16 items-stretch gap-5">
      {TABS.filter((t) => admin || !t.admin).map((t) => {
        const on = path === t.href || path.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "relative flex items-center text-[14px] font-medium transition-colors",
              on ? "text-ink" : "text-ink-soft hover:text-ink",
            )}
          >
            {t.label}
            {on && (
              <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-sunflower" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function ProfileMenu({ me }: { me: Me }) {
  const member = findStaff(me.id);
  const faceRef = useRef<HTMLSpanElement>(null);
  const roleLine =
    me.access === "admin" ? `${me.role || "Team"}, admin` : me.role || "Team";

  // Right after sign-in, the face glides from the middle of the screen (where
  // the tick was) into its place. Once, and only where it's visible.
  useLayoutEffect(() => {
    const el = faceRef.current;
    if (
      !el ||
      el.getClientRects().length === 0 ||
      sessionStorage.getItem(ARRIVE_KEY) !== me.id
    )
      return;
    sessionStorage.removeItem(ARRIVE_KEY);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    animate(
      el,
      {
        x: [window.innerWidth / 2 - (r.left + r.width / 2), 0],
        y: [window.innerHeight / 2 - (r.top + r.height / 2), 0],
        scale: [2.6, 1],
      },
      { type: "spring", stiffness: 110, damping: 19, mass: 0.9 },
    );
  }, [me.id]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Signed in as ${me.name}. Open menu`}
        className="flex cursor-pointer items-center rounded-full p-0.5 outline-none transition-[box-shadow] hover:ring-2 hover:ring-line focus-visible:ring-2 focus-visible:ring-sunflower/60"
      >
        <span
          ref={faceRef}
          className="relative z-50 block shrink-0 will-change-transform"
        >
          {member && <StaffAvatar member={member} size={34} />}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="bottom" className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="py-2">
            <span className="block text-[14px] font-semibold text-ink">
              {me.name}
            </span>
            <span className="block text-[12px] font-normal text-ink-soft">
              {roleLine}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="cursor-pointer"
          onClick={() => void signOut()}
        >
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
