"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * Tells the other side "typing" while keys are being pressed: at most one
 * ping every 2.5 seconds, and an "off" when the box empties or a message goes.
 */
export function useTypingPing(text: string, ping: (on: boolean) => unknown) {
  const last = useRef(0);
  const on = useRef(false);
  const send = useRef(ping);
  useEffect(() => {
    send.current = ping;
  });
  useEffect(() => {
    const now = Date.now();
    if (text.trim()) {
      if (now - last.current > 2500) {
        last.current = now;
        on.current = true;
        void Promise.resolve(send.current(true)).catch(() => {});
      }
    } else if (on.current) {
      on.current = false;
      last.current = 0;
      void Promise.resolve(send.current(false)).catch(() => {});
    }
  }, [text]);
  // Leaving the chat stops it too.
  useEffect(
    () => () => {
      if (on.current) void Promise.resolve(send.current(false)).catch(() => {});
    },
    [],
  );
}

/** True until the given time, re-checked by the screen's own clock. */
export function useStillTyping(until: number | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until || until <= Date.now()) return;
    const t = window.setTimeout(
      () => setNow(Date.now()),
      until - Date.now() + 50,
    );
    return () => window.clearTimeout(t);
  }, [until]);
  return Boolean(until && until > now);
}

/** Three dots that bob in turn, in a chat bubble on the left. */
export function TypingBubble({
  name,
  className,
  bubble,
}: {
  name: string;
  className?: string;
  bubble?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      transition={{ duration: 0.2 }}
      className={cn("flex flex-col items-start gap-1", className)}
      role="status"
      aria-label={`${name} is typing`}
    >
      <span
        className={cn(
          "flex h-10 items-center gap-1.5 rounded-2xl rounded-bl-md px-4",
          bubble ?? "bg-surface-2",
        )}
      >
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="size-1.5 rounded-full bg-current opacity-60"
            animate={{ y: [0, -4, 0], opacity: [0.4, 1, 0.4] }}
            transition={{
              duration: 0.9,
              repeat: Infinity,
              delay: i * 0.15,
              ease: "easeInOut",
            }}
          />
        ))}
      </span>
      <span className="px-1 text-[12px] text-ink-soft">{name} is typing</span>
    </motion.div>
  );
}
