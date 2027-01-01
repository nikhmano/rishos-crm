type Fbq = (...args: unknown[]) => void;

/**
 * Tells the Meta pixel something happened. Does nothing on pages without
 * the pixel, or when a blocker stopped it. Never pass names or numbers.
 */
export function trackPixel(event: string, params: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  (window as unknown as { fbq?: Fbq }).fbq?.("track", event, params);
}
