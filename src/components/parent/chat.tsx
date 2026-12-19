"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ChevronLeft, Play, Send } from "lucide-react";
import { toast } from "sonner";
import { AnimatePresence } from "motion/react";
import {
  TypingBubble,
  useStillTyping,
  useTypingPing,
} from "@/components/chat/typing";
import { api } from "@/convex/_generated/api";
import { clockTime, relativeDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer } from "./bits";
import { Viewer } from "./feed";

type Item = FunctionReturnType<typeof api.chat.mine>["items"][number];
type Team = Extract<Item, { kind: "team" }>;

const STEP = 40;
const istDay = (t: number) =>
  new Date(t + 330 * 60_000).toISOString().slice(0, 10);

/**
 * The parent's chat with the team: every photo, video and note the team sent,
 * the parent's own replies, and a box to write back. Newest at the bottom.
 */
export function ParentChat() {
  const [now] = useState(today);
  const [limit, setLimit] = useState(STEP);
  const data = useQuery(api.chat.mine, { limit });
  const send = useMutation(api.chat.parentSend);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const ping = useMutation(api.typing.parent);
  useTypingPing(text, (on) => ping({ on }));
  const team = useQuery(api.typing.teamState);
  const typing = useStillTyping(team?.until);
  // Keep the dots in view when they appear.
  useEffect(() => {
    const el = box.current;
    if (typing && el) el.scrollTo({ top: el.scrollHeight });
  }, [typing]);

  // The cursor is in the message box as soon as the chat opens.
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  const lastAt = data?.items.at(-1)?.at ?? 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastAt]);

  async function go() {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try {
      await send({ text: t });
      setText("");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message.replace(/^.*ConvexError: /, "")
          : "Couldn't send that.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mt-3 flex h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-7rem)] flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line pb-3">
        <Link
          href="/pet"
          aria-label="Back"
          className="grid size-10 place-items-center rounded-xl text-ink-soft hover:bg-surface-2 hover:text-ink"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div>
          <h1 className="font-heading text-[20px] leading-tight font-semibold tracking-[-0.02em] text-ink">
            Chat with the team
          </h1>
          <p className="text-[13px] text-ink-soft">
            We usually reply within the hour.
          </p>
        </div>
      </div>

      <div
        ref={box}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-4"
      >
        {data === undefined ? (
          <div className="grid gap-3">
            <Shimmer className="h-14 w-2/3" />
            <Shimmer className="ml-auto h-12 w-1/2" />
          </div>
        ) : data.items.length === 0 ? (
          <p className="py-10 text-center text-[15px] leading-relaxed text-ink-soft">
            Ask us anything about your pet&rsquo;s stay. Photos and notes from
            the team show up here too.
          </p>
        ) : (
          <ol className="grid gap-2">
            {data.more && (
              <li className="pb-2 text-center">
                <button
                  type="button"
                  onClick={() => setLimit((n) => n + STEP)}
                  className="h-9 cursor-pointer rounded-xl px-3 text-[14px] text-ink-soft hover:bg-surface-2"
                >
                  Show earlier messages
                </button>
              </li>
            )}
            {data.items.map((m, i) => {
              const prev = data.items[i - 1];
              const day = istDay(m.at);
              const team = m.kind === "team";
              return (
                <li key={m._id}>
                  {(!prev || istDay(prev.at) !== day) && (
                    <p className="py-3 text-center text-[12.5px] font-medium text-ink-soft">
                      {relativeDay(day, now)}
                    </p>
                  )}
                  <div
                    className={cn(
                      "flex flex-col",
                      team ? "items-start" : "items-end",
                    )}
                  >
                    <div
                      className={cn(
                        "max-w-[85%] rounded-[20px] px-4 py-2.5 text-[15.5px] leading-relaxed whitespace-pre-line",
                        team
                          ? "rounded-bl-md border border-line bg-surface text-ink"
                          : "rounded-br-md bg-[#f2c230] text-[#1d1a10]",
                      )}
                    >
                      {m.text}
                      {team && m.media.length > 0 && (
                        <ChatMedia media={m.media} onOpen={setPhoto} />
                      )}
                    </div>
                    <p className="mt-1 px-1 text-[12px] text-ink-soft tabular-nums">
                      {team ? `${m.from}, ` : ""}
                      {clockTime(m.at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <AnimatePresence>
          {typing && team && (
            <TypingBubble key="typing" name={team.name} className="mt-2" />
          )}
        </AnimatePresence>
      </div>

      <div className="flex shrink-0 items-end gap-2 border-t border-line pt-3">
        <textarea
          ref={input}
          rows={1}
          // Enter sends. Shift and Enter starts a new line.
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing)
              return;
            e.preventDefault();
            void go();
          }}
          enterKeyHint="send"
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write to the team"
          aria-label="Message"
          className="max-h-32 min-h-12 flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-3 text-[16px] leading-snug text-ink outline-none [field-sizing:content] placeholder:text-ink-soft focus:border-[#f2c230]"
        />
        <button
          type="button"
          onClick={() => void go()}
          disabled={busy || !text.trim()}
          aria-label="Send"
          className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-2xl bg-[#f2c230] text-[#1d1a10] disabled:opacity-50"
        >
          <Send className="size-5" />
        </button>
      </div>
      {photo && (
        <Viewer
          media={{ url: photo } as never}
          onClose={() => setPhoto(null)}
        />
      )}
    </main>
  );
}

function ChatMedia({
  media,
  onOpen,
}: {
  media: Team["media"];
  onOpen: (url: string) => void;
}) {
  return (
    <div
      className={cn(
        "mt-2 grid gap-1.5",
        media.length === 1 ? "grid-cols-1" : "grid-cols-2",
      )}
    >
      {media.map((m, i) =>
        m.kind === "video" ? (
          <video
            key={i}
            src={m.url ?? undefined}
            poster={m.posterUrl ?? undefined}
            controls
            playsInline
            preload="metadata"
            className="aspect-square w-full rounded-2xl bg-surface-2 object-cover"
          />
        ) : (
          <button
            key={i}
            type="button"
            onClick={() => m.url && onOpen(m.url)}
            aria-label="Open photo"
            className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-2xl bg-surface-2"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={m.url ?? ""}
              alt=""
              loading="lazy"
              className="size-full object-cover"
            />
            {m.kind !== "photo" && (
              <Play className="absolute inset-0 m-auto size-6 fill-white text-white" />
            )}
          </button>
        ),
      )}
    </div>
  );
}
