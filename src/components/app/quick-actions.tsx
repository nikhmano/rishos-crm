"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Popover } from "@base-ui/react/popover";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Moving } from "@/components/still";
import { ArrowLeft, CalendarPlus, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { NewBooking } from "./bookings/new-booking";
import { LeadForm, outline } from "./enquiries/shared";
import { RecordPayment } from "./payments/record";
import { NewInvoice } from "./invoices/new";

type Panel = "booking" | "visit" | "record" | "qr" | "link" | "invoice";
type Entry = { panel: Panel; label: string; icon: LucideIcon };

const PET: Entry[] = [
  { panel: "booking", label: "New booking", icon: CalendarPlus },
];

// The Money menu was taken off Home; payments are taken from Payments.

const SPRING = { type: "spring", stiffness: 420, damping: 34 } as const;

/** Pet, beside Download PDF. */
/** How long the yellow ink takes to wash over a form and off again. */
const INK_S = 0.9;

export function QuickActions() {
  return (
    <>
      <Grow label="New booking" icon={CalendarPlus} items={PET} />
    </>
  );
}

/**
 * A button that grows into its menu, and the menu into the form picked from
 * it. Its face stays where the button is; the panel springs out from under
 * it, first to the menu, then on a pick to the full form, all in place.
 */
function Grow({
  label,
  icon: Icon,
  items,
}: {
  label: string;
  icon: LucideIcon;
  items: Entry[];
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  // Bumped by Cmd/Ctrl+R or F5 while a form is open: the form starts over.
  const [fresh, setFresh] = useState(0);
  // The yellow ink that washes over the form on a refresh (its run number).
  const [ink, setInk] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  // The button's size when clicked, and how big the form may grow from it.
  const [from, setFrom] = useState({ w: 0, h: 36 });
  const [room, setRoom] = useState({ w: 560, h: 720 });
  // "Leave this form?" is up: "menu" goes back to the list, "close" shuts it.
  const [asking, setAsking] = useState<"menu" | "close" | null>(null);

  const toggle = (o: boolean) => {
    // A click outside (or Esc) while a form is open asks first.
    if (!o && panel) {
      setAsking("close");
      return;
    }
    const b = trigger.current?.getBoundingClientRect();
    if (o && b) {
      setFrom({ w: b.width, h: b.height });
      setRoom({
        // The panel grows leftwards from the button's right edge.
        w: Math.min(560, b.right - 12),
        // The form hangs below the button, so it may only use what's left
        // of the screen under it: the buttons at its foot stay in view.
        h: Math.min(820, window.innerHeight - b.bottom - 16),
      });
      // With one thing on the menu, skip the menu and open its form.
      setPanel(items.length === 1 ? items[0].panel : null);
    }
    setOpen(o);
  };
  const close = () => {
    setAsking(null);
    setOpen(false);
  };

  // While it's open, the wheel scrolls the form, never the page behind it.
  // The scrollbar's room is kept so nothing shifts sideways.
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const gap = window.innerWidth - html.clientWidth;
    const was = { overflow: html.style.overflow, pad: html.style.paddingRight };
    html.style.overflow = "hidden";
    if (gap > 0) html.style.paddingRight = `${gap}px`;
    // Lets the page header rise above the blur (see globals.css).
    html.dataset.quickOpen = "";
    window.dispatchEvent(new Event("quick-open"));
    return () => {
      delete html.dataset.quickOpen;
      html.style.overflow = was.overflow;
      html.style.paddingRight = was.pad;
    };
  }, [open]);

  useEffect(() => {
    if (!panel) return;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      setAsking(null);
      if (reduce) {
        setFresh((n) => n + 1);
        return;
      }
      // Ink floods in, the form starts over underneath it, then it runs off.
      setInk((n) => n + 1);
      clearTimeout(swap);
      swap = setTimeout(() => setFresh((n) => n + 1), INK_S * 450);
    };
    window.addEventListener("quick-reload", again);
    return () => {
      clearTimeout(swap);
      window.removeEventListener("quick-reload", again);
    };
  }, [panel, reduce]);

  const form =
    panel === "booking" ? (
      <NewBooking topBack onDone={close} />
    ) : panel === "visit" ? (
      <LeadForm inline onDone={close} />
    ) : panel === "invoice" ? (
      <NewInvoice
        inline
        onDone={(id) => {
          close();
          if (id) router.push(`/invoices/${id}`);
        }}
      />
    ) : panel ? (
      <RecordPayment inline way={panel} onDone={close} />
    ) : null;

  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger
        ref={trigger}
        // Filled yellow: the two things people reach for most on Home.
        className={cn(
          outline,
          // Above the blur, so with one menu open the other still looks pressable.
          "relative z-50 shrink-0 gap-2 border-sunflower bg-sunflower font-semibold text-black hover:bg-[#e0b320]",
        )}
      >
        <Icon className="size-4" />
        <span className="max-sm:hidden">{label}</span>
      </Popover.Trigger>
      <Popover.Portal>
        {/* While the menu or a form is open, the page behind goes soft, like the side
            panels. Clicks still pass through, so a click outside closes. */}
        <Moving>
          <AnimatePresence>
            {open && (
              <motion.div
                aria-hidden
                className="pointer-events-none fixed inset-0 z-40 bg-black/30 backdrop-blur-[3px]"
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
              />
            )}
          </AnimatePresence>
        </Moving>
        <Popover.Positioner
          side="bottom"
          align="end"
          sideOffset={-from.h}
          collisionAvoidance={{
            side: "none",
            align: "none",
            fallbackAxisSide: "none",
          }}
          className="pointer-events-none z-50 outline-none"
        >
          <Popover.Popup className="pointer-events-none origin-top-right outline-none data-closed:animate-[menu-roll-up_160ms_ease-in_forwards]!">
            <Moving>
              <div className="flex flex-col items-end">
                {/* The button's face, where the button is. Clicking it closes. */}
                <button
                  type="button"
                  onClick={close}
                  style={{ width: from.w, height: from.h + 1 }}
                  className="pointer-events-auto relative z-10 -mb-px flex cursor-pointer items-center gap-2 rounded-t-lg border border-b-0 border-line bg-surface px-3 pb-px text-[13.5px] font-medium text-ink"
                >
                  <Icon className="size-4" />
                  <span className="max-sm:hidden">{label}</span>
                </button>
                <motion.div
                  className="pointer-events-auto overflow-hidden overscroll-contain rounded-xl rounded-tr-none border border-line bg-surface shadow-2xl"
                  initial={reduce ? false : { width: from.w, height: 0 }}
                  animate={
                    form
                      ? { width: room.w, height: room.h }
                      : { width: "auto", height: "auto" }
                  }
                  transition={reduce ? { duration: 0 } : SPRING}
                >
                  {form ? (
                    // The form fades in as the panel finishes growing.
                    <motion.div
                      key={panel}
                      // Back sits up top, so the forms' own Cancel isn't needed here.
                      className="relative h-full bg-app [&_[data-cancel]]:hidden"
                      style={{ width: room.w }}
                      initial={reduce ? false : { opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.12 }}
                    >
                      <BackButton
                        asking={asking !== null}
                        onAsk={() => setAsking("menu")}
                        onStay={() => setAsking(null)}
                        // Leave always goes straight back to Home.
                        onLeave={close}
                      />
                      <Fragment key={fresh}>{form}</Fragment>
                      <AnimatePresence>
                        {ink > 0 && (
                          <motion.div
                            key={ink}
                            aria-hidden
                            className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
                            exit={{ opacity: 0 }}
                          >
                            <motion.div
                              className="absolute inset-y-0 -left-1/4 w-[150%] -skew-x-12 bg-sunflower"
                              initial={{ x: "-110%" }}
                              animate={{ x: ["-110%", "0%", "0%", "110%"] }}
                              transition={{
                                duration: INK_S,
                                times: [0, 0.42, 0.55, 1],
                                ease: [0.65, 0, 0.35, 1],
                              }}
                              onAnimationComplete={() => setInk(0)}
                            />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  ) : (
                    <div className="min-w-60 p-1 whitespace-nowrap">
                      {items.map((it, i) => (
                        <Item
                          key={it.panel}
                          icon={it.icon}
                          order={i}
                          still={!!reduce}
                          onClick={() => setPanel(it.panel)}
                        >
                          {it.label}
                        </Item>
                      ))}
                    </div>
                  )}
                </motion.div>
              </div>
            </Moving>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Item({
  icon: Icon,
  order,
  still,
  onClick,
  children,
}: {
  icon: LucideIcon;
  order: number;
  still: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const delay = 0.12 + order * 0.055;
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 text-left text-[14px] text-ink-soft outline-none select-none hover:bg-surface-2 hover:text-ink"
    >
      <motion.span
        className="grid size-4 shrink-0 place-items-center group-hover:text-sunflower"
        initial={still ? false : { scale: 0.2, rotate: -40, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{
          type: "spring",
          stiffness: 520,
          damping: 18,
          delay: delay + 0.04,
        }}
      >
        <Icon className="size-4" />
      </motion.span>
      <motion.span
        initial={still ? false : { y: -8, opacity: 0, filter: "blur(4px)" }}
        animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1], delay }}
      >
        {children}
      </motion.span>
    </button>
  );
}

/**
 * Back to the Pet or Money menu. One press asks first, since whatever was
 * typed into the form is dropped.
 */
function BackButton({
  asking,
  onAsk,
  onStay,
  onLeave,
}: {
  asking: boolean;
  onAsk: () => void;
  onStay: () => void;
  onLeave: () => void;
}) {
  if (asking) {
    // Covers the whole form, like the Log out box: the form dims behind it.
    return (
      <div className="absolute inset-0 z-20 grid place-items-center bg-black/55 px-6 backdrop-blur-[2px]">
        <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-2xl">
          <p className="font-heading text-[20px] font-semibold text-ink">
            Leave this form?
          </p>
          <p className="mt-1.5 text-[14px] text-ink-soft">
            What you&rsquo;ve filled in won&rsquo;t be saved.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={onStay}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[14px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
            >
              Stay
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-sunflower px-3.5 text-[14px] font-semibold text-black hover:bg-[#e0b320]"
            >
              Leave
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onAsk}
      aria-label="Back"
      title="Back"
      className="absolute top-5 right-5 z-10 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium text-ink-soft hover:text-ink"
    >
      <ArrowLeft className="size-3.5" />
      <span>Back</span>
    </button>
  );
}
