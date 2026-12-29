"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

/** Where a question typed in the sidebar waits for the assistant to take it. */
export const ASK_KEY = "rpl:ask";
export const ASK_EVENT = "rpl:ask";

/**
 * The small AI search at the top of the sidebar. It knows every page: the
 * question goes to the AI assistant, which answers from all the lounge's
 * records and gives buttons to the page that holds the answer.
 */
export function SideSearch({ onPick }: { onPick?: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  // The colours only light up once the box is picked.
  const [lit, setLit] = useState(false);
  return (
    <form
      className="mb-5"
      onSubmit={(e) => {
        e.preventDefault();
        const text = q.trim();
        if (!text) return;
        try {
          sessionStorage.setItem(ASK_KEY, text);
        } catch {
          return;
        }
        setQ("");
        router.push("/assistant");
        dispatchEvent(new Event(ASK_EVENT));
        onPick?.();
      }}
    >
      <label htmlFor="ask-anything" className="sr-only">
        Ask the AI about anything in the lounge
      </label>
      <div
        className={cn(
          "rounded-full p-[1.5px]",
          lit
            ? "bg-gradient-to-r from-sunflower via-terracotta to-lawn"
            : "bg-white/[0.14]",
        )}
      >
        <div className="flex h-9 items-center gap-2 rounded-full bg-[#141b24] pr-2 pl-3">
          <Sparkles
            aria-hidden
            className={cn(
              "size-[15px] shrink-0",
              lit ? "text-sunflower" : "text-ink-soft",
            )}
            strokeWidth={2}
          />
          <input
            id="ask-anything"
            type="search"
            enterKeyHint="search"
            value={q}
            maxLength={300}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => setLit(true)}
            onBlur={() => setLit(false)}
            placeholder="Ask anything"
            className="h-full w-full min-w-0 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-soft/70 [&::-webkit-search-cancel-button]:hidden"
          />
          <span className="rounded-full bg-white/[0.08] px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-soft">
            AI
          </span>
        </div>
      </div>
    </form>
  );
}
