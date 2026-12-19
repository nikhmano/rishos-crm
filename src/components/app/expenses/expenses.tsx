"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { dayMonth, relativeDay, today } from "@/lib/day";
import { formatInr } from "@/lib/inr";
import { cn } from "@/lib/utils";
import { Shimmer } from "../kit";
import { useMe } from "../me";
import { primary } from "../enquiries/shared";
import { methodLabel } from "../payments/record";
import { AddExpense } from "./add";
import {
  CATEGORIES,
  MonthNav,
  categoryLabel,
  monthEnd,
  monthName,
  monthStart,
  type Category,
} from "./shared";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type Expense = FunctionReturnType<typeof api.expenses.list>[number];

const th = "h-10 px-4 text-[12.5px] font-medium text-ink-soft";
const cell = "h-12 truncate px-4 text-[13.5px]";

/** Money going out. Admins only. */
export function Expenses() {
  const me = useMe();
  const router = useRouter();
  const isAdmin = me.access === "admin";
  useEffect(() => {
    if (!isAdmin) router.replace("/home");
  }, [isAdmin, router]);

  const [month, setMonth] = useState(() => monthStart(today()));
  const [category, setCategory] = useState<Category | "all">("all");
  const [search, setSearch] = useState("");
  const [panel, setPanel] = useState(false);
  const [opened, setOpened] = useState(0);

  const rows = useQuery(
    api.expenses.list,
    isAdmin ? { from: month, to: monthEnd(month) } : "skip",
  );
  if (!isAdmin) return null;

  const all = rows ?? [];
  const t = search.trim().toLowerCase();
  const shown = all
    .filter((e) => category === "all" || e.category === category)
    .filter(
      (e) =>
        !t ||
        e.title.toLowerCase().includes(t) ||
        (e.note ?? "").toLowerCase().includes(t) ||
        e.createdByName.toLowerCase().includes(t),
    );
  const sumOf = (c: Category | "all") =>
    all
      .filter((e) => c === "all" || e.category === c)
      .reduce((s, e) => s + e.amountPaise, 0);
  const total = rows ? sumOf("all") : undefined;

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <PageTitle>Expenses</PageTitle>
          </div>
          <p className="mt-1.5 flex items-baseline gap-1.5 text-[15px] text-ink-soft">
            <span className="font-heading text-[20px] font-semibold text-ink tabular-nums">
              {total === undefined ? "–" : formatInr(total)}
            </span>
            spent in {monthName(month, false)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpened((n) => n + 1);
            setPanel(true);
          }}
          className={primary}
        >
          <Plus className="size-4" strokeWidth={2.4} />
          Add expense
        </button>
      </PageHeader>

      <section aria-label="Money spent" className="mt-10">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <MonthNav
              month={month}
              setMonth={(m) => {
                setMonth(m);
                setCategory("all");
              }}
            />
            {(["all", ...CATEGORIES.map((c) => c.value)] as const).map((c) => {
              const on = category === c;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCategory(c)}
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
                    on
                      ? "border-line bg-surface-2 text-ink"
                      : "border-transparent text-ink-soft hover:text-ink",
                  )}
                >
                  {c === "all" ? "All" : categoryLabel(c)}
                  <span className="text-ink-soft tabular-nums">
                    {rows ? formatInr(sumOf(c)) : ""}
                  </span>
                </button>
              );
            })}
          </div>
          <label className="relative">
            <span className="sr-only">Search</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expenses"
              className="h-9 w-64 rounded-lg border border-line bg-surface pr-3 pl-9 text-[13.5px] text-ink outline-none placeholder:text-[#6b7590] focus:border-sunflower/70"
            />
          </label>
        </div>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
          <table className="stack-table w-full min-w-[900px] table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={cn(th, "w-[11%]")}>
                  Date
                </th>
                <th scope="col" className={cn(th, "w-[29%]")}>
                  Title
                </th>
                <th scope="col" className={cn(th, "w-[13%]")}>
                  Category
                </th>
                <th scope="col" className={cn(th, "w-[13%]")}>
                  Paid by
                </th>
                <th scope="col" className={cn(th, "w-[13%] text-right")}>
                  Amount
                </th>
                <th scope="col" className={cn(th, "w-[15%]")}>
                  Noted by
                </th>
                <th scope="col" className={cn(th, "w-[6%]")} />
              </tr>
            </thead>
            <tbody>
              {rows === undefined ? (
                [0, 1, 2].map((i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td colSpan={7} className="px-4 py-3">
                      <Shimmer className="h-6 rounded-md" />
                    </td>
                  </tr>
                ))
              ) : shown.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-14 text-center text-[14px] text-ink-soft"
                  >
                    {all.length === 0
                      ? `Nothing spent in ${monthName(month, false)} yet.`
                      : "Nothing matches that."}
                  </td>
                </tr>
              ) : (
                shown.map((e) => <Row key={e._id} e={e} />)
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Sheet open={panel} onOpenChange={setPanel}>
        <SheetContent
          side="right"
          className="w-full gap-0 border-line bg-app p-0 data-[side=right]:sm:max-w-[480px]"
        >
          <AddExpense key={opened} onDone={() => setPanel(false)} />
        </SheetContent>
      </Sheet>
    </main>
  );
}

function Row({ e }: { e: Expense }) {
  const remove = useMutation(api.expenses.remove);
  const add = useMutation(api.expenses.add);
  const takeBack = async () => {
    try {
      await remove({ id: e._id });
      toast(`${formatInr(e.amountPaise)} for ${e.title} removed`, {
        action: {
          label: "Undo",
          onClick: () =>
            void add({
              title: e.title,
              category: e.category,
              amountPaise: e.amountPaise,
              method: e.method,
              date: e.date,
              note: e.note,
            }),
        },
      });
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <tr className="group border-b border-line last:border-0 hover:bg-surface">
      <td className={cn(cell, "text-ink tabular-nums")}>
        {relativeDay(e.date) === "Today" ? "Today" : dayMonth(e.date)}
      </td>
      <td className={cn(cell, "font-semibold text-ink")} title={e.note}>
        {e.title}
        {e.note && <span className="font-normal text-ink-soft"> {e.note}</span>}
      </td>
      <td className={cn(cell, "text-ink")}>{categoryLabel(e.category)}</td>
      <td className={cn(cell, "text-ink")}>{methodLabel(e.method)}</td>
      <td
        className={cn(cell, "text-right font-semibold text-ink tabular-nums")}
      >
        {formatInr(e.amountPaise)}
      </td>
      <td className={cn(cell, "text-ink-soft")}>{e.createdByName}</td>
      <td className="h-12 px-2 text-right">
        <button
          type="button"
          aria-label="Remove this expense"
          title="Remove this expense"
          onClick={takeBack}
          className="grid size-8 cursor-pointer place-items-center rounded-lg text-ink-soft opacity-0 transition hover:bg-surface-2 hover:text-ink group-hover:opacity-100"
        >
          <X className="size-4" />
        </button>
      </td>
    </tr>
  );
}
