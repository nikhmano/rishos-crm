"use client";

import { NoKeyboard } from "@/components/no-keyboard";
import { Still } from "@/components/still";
import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { animate } from "motion/react";
import {
  Bell,
  CalendarDays,
  Camera,
  FileText,
  Hourglass,
  House,
  IndianRupee,
  Inbox,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Pill,
  Receipt,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Toaster, toast } from "sonner";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { clockTime } from "@/lib/day";
import { signOut } from "@/app/actions";
import { StaffAvatar } from "@/components/staff-avatar";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { ARRIVE_KEY } from "@/lib/arrive";
import { findStaff } from "@/lib/staff";
import { MeProvider, type Me } from "./me";
import { NotifyAsk } from "./notify-ask";
import { isOn } from "./section-switch";

/** Today's date as the lounge sees it, e.g. "Sat, 19 Dec". */
function todayLine(): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

export function AppShell({ me, children }: { me: Me; children: ReactNode }) {
  const [date] = useState(todayLine);
  const admin = me.access === "admin";
  return (
    <MeProvider me={me}>
      <Still>
        <NoKeyboard />
        <AutoClockIn />
        <Sidebar me={me} admin={admin} date={date} />

        {/* Phones: who we are on the left, you on the right. */}
        <header className="sticky top-0 z-20 border-b border-line bg-app/85 pt-[env(safe-area-inset-top)] backdrop-blur-md md:hidden print:hidden">
          <div className="flex h-16 items-center justify-between gap-4 px-5">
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
              <span className="font-heading text-[15px] font-semibold tracking-[-0.01em] whitespace-nowrap text-ink">
                Risho&rsquo;s Paw Lounge
              </span>
            </Link>
            <span className="flex items-center gap-1">
              <ProfileMenu me={me} />
              <LogOutButton />
            </span>
          </div>
        </header>

        <div className="flex flex-1 flex-col md:pl-(--side-bar) print:pl-0">
          {children}
        </div>

        {/* Keeps the end of every page clear of the phone tab bar. */}
        <div
          aria-hidden
          className="h-(--bottom-bar) shrink-0 md:hidden print:hidden"
        />
        <BottomTabs admin={admin} />
        <NotifyAsk />

        <Toaster
          position="top-center"
          theme="dark"
          mobileOffset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
        />
      </Still>
    </MeProvider>
  );
}

// The sidebar, in the order the desk asked for. Each item also lights up for
// the screens kept under it (Leave under People, Vaccinations under Meds...).
type Item = {
  href: string;
  label: string;
  icon: LucideIcon;
  admin: boolean;
  also?: string[];
  view?: "due";
};
const SECTIONS: { label: string; items: Item[] }[] = [
  {
    label: "Daily",
    items: [
      { href: "/home", label: "Home", icon: House, admin: false },
      {
        href: "/bookings",
        label: "Lounge",
        icon: CalendarDays,
        admin: false,
        also: ["/sheets"],
      },
      { href: "/updates", label: "Updates", icon: Camera, admin: false },
      {
        href: "/attendance",
        label: "People and attendance",
        icon: UserCheck,
        admin: false,
      },
    ],
  },
  {
    label: "Customers",
    items: [
      {
        href: "/customers",
        label: "Customers",
        icon: Users,
        admin: false,
        also: ["/packs"],
      },
      { href: "/reminders", label: "Notifications", icon: Bell, admin: false },
      {
        href: "/meds",
        label: "Meds",
        icon: Pill,
        admin: false,
        also: ["/vaccinations"],
      },
      { href: "/enquiries/leads", label: "Leads", icon: Inbox, admin: false },
      {
        href: "/enquiries/visits",
        label: "Visits",
        icon: MapPin,
        admin: false,
        also: ["/enquiries/approvals"],
      },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/payments", label: "Payments", icon: IndianRupee, admin: true },
      {
        href: "/payments?view=due",
        label: "Dues",
        icon: Hourglass,
        admin: true,
        view: "due",
      },
      {
        href: "/invoices",
        label: "Invoice",
        icon: FileText,
        admin: true,
        also: ["/refunds", "/offers"],
      },
      {
        href: "/send",
        label: "Send notifications",
        icon: Megaphone,
        admin: true,
      },
      { href: "/expenses", label: "Expense", icon: Receipt, admin: true },
    ],
  },
];
const ALL = SECTIONS.flatMap((s) => s.items);

function useOn() {
  const path = usePathname();
  const view = useSearchParams().get("view");
  return (t: Item) =>
    (isOn(path, t.href) || (t.also ?? []).some((h) => isOn(path, h))) &&
    (t.href.startsWith("/payments")
      ? (view === "due") === (t.view === "due")
      : true);
}

