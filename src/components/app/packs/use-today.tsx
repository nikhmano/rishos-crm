"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { cn } from "@/lib/utils";
import { outline, primary } from "../enquiries/shared";
import type { Sale } from "./shared";

/** "Use today" for a pack that can be used, "Used today" once it is. */
export function UseToday({
  s,
  wide = false,
}: {
  s: Pick<Sale, "_id" | "status" | "usedToday" | "pet">;
  wide?: boolean;
}) {
  const count = useMutation(api.packs.use);
  const undo = useMutation(api.packs.undoUse);
  const [busy, setBusy] = useState(false);

  if (s.status !== "active") return null;
  if (s.usedToday)
    return (
      <span
        className={cn(
          "inline-flex h-9 items-center gap-1.5 text-[13.5px] font-medium text-lawn",
          wide && "h-10",
        )}
      >
        <Check className="size-4" />
        Used today
      </span>
    );

  const go = async () => {
    setBusy(true);
    try {
      const r = await count({ saleId: s._id });
      toast(
        `${s.pet}: ${r.left === 0 ? "that was the last session" : `${r.left} left`}`,
        {
          action: {
            label: "Undo",
            onClick: () =>
              void undo({ saleId: s._id }).catch((err) =>
                toast.error(errorText(err)),
              ),
          },
        },
      );
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={go}
      className={
        wide
          ? primary
          : cn(outline, "hover:border-sunflower/60 hover:text-sunflower")
      }
    >
      Use today
    </button>
  );
}
