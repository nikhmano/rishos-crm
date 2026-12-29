"use client";

import {
  createContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { motion } from "motion/react";
import { Moving } from "@/components/still";
import { cn } from "@/lib/utils";

const SLIDE = { duration: 0.32, ease: [0.22, 1, 0.36, 1] } as const;

const Pinned = createContext(false);

/**
 * A page's header row, pinned to the top while the rest scrolls under it,
 * a little smaller once the page moves. On phones it sits just under the bar
 * with the logo. The row keeps its size, so nothing below it jumps.
 * Must be a direct child of the page's <main>.
 */
export function PageHeader({
  className,
  keep,
  children,
}: {
  className?: string;
  /** Stays pinned on a phone even when it is tall. */
  keep?: boolean;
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
  const pins = keep || !(phone && tall);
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
            animate={{ y: 0 }}
            transition={SLIDE}
            className={cn(
              // A floating island of frosted glass: rounded, with the sky
              // showing through, blurred.
              "-mx-2 rounded-[26px] border border-white/10 bg-white/[0.06] py-2 pr-2 pl-5 lg:rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-2xl backdrop-saturate-150 sm:-mx-3 sm:pl-6 print:border-0 print:bg-transparent",
              // Pinned to the top while the page scrolls.
              pins &&
                "sticky top-[calc(4rem+1px+env(safe-area-inset-top))] z-20 max-md:rounded-t-none max-md:border-t-0 md:top-3 print:static",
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

/** The page's title, inside its PageHeader island. */
export function PageTitle({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <h1
      className={cn(
        "font-heading text-[21px] leading-tight font-semibold tracking-[-0.02em] text-ink sm:text-[23px]",
        className,
      )}
    >
      {children}
    </h1>
  );
}
