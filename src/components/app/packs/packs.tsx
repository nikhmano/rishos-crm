"use client";

import { SearchBox } from "../search-box";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Plus, Tags } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { today as todayIst } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Empty, PetMark, Shimmer } from "../kit";
import { useMe } from "../me";
import { outline, primary } from "../enquiries/shared";
import { Catalog } from "./catalog";
import { SaleDetail } from "./detail";
import { SellPack } from "./sell";
import { UseToday } from "./use-today";
import {
  FILTERS,
  Progress,
  endsText,
  endsTone,
  type Filter,
  type Sale,
} from "./shared";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type PanelState =
  | { kind: "sell" }
  | { kind: "catalog" }
  | { kind: "sale"; id: Id<"packSales"> };

const th = "h-10 px-4 text-[12.5px] font-medium text-ink-soft";
const cell = "h-14 truncate px-4 text-[13.5px]";

/** Prepaid day packs: who has one, how much is left, and a tap to use a day. */
export function Packs() {
  const me = useMe();
  const isAdmin = me.access === "admin";
  const [today] = useState(() => todayIst());
  const [filter, setFilter] = useState<Filter>("active");
  const [search, setSearch] = useState("");
  const [panel, setPanel] = useState<PanelState | null>(null);
  const [opened, setOpened] = useState(0);

  const catalog = useQuery(api.packs.list);
  const rows = useQuery(api.packs.sales, { filter, search, today });
  const seed = useMutation(api.packs.seedDefault);

  const open = (p: PanelState) => {
    setOpened((n) => n + 1);
    setPanel(p);
  };
  const onSale = (catalog ?? []).filter((p) => p.active);
  const noCatalog = catalog !== undefined && catalog.length === 0;

  const addDefault = async () => {
    try {
      await seed({});
      toast("10 Day Pack added");
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <PageTitle>Packs</PageTitle>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => open({ kind: "catalog" })}
              className={cn(outline, "h-10 rounded-xl px-3.5")}
            >
              <Tags className="size-4" />
              Packs on sale
            </button>
            <button
              type="button"
              disabled={onSale.length === 0}
              onClick={() => open({ kind: "sell" })}
              className={primary}
            >
              <Plus className="size-4" strokeWidth={2.4} />
              Sell a pack
            </button>
          </div>
        )}
      </PageHeader>

      {noCatalog ? (
        <div className="mt-10">
          <Empty
            title="No packs on sale yet"
            body={
              isAdmin
                ? "Start with the usual one: 10 days of daycare for ₹6,000, valid 45 days. You can change it later."
                : "An admin can set up packs here."
            }
            action={
              isAdmin && (
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={addDefault}
                    className={primary}
                  >
                    Add the 10 Day Pack
                  </button>
                  <button
                    type="button"
                    onClick={() => open({ kind: "catalog" })}
                    className={cn(outline, "h-10 rounded-xl")}
                  >
                    Make my own
                  </button>
                </div>
              )
            }
          />
        </div>
      ) : (
        <section aria-label="Sold packs" className="mt-8">
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
            <div
              role="radiogroup"
              aria-label="Show"
              className="flex flex-wrap gap-2"
            >
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={filter === f.value}
                  onClick={() => setFilter(f.value)}
                  className={cn(
                    "inline-flex h-9 cursor-pointer items-center rounded-full border px-3.5 text-[13.5px] font-medium transition-colors",
                    filter === f.value
                      ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
                      : "border-line text-ink-soft hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <SearchBox
              value={search}
              onChange={setSearch}
              label="Search pet, owner or phone"
              hint="Search pet, owner or phone"
            />
          </div>

          <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
            <table className="stack-table w-full min-w-[820px] table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className={cn(th, "w-[27%]")}>
                    Pet
                  </th>
                  <th scope="col" className={cn(th, "w-[20%]")}>
                    Pack
                  </th>
                  <th scope="col" className={cn(th, "w-[20%]")}>
                    Used
                  </th>
                  <th scope="col" className={cn(th, "w-[17%]")}>
                    Ends
                  </th>
                  <th scope="col" className={cn(th, "w-[16%]")}>
                    <span className="sr-only">Today</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows === undefined ? (
                  [0, 1, 2].map((i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      <td colSpan={5} className="px-4 py-3">
                        <Shimmer className="h-8 rounded-md" />
                      </td>
                    </tr>
                  ))
                ) : rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-14 text-center text-[14px] text-ink-soft"
                    >
                      {search.trim()
                        ? "Nothing matches that."
                        : filter === "active"
                          ? isAdmin
                            ? "No active packs. Sell one with the button above."
                            : "No active packs right now."
                          : "Nothing here."}
                    </td>
                  </tr>
                ) : (
                  rows.map((s) => (
                    <SaleRow
                      key={s._id}
                      s={s}
                      onOpen={() => open({ kind: "sale", id: s._id })}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Sheet open={panel !== null} onOpenChange={(o) => !o && setPanel(null)}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[540px]"
        >
          {panel?.kind === "sell" && (
            <SellPack
              key={opened}
              packs={onSale}
              onDone={() => setPanel(null)}
            />
          )}
          {panel?.kind === "catalog" && (
            <Catalog key={opened} packs={catalog ?? []} />
          )}
          {panel?.kind === "sale" && (
            <SaleDetail
              key={opened}
              id={panel.id}
              today={today}
              onGone={() => setPanel(null)}
            />
          )}
        </SheetContent>
      </Sheet>
    </main>
  );
}

function SaleRow({ s, onOpen }: { s: Sale; onOpen: () => void }) {
  const isAdmin = useMe().access === "admin";
  return (
    <tr
      onClick={onOpen}
      className="cursor-pointer border-b border-line last:border-0 hover:bg-surface"
    >
      <td className={cn(cell, "text-ink")}>
        <span className="flex min-w-0 items-center gap-3">
          <PetMark name={s.pet} species={s.species} size={32} />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{s.pet}</span>
            <span className="block truncate text-[12.5px] text-ink-soft">
              {s.owner}
            </span>
          </span>
        </span>
      </td>
      <td className={cn(cell, "text-ink")}>
        {s.name}
        <span className="text-ink-soft">, {s.service}</span>
        {s.planId && (
          <span className="ml-2 inline-flex h-5 items-center rounded-full bg-sunflower/15 px-2 align-middle text-[11px] font-semibold text-sunflower">
            Monthly
          </span>
        )}
        {isAdmin && !s.paid && s.status !== "cancelled" && (
          <span className="block text-[12.5px] font-medium text-terracotta">
            Not paid
          </span>
        )}
      </td>
      <td className={cell}>
        <Progress used={s.used} sessions={s.sessions} />
      </td>
      <td className={cn(cell, "tabular-nums", endsTone(s))}>{endsText(s)}</td>
      <td className="h-14 px-4 text-right" onClick={(e) => e.stopPropagation()}>
        <UseToday s={s} />
      </td>
    </tr>
  );
}
