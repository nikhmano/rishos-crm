"use client";

import { ARCHIVED, OPEN_PAGES } from "@/lib/archived";
import { NoKeyboard } from "@/components/no-keyboard";
import { SettlePrompt } from "./bookings/settle-prompt";
import { RefreshPage } from "./refresh";
import { Resume } from "./resume";
import { SideSearch } from "./side-search";
import { useKept } from "@/lib/kept";
import { Moving, Still } from "@/components/still";
import Link from "next/link";
import {
  Fragment,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { animate, motion } from "motion/react";
import {
  CalendarDays,
  Camera,
  ClipboardList,
  FileText,
  House,
  Sparkles,
  IndianRupee,
  Inbox,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  BellRing,
  Receipt,
  UserCheck,
  Users,
  type LucideIcon,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  ListChecks,
  Warehouse,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Toaster, toast } from "sonner";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { clockTime, today } from "@/lib/day";
import { errorText } from "@/lib/convex-error";
import { signOut } from "@/app/actions";
import { StaffAvatar } from "@/components/staff-avatar";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { ARRIVE_KEY } from "@/lib/arrive";
import { isPhone, isStandalone } from "@/components/parent/gate";
import { employees, findStaff, isDoctorRole, screensFor } from "@/lib/staff";
import { MeProvider, useMe, type Me } from "./me";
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
  // Bumped to refresh in place: the page starts over.
  const [round, setRound] = useState(0);
  const buttons = useRef(0);
  const router = useRouter();
  const tools = useMemo(
    () => ({
      refresh: () => {
        router.refresh();
        setRound((r) => r + 1);
      },
      register: () => {
        buttons.current += 1;
        return () => {
          buttons.current -= 1;
        };
      },
    }),
    [router],
  );
  return (
    <MeProvider me={me}>
      <Still>
        <NoKeyboard />
        <AutoClockIn />
        <SettlePrompt />
        <Sidebar me={me} admin={admin} date={date} />

        {/* Phones: who we are on the left, you on the right. */}
        <header className="sticky top-0 z-20 border-b border-white/10 bg-white/[0.06] pt-[env(safe-area-inset-top)] backdrop-blur-2xl backdrop-saturate-150 md:hidden print:hidden">
          <div className="flex h-16 items-center justify-between gap-4 px-5">
            <Link
              href={admin ? "/home" : "/bookings"}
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
          <RefreshPage value={tools}>
            <Fragment key={round}>{children}</Fragment>
          </RefreshPage>
        </div>
        <RefreshAsk onRefresh={tools.refresh} />
        <Resume />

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
  also?: string[];
  /** Where it goes for staff, when that's not the same as for owners. */
  staffHref?: string;
};
const SECTIONS: { label: string; items: Item[] }[] = [
  {
    label: "Daily",
    items: [
      { href: "/home", label: "Home", icon: House },
      { href: "/assistant", label: "AI assistant", icon: Sparkles },
      {
        href: "/bookings",
        label: "Lounge",
        icon: CalendarDays,
        also: ["/sheets"],
      },
      { href: "/updates", label: "Updates", icon: Camera },
      { href: "/reminders", label: "Reminders", icon: BellRing },
      {
        href: "/attendance",
        label: "People",
        icon: UserCheck,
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
      },
      { href: "/requests", label: "Booking requests", icon: ClipboardList },
      { href: "/kennels", label: "Kennels", icon: Warehouse },
      { href: "/checkouts", label: "Check in / out", icon: DoorOpen },
      { href: "/bau", label: "BAU", icon: ListChecks },
      {
        href: "/enquiries/visits",
        label: "Visits",
        icon: MapPin,
        also: ["/enquiries/approvals"],
      },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/enquiries/leads", label: "Leads", icon: Inbox },
      {
        href: "/send",
        label: "Send notifications",
        icon: Megaphone,
      },
      { href: "/expenses", label: "Expenses", icon: Receipt },
    ],
  },
  {
    label: "Others",
    items: [
      { href: "/payments", label: "Money", icon: IndianRupee },
      {
        href: "/invoices",
        label: "Invoice",
        icon: FileText,
        also: ["/refunds", "/offers"],
      },
    ],
  },
];
const ALL = SECTIONS.flatMap((s) => s.items);

// The rebuild groups the menu under the client's four areas. A page joins its
// area as it is reopened; an area with nothing open yet stays hidden.
const AREAS: { label: string; hrefs: string[] }[] = [
  {
    label: "Internal reporting",
    hrefs: ["/home", "/assistant", "/attendance", "/expenses", "/payments"],
  },
  { label: "Business as usual", hrefs: [] },
  {
    label: "Pets",
    hrefs: [
      "/reminders",
      "/requests",
      "/customers",
      "/kennels",
      "/checkouts",
      "/bau",
    ],
  },
  { label: "Broadcasting", hrefs: [] },
];
const MENU = ARCHIVED
  ? AREAS.map((a) => ({
      label: a.label,
      items: a.hrefs
        .map((h) => ALL.find((t) => t.href === h))
        .filter((t): t is Item => !!t),
    }))
  : SECTIONS;

// Owners see every screen; everyone else the pages their job needs.
const shows = (t: Item, allowed: string[] | null) =>
  (!ARCHIVED || OPEN_PAGES.includes(t.href)) &&
  (allowed === null || allowed.includes(t.href));

/** The menu for whoever is signed in, in their own order and words. */
function useScreens() {
  const me = useMe();
  const allowed = screensFor(me);
  const doctor = allowed !== null && isDoctorRole(me.role);
  return {
    allowed,
    order: (list: Item[]) =>
      allowed === null
        ? list
        : [...list].sort(
            (a, b) => allowed.indexOf(a.href) - allowed.indexOf(b.href),
          ),
    label: (t: Item) =>
      doctor && t.href === "/checkouts" ? "Check out approval" : t.label,
  };
}

function useOn() {
  const path = usePathname();
  return (t: Item) =>
    isOn(path, t.href) || (t.also ?? []).some((h) => isOn(path, h));
}

function NavList({
  admin,
  onPick,
  folded,
  onSearch,
}: {
  admin: boolean;
  onPick?: () => void;
  /** Icons only, each with its name beside it on hover. */
  folded?: boolean;
  /** Folded: the search icon opens the sidebar to type. */
  onSearch?: () => void;
}) {
  const on = useOn();
  const screens = useScreens();
  return (
    <nav aria-label="Main" className={cn("grid", folded ? "gap-3" : "gap-6")}>
      {admin &&
        (!ARCHIVED || OPEN_PAGES.includes("/assistant")) &&
        (folded ? (
          <button
            type="button"
            onClick={onSearch}
            aria-label="Ask anything"
            className="group relative mx-auto grid size-10 cursor-pointer place-items-center rounded-full bg-white/[0.08] text-ink-soft hover:bg-white/[0.16] hover:text-ink"
          >
            <Sparkles className="size-[17px]" strokeWidth={1.8} />
            <Tip>Ask anything</Tip>
          </button>
        ) : (
          <div className="-mb-5">
            <SideSearch onPick={onPick} />
          </div>
        ))}
      {MENU.map((sec) => {
        const items = screens.order(
          sec.items.filter((t) => shows(t, screens.allowed)),
        );
        if (items.length === 0) return null;
        return (
          <div key={sec.label}>
            {folded ? (
              <div className="mx-auto mb-3 h-px w-6 bg-white/15" />
            ) : (
              <p className="px-3 pb-1.5 text-[12px] font-medium text-ink-soft/70">
                {sec.label}
              </p>
            )}
            <ul className="grid gap-0.5">
              {items.map((t) => {
                const lit = on(t);
                const Icon = t.icon;
                return (
                  <li key={t.href}>
                    <Link
                      href={admin ? t.href : (t.staffHref ?? t.href)}
                      onClick={onPick}
                      aria-current={lit ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center text-[14px] font-medium transition-colors",
                        folded
                          ? "mx-auto size-10 justify-center rounded-full"
                          : "h-10 gap-3 rounded-full px-3.5",
                        lit
                          ? "bg-white/[0.16] text-ink shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22)]"
                          : "text-ink-soft hover:bg-white/[0.07] hover:text-ink",
                      )}
                    >
                      <Icon
                        className={cn(
                          "size-[17px] shrink-0",
                          lit && "text-sunflower",
                        )}
                        strokeWidth={lit ? 2.2 : 1.8}
                      />
                      {folded ? (
                        <Tip>{screens.label(t)}</Tip>
                      ) : (
                        <span className="truncate">{screens.label(t)}</span>
                      )}
                      {t.href === "/reminders" && (
                        <RemindersCount dot={!!folded} />
                      )}
                      {t.href === "/requests" && admin && (
                        <RequestsCount dot={!!folded} />
                      )}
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

/** The name of an icon, shown beside it while the sidebar is folded. */
function Tip({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute top-1/2 left-full z-30 ml-3 hidden -translate-y-1/2 rounded-lg border border-white/15 bg-[#1b2530]/95 px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap text-ink shadow-lg group-hover:block">
      {children}
    </span>
  );
}

const SIDE_OPEN = 244;
const SIDE_FOLDED = 64;

/**
 * From a tablet up: a floating sheet of frosted glass on the left. It folds
 * into a slim rail of icons and opens again from the small round arrow.
 */
function Sidebar({
  me,
  admin,
  date,
}: {
  me: Me;
  admin: boolean;
  date: string;
}) {
  const [side, setSide] = useKept("sidebar", "open", ["open", "folded"]);
  const folded = side === "folded";
  const width = folded ? SIDE_FOLDED : SIDE_OPEN;
  // The pages make room for it: its width and the gap on either side.
  useEffect(() => {
    document.documentElement.style.setProperty("--side-bar", `${width + 24}px`);
    return () => {
      document.documentElement.style.removeProperty("--side-bar");
    };
  }, [width]);
  const open = () => {
    setSide("open");
    setTimeout(() => document.getElementById("ask-anything")?.focus(), 350);
  };
  return (
    <Moving>
      <motion.aside
        initial={false}
        animate={{ width }}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
        className="fixed top-3 bottom-3 left-3 z-20 hidden flex-col rounded-[30px] border border-white/15 bg-white/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_24px_60px_-28px_rgba(0,0,0,0.7)] backdrop-blur-2xl backdrop-saturate-150 md:flex print:hidden"
      >
        <div
          className={cn(
            "flex shrink-0 items-center",
            folded ? "flex-col gap-2 pt-4 pb-1" : "h-16 gap-2 pr-3 pl-4",
          )}
        >
          <Link
            href={admin ? "/home" : "/bookings"}
            className="flex min-w-0 items-center gap-2.5 overflow-hidden"
          >
            <Image
              src="/brand/mark.png"
              alt=""
              width={28}
              height={28}
              priority
            />
            {!folded && (
              <span className="truncate font-heading text-[15px] font-semibold tracking-[-0.01em] text-ink">
                Risho&rsquo;s Paw Lounge
              </span>
            )}
          </Link>
          {/* Sits inside the glass, clear of the name. */}
          <button
            type="button"
            onClick={() => setSide(folded ? "open" : "folded")}
            aria-label={folded ? "Expand the sidebar" : "Fold the sidebar"}
            className={cn(
              "group relative grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border border-white/15 bg-white/[0.08] text-ink-soft hover:bg-white/[0.18] hover:text-ink",
              !folded && "ml-auto",
            )}
          >
            {folded ? (
              <ChevronRight className="size-4" strokeWidth={2.2} />
            ) : (
              <ChevronLeft className="size-4" strokeWidth={2.2} />
            )}
            {folded && <Tip>Expand</Tip>}
          </button>
        </div>
        <div
          className={cn(
            "min-h-0 flex-1 overscroll-contain pt-2 pb-6",
            // Folded, nothing scrolls, so the names can show beside the icons.
            folded ? "px-0" : "overflow-x-hidden overflow-y-auto px-2.5",
          )}
        >
          <NavList admin={admin} folded={folded} onSearch={open} />
        </div>
        <div
          className={cn(
            "flex shrink-0 items-center border-t border-white/10 py-3",
            folded ? "flex-col gap-2 px-0" : "gap-3 px-4",
          )}
        >
          <ProfileMenu me={me} />
          {!folded && (
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-medium text-ink">
                {me.name}
              </p>
              <p className="truncate text-[12px] text-ink-soft">{date}</p>
            </div>
          )}
          <span className={folded ? "" : "ml-auto"}>
            <LogOutButton />
          </span>
        </div>
      </motion.aside>
    </Moving>
  );
}

// On owners' phones the four busiest screens sit at the bottom; the rest open
// from Menu. Staff have only five screens, so all of them sit at the bottom.
const PHONE_TABS = ["/home", "/bookings", "/updates", "/customers"];

function BottomTabs({ admin }: { admin: boolean }) {
  const on = useOn();
  const screens = useScreens();
  const [open, setOpen] = useState(false);
  const tabs = screens.order(
    ALL.filter(
      (t) =>
        shows(t, screens.allowed) &&
        (ARCHIVED || !admin || PHONE_TABS.includes(t.href)),
    ),
  );
  const menuLit = !tabs.some(on);
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-app pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <div
        className="mx-auto grid h-15 max-w-[560px]"
        style={{
          gridTemplateColumns: `repeat(${tabs.length + (admin ? 1 : 0)}, minmax(0, 1fr))`,
        }}
      >
        {tabs.map((t) => (
          <Tab
            key={t.href}
            href={admin ? t.href : (t.staffHref ?? t.href)}
            label={screens.label(t)}
            icon={t.icon}
            lit={on(t)}
          />
        ))}
        {admin && (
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
        )}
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

/**
 * Log out, beside the name on desktop and the face on phones. One press opens
 * a box that asks before logging out.
 */
function LogOutButton() {
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Staff have no attendance screen, so going home clocks them out here.
  const me = useMe();
  const onClock = employees.some((e) => e.id === me.id);
  const shift = useQuery(
    api.attendance.mine,
    asking && onClock ? { today: today() } : "skip",
  );
  const clockOut = useMutation(api.attendance.clockOut);
  const isIn = !!shift && shift.clockOut === undefined;

  // After logging out, the app keeps this screen in memory as it was, box
  // open. Close it as the screen is put away, so signing back in starts clean.
  useEffect(
    () => () => {
      setAsking(false);
      setLeaving(false);
    },
    [],
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setAsking(true)}
        aria-label="Log out"
        title="Log out"
        className="relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-soft hover:bg-white/[0.08] hover:text-[#ff6369]"
      >
        <LogOut className="size-[18px]" />
      </button>

      <Dialog open={asking} onOpenChange={(o) => !leaving && setAsking(o)}>
        <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-sm">
          <DialogHeader className="mb-5">
            <DialogTitle className="font-heading text-[20px] font-semibold text-ink">
              Log out?
            </DialogTitle>
            <DialogDescription className="text-[14px] text-ink-soft">
              {isIn
                ? `You're clocked in since ${clockTime(shift.clockIn)}. Going home? Clock out too.`
                : "You'll need your PIN to sign back in."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAsking(false)}
              disabled={leaving}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[14px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setLeaving(true);
                void signOut();
              }}
              disabled={leaving}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[14px] font-semibold disabled:opacity-40",
                isIn
                  ? "text-[#ff6369] hover:bg-surface-2"
                  : "bg-[#e5484d] text-white hover:bg-[#e5484d]/90",
              )}
            >
              Log out
            </button>
            {isIn && (
              <button
                type="button"
                onClick={async () => {
                  setLeaving(true);
                  try {
                    await clockOut();
                  } catch (err) {
                    toast.error(errorText(err));
                    setLeaving(false);
                    return;
                  }
                  void signOut();
                }}
                disabled={leaving}
                className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-[#e5484d] px-3.5 text-[14px] font-semibold whitespace-nowrap text-white hover:bg-[#e5484d]/90 disabled:opacity-40"
              >
                Clock out
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Employees are clocked in the moment they open the app each day. Owners and
 * the developer aren't on the clock, so nothing happens for them.
 */
function AutoClockIn() {
  const clockIn = useMutation(api.attendance.autoClockIn);
  useEffect(() => {
    // Not from a phone's browser: there the app is blocked until installed.
    if (isPhone() && !isStandalone()) return;
    clockIn()
      .then((at) => {
        if (at) toast(`Clocked in at ${clockTime(at)}`);
      })
      .catch(() => {});
  }, [clockIn]);
  return null;
}

/**
 * Cmd/Ctrl+R and F5 refresh in place, like Meta Ads Manager: fresh data from
 * the server and the page drawn again, without going blank. No note, no
 * question. With a Pet or Money box (or any pop-up) open, only that box
 * starts over. The browser's own reload button can't be caught, so it
 * reloads the page as normal.
 */
function RefreshAsk({ onRefresh }: { onRefresh: () => void }) {
  const refresh = useEffectEvent(onRefresh);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const reload =
        e.key === "F5" ||
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "r");
      if (!reload) return;
      e.preventDefault();
      if (
        document.documentElement.dataset.quickOpen !== undefined ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        window.dispatchEvent(new Event("quick-reload"));
        return;
      }
      refresh();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return null;
}

/** How many are waiting, on the right of a menu line. A dot when folded. */
function NavCount({ n, dot }: { n: number | undefined; dot: boolean }) {
  if (!n) return null;
  return dot ? (
    <span
      aria-label={`${n} waiting`}
      className="absolute top-1.5 right-1.5 size-2 rounded-full bg-sunflower"
    />
  ) : (
    <span className="ml-auto grid h-[22px] min-w-[22px] shrink-0 place-items-center rounded-full bg-sunflower px-1.5 text-[12px] leading-none font-semibold text-black tabular-nums">
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** Reminders nobody has been told about yet, due today or overdue. */
function RemindersCount({ dot }: { dot: boolean }) {
  const day = today();
  const rows = useQuery(api.reminders.list, { today: day });
  return (
    <NavCount
      dot={dot}
      n={rows?.filter((r) => r.stage === "pending" && r.date <= day).length}
    />
  );
}

/** Booking requests still waiting for a yes or no. */
function RequestsCount({ dot }: { dot: boolean }) {
  return <NavCount dot={dot} n={useQuery(api.bookingRequests.waiting, {})} />;
}
