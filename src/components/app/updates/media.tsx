"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { useMutation } from "convex/react";
import { Camera, Images, Play, RotateCw, Video, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  kindOf,
  prepare,
  sizeText,
  type MediaKind,
  type SentMedia,
} from "@/lib/media";
import { cn } from "@/lib/utils";

export const MAX_ITEMS = 6;

type Item = {
  key: string;
  kind: MediaKind;
  file: File;
  preview: string;
  before: number;
  after?: number;
  state: "shrinking" | "uploading" | "ready" | "failed";
  progress: number;
  error?: string;
};

type Job = {
  ctrl: AbortController;
  promise: Promise<SentMedia>;
  ids: Id<"_storage">[];
};

const message = (err: unknown) =>
  err instanceof Error && err.message
    ? err.message
    : "Couldn't get that ready. Try again.";

/**
 * Picked photos and videos. Each one starts shrinking and uploading the
 * moment it's picked. `collect` waits for whatever is still going.
 */
export function useMediaTray() {
  const uploadUrl = useMutation(api.media.uploadUrl);
  const discard = useMutation(api.media.discard);
  const [items, setItems] = useState<Item[]>([]);
  const jobs = useRef(new Map<string, Job>());

  const patch = useCallback(
    (key: string, p: Partial<Item>) =>
      setItems((list) => list.map((i) => (i.key === key ? { ...i, ...p } : i))),
    [],
  );

  const start = useCallback(
    (key: string, file: File, kind: MediaKind) => {
      const ctrl = new AbortController();
      const job: Job = {
        ctrl,
        ids: [],
        promise: Promise.resolve(null as never),
      };
      job.promise = prepare(file, kind, {
        uploadUrl: () => uploadUrl({}),
        signal: ctrl.signal,
        uploaded: (id) => job.ids.push(id),
        onStage: (state, after) =>
          patch(key, after === undefined ? { state } : { state, after }),
        onProgress: (progress) => patch(key, { progress }),
      });
      job.promise.then(
        () => patch(key, { state: "ready", progress: 1 }),
        (err) => {
          if (ctrl.signal.aborted) return;
          patch(key, { state: "failed", error: message(err) });
        },
      );
      jobs.current.set(key, job);
    },
    [patch, uploadUrl],
  );

  const add = useCallback(
    (files: File[], room: number) => {
      const picked: Item[] = [];
      for (const file of files) {
        const kind = kindOf(file);
        if (!kind) {
          toast.error("That file isn't a photo or a video.");
          continue;
        }
        if (picked.length >= room) {
          toast(`${MAX_ITEMS} photos or videos at a time.`);
          break;
        }
        const key = crypto.randomUUID();
        picked.push({
          key,
          kind,
          file,
          preview: URL.createObjectURL(file),
          before: file.size,
          state: "shrinking",
          progress: 0,
        });
        start(key, file, kind);
      }
      if (picked.length) setItems((list) => [...list, ...picked]);
    },
    [start],
  );

  const drop = useCallback(
    (key: string) => {
      const job = jobs.current.get(key);
      jobs.current.delete(key);
      if (job) {
        job.ctrl.abort();
        // Anything already uploaded is thrown away, once the job settles.
        void job.promise
          .catch(() => undefined)
          .finally(() => {
            for (const id of job.ids)
              void discard({ storageId: id }).catch(() => undefined);
          });
      }
      setItems((list) => {
        const gone = list.find((i) => i.key === key);
        if (gone) URL.revokeObjectURL(gone.preview);
        return list.filter((i) => i.key !== key);
      });
    },
    [discard],
  );

  const retry = useCallback(
    (key: string) => {
      const item = items.find((i) => i.key === key);
      if (!item) return;
      patch(key, { state: "shrinking", progress: 0, error: undefined });
      start(key, item.file, item.kind);
    },
    [items, patch, start],
  );

  /** Every file's upload, in order. Throws if one failed. */
  const collect = useCallback(async () => {
    return Promise.all(items.map((i) => jobs.current.get(i.key)!.promise));
  }, [items]);

  /** After sending: let go of the previews but keep the files. */
  const clear = useCallback(() => {
    setItems((list) => {
      for (const i of list) URL.revokeObjectURL(i.preview);
      return [];
    });
    jobs.current.clear();
  }, []);

  // Leaving the pet with files still unsent throws them away.
  useEffect(() => {
    const live = jobs.current;
    return () => {
      for (const [key, job] of live) {
        job.ctrl.abort();
        void job.promise
          .catch(() => undefined)
          .finally(() => {
            for (const id of job.ids)
              void discard({ storageId: id }).catch(() => undefined);
          });
        live.delete(key);
      }
    };
  }, [discard]);

  return { items, add, drop, retry, collect, clear };
}

export type Tray = ReturnType<typeof useMediaTray>;