function NavList({ admin, onPick }: { admin: boolean; onPick?: () => void }) {
  const on = useOn();
  return (
    <nav aria-label="Main" className="grid gap-6">
      {SECTIONS.map((sec) => {
        const items = sec.items.filter((t) => admin || !t.admin);
        if (items.length === 0) return null;
        return (
          <div key={sec.label}>
            <p className="px-3 pb-1.5 text-[12px] font-medium text-ink-soft/70">
              {sec.label}
            </p>
            <ul className="grid gap-0.5">
              {items.map((t) => {
                const lit = on(t);
                const Icon = t.icon;
                return (
                  <li key={t.href}>
                    <Link
                      href={t.href}
                      onClick={onPick}
                      aria-current={lit ? "page" : undefined}
                      className={cn(
                        "flex h-9 items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition-colors",
                        lit
                          ? "bg-surface-2 text-ink"
                          : "text-ink-soft hover:bg-surface hover:text-ink",
                      )}
                    >
                      <Icon
                        className={cn(
                          "size-[17px] shrink-0",
                          lit && "text-sunflower",
                        )}
                        strokeWidth={lit ? 2.2 : 1.8}
                      />
                      <span className="truncate">{t.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

/** From a tablet up, everything sits in one column on the left. */
function Sidebar({
  me,
  admin,
  date,
}: {
  me: Me;
  admin: boolean;
  date: string;
}) {
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-(--side-bar) flex-col border-r border-line bg-app md:flex print:hidden">
      <Link
        href="/home"
        className="flex h-16 shrink-0 items-center gap-2.5 px-5"
      >
        <Image src="/brand/mark.png" alt="" width={28} height={28} priority />
        <span className="font-heading text-[15px] font-semibold tracking-[-0.01em] whitespace-nowrap text-ink">
          Risho&rsquo;s Paw Lounge
        </span>
      </Link>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-3 pb-6">
        <NavList admin={admin} />
      </div>
      <div className="flex shrink-0 items-center gap-3 border-t border-line px-4 py-3">
        <ProfileMenu me={me} />
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-medium text-ink">
            {me.name}
          </p>
          <p className="truncate text-[12px] text-ink-soft">{date}</p>
        </div>
        <span className="ml-auto">
          <LogOutButton />
        </span>
      </div>
    </aside>
  );
}

// On phones the four busiest screens sit at the bottom; the rest open from Menu.
const PHONE_TABS = ["/home", "/bookings", "/updates", "/customers"];

function BottomTabs({ admin }: { admin: boolean }) {
  const on = useOn();
  const [open, setOpen] = useState(false);
  const tabs = ALL.filter((t) => PHONE_TABS.includes(t.href));
  const menuLit = !tabs.some(on);
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-app/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden print:hidden"
    >
      <div className="mx-auto grid h-15 max-w-[560px] grid-cols-5">
        {tabs.map((t) => (
          <Tab
            key={t.href}
            href={t.href}
            label={t.label}
            icon={t.icon}
            lit={on(t)}
          />
        ))}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="All screens"
          className={cn(
            "relative flex cursor-pointer flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors active:scale-95",
            menuLit ? "text-ink" : "text-ink-soft",
          )}
        >
          {menuLit && (
            <span className="absolute top-0 left-1/2 h-0.5 w-7 -translate-x-1/2 rounded-full bg-sunflower" />
          )}
          <Menu
            className={cn("size-5", menuLit && "text-sunflower")}
            strokeWidth={menuLit ? 2.2 : 1.8}
          />
          Menu
        </button>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="left"
          className="w-[82%] gap-0 overflow-y-auto overscroll-contain bg-app px-2 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]"
        >
          <SheetTitle className="px-3 pb-4 font-heading text-[17px] font-semibold text-ink">
            Risho&rsquo;s Paw Lounge
          </SheetTitle>
          <NavList admin={admin} onPick={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </nav>
  );
}

function Tab({
  href,
  label,
  icon: Icon,
  lit,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  lit: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={lit ? "page" : undefined}
      className={cn(
        "relative flex flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors active:scale-95",
        lit ? "text-ink" : "text-ink-soft",
      )}
    >
      {lit && (
        <span className="absolute top-0 left-1/2 h-0.5 w-7 -translate-x-1/2 rounded-full bg-sunflower" />
      )}
      <Icon
        className={cn("size-5", lit && "text-sunflower")}
        strokeWidth={lit ? 2.2 : 1.8}
      />
      <span className="max-w-full truncate px-0.5">{label}</span>
    </Link>
  );
}

function ProfileMenu({ me }: { me: Me }) {
  const member = findStaff(me.id);
  const faceRef = useRef<HTMLSpanElement>(null);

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

  // Just the face: no menu behind it. Log out has its own button.
  return (
    <span
      ref={faceRef}
      aria-label={`Signed in as ${me.name}`}
      className="relative z-50 block shrink-0 p-0.5 will-change-transform"
    >
      {member && <StaffAvatar member={member} size={34} />}
    </span>
  );
}

/** The one-tap log out, beside the name on desktop and the face on phones. */
function LogOutButton() {
  return (
    <button
      type="button"
      onClick={() => void signOut()}
      aria-label="Log out"
      title="Log out"
      className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-soft hover:bg-surface-2 hover:text-[#ff6369]"
    >
      <LogOut className="size-[18px]" />
    </button>
  );
}

/**
 * Employees are clocked in the moment they open the app each day. Owners and
 * the developer aren't on the clock, so nothing happens for them.
 */
function AutoClockIn() {
  const clockIn = useMutation(api.attendance.autoClockIn);
  useEffect(() => {
    clockIn()
      .then((at) => {
        if (at) toast(`Clocked in at ${clockTime(at)}`);
      })
      .catch(() => {});
  }, [clockIn]);
  return null;
}
