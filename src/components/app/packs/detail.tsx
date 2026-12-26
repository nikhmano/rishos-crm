"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { dayMonth, relativeDay } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Choice, Shimmer, formatPhone } from "../kit";
import { useMe } from "../me";
import { primary, quiet } from "../enquiries/shared";
import {
  METHODS,
  TransIdField,
  methodLabel,
  needsTransId,
  type Method,
} from "../payments/record";
import { UseToday } from "./use-today";
import { Progress, endsText, endsTone } from "./shared";

/** One sold pack: where it stands and every day it was used. */
export function SaleDetail({
  id,
  today,
  onGone,
}: {
  id: Id<"packSales">;
  today: string;
  onGone: () => void;
}) {
  const me = useMe();
  const isAdmin = me.access === "admin";
  const s = useQuery(api.packs.sale, { id, today });
  const undo = useMutation(api.packs.undoUse);
  const cancel = useMutation(api.packs.cancel);
  const remove = useMutation(api.packs.remove);
  const stopPlan = useMutation(api.packs.stopPlan);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await fn();
      if (done) toast(done);
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  };

  if (s === undefined)
    return (
      <div className="grid gap-4 px-6 pt-7">
        <SheetTitle className="sr-only">Pack</SheetTitle>
        <Shimmer className="h-8 w-48" />
        <Shimmer className="h-24" />
      </div>
    );
  if (s === null)
    return (
      <div className="px-6 pt-7">
        <SheetTitle className="text-[18px] font-semibold text-ink">
          This pack is gone
        </SheetTitle>
        <button
          type="button"
          onClick={onGone}
          className={cn(quiet, "mt-4 -ml-4")}
        >
          Close
        </button>
      </div>
    );

  const last = s.uses[0];
  const canTakeBack = last !== undefined && (last.date === today || isAdmin);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          {s.pet}&apos;s {s.name}
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          {s.owner}
          {s.phone && (
            <span className="tabular-nums">, {formatPhone(s.phone)}</span>
          )}
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 px-6 pb-8">
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Progress used={s.used} sessions={s.sessions} />
              <span className={cn("text-[13.5px]", endsTone(s))}>
                {endsText(s)}
              </span>
            </div>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-[13.5px]">
              <dt className="text-ink-soft">Service</dt>
              <dd className="text-ink">{s.service}</dd>
              <dt className="text-ink-soft">Valid</dt>
              <dd className="text-ink">
                {dayMonth(s.startsOn)} to {dayMonth(s.expiresOn)}
              </dd>
              <dt className="text-ink-soft">Left</dt>
              <dd className="text-ink tabular-nums">
                {s.left} {s.left === 1 ? "session" : "sessions"}
              </dd>
              {isAdmin && s.pricePaise !== undefined && (
                <>
                  <dt className="text-ink-soft">Price</dt>
                  <dd className="text-ink tabular-nums">
                    {formatInr(s.pricePaise)}
                    <span className="text-ink-soft">
                      {s.payment
                        ? `, paid by ${methodLabel(s.payment.method)} on ${dayMonth(s.payment.paidOn)}`
                        : s.paid
                          ? ", paid"
                          : ", not paid yet"}
                    </span>
                  </dd>
                </>
              )}
              {s.plan && (
                <>
                  <dt className="text-ink-soft">Monthly</dt>
                  <dd className="text-ink">
                    {s.plan.stopped
                      ? "Stopped, won't renew"
                      : `Renews on ${dayMonth(s.plan.nextOn)}`}
                  </dd>
                </>
              )}
              <dt className="text-ink-soft">Sold by</dt>
              <dd className="text-ink">{s.soldBy}</dd>
            </dl>
          </div>

          {isAdmin && !s.paid && s.status !== "cancelled" && (
            <TakeMoney id={s._id} paise={s.pricePaise ?? 0} owner={s.owner} />
          )}

          <div>
            <p className="mb-2 text-[13px] font-semibold text-ink">
              Days used{" "}
              <span className="font-medium text-ink-soft tabular-nums">
                {s.used}
              </span>
            </p>
            {s.uses.length === 0 ? (
              <p className="text-[13.5px] text-ink-soft">Not used yet.</p>
            ) : (
              <ul>
                {s.uses.map((u, i) => (
                  <li
                    key={u._id}
                    className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-[13.5px] last:border-0"
                  >
                    <span className="text-ink">
                      {relativeDay(u.date, today)}
                      <span className="text-ink-soft">
                        , session {s.used - i}
                      </span>
                    </span>
                    <span className="truncate text-ink-soft">{u.byName}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {isAdmin && (
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13.5px]">
              {s.plan && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const plan = s.plan!;
                    void run(
                      () =>
                        stopPlan({ planId: plan.id, stopped: !plan.stopped }),
                      plan.stopped
                        ? "Monthly plan on again"
                        : "Monthly plan stopped. This month stays.",
                    );
                  }}
                  className={cn(
                    "cursor-pointer font-medium hover:underline",
                    s.plan.stopped ? "text-ink-soft" : "text-terracotta",
                  )}
                >
                  {s.plan.stopped
                    ? "Start monthly plan again"
                    : "Stop monthly plan"}
                </button>
              )}
              {s.status === "cancelled" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => cancel({ saleId: s._id, cancelled: false }),
                      "Pack brought back",
                    )
                  }
                  className="cursor-pointer font-medium text-ink-soft hover:text-ink"
                >
                  Bring this pack back
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const { plan } = await cancel({ saleId: s._id });
                      toast(
                        plan
                          ? "Pack cancelled, and it won't renew"
                          : "Pack cancelled",
                        {
                          action: {
                            label: "Undo",
                            onClick: () =>
                              void cancel({ saleId: s._id, cancelled: false }),
                          },
                        },
                      );
                    })
                  }
                  className="cursor-pointer font-medium text-terracotta hover:underline"
                >
                  Cancel this pack
                </button>
              )}
              {s.used === 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(
                      async () => {
                        await remove({ saleId: s._id });
                        onGone();
                      },
                      s.paid ? "Sale and its payment removed" : "Sale removed",
                    )
                  }
                  className="cursor-pointer font-medium text-ink-soft hover:text-terracotta"
                >
                  Sold by mistake? Remove it{s.paid ? " and its payment" : ""}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
        {canTakeBack && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(() => undo({ saleId: s._id }), "Last session taken back")
            }
            className={cn(quiet, "mr-auto px-2.5")}
          >
            Take back {last.date === today ? "today" : dayMonth(last.date)}
          </button>
        )}
        {s.status === "active" ? (
          <UseToday s={s} wide />
        ) : (
          <span className="text-[13.5px] text-ink-soft">
            {s.status === "upcoming"
              ? `Can be used from ${dayMonth(s.startsOn)}`
              : endsText(s)}
          </span>
        )}
      </div>
    </div>
  );
}

