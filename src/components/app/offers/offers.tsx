"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { Gift, Plus, Tag } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { offerSummary } from "@/convex/lib/offers";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { useMe } from "../me";
import { SectionSwitch } from "../section-switch";
import { primary } from "../enquiries/shared";
import { OfferPanel } from "./edit";
import {
  TEMPLATES,
  blankDraft,
  datesText,
  draftOf,
  itemName,
  type Draft,
  type Offer,
} from "./shared";

const th = "h-10 px-4 text-[12.5px] font-medium text-ink-soft";
const cell = "h-14 truncate px-4 text-[13.5px]";

/** Discounts the desk can put on a bill. Admins only. */
export function Offers() {
  const me = useMe();
  const router = useRouter();
  const isAdmin = me.access === "admin";
  useEffect(() => {
    if (!isAdmin) router.replace("/home");
  }, [isAdmin, router]);

  const rows = useQuery(api.offers.list, isAdmin ? {} : "skip");
  const [panel, setPanel] = useState(false);
  const [draft, setDraft] = useState<{ d: Draft; n: number; focusTag?: boolean }>({
    d: blankDraft,
    n: 0,
  });
  if (!isAdmin) return null;

  const open = (d: Draft, focusTag?: boolean) => {
    setDraft((x) => ({ d, n: x.n + 1, focusTag }));
    setPanel(true);
  };

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-10 pb-20 duration-500 sm:px-8 lg:pt-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <h1 className="font-heading text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[34px]">
              Offers
            </h1>
            <SectionSwitch group="invoice" />
          </div>
          <p className="mt-1.5 text-[15px] text-ink-soft">
            Discounts the desk can give at checkout.
          </p>
        </div>
        <button type="button" onClick={() => open(blankDraft)} className={primary}>
          <Plus className="size-4" strokeWidth={2.4} />
          Add offer
        </button>
      </div>

      <section aria-label="Offers" className="mt-10">
        {rows === undefined ? (
          <div className="grid gap-2">
            <Shimmer className="h-14" />
            <Shimmer className="h-14" />
          </div>
        ) : rows.length === 0 ? (
          <Templates onPick={(d, focusTag) => open(d, focusTag)} />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line">
            <table className="stack-table w-full min-w-[860px] table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className={cn(th, "w-[32%]")}>Offer</th>
                  <th scope="col" className={cn(th, "w-[28%]")}>For</th>
                  <th scope="col" className={cn(th, "w-[25%]")}>Dates</th>
                  <th scope="col" className={cn(th, "w-[15%] text-right")}>On</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <Row key={o._id} o={o} onOpen={() => open(draftOf(o))} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Sheet open={panel} onOpenChange={setPanel}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[480px]"
        >
          <OfferPanel
            key={draft.n}
            start={draft.d}
            focusTag={draft.focusTag}
            onDone={() => setPanel(false)}
          />
        </SheetContent>
      </Sheet>
    </main>
  );
}

function Templates({ onPick }: { onPick: (d: Draft, focusTag?: boolean) => void }) {
  const icons = { buy_get: Gift, tag: Tag } as const;
  return (
    <div className="rounded-[20px] border border-dashed border-line px-5 py-8 sm:px-8">
      <p className="text-[15px] font-semibold text-ink">No offers yet</p>
      <p className="mt-1 max-w-md text-[14px] text-ink-soft">
        Start from one of these, or add your own. Offers show up on the bill when
        someone takes a payment.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {TEMPLATES.map((t) => {
          const Icon = icons[t.key as keyof typeof icons];
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => onPick(t.draft, t.focusTag)}
              className="flex cursor-pointer items-start gap-3.5 rounded-2xl bg-surface px-4 py-4 text-left transition-colors hover:bg-surface-2"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sunflower/12 text-sunflower">
                <Icon className="size-4.5" />
              </span>
              <span className="min-w-0">
                <span className="block text-[14.5px] font-semibold text-ink">
                  {t.title}
                </span>
                <span className="mt-0.5 block text-[13px] text-ink-soft">{t.body}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Row({ o, onOpen }: { o: Offer; onOpen: () => void }) {
  const setActive = useMutation(api.offers.setActive);
  const day = today();
  const ended = o.validTo !== undefined && o.validTo < day;
  const later = o.validFrom !== undefined && o.validFrom > day;
  const item = itemName(o.itemId);
  const who = [
    o.tag ? `Tagged "${o.tag}"` : "Everyone",
    item ? `on ${item}` : o.kind === "buy_get" ? undefined : "whole bill",
  ]
    .filter(Boolean)
    .join(", ");

  const flip = async () => {
    try {
      await setActive({ id: o._id, active: !o.active });
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <tr
      onClick={onOpen}
      className="cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-surface"
    >
      <td className={cell}>
        <span className="font-semibold text-ink">{o.name}</span>
        <span className="text-ink-soft"> {offerSummary(o)}</span>
      </td>
      <td className={cn(cell, "text-ink")}>{who}</td>
      <td className={cn(cell, "tabular-nums")}>
        <span className="text-ink">{datesText(o)}</span>
        {ended && <span className="text-terracotta"> Ended</span>}
        {later && <span className="text-ink-soft"> Not started</span>}
      </td>
      <td className="h-14 px-4 text-right" onClick={(e) => e.stopPropagation()}>
        <Switch on={o.active} label={`${o.name} on`} onClick={flip} />
      </td>
    </tr>
  );
}

function Switch({
  on,
  label,
  onClick,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full transition-colors",
        on ? "bg-lawn" : "bg-surface-2",
      )}
    >
      <span
        className={cn(
          "absolute left-0.5 size-5 rounded-full bg-white shadow transition-transform",
          on ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}
