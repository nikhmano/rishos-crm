"use client";

import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { Camera, Loader2, Video } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorText } from "@/lib/convex-error";
import { kindOf, prepare } from "@/lib/media";
import { cn } from "@/lib/utils";
import { primary, quiet } from "../enquiries/shared";

export type MediaAsk = {
  bookingId: Id<"bookings">;
  petId: Id<"pets">;
  /** Every pet in the photo, when it's more than the one. */
  petIds?: Id<"pets">[];
  petName: string;
  date: string;
  slot: string; // "Breakfast + meds"
  kind: "photo" | "video";
  /** Tag on the update the parent sees. */
  tag?: "Walk" | "Meal" | "Playtime";
};

/**
 * Shown right after someone ticks a slot that needs a photo or video: opens
 * the phone's camera, and sends what they shoot to the parent as an update.
 */
export function MediaAskDialog({
  ask,
  onClose,
  title,
  description,
}: {
  ask: MediaAsk | null;
  onClose: () => void;
  /** In place of "Take a photo of Bruno". */
  title?: string;
  /** In place of "Breakfast is ticked. The photo goes straight to...". */
  description?: string;
}) {
  const uploadUrl = useMutation(api.media.uploadUrl);
  const send = useMutation(api.updates.send);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const video = ask?.kind === "video";
  const Icon = video ? Video : Camera;

  async function picked(file: File | undefined) {
    if (!ask || !file) return;
    const kind = kindOf(file);
    if (!kind) {
      toast.error("That isn't a photo or a video.");
      return;
    }
    setBusy(0);
    try {
      const media = await prepare(file, kind, {
        uploadUrl: () => uploadUrl({}),
        onProgress: (p) => setBusy(p),
      });
      await send({
        bookingId: ask.bookingId,
        petIds: ask.petIds ?? [ask.petId],
        date: ask.date,
        tags: ask.tag ? [ask.tag] : [],
        message: "",
        media: [media],
      });
      toast.success(
        `${kind === "video" ? "Video" : "Photo"} sent to ${ask.petName}'s parent`,
      );
      setBusy(null);
      onClose();
    } catch (err) {
      toast.error(errorText(err));
      setBusy(null);
    }
  }

  return (
    <Dialog
      open={ask !== null}
      onOpenChange={(open) => {
        if (!open && busy === null) onClose();
      }}
    >
      <DialogContent className="max-w-[400px] gap-0 border-line bg-app p-6">
        <div className="grid size-12 place-items-center rounded-2xl bg-sunflower/15 text-sunflower">
          <Icon className="size-6" strokeWidth={1.75} />
        </div>
        <DialogTitle className="mt-4 font-heading text-[20px] font-semibold tracking-[-0.02em] text-ink">
          {title ??
            `${video ? "Take a short video" : "Take a photo"} of ${ask?.petName}`}
        </DialogTitle>
        <DialogDescription className="mt-1.5 text-[14px] leading-relaxed text-ink-soft">
          {description ?? (
            <>
              {ask?.slot} is ticked. The {video ? "video" : "photo"} goes
              straight to {ask?.petName}&rsquo;s parent.
              {video && " Keep it under a minute."}
            </>
          )}
        </DialogDescription>

        <input
          ref={input}
          type="file"
          className="hidden"
          accept={video ? "video/*" : "image/*"}
          capture="environment"
          onChange={(e) => {
            void picked(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        <div className="mt-6 grid gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => input.current?.click()}
            className={cn(primary, "h-11 w-full")}
          >
            {busy !== null ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Sending {Math.round(busy * 100)}%
              </>
            ) : (
              <>
                <Icon className="size-4" strokeWidth={2} />
                {video ? "Record video" : "Take photo"}
              </>
            )}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={onClose}
            className={cn(quiet, "h-10 w-full")}
          >
            Not now
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
