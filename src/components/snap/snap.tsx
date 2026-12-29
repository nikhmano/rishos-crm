"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Camera, Check } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { kindOf, prepare } from "@/lib/media";
import { shrinkPhoto } from "@/lib/media/photo";

/** The phone's side of the desk QR code: open the camera, take one photo. */
export function Snap({ token }: { token: string }) {
  const info = useQuery(api.desk.snap, { token });
  const uploadUrl = useMutation(api.desk.snapUploadUrl);
  const save = useMutation(api.desk.snapSave);
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  async function send(file: File | undefined) {
    if (!file) return;
    if (info?.slot && kindOf(file) !== info.kind)
      return setError(`This needs a ${info.kind}.`);
    setState("busy");
    setError("");
    try {
      if (info?.slot) {
        // A schedule slot: photo or video, sent whole to the parent's app.
        const media = await prepare(file, info.kind, {
          uploadUrl: () => uploadUrl({ token }),
        });
        await save({ token, photoId: media.storageId, media });
      } else {
        const { blob } = await shrinkPhoto(file);
        const res = await fetch(await uploadUrl({ token }), {
          method: "POST",
          headers: { "Content-Type": blob.type },
          body: blob,
        });
        if (!res.ok) throw new Error("The photo didn't upload. Try again.");
        const { storageId } = await res.json();
        await save({ token, photoId: storageId });
      }
      setState("done");
    } catch (err) {
      setError(errorText(err));
      setState("idle");
    }
  }

  return (
    <main className="grid min-h-[100dvh] place-items-center bg-app px-6 text-center text-ink">
      {state === "done" ? (
        <div>
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-lawn text-white">
            <Check className="size-8" strokeWidth={2.5} />
          </span>
          <p className="mt-5 font-heading text-[24px] font-semibold">
            {info?.kind === "video" ? "Video sent" : "Photo sent"}
          </p>
          <p className="mt-1.5 text-[15px] text-ink-soft">
            {info?.slot
              ? "It went to the parent and the slot is ticked. You can close this page."
              : "It is on the computer now. You can close this page."}
          </p>
        </div>
      ) : info === undefined ? (
        <p className="text-ink-soft">Opening…</p>
      ) : info === null ? (
        <div>
          <p className="font-heading text-[22px] font-semibold">
            This code has expired
          </p>
          <p className="mt-1.5 text-[15px] text-ink-soft">
            Ask for a new one at the desk and scan it again.
          </p>
        </div>
      ) : (
        <div className="w-full max-w-sm">
          <p className="font-hand text-[26px] leading-none text-sunflower">
            {info.slot
              ? info.slot.toLowerCase()
              : info.at === "in"
                ? "checking in"
                : "going home"}
          </p>
          <p className="mt-2 font-heading text-[28px] leading-tight font-semibold">
            {info.kind === "video"
              ? "Record a short video of"
              : "Take a photo of"}{" "}
            {info.pet}
          </p>
          <input
            ref={input}
            type="file"
            accept={info.kind === "video" ? "video/*" : "image/*"}
            capture="environment"
            className="hidden"
            onChange={(e) => void send(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={state === "busy"}
            onClick={() => input.current?.click()}
            className="mt-8 inline-flex h-14 w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-sunflower text-[17px] font-semibold text-black disabled:opacity-60"
          >
            <Camera className="size-5" />
            {state === "busy" ? "Sending…" : "Open camera"}
          </button>
          {error && (
            <p className="mt-4 text-[14.5px] text-terracotta">{error}</p>
          )}
        </div>
      )}
    </main>
  );
}
