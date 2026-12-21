"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { motion } from "motion/react";
import { Moving } from "@/components/still";
import { cn } from "@/lib/utils";
import { usePhone } from "@/lib/use-phone";

// The title tucks up and shrinks a little as the page scrolls.
const SLIDE = { duration: 0.32, ease: [0.22, 1, 0.36, 1] } as const;
const SMALL = 0.82;

const Pinned = createContext(false);

/**
 * A page's header row, pinned to the top while the rest scrolls under it,
 * a little smaller once the page moves. On phones it sits just under the bar
 * with the logo. The row keeps its size, so nothing below it jumps.
 * Must be a direct child of the page's <main>.
 */
export function PageHeader({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  // True once the page has scrolled past the header's resting place.
  const mark = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [phone, setPhone] = useState(false);
  // On a phone a header that wraps onto several lines (figures, buttons)
  // would cover half the screen, so a tall one scrolls away instead.
  const box = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setTall(el.offsetHeight > 130);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const pins = !(phone && tall);
  useEffect(() => {
    const el = mark.current;
    if (!el) return;
    // Phones have the logo bar on top (4rem plus the notch); wide screens don't.
    const phone = !window.matchMedia("(min-width: 768px)").matches;
    setPhone(phone);
    const observer = new IntersectionObserver(
      ([entry]) => setPinned(!entry.isIntersecting),
      { rootMargin: phone ? "-65px 0px 0px 0px" : "0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div ref={mark} aria-hidden className="h-px" />
      <Moving>
        <Pinned.Provider value={pinned && pins}>
          <motion.div
            ref={box}
            data-page-header
            initial={false}
            animate={{ y: pinned && pins ? (phone ? -14 : -20) : 0 }}
            transition={SLIDE}
            className={cn(
              "-mx-5 bg-app px-5 pt-6 pb-3 sm:-mx-8 sm:px-8 lg:pt-8 lg:pb-4",
              // Pinned to the top while the page scrolls.
              pins &&
                "sticky top-[calc(4rem+1px+env(safe-area-inset-top))] z-20 md:top-0 print:static",
              className,
            )}
          >
            {children}
          </motion.div>
        </Pinned.Provider>
      </Moving>
    </>
  );
}

/** The page's big title. Shrinks with its PageHeader, pulling what's beside it along. */
export function PageTitle({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const pinned = useContext(Pinned);
  const phone = usePhone();
  const ref = useRef<HTMLHeadingElement>(null);
  const [width, setWidth] = useState(0);
  // Scaling doesn't change the space a title takes, so give back what it loses
  // and the switch or button next to it stays close.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.offsetWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <motion.h1
      ref={ref}
      initial={false}
      animate={{
        scale: pinned ? SMALL : 1,
        marginRight: pinned ? -width * (1 - SMALL) : 0,
      }}
      // Phones: the margin snaps (it moves the whole header row, which
      // stutters mid-scroll); only the scale slides.
      transition={phone ? { ...SLIDE, marginRight: { duration: 0 } } : SLIDE}
      className={cn(
        "origin-left font-heading text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[34px]",
        className,
      )}
    >
      {children}
    </motion.h1>
  );
}
