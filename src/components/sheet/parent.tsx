"use client";

import { useState } from "react";
import Image from "next/image";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { Check } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { clockTime } from "@/lib/day";
import { cn } from "@/lib/utils";
import { primary } from "../app/enquiries/shared";
import { Shimmer } from "../app/kit";
import {
  SheetForm,
  useRecently,
  type SheetPatch,
  type SheetView,
} from "./form";

/** The pet parent's side: their private link, no sign-in. */
export function ParentSheet() {
  const { token } = useParams<{ token: string }>();
  const data = useQuery(api.sheets.byToken, { token });
  const save = useMutation(api.sheets.saveByToken);
  const send = useMutation(api.sheets.sendByToken);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [sending, setSending] = useState(false);
  const teamHere = useRecently(
    data?.sheet.editedBy === "team" ? data.sheet.editedAt : undefined,
  );

  const onSave = async (patch: SheetPatch) => {
    setPending((n) => n + 1);
    try {
      await save({ token, patch });
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending((n) => n - 1);
    }
  };

  const submit = async () => {
    setSending(true);
    try {
      // Let a box still being typed in save first.
      (document.activeElement as HTMLElement | null)?.blur();
      await new Promise((r) => setTimeout(r, 150));
      await send({ token });
      setError(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="min-h-[100dvh] bg-app text-ink">
      <header className="mx-auto flex h-16 max-w-[880px] items-center gap-2.5 px-5">
        <Image src="/brand/mark.png" alt="" width={28} height={28} priority />
        <span className="font-heading text-[15px] font-semibold tracking-[-0.01em]">
          Risho&rsquo;s Paw Lounge
        </span>
      </header>

      <div className="mx-auto max-w-[880px] px-5 pt-8 pb-24 sm:pt-12">
        {data === undefined ? (
          <div className="grid gap-4">
            <Shimmer className="h-10 w-72" />
            <Shimmer className="h-5 w-96 max-w-full" />
            <Shimmer className="mt-8 h-48 w-full" />
          </div>
        ) : data === null ? (
          <Gone />
        ) : (
          <Filled
            data={data}
            teamHere={teamHere}
            pending={pending}
            error={error}
            sending={sending}
            onSave={onSave}
            onSend={submit}
          />
        )}
      </div>
    </main>
  );
}

function Filled({
  data,
  teamHere,
  pending,
  error,
  sending,
  onSave,
  onSend,
}: {
  data: SheetView;
  teamHere: boolean;
  pending: number;
  error: string | null;
  sending: boolean;
  onSave: (patch: SheetPatch) => Promise<unknown>;
  onSend: () => void;
}) {
  const s = data.sheet;
  const name = data.pet.name;
  const first = data.owner.name.split(" ")[0];

  return (
    <>
      <h1 className="font-heading text-[30px] leading-tight font-semibold tracking-[-0.025em] sm:text-[38px]">
        {name}&rsquo;s admission form
      </h1>
      {s.signedAt ? (
        <p className="mt-3 max-w-[60ch] text-[15.5px] leading-relaxed text-ink-soft">
          Thanks {first}. Our team has checked {name} in and signed this off.
          Call us if anything needs changing.
        </p>
      ) : s.parentSentAt ? (
        <p className="mt-3 flex max-w-[60ch] items-start gap-2 text-[15.5px] leading-relaxed text-lawn">
          <Check className="mt-1 size-4 shrink-0" strokeWidth={2.5} />
          Sent at {clockTime(s.parentSentAt)}. Thank you, {first}. You can still
          change anything until we check {name} in.
        </p>
      ) : (
        <p className="mt-3 max-w-[60ch] text-[15.5px] leading-relaxed text-ink-soft">
          Hi {first}, fill this in before you drop {name} off. It saves as you
          type, and our team sees it straight away.
        </p>
      )}

      <div className="mt-4 flex h-5 items-center gap-4 text-[13px]">
        {teamHere && (
          <span className="flex items-center gap-2 text-sunflower">
            <span className="size-2 rounded-full bg-sunflower" />
            Our team is looking at this now
          </span>
        )}
        {data.parentCanEdit && (
          <span className="text-ink-soft" aria-live="polite">
            {pending > 0 ? "Saving..." : "All saved"}
          </span>
        )}
      </div>

      <div className="mt-10">
        <SheetForm data={data} who="parent" onSave={onSave} />
      </div>

      {error && (
        <p role="alert" className="mt-8 text-[14px] text-terracotta">
          {error}
        </p>
      )}

      {data.parentCanEdit && (
        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
          <p className="text-[13.5px] text-ink-soft">
            {s.parentSentAt
              ? "Changed something? Send it again."
              : "Done? Let us know."}
          </p>
          <button
            type="button"
            onClick={onSend}
            disabled={sending}
            className={cn(primary, "h-12 px-6 text-[15px]")}
          >
            {sending
              ? "Sending..."
              : s.parentSentAt
                ? "Send again"
                : "Send to Risho's Paw Lounge"}
          </button>
        </div>
      )}
    </>
  );
}

function Gone() {
  return (
    <div className="max-w-[56ch]">
      <h1 className="font-heading text-[28px] leading-tight font-semibold tracking-[-0.02em]">
        This link doesn&rsquo;t work
      </h1>
      <p className="mt-3 text-[15.5px] leading-relaxed text-ink-soft">
        It may be mistyped, or the form isn&rsquo;t open yet. Call us on{" "}
        <a
          href="tel:+919900006817"
          className="text-ink underline underline-offset-4"
        >
          99000 06817
        </a>{" "}
        and we&rsquo;ll send a fresh one.
      </p>
    </div>
  );
}