/** Camera buttons, then the picked files with their progress. */
export function MediaPicker({
  tray,
  disabled,
}: {
  tray: Tray;
  disabled?: boolean;
}) {
  const photo = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const room = MAX_ITEMS - tray.items.length;
  const full = room <= 0;

  const picked = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    tray.add(files, room);
  };

  const big =
    "flex h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-surface text-[15px] font-semibold text-ink transition-colors hover:bg-surface-2 active:translate-y-px disabled:cursor-default disabled:opacity-40";

  return (
    <div>
      <p className="mb-2 text-[13.5px] font-medium text-ink">
        Photos and videos
      </p>
      <div className="grid grid-cols-2 gap-2 sm:max-w-[460px]">
        <button
          type="button"
          disabled={disabled || full}
          onClick={() => photo.current?.click()}
          className={big}
        >
          <Camera className="size-5 text-sunflower" />
          Photo
        </button>
        <button
          type="button"
          disabled={disabled || full}
          onClick={() => video.current?.click()}
          className={big}
        >
          <Video className="size-5 text-sunflower" />
          Video
        </button>
      </div>
      <button
        type="button"
        disabled={disabled || full}
        onClick={() => gallery.current?.click()}
        className="mt-1 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-1 text-[13.5px] font-medium text-ink-soft transition-colors hover:text-ink disabled:cursor-default disabled:opacity-40"
      >
        <Images className="size-4" />
        Pick from gallery
      </button>
      <input
        ref={photo}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={picked}
      />
      <input
        ref={video}
        type="file"
        accept="video/*"
        capture="environment"
        hidden
        onChange={picked}
      />
      <input
        ref={gallery}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={picked}
      />

      {tray.items.length > 0 && (
        <ul className="mt-3 grid grid-cols-3 gap-2 sm:max-w-[460px]">
          {tray.items.map((i) => (
            <Tile
              key={i.key}
              item={i}
              onDrop={() => tray.drop(i.key)}
              onRetry={() => tray.retry(i.key)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function Tile({
  item,
  onDrop,
  onRetry,
}: {
  item: Item;
  onDrop: () => void;
  onRetry: () => void;
}) {
  const busy = item.state === "shrinking" || item.state === "uploading";
  return (
    <li className="min-w-0">
      <div className="relative aspect-square overflow-hidden rounded-xl bg-surface-2">
        {item.kind === "photo" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.preview}
            alt=""
            className="size-full object-cover"
            draggable={false}
          />
        ) : (
          <video
            src={`${item.preview}#t=0.1`}
            muted
            playsInline
            preload="metadata"
            className="size-full object-cover"
          />
        )}
        {item.kind === "video" && !busy && item.state !== "failed" && (
          <Play className="absolute bottom-2 left-2 size-4 fill-white text-white drop-shadow" />
        )}
        {busy && <div className="absolute inset-0 bg-black/35" />}
        {busy && (
          <div className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-sunflower transition-[width] duration-200"
              style={{
                width: `${Math.max(4, Math.round(item.progress * 100))}%`,
              }}
            />
          </div>
        )}
        {item.state === "failed" && (
          <button
            type="button"
            onClick={onRetry}
            className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-1 bg-black/60 px-2 text-center text-[12px] font-medium text-white"
          >
            <RotateCw className="size-4" />
            Try again
          </button>
        )}
        <button
          type="button"
          onClick={onDrop}
          aria-label="Take this off"
          className="absolute top-1.5 right-1.5 grid size-7 cursor-pointer place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
        >
          <X className="size-4" />
        </button>
      </div>
      <p
        className={cn(
          "mt-1 h-4 truncate text-[11px] tabular-nums",
          item.state === "failed" ? "text-terracotta" : "text-ink-soft",
        )}
        title={item.error}
      >
        {item.state === "failed"
          ? item.error
          : item.after !== undefined
            ? `${sizeText(item.before)} to ${sizeText(item.after)}`
            : item.kind === "video"
              ? "Shrinking"
              : ""}
      </p>
    </li>
  );
}

type Shown = {
  kind: MediaKind;
  url: string | null;
  posterUrl: string | null;
  width: number;
  height: number;
};

/** Small squares of what went out. Tap one to see it big. */
export function SentThumbs({ media }: { media: Shown[] }) {
  const [open, setOpen] = useState<Shown | null>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  if (media.length === 0) return null;
  return (
    <>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {media.map((m, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={!m.url}
              onClick={() => setOpen(m)}
              aria-label={m.kind === "photo" ? "Open photo" : "Play video"}
              className="relative block size-16 cursor-pointer overflow-hidden rounded-lg bg-surface-2 disabled:cursor-default"
            >
              {(m.kind === "photo" ? m.url : m.posterUrl) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={(m.kind === "photo" ? m.url : m.posterUrl)!}
                  alt=""
                  loading="lazy"
                  draggable={false}
                  className="size-full object-cover"
                />
              )}
              {m.kind === "video" && (
                <Play className="absolute inset-0 m-auto size-5 fill-white text-white drop-shadow" />
              )}
            </button>
          </li>
        ))}
      </ul>
      {open?.url && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setOpen(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 pt-[calc(env(safe-area-inset-top)+16px)]"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={() => setOpen(null)}
            className="absolute top-[calc(env(safe-area-inset-top)+12px)] right-3 grid size-10 cursor-pointer place-items-center rounded-full bg-white/10 text-white"
          >
            <X className="size-5" />
          </button>
          {open.kind === "photo" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={open.url}
              alt=""
              draggable={false}
              onClick={(e) => e.stopPropagation()}
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          ) : (
            <video
              src={open.url}
              poster={open.posterUrl ?? undefined}
              controls
              autoPlay
              playsInline
              onClick={(e) => e.stopPropagation()}
              className="max-h-full max-w-full rounded-lg"
            />
          )}
        </div>
      )}
    </>
  );
}
