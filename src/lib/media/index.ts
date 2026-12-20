// Photos and videos for pet updates: shrink on the phone, then upload to
// Convex storage. The screen starts this the moment a file is picked, so it
// runs while the person is still typing.

import type { Id } from "@/convex/_generated/dataModel";
import { shrinkPhoto } from "./photo";
import { shrinkVideo } from "./video";

export { shrinkPhoto, PHOTO_EDGE } from "./photo";
export { shrinkVideo, TooBig, MAX_SECONDS, MAX_VIDEO_BYTES } from "./video";

export type MediaKind = "photo" | "video";

/** What updates.send takes for one file. */
export type SentMedia = {
  storageId: Id<"_storage">;
  kind: MediaKind;
  width: number;
  height: number;
  bytes: number;
  durationS?: number;
  posterId?: Id<"_storage">;
};

export const kindOf = (file: File): MediaKind | null =>
  file.type.startsWith("image/")
    ? "photo"
    : file.type.startsWith("video/")
      ? "video"
      : /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)
        ? "photo"
        : /\.(mp4|mov|m4v|webm|3gp)$/i.test(file.name)
          ? "video"
          : null;

/** "3.4 MB", "140 KB". */
export function sizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Posts one file to a Convex upload address, with progress. */
export function upload(
  url: string,
  blob: Blob,
  type: string,
  {
    onProgress,
    signal,
  }: { onProgress?: (p: number) => void; signal?: AbortSignal } = {},
): Promise<Id<"_storage">> {
  return new Promise((done, fail) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", type);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      const id = (xhr.response as { storageId?: string } | null)?.storageId;
      if (xhr.status >= 200 && xhr.status < 300 && id)
        done(id as Id<"_storage">);
      else fail(new Error("Upload failed. Check the signal and try again."));
    };
    xhr.onerror = () =>
      fail(new Error("Upload failed. Check the signal and try again."));
    xhr.onabort = () => fail(new DOMException("Stopped", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(blob);
  });
}

export type Stage = "shrinking" | "uploading";

/**
 * Shrinks and uploads one picked file. Progress runs 0 to 1 across both
 * steps. `uploaded` gets every storage id as soon as it exists, so a file
 * taken off later can be thrown away.
 */
export async function prepare(
  file: File,
  kind: MediaKind,
  {
    uploadUrl,
    onStage,
    onProgress,
    uploaded,
    signal,
  }: {
    uploadUrl: () => Promise<string>;
    onStage?: (stage: Stage, shrunkBytes?: number) => void;
    onProgress?: (p: number) => void;
    uploaded?: (id: Id<"_storage">) => void;
    signal?: AbortSignal;
  },
): Promise<SentMedia> {
  onStage?.("shrinking");
  // Ask for the upload addresses while the file shrinks.
  const urls = [uploadUrl(), kind === "video" ? uploadUrl() : null] as const;

  if (kind === "photo") {
    const photo = await shrinkPhoto(file);
    signal?.throwIfAborted();
    onProgress?.(0.3);
    onStage?.("uploading", photo.blob.size);
    const storageId = await upload(
      await urls[0],
      photo.blob,
      photo.blob.type || "image/jpeg",
      {
        signal,
        onProgress: (p) => onProgress?.(0.3 + p * 0.7),
      },
    );
    uploaded?.(storageId);
    return {
      storageId,
      kind,
      width: photo.width,
      height: photo.height,
      bytes: photo.blob.size,
    };
  }

  // Shrinking a video is most of the work; uploading ~1 MB a minute is quick.
  const video = await shrinkVideo(file, {
    signal,
    onProgress: (p) => onProgress?.(p * 0.75),
  });
  signal?.throwIfAborted();
  onStage?.("uploading", video.blob.size);
  const [storageId, posterId] = await Promise.all([
    upload(await urls[0], video.blob, video.blob.type || "video/mp4", {
      signal,
      onProgress: (p) => onProgress?.(0.75 + p * 0.25),
    }).then((id) => (uploaded?.(id), id)),
    video.poster && urls[1]
      ? upload(
          await urls[1],
          video.poster.blob,
          video.poster.blob.type || "image/jpeg",
          { signal },
        ).then((id) => (uploaded?.(id), id))
      : Promise.resolve(undefined),
  ]);
  return {
    storageId,
    kind,
    width: video.width,
    height: video.height,
    bytes: video.blob.size,
    durationS: video.durationS,
    posterId,
  };
}
