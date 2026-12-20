"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { ChevronLeft, PenLine } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { clockTime, shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { useMe } from "../app/me";
import { Empty, Shimmer } from "../app/kit";
import { outline, primary, quiet } from "../app/enquiries/shared";
import { SheetForm, useRecently, type SheetPatch } from "./form";
import { useSendForm } from "./use-send-form";

/** The team's side of a pet's admission / clinical examination sheet. */
export function TeamSheet() {
  const { id } = useParams<{ id: string }>();
  const sheetId = id as Id<"sheets">;
  const data = useQuery(api.sheets.get, { id: sheetId });
  const save = useMutation(api.sheets.save);
  const sendForm = useSendForm();
  const sign = useMutation(api.sheets.sign);
  const unsign = useMutation(api.sheets.unsign);
  const me = useMe();
  const [pending, setPending] = useState(0);
  const parentTyping = useRecently(
    data?.sheet.editedBy === "parent" ? data.sheet.editedAt : undefined,
  );

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) toast(done);
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const onSave = async (patch: SheetPatch) => {
    setPending((n) => n + 1);
    try {
      await save({ id: sheetId, patch });
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setPending((n) => n - 1);
    }
  };

  const send = () => data && void sendForm(data.sheet.bookingId);

  if (data === null) {
    return (
      <main className="mx-auto w-full max-w-[1120px] px-5 pt-14 sm:px-8">
        <Empty
          title="This sheet is gone"
          body="The stay may have been removed."
        />
      </main>
    );
  }

  const s = data?.sheet;
  const parentLine =
    !data || !s
      ? null
      : parentTyping
        ? {
            tone: "text-sunflower",
            dot: true,
            text: `${data.owner.name.split(" ")[0]} is filling this in now`,
          }
        : s.parentSentAt
          ? {
              tone: "text-lawn",
              dot: false,
              text: `Pet parent sent it, ${shortDay(today(new Date(s.parentSentAt)))} at ${clockTime(s.parentSentAt)}`,
            }
          : !data.paid
            ? {
                tone: "text-ink-soft",
                dot: false,
                text: "Opens for the pet parent once a payment is in",
              }
            : {
                tone: "text-ink-soft",
                dot: false,
                text: "Not back from the pet parent yet",
              };

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-8 pb-24 duration-500 sm:px-8 lg:pt-10">
      <Link
        href="/bookings"
        className="-ml-2 inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[13.5px] text-ink-soft hover:text-ink"
      >
        <ChevronLeft className="size-4" />
        Bookings
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          {data ? (
            <>
              <h1 className="font-heading text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[34px]">
                {data.pet.name}
              </h1>
              <p className="mt-1 text-[14.5px] text-ink-soft">
                {s?.kind === "exam"
                  ? "General clinical examination"
                  : "Admission sheet"}
                , record {s?.recordNo}
              </p>
            </>
          ) : (
            <>
              <Shimmer className="h-9 w-48" />
              <Shimmer className="mt-2 h-5 w-64" />
            </>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-[13px] text-ink-soft" aria-live="polite">
            {pending > 0 ? "Saving..." : data ? "Saved" : ""}
          </span>
          {data && data.paid && !s?.signedAt && (
            <button type="button" onClick={send} className={outline}>
              Send to pet parent
            </button>
          )}
        </div>
      </div>

      {parentLine && (
        <p
          className={cn(
            "mt-4 flex items-center gap-2 text-[13.5px]",
            parentLine.tone,
          )}
        >
          {parentLine.dot && (
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-sunflower opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-sunflower" />
            </span>
          )}
          {parentLine.text}
        </p>
      )}

      <div className="mt-10">
        {data ? (
          <SheetForm data={data} who="team" onSave={onSave} />
        ) : (
          <div className="grid gap-4">
            <Shimmer className="h-6 w-40" />
            <Shimmer className="h-40 w-full" />
            <Shimmer className="h-40 w-full" />
          </div>
        )}
      </div>

      {data && s && (
        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
          {s.signedAt ? (
            <>
              <p className="flex items-center gap-2 text-[14.5px] text-ink">
                <PenLine className="size-4 text-lawn" />
                Signed by {s.signedByName},{" "}
                {shortDay(today(new Date(s.signedAt)))} at{" "}
                {clockTime(s.signedAt)}
              </p>
              <button
                type="button"
                className={quiet}
                onClick={() => run(() => unsign({ id: sheetId }))}
              >
                Edit again
              </button>
            </>
          ) : (
            <>
              <p className="text-[13.5px] text-ink-soft">
                Signing closes the sheet for the pet parent and saves their
                answers to {data.pet.name}&rsquo;s profile.
              </p>
              <button
                type="button"
                className={primary}
                onClick={() => run(() => sign({ id: sheetId }), "Sheet signed")}
              >
                <PenLine className="size-4" />
                Sign as {me.name}
              </button>
            </>
          )}
        </div>
      )}
    </main>
  );
}
