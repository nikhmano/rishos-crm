"use client";

import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { clockTime, relativeDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Heading, Shimmer, joinNames } from "./bits";

type Item = FunctionReturnType<typeof api.parent.feed>["items"][number];
type Media = Item["media"][number];

const STEP = 15;

/** Updates from the team, newest first. Live: a new one appears on its own. */
export function Feed({
  petId,
  title,
  empty,
  showPets = false,
}: {
  petId?: Id<"pets">;
  title: string;
  empty: string;
  showPets?: boolean;
}) {
  const [limit, setLimit] = useState(STEP);
  const data = useQuery(api.parent.feed, { limit, petId });
  // Keep the last page on screen while a longer one loads, so nothing jumps.
  const [shown, setShown] = useState(data);
  if (data !== undefined && data !== shown) setShown(data);
  const [open, setOpen] = useState<Media | null>(null);
  const [now] = useState(today);

  return (
    <section className="mt-10">
      <Heading>{title}</Heading>
      {shown === undefined ? (
        <div className="grid gap-3">
          <Shimmer className="h-28" />
          <Shimmer className="h-28" />
        </div>
      ) : shown.items.length === 0 ? (
        <p className="py-2 text-[15px] leading-relaxed text-ink-soft">
          {empty}
        </p>
      ) : (
        <ol className="grid gap-3">
          {shown.items.map((u) => (
            <li
              key={u._id}
              className="rounded-[22px] border border-line bg-surface p-4"
            >
              <div className="flex items-baseline justify-between gap-3 text-[13px] text-ink-soft">
                <span className="min-w-0 truncate">
                  {[
                    u.from && `From ${u.from}`,
                    showPets && u.pets.length > 0 && `for ${joinNames(u.pets)}`,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </span>
                <time
                  className="shrink-0 tabular-nums"
                  dateTime={new Date(u.at).toISOString()}
                >
                  {u.date === now
                    ? clockTime(u.at)
                    : `${relativeDay(u.date, now)}, ${clockTime(u.at)}`}
                </time>
              </div>
              <p className="mt-2 text-[15.5px] leading-relaxed whitespace-pre-line text-ink">
                {u.message}
              </p>
              {u.media.length > 0 && (
                <MediaGrid media={u.media} onOpen={setOpen} />
              )}
              {u.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {u.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-surface-2 px-2.5 py-1 text-[12px] font-medium text-ink-soft"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {shown?.more && (
        <button
          type="button"
          disabled={data === undefined}
          onClick={() => setLimit((n) => Math.min(n + STEP, 100))}
          className="mt-4 h-11 w-full cursor-pointer rounded-xl border border-line text-[14px] font-medium text-ink transition-colors hover:bg-surface-2 disabled:opacity-50"
        >
          {data === undefined ? "Loading..." : "Show older updates"}
        </button>
      )}
      {open && <Viewer media={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function MediaGrid({
  media,
  onOpen,
}: {
  media: Media[];
  onOpen: (m: Media) => void;
}) {
  const one = media.length === 1;
  return (
    <div
      className={cn("mt-3 grid gap-1.5", one ? "grid-cols-1" : "grid-cols-2")}
    >
      {media.map((m, i) =>
        m.kind === "video" ? (
          <video
            key={i}
            src={m.url}
            poster={m.poster}
            controls
            playsInline
            preload="metadata"
            className={cn(
              "w-full rounded-2xl bg-surface-2 object-cover",
              one ? "max-h-[70vh]" : "aspect-square",
            )}
            style={
              one ? { aspectRatio: `${m.width} / ${m.height}` } : undefined
            }
          />
        ) : (
          <button
            key={i}
            type="button"
            onClick={() => onOpen(m)}
            aria-label="Open photo"
            className={cn(
              "block w-full cursor-zoom-in overflow-hidden rounded-2xl bg-surface-2",
              !one && "aspect-square",
            )}
            style={
              one
                ? { aspectRatio: `${m.width} / ${m.height}`, maxHeight: "70vh" }
                : undefined
            }
          >
            {/* Already shrunk on the phone that took it; served straight from storage. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={m.url}
              alt=""
              loading="lazy"
              decoding="async"
              className="size-full object-cover"
            />
          </button>
        ),
      )}
    </div>
  );
}

/** A photo, full screen. Tap anywhere or the cross to close. */
export function Viewer({
  media,
  onClose,
}: {
  media: Media;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const body = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = body;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal
      aria-label="Photo"
      onClick={onClose}
      className="animate-in fade-in fixed inset-0 z-50 grid place-items-center bg-black/95 duration-200 motion-reduce:animate-none"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={media.url}
        alt=""
        className="max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-w-full object-contain"
      />
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute top-[calc(env(safe-area-inset-top)+0.75rem)] right-3 grid size-11 cursor-pointer place-items-center rounded-full bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/25"
      >
        <X className="size-5" />
      </button>
    </div>
  );
}
