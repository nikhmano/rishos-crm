"use client";

import {
  useLayoutEffect,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

/**
 * Frosted card without a live backdrop-filter. A live blur makes the browser
 * re-blur the photo behind the card on every frame anything inside it changes,
 * which made hovers lag. Instead we show a copy of the background that was
 * blurred once ahead of time (location-01-glass.jpg) and line it up with the
 * full-screen photo, so it looks the same and costs nothing to draw.
 *
 * The maths mirrors the page photo: object-cover with object-position 35% 80%.
 */
export function GlassCard({
  image,
  imageWidth,
  imageHeight,
  focusX = 0.35,
  focusY = 0.8,
  tint = "rgb(12 26 54 / 0.4)",
  className,
  children,
  ...rest
}: {
  image: string;
  imageWidth: number;
  imageHeight: number;
  /** Same as the photo's object-position, as fractions. */
  focusX?: number;
  focusY?: number;
  tint?: string;
  className?: string;
  children: ReactNode;
} & HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const scale = Math.max(vw / imageWidth, vh / imageHeight);
      const w = imageWidth * scale;
      const h = imageHeight * scale;
      // Where the photo sits on screen, minus where the card sits on screen.
      // offsetLeft/Top ignore the entrance animation's transform on purpose.
      let left = 0;
      let top = 0;
      for (
        let n: HTMLElement | null = el;
        n;
        n = n.offsetParent as HTMLElement | null
      ) {
        left += n.offsetLeft;
        top += n.offsetTop;
      }
      el.style.backgroundSize = `auto, ${w}px ${h}px`;
      el.style.backgroundPosition = `0 0, ${(vw - w) * focusX - left}px ${(vh - h) * focusY - top}px`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(document.documentElement);
    ro.observe(el);
    window.addEventListener("resize", place);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [imageWidth, imageHeight, focusX, focusY]);

  return (
    <section
      ref={ref}
      {...rest}
      style={{
        backgroundImage: `linear-gradient(${tint}, ${tint}), url(${image})`,
        backgroundRepeat: "no-repeat",
        // Measure from the outer edge, the same edge offsetLeft/Top use.
        backgroundOrigin: "border-box",
      }}
      className={cn("bg-[#13244A]", className)}
    >
      {children}
    </section>
  );
}