/** Notes down the money for a pack sold, or renewed, before it was paid. */
function TakeMoney({
  id,
  paise,
  owner,
}: {
  id: Id<"packSales">;
  paise: number;
  owner: string;
}) {
  const pay = useMutation(api.packs.pay);
  const takeBack = useMutation(api.payments.remove);
  const [method, setMethod] = useState<Method>("upi");
  const [transId, setTransId] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = !needsTransId(method) || transId.trim() !== "";

  const save = async () => {
    setBusy(true);
    try {
      const paymentId = await pay({
        saleId: id,
        method,
        transId: needsTransId(method) ? transId.trim() : undefined,
      });
      toast(`${formatInr(paise)} from ${owner} saved`, {
        action: {
          label: "Undo",
          onClick: () =>
            void takeBack({ id: paymentId }).catch((err) =>
              toast.error(errorText(err)),
            ),
        },
      });
    } catch (err) {
      toast.error(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <div>
        <p className="mb-2.5 text-[13px] font-semibold text-ink">
          Take payment
        </p>
        <Choice
          label="Paid by"
          value={method}
          options={METHODS}
          onChange={setMethod}
        />
      </div>
      <TransIdField method={method} value={transId} onChange={setTransId} />
      <button
        type="button"
        disabled={!ready || busy}
        onClick={() => void save()}
        className={cn(primary, "w-fit")}
      >
        {busy ? "Saving" : `Mark ${formatInr(paise)} paid`}
      </button>
    </div>
  );
}
