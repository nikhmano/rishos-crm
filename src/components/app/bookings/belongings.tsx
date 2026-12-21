"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Camera, Loader2, Package, X } from "lucide-react";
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
import { prepare } from "@/lib/media";
import { cn } from "@/lib/utils";
import { field } from "../kit";
import { primary } from "../enquiries/shared";

export type BelongingsFor = {
  bookingId: Id<"bookings">;
  petId: Id<"pets">;
  petName: string;
};

/**
 * What the pet came with: a photo and a name for each thing, so the bed,
 * toys and leash all go home with them.
 */
export function BelongingsDialog({
  open,
  onClose,
}: {
  open: BelongingsFor | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={open !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[460px] gap-0 border-line bg-app p-6">
        {open && <Body {...open} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ bookingId, petId, petName }: BelongingsFor) {
  const items = useQuery(api.belongings.list, { bookingId, petId });
  const add = useMutation(api.belongings.add);
  const remove = useMutation(api.belongings.remove);
  const uploadUrl = useMutation(api.media.uploadUrl);
  const camera = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(file?: File) {
    setBusy(true);
    try {
      const photo = file
        ? await prepare(file, "photo", { uploadUrl: () => uploadUrl({}) })
        : undefined;
      await add({ bookingId, petId, name, photoId: photo?.storageId });
      setName("");
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }

  return (
    <>
      <div className="grid size-12 place-items-center rounded-2xl bg-sunflower/15 text-sunflower">
        <Package className="size-6" strokeWidth={1.75} />
      </div>
      <DialogTitle className="mt-4 font-heading text-[20px] font-semibold tracking-[-0.02em] text-ink">
        What {petName} came with
      </DialogTitle>
      <DialogDescription className="mt-1.5 text-[14px] text-ink-soft">
        Name it and take a photo, so it all goes home at check-out.
      </DialogDescription>

      <div className="mt-5 flex gap-2">
        <input
          aria-label="Item"
          className={cn(field, "flex-1")}
          placeholder="Bed, toy, leash, food"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void save(f);
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => camera.current?.click()}
          className={cn(primary, "h-11")}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Camera className="size-4" strokeWidth={2} />
          )}
          Photo
        </button>
      </div>
      {name.trim() && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="mt-2 cursor-pointer self-start text-[13px] text-ink-soft hover:text-ink"
        >
          Add without a photo
        </button>
      )}

      <ul className="mt-5 grid max-h-[46vh] grid-cols-3 gap-2.5 overflow-y-auto">
        {(items ?? []).map((x) => (
          <li
            key={x.id}
            className="group relative overflow-hidden rounded-xl bg-surface-2"
          >
            {x.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={x.photoUrl}
                alt={x.name}
                className="aspect-square w-full object-cover"
              />
            ) : (
              <div className="grid aspect-square place-items-center text-ink-soft">
                <Package className="size-6" strokeWidth={1.5} />
              </div>
            )}
            <p className="truncate px-2 py-1.5 text-[12.5px] text-ink">
              {x.name}
            </p>
            <button
              type="button"
              aria-label={`Remove ${x.name}`}
              onClick={() =>
                void remove({ bookingId, id: x.id }).catch((e: unknown) =>
                  toast.error(errorText(e)),
                )
              }
              className="absolute top-1.5 right-1.5 grid size-7 cursor-pointer place-items-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
            >
              <X className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      {items?.length === 0 && (
        <p className="mt-1 text-[13.5px] text-ink-soft">Nothing noted yet.</p>
      )}
    </>
  );
}
