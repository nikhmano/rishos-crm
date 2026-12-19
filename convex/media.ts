import { ConvexError, v } from "convex/values";
import { mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireStaff } from "./lib/auth";
import { addDays, todayIst } from "./lib/dates";

// Photos and videos the team sends to pet parents with an update. The phone
// shrinks them before upload (see src/lib/media); these limits are the
// backstop for anything that slips through.

export const MAX_ITEMS = 6;
export const MAX_PHOTO_BYTES = 600 * 1024;
export const MAX_VIDEO_BYTES = 12 * 1024 * 1024;

type Media = NonNullable<Doc<"petUpdates">["media"]>[number];

/** A short-lived address the phone posts one file to. */
export const uploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Throws away a file someone uploaded and then took off before sending.
 * Only fresh files that no update uses yet, so this can't unsend anything.
 */
export const discard = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }) => {
    await requireStaff(ctx);
    const meta = await ctx.db.system.get("_storage", storageId);
    if (!meta) return;
    if (Date.now() - meta._creationTime > 6 * 60 * 60 * 1000) return;
    if (await inUse(ctx, [storageId])) return;
    await ctx.storage.delete(storageId);
  },
});

/** True if any update from the last two days points at one of these files. */
async function inUse(ctx: QueryCtx, ids: Id<"_storage">[]) {
  const today = todayIst();
  const rows = await ctx.db
    .query("petUpdates")
    .withIndex("by_date", (q) => q.gte("date", addDays(today, -1)))
    .take(2000);
  const want = new Set<string>(ids);
  return rows.some((u) =>
    (u.media ?? []).some(
      (m) => want.has(m.storageId) || (m.posterId && want.has(m.posterId)),
    ),
  );
}

const isWhole = (n: number) => Number.isInteger(n) && n > 0 && n <= 10_000;

/**
 * Checks what the phone says it uploaded against what storage really holds.
 * Sizes come from storage, not from the phone.
 */
export async function checkMedia(
  ctx: MutationCtx,
  media: Media[],
): Promise<Media[]> {
  if (media.length > MAX_ITEMS)
    throw new ConvexError(`Send ${MAX_ITEMS} photos or videos at most.`);
  const seen = new Set<string>();
  const out: Media[] = [];
  for (const m of media) {
    for (const id of [m.storageId, m.posterId]) {
      if (!id) continue;
      if (seen.has(id))
        throw new ConvexError("The same file is in there twice.");
      seen.add(id);
    }
    if (!isWhole(m.width) || !isWhole(m.height))
      throw new ConvexError(
        "One of the files looks broken. Take it off and add it again.",
      );
    const meta = await ctx.db.system.get("_storage", m.storageId);
    if (!meta)
      throw new ConvexError(
        "One of the files didn't finish uploading. Add it again.",
      );
    const type = meta.contentType ?? "";
    if (m.kind === "photo") {
      if (!type.startsWith("image/"))
        throw new ConvexError("That photo isn't a picture.");
      if (meta.size > MAX_PHOTO_BYTES)
        throw new ConvexError("That photo is too big.");
      if (m.posterId || m.durationS !== undefined)
        throw new ConvexError(
          "One of the files looks broken. Take it off and add it again.",
        );
    } else {
      if (!type.startsWith("video/"))
        throw new ConvexError("That video isn't a video.");
      if (meta.size > MAX_VIDEO_BYTES)
        throw new ConvexError("That video is too big. Record a shorter one.");
      if (m.durationS !== undefined && !(m.durationS > 0 && m.durationS <= 600))
        throw new ConvexError("That video's length looks wrong.");
      if (m.posterId) {
        const poster = await ctx.db.system.get("_storage", m.posterId);
        if (
          !poster ||
          !(poster.contentType ?? "").startsWith("image/") ||
          poster.size > MAX_PHOTO_BYTES
        )
          throw new ConvexError(
            "One of the files looks broken. Take it off and add it again.",
          );
      }
    }
    out.push({ ...m, bytes: meta.size });
  }
  if (await inUse(ctx, [...seen] as Id<"_storage">[]))
    throw new ConvexError("One of these was already sent.");
  return out;
}

/** "Photo of Bruno", "2 photos and a video of Bruno and Coco". */
export function mediaLine(media: Media[], names: string): string {
  const photos = media.filter((m) => m.kind === "photo").length;
  const videos = media.length - photos;
  const part = (n: number, one: string, many: string) =>
    n === 0 ? "" : n === 1 ? one : `${n} ${many}`;
  const p = part(photos, "a photo", "photos");
  const vd = part(videos, "a video", "videos");
  const text = p && vd ? `${p} and ${vd}` : p || vd;
  const line = `${text} of ${names}`;
  // "a photo of Bruno" reads better as "Photo of Bruno" on its own.
  return line.replace(/^a /, "").replace(/^./, (c) => c.toUpperCase());
}

/** Links for the screen. Files that are gone come back without one. */
export async function withUrls(ctx: QueryCtx, media: Media[] | undefined) {
  return Promise.all(
    (media ?? []).map(async (m) => ({
      kind: m.kind,
      width: m.width,
      height: m.height,
      bytes: m.bytes,
      durationS: m.durationS,
      url: await ctx.storage.getUrl(m.storageId),
      posterUrl: m.posterId ? await ctx.storage.getUrl(m.posterId) : null,
    })),
  );
}

/** Deletes an update's files. Files already gone are skipped. */
export async function deleteMedia(
  ctx: MutationCtx,
  media: Media[] | undefined,
) {
  for (const m of media ?? []) {
    for (const id of [m.storageId, m.posterId]) {
      if (id && (await ctx.db.system.get("_storage", id)))
        await ctx.storage.delete(id);
    }
  }
}
