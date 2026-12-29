"use client";

import { firstName } from "@/lib/staff";
import {
  Fragment,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { useAction, useQuery } from "convex/react";
import Link from "next/link";
import {
  ArrowUp,
  ArrowUpRight,
  BellRing,
  ClipboardList,
  House,
  RotateCcw,
  Users,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { PageHeader, PageTitle } from "../page-header";
import { ASK_EVENT, ASK_KEY } from "../side-search";
import { HeaderTools } from "@/components/app/header-tools";
import { Shimmer } from "../kit";
import { useMe } from "../me";
import { outline } from "../enquiries/shared";
import { Digging, Typed } from "./digging";

type Page = "reminders" | "requests" | "customers" | "home";
type Line = {
  role: "user" | "assistant";
  text: string;
  go?: Page[];
  ask?: string[];
};

// Each page has its own colour, so a row of buttons is easy to tell apart.
const PAGE: Record<
  Page,
  { href: string; label: string; icon: LucideIcon; tint: string; ink: string }
> = {
  reminders: {
    href: "/reminders",
    label: "Open Reminders",
    icon: BellRing,
    tint: "border-terracotta/50 bg-[#3a2019]/85",
    ink: "text-terracotta",
  },
  requests: {
    href: "/requests",
    label: "Open Booking requests",
    icon: ClipboardList,
    tint: "border-[#6cb8e6]/50 bg-[#16293a]/85",
    ink: "text-[#6cb8e6]",
  },
  customers: {
    href: "/customers",
    label: "Open Customers",
    icon: Users,
    tint: "border-lawn/45 bg-[#1c3524]/85",
    ink: "text-lawn",
  },
  home: {
    href: "/home",
    label: "Open Home",
    icon: House,
    tint: "border-sunflower/45 bg-[#33290f]/85",
    ink: "text-sunflower",
  },
};

// Answers sit on a tinted fill, not live blur: blurring the sky behind every
// bubble on every scroll frame is what made the page drag.
const bubble = "border border-white/10 bg-[#16202b]/80";

const glass =
  "border border-white/10 bg-white/[0.06] backdrop-blur-xl backdrop-saturate-150";

// Nothing is sent until the team asks: every question costs credits.
const STARTERS = [
  "Brief me on today",
  "Who is staying right now?",
  "Which reminders are overdue?",
  "How is the money this month?",
];

const waiting = () => {
  try {
    return typeof window === "undefined"
      ? null
      : sessionStorage.getItem(ASK_KEY);
  } catch {
    return null;
  }
};

export function Assistant() {
  const me = useMe();
  const ready = useQuery(api.assistantData.ready);
  const ask = useAction(api.assistant.ask);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  // The answer that just came in: it writes itself out, older ones stay put.
  const [fresh, setFresh] = useState(-1);
  // Each new chat gets a number, so a slow answer to an old one is dropped.
  const round = useRef(0);
  const end = useRef<HTMLDivElement>(null);

  const send = useCallback(
    async (chat: Line[]) => {
      const mine = round.current;
      setBusy(true);
      setFailed(null);
      try {
        const reply = await ask({
          today: today(),
          messages: chat.map(({ role, text }) => ({ role, text })),
        });
        if (mine !== round.current) return;
        setLines([...chat, { role: "assistant", ...reply }]);
        setFresh(chat.length);
      } catch (err) {
        if (mine === round.current) setFailed(errorText(err));
      } finally {
        if (mine === round.current) setBusy(false);
      }
    },
    [ask],
  );

  // It speaks first: a briefing when the page is opened. New chat does not
  // repeat it, so a fresh start costs nothing until something is asked.
  const opened = useRef(false);
  // A question typed in the sidebar search, waiting to be asked here.
  const [asked, setAsked] = useState(waiting);
  useEffect(() => {
    const take = () => setAsked(waiting());
    addEventListener(ASK_EVENT, take);
    return () => removeEventListener(ASK_EVENT, take);
  }, []);
  useEffect(() => {
    if (!ready || opened.current) return;
    // A question from the sidebar search comes first, in place of the briefing.
    if (asked) {
      opened.current = true;
      return;
    }
    const t = setTimeout(() => {
      opened.current = true;
      void send([]);
    }, 0);
    return () => clearTimeout(t);
  }, [ready, send, asked]);

  // Follow the answer down only while the reader is at the bottom. Once they
  // scroll up, leave the page alone until they come back down.
  const follow = useRef(true);
  useEffect(() => {
    const away = () => {
      const doc = document.documentElement;
      follow.current = doc.scrollHeight - innerHeight - scrollY < 140;
    };
    const up = (e: WheelEvent) => {
      if (e.deltaY < 0) follow.current = false;
    };
    addEventListener("scroll", away, { passive: true });
    addEventListener("wheel", up, { passive: true });
    addEventListener("touchmove", away, { passive: true });
    return () => {
      removeEventListener("scroll", away);
      removeEventListener("wheel", up);
      removeEventListener("touchmove", away);
    };
  }, []);
  const toEnd = useCallback(() => {
    if (follow.current) end.current?.scrollIntoView({ block: "end" });
  }, []);
  useEffect(toEnd, [lines, busy, failed, toEnd]);

  const say = (raw: string) => {
    const text = raw.trim();
    if (!text || busy || !ready) return;
    const chat: Line[] = [...lines, { role: "user", text }];
    follow.current = true;
    setLines(chat);
    void send(chat);
  };
  const sayAsked = useEffectEvent((text: string) => {
    try {
      sessionStorage.removeItem(ASK_KEY);
    } catch {
      // Nothing to clear.
    }
    setAsked(null);
    say(text);
  });
  useEffect(() => {
    if (!ready || busy || !asked) return;
    // A beat later, so the page is on screen before the question lands.
    const t = setTimeout(() => sayAsked(asked), 0);
    return () => clearTimeout(t);
  }, [ready, busy, asked]);
  const submit = () => {
    if (!draft.trim() || busy || !ready) return;
    say(draft);
    setDraft("");
  };
  const restart = () => {
    round.current += 1;
    setLines([]);
    setDraft("");
    setBusy(false);
    setFailed(null);
  };

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-9rem)] w-full max-w-[820px] flex-col px-5 pt-4 pb-6 sm:px-8 md:min-h-[100dvh] lg:pt-8">
      <PageHeader className="flex items-center justify-between gap-4">
        <PageTitle>AI assistant</PageTitle>
        <div className="flex items-center gap-2">
          {ready && (
            <button
              type="button"
              onClick={restart}
              disabled={lines.length === 0}
              className={cn(outline, "h-10 rounded-full px-3.5")}
            >
              <RotateCcw className="size-4" /> New chat
            </button>
          )}
          <HeaderTools />
        </div>
      </PageHeader>

      <div className="mt-6 flex flex-1 flex-col gap-3">
        {ready === undefined ? (
          <Shimmer className="h-24 w-3/4 rounded-3xl" />
        ) : !ready ? (
          <div className={cn(glass, "max-w-[560px] rounded-3xl p-5")}>
            <p className="font-heading text-[20px] font-semibold tracking-[-0.015em] text-ink">
              Not connected yet
            </p>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-soft">
              The assistant needs its Claude API key before it can read the
              lounge&rsquo;s records and talk. Once the key is saved in Convex
              as ANTHROPIC_API_KEY, it is ready to be asked.
            </p>
            <p className="mt-3 -rotate-1 font-hand text-[21px] leading-none text-ink-soft">
              waiting for its key
            </p>
          </div>
        ) : (
          <>
            {lines.length === 0 && !busy && (
              <div className="mt-[8vh] flex flex-col items-start gap-4">
                <div>
                  <p className="font-heading text-[26px] font-semibold tracking-[-0.02em] text-ink">
                    Hey {firstName(me.name)}, what&rsquo;s the scene?
                  </p>
                  <p className="mt-1 -rotate-1 font-hand text-[21px] leading-none text-ink-soft">
                    ask me anything about the lounge
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {STARTERS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => say(q)}
                      className={cn(
                        bubble,
                        "h-9 cursor-pointer rounded-full px-3.5 text-[13.5px] text-ink hover:bg-white/[0.12]",
                      )}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {lines.map((l, i) => (
              <Fragment key={i}>
                <p
                  className={cn(
                    "max-w-[88%] rounded-3xl px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap",
                    l.role === "user"
                      ? "self-end rounded-br-lg bg-sunflower text-[#171717]"
                      : cn(bubble, "self-start rounded-bl-lg text-ink"),
                  )}
                >
                  {l.role === "assistant" && i === fresh ? (
                    <Typed text={l.text} />
                  ) : (
                    l.text
                  )}
                </p>
                {l.role === "assistant" &&
                (l.go?.length || (i === lines.length - 1 && l.ask?.length)) ? (
                  <div className="-mt-1 flex max-w-[88%] flex-wrap gap-2 self-start">
                    {l.go?.map((g) => {
                      const Icon = PAGE[g].icon;
                      return (
                        <Link
                          key={g}
                          href={PAGE[g].href}
                          className={cn(
                            "flex h-9 items-center gap-2 rounded-full border pr-3 pl-3.5 text-[13.5px] font-semibold text-ink hover:brightness-125",
                            PAGE[g].tint,
                          )}
                        >
                          <Icon className={cn("size-4", PAGE[g].ink)} />
                          {PAGE[g].label}
                          <ArrowUpRight className={cn("size-4", PAGE[g].ink)} />
                        </Link>
                      );
                    })}
                    {i === lines.length - 1 &&
                      !busy &&
                      l.ask?.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => say(q)}
                          className={cn(
                            bubble,
                            "h-9 cursor-pointer rounded-full px-3.5 text-[13.5px] text-ink hover:bg-white/[0.12]",
                          )}
                        >
                          {q}
                        </button>
                      ))}
                  </div>
                ) : null}
              </Fragment>
            ))}
            {busy && <Digging first={lines.length <= 1} />}
            {failed && (
              <div className="flex flex-wrap items-center gap-3 self-start">
                <p className="text-[14px] text-terracotta">{failed}</p>
                <button
                  type="button"
                  onClick={() => void send(lines)}
                  className={cn(outline, "h-9 rounded-full px-3")}
                >
                  Try again
                </button>
              </div>
            )}
          </>
        )}
        <div ref={end} />
      </div>

      {ready && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className={cn(
            glass,
            "sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] mt-4 flex items-end gap-2 rounded-[28px] p-2 pl-5 md:bottom-5",
          )}
        >
          <label htmlFor="ask" className="sr-only">
            Ask about the lounge
          </label>
          <textarea
            id="ask"
            rows={1}
            value={draft}
            maxLength={2000}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Ask about stays, money, reminders, leads"
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-[15px] text-ink outline-none [field-sizing:content] placeholder:text-ink-soft/70"
          />
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            aria-label="Send"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-sunflower text-[#171717] disabled:cursor-default disabled:opacity-40"
          >
            <ArrowUp className="size-5" strokeWidth={2.25} />
          </button>
        </form>
      )}
    </main>
  );
}
