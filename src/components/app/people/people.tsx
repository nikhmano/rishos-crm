"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAction, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Download, Sparkles, X } from "lucide-react";
import { motion } from "motion/react";
import { api } from "@/convex/_generated/api";
import { Moving } from "@/components/still";
import { errorText } from "@/lib/convex-error";
import { dayMonth, today } from "@/lib/day";
import { useKept } from "@/lib/kept";
import { downloadXlsx } from "@/lib/xlsx";
import { cn } from "@/lib/utils";
import { PageHeader, PageTitle } from "../page-header";
import { HeaderTools } from "@/components/app/header-tools";
import { Pills } from "../pills";
import { Shimmer, formatPhone } from "../kit";

type Person = FunctionReturnType<typeof api.people.list>["converted"][number];
const TABS = ["converted", "not", "all"] as const;
type Tab = (typeof TABS)[number];

const WHERE: Record<NonNullable<Person["where"]>, string> = {
  new: "Asked, hasn't come yet",
  visited: "Came to visit",
  follow_up: "Needs a call back",
  lost: "Said no",
  on_file: "On file, never stayed",
};

const NOTE: Record<Tab, string> = {
  converted: "stayed with us, or has a stay booked",
  not: "asked or visited, never booked a stay",
  all: "everyone the lounge knows",
};

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

type Kind = "any" | "dog" | "cat";
const KINDS: readonly Kind[] = ["any", "dog", "cat"];

export function People() {
  const router = useRouter();
  const all = useQuery(api.people.list, { today: today() });
  const ask = useAction(api.peopleAsk.ask);
  const [tab, setTab] = useKept<Tab>("customers", "converted", TABS);
  const [kind, setKind] = useKept<Kind>("customers-kind", "any", KINDS);
  const [q, setQ] = useState("");
  // The search grows when it is clicked into, and stays wide while it holds text.
  const [open, setOpen] = useState(false);
  // What the AI found for the question last asked with Enter.
  const [found, setFound] = useState<{
    q: string;
    say: string;
    keys: string[];
  } | null>(null);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const round = useRef(0);

  const clearAi = () => {
    round.current += 1;
    setFound(null);
    setAsking(false);
    setFailed(null);
  };
  const askAi = async () => {
    const text = q.trim();
    if (!text || asking) return;
    const mine = ++round.current;
    setAsking(true);
    setFailed(null);
    try {
      const got = await ask({ today: today(), q: text });
      if (mine === round.current) setFound({ q: text, ...got });
    } catch (err) {
      if (mine === round.current) setFailed(errorText(err));
    } finally {
      if (mine === round.current) setAsking(false);
    }
  };

  const typed = q.trim().toLowerCase();
  const fits = useMemo(() => {
    const digits = typed.replace(/\D/g, "");
    return (p: Person) =>
      (kind === "any" || p.kinds.includes(kind)) &&
      (!typed ||
        p.name.toLowerCase().includes(typed) ||
        p.pets.some((n) => n.toLowerCase().includes(typed)) ||
        (digits.length >= 3 && p.phone.includes(digits)) ||
        (!!p.code && p.code.toLowerCase().includes(typed.replace(/\s/g, ""))));
  }, [typed, kind]);

  // An AI answer picks people from both piles, in the AI's order.
  const picked = useMemo(() => {
    if (!found || !all) return null;
    const by = new Map(
      [...all.converted, ...all.not].map((p) => [p.key, p] as const),
    );
    return found.keys.flatMap((k) => by.get(k) ?? []);
  }, [found, all]);

  const groups = useMemo(() => {
    if (!all) return [];
    if (picked) return [{ title: "", rows: picked, none: "" }];
    const yes = all.converted.filter(fits);
    const no = all.not.filter(fits);
    const here = {
      title: "Staying now",
      rows: yes.filter((p) => p.here),
      none: "No one is checked in right now.",
    };
    const away = {
      title: "Not staying now",
      rows: yes.filter((p) => !p.here),
      none: "Everyone who has booked is here.",
    };
    const never = { title: "Not converted", rows: no, none: "Nobody here." };
    if (tab === "converted") return [here, away];
    if (tab === "not") return [{ ...never, title: "" }];
    // All is one plain list, read top to bottom: here now first, then the rest.
    return [{ title: "", rows: [...here.rows, ...away.rows, ...no], none: "" }];
  }, [all, picked, fits, tab]);

  const shown = groups.reduce((n, g) => n + g.rows.length, 0);

  // The list on screen, as an Excel file: same pile, same filter, same order.
  const save = () => {
    const rows = groups.flatMap((g) => g.rows);
    const day = (d?: string) => (d ? d.split("-").reverse().join("-") : "");
    downloadXlsx(
      `customers-${tab === "not" ? "not-converted" : tab}${
        kind === "any" ? "" : `-${kind}s`
      }-${today()}`,
      "Customers",
      [
        "Customer ID",
        "Name",
        "Phone",
        "Pets",
        "Dog or cat",
        "Status",
        "Staying now",
        "Goes home",
        "Visits",
        "Days with us",
        "Last visit",
        "Next stay",
        "Where they stand",
        "Why lost",
      ],
      rows.map((p) => {
        const yes = p.visits > 0 || !!p.next || !!p.here;
        return [
          p.code,
          p.name,
          p.phone,
          p.pets.join(", "),
          p.kinds.map((k) => (k === "dog" ? "Dog" : "Cat")).join(", "),
          yes ? "Converted" : "Not converted",
          p.here ? "Yes" : yes ? "No" : "",
          day(p.here?.until),
          yes ? p.visits : null,
          yes ? p.days : null,
          yes && p.visits > 0 ? day(p.date) : "",
          day(p.next),
          yes ? "" : `${WHERE[p.where ?? "on_file"]}, since ${day(p.date)}`,
          p.why,
        ];
      }),
    );
  };

  return (
    <main className="mx-auto w-full max-w-[1180px] px-5 pt-4 pb-28 sm:px-8 lg:pt-8">
      <PageHeader keep className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PageTitle>Customers</PageTitle>
        <Pills
          label="Which customers"
          value={tab}
          onChange={(t) => {
            setTab(t);
            clearAi();
          }}
          options={[
            {
              value: "converted",
              label: "Converted",
              count: all?.converted.length,
            },
            { value: "not", label: "Not converted", count: all?.not.length },
            {
              value: "all",
              label: "All",
              count: all && all.converted.length + all.not.length,
            },
          ]}
        />
        <form
          className="ml-auto"
          onSubmit={(e) => {
            e.preventDefault();
            void askAi();
          }}
        >
          <label htmlFor="who" className="sr-only">
            Search customers, or ask the AI and press Enter
          </label>
          <div className="rounded-full bg-gradient-to-r from-sunflower via-terracotta to-lawn p-[1.5px] shadow-[0_0_22px_-6px_rgba(242,194,48,0.55)]">
            <div className="flex h-10 items-center gap-2 rounded-full bg-[#141b24] pr-1.5 pl-3.5">
              <Sparkles
                aria-hidden
                className="size-4 shrink-0 text-sunflower"
                strokeWidth={2}
              />
              <Moving>
                <motion.div
                  initial={false}
                  animate={{ width: open || q ? 340 : 190 }}
                  transition={{ type: "spring", stiffness: 320, damping: 30 }}
                  className="h-full max-w-[52vw]"
                >
                  <input
                    id="who"
                    type="search"
                    enterKeyHint="search"
                    value={q}
                    maxLength={300}
                    onChange={(e) => {
                      setQ(e.target.value);
                      if (found || failed) clearAi();
                    }}
                    onFocus={() => setOpen(true)}
                    onBlur={() => setOpen(false)}
                    placeholder={
                      open
                        ? "Type a name, or ask and press Enter"
                        : "Find anyone, any pet"
                    }
                    className="h-full w-full min-w-0 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-soft/70 [&::-webkit-search-cancel-button]:hidden"
                  />
                </motion.div>
              </Moving>
              {q ? (
                <button
                  type="button"
                  aria-label="Clear the search"
                  onClick={() => {
                    setQ("");
                    clearAi();
                  }}
                  className="grid size-7 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-white/[0.08]"
                >
                  <X className="size-4" />
                </button>
              ) : (
                <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
                  AI
                </span>
              )}
            </div>
          </div>
        </form>
        <div className="flex items-center gap-2">
          <HeaderTools />
        </div>
      </PageHeader>

      {/* The line about this list, with the dog or cat choice beside it. */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {asking ? (
            <p className="-rotate-[0.6deg] font-hand text-[22px] leading-none text-sunflower">
              sniffing through the customers
            </p>
          ) : failed ? (
            <p className="text-[14.5px] text-terracotta">{failed}</p>
          ) : found ? (
            <p className="flex items-start gap-2 text-[15px] text-ink">
              <Sparkles
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-sunflower"
              />
              {found.say}
            </p>
          ) : (
            <p className="-rotate-[0.6deg] font-hand text-[22px] leading-none text-ink-soft">
              {NOTE[tab]}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Pills
            label="Dogs or cats"
            className="shrink-0"
            value={kind}
            onChange={(k) => {
              setKind(k);
              clearAi();
            }}
            options={[
              { value: "any", label: "Both" },
              { value: "dog", label: "Dogs" },
              { value: "cat", label: "Cats" },
            ]}
          />
          <button
            type="button"
            onClick={save}
            disabled={shown === 0}
            title="Download this list as an Excel file"
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 text-[14px] font-medium text-ink backdrop-blur-xl transition-colors hover:border-sunflower/60 disabled:cursor-default disabled:opacity-40"
          >
            <Download className="size-4" strokeWidth={1.9} />
            Download
          </button>
        </div>
      </div>

      {all === undefined || asking ? (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Shimmer key={i} className="h-[132px] rounded-3xl" />
          ))}
        </div>
      ) : shown === 0 ? (
        <p className="mt-10 text-[15px] text-ink-soft">
          {found
            ? ""
            : typed
              ? "No name, pet or phone matches. Press Enter to ask the AI instead."
              : tab === "not"
                ? "Everyone who asked has booked. Nice."
                : "Nobody has booked a stay yet."}
        </p>
      ) : (
        groups.map((g) => (
          <section key={g.title || "all"} className="mt-7">
            {g.title && (
              <h2 className="mb-3 flex items-baseline gap-2 font-heading text-[17px] font-semibold tracking-[-0.01em] text-ink">
                {g.title}
                <span className="text-[13.5px] font-normal text-ink-soft tabular-nums">
                  {g.rows.length}
                </span>
              </h2>
            )}
            {g.rows.length === 0 ? (
              <p className="text-[14.5px] text-ink-soft">
                {typed ? "Nobody here matches that." : g.none}
              </p>
            ) : tab === "all" && !picked ? (
              <Rows
                rows={g.rows}
                onOpen={(code) => router.push(`/customers/${code}`)}
              />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {g.rows.map((p) => (
                  <Card
                    key={p.key}
                    p={p}
                    onOpen={() => router.push(`/customers/${p.code ?? p.key}`)}
                  />
                ))}
              </ul>
            )}
          </section>
        ))
      )}
    </main>
  );
}

/** The All view: one line per person, like a register. */
function Rows({
  rows,
  onOpen,
}: {
  rows: Person[];
  onOpen: (code: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#16202b]/75">
      <div className="hidden grid-cols-[1.4fr_1.2fr_1.3fr_1.5fr_0.7fr_0.7fr] gap-4 border-b border-white/10 px-5 py-2.5 text-[12px] text-ink-soft md:grid">
        <span>Parent</span>
        <span>Pets</span>
        <span>ID and phone</span>
        <span>Where they stand</span>
        <span className="text-right">Visits</span>
        <span className="text-right">Days</span>
      </div>
      <ul>
        {rows.map((p) => {
          const stand = p.here
            ? {
                text: `Staying, home ${dayMonth(p.here.until)}`,
                tone: "text-lawn",
              }
            : p.visits
              ? { text: `Last visit ${dayMonth(p.date)}`, tone: "text-ink" }
              : p.next
                ? {
                    text: `Booked for ${dayMonth(p.next)}`,
                    tone: "text-sunflower",
                  }
                : {
                    text: WHERE[p.where ?? "on_file"],
                    tone:
                      p.where === "lost" ? "text-terracotta" : "text-ink-soft",
                  };
          const id = p.code;
          return (
            <li
              key={p.key}
              className="relative grid grid-cols-2 gap-x-4 gap-y-0.5 border-b border-white/[0.06] px-5 py-3 last:border-b-0 md:grid-cols-[1.4fr_1.2fr_1.3fr_1.5fr_0.7fr_0.7fr] md:items-center"
            >
              {p.code ? (
                <span className="truncate text-[14.5px] font-semibold text-ink">
                  {p.name}
                </span>
              ) : (
                // Not converted: no ID to press, so the name opens the profile.
                <button
                  type="button"
                  onClick={() => onOpen(p.key)}
                  title="Open profile"
                  className="cursor-pointer truncate text-left text-[14.5px] font-semibold text-ink underline-offset-[3px] hover:text-sunflower hover:underline"
                >
                  {p.name}
                </button>
              )}
              <span className="truncate font-hand text-[19px] leading-tight text-ink-soft max-md:text-right">
                {p.pets.join(", ") || "no pet on file"}
              </span>
              <span className="text-[13.5px] text-ink-soft tabular-nums">
                {p.code && id ? (
                  <button
                    type="button"
                    onClick={() => onOpen(id)}
                    title="Open profile"
                    className="mr-2 cursor-pointer font-semibold text-sunflower underline-offset-[3px] hover:underline"
                  >
                    {p.code}
                  </button>
                ) : null}
                {formatPhone(p.phone)}
              </span>
              <span
                className={cn(
                  "truncate text-[13.5px] max-md:text-right",
                  stand.tone,
                )}
              >
                {stand.text}
              </span>
              <span className="text-right text-[14px] text-ink tabular-nums max-md:hidden">
                {p.visits || ""}
              </span>
              <span className="text-right text-[14px] text-ink tabular-nums max-md:hidden">
                {p.days || ""}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Card({ p, onOpen }: { p: Person; onOpen?: () => void }) {
  const stayed = p.visits > 0;
  const tag =
    "rounded-full bg-white/[0.07] px-2.5 py-1 text-[12.5px] leading-none whitespace-nowrap text-ink-soft tabular-nums";
  return (
    <li className="relative flex flex-col rounded-3xl border border-white/10 bg-white/[0.05] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-full font-heading text-[17px] font-semibold",
            p.here ? "bg-lawn/16 text-lawn" : "bg-sunflower/14 text-sunflower",
          )}
        >
          {p.name.trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          {p.code ? (
            <p className="truncate font-heading text-[18px] leading-tight font-semibold tracking-[-0.015em] text-ink">
              {p.name}
            </p>
          ) : (
            // Not converted: no ID to press, so the name opens the profile.
            <button
              type="button"
              onClick={onOpen}
              title="Open profile"
              className="block max-w-full cursor-pointer truncate text-left font-heading text-[18px] leading-tight font-semibold tracking-[-0.015em] text-ink underline-offset-[3px] hover:text-sunflower hover:underline"
            >
              {p.name}
            </button>
          )}
          <p className="mt-0.5 text-[13px] text-ink-soft tabular-nums">
            {formatPhone(p.phone)}
          </p>
        </div>
        {p.code && (
          <button
            type="button"
            onClick={onOpen}
            title="Open profile"
            className="shrink-0 cursor-pointer self-start rounded-full border border-sunflower/40 px-2.5 py-1 text-[12px] leading-none font-semibold tracking-wide text-sunflower tabular-nums transition-colors hover:bg-sunflower hover:text-black"
          >
            {p.code}
          </button>
        )}
      </div>

      <p className="mt-3 truncate px-1 font-hand text-[22px] leading-tight text-ink">
        {p.pets.length ? p.pets.join(", ") : "no pet on file"}
      </p>

      {p.here ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-lawn/10 px-3.5 py-2.5">
          <span className="text-[13px] text-ink-soft">
            Goes home{" "}
            <span className="text-[15px] font-semibold text-lawn">
              {dayMonth(p.here.until)}
            </span>
          </span>
          <span className="text-[13px] whitespace-nowrap text-ink-soft tabular-nums">
            {count(p.here.days, "day so far", "days so far")}
          </span>
        </div>
      ) : stayed ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-white/[0.045] px-3.5 py-2.5">
          <span className="text-[13px] text-ink-soft">
            Last visit{" "}
            <span className="text-[15px] font-semibold text-ink">
              {dayMonth(p.date)}
            </span>
          </span>
          {p.next && (
            <span className="text-[13px] whitespace-nowrap text-sunflower">
              back {dayMonth(p.next)}
            </span>
          )}
        </div>
      ) : (
        <p
          className={cn(
            "mt-3 rounded-2xl bg-white/[0.045] px-3.5 py-2.5 text-[13.5px]",
            p.where === "lost" ? "text-terracotta" : "text-sunflower",
          )}
        >
          {p.next
            ? `First stay booked for ${dayMonth(p.next)}`
            : `${WHERE[p.where ?? "on_file"]}, since ${dayMonth(p.date)}`}
          {!p.next && p.why ? (
            <span className="text-ink-soft">, {p.why}</span>
          ) : null}
        </p>
      )}

      {stayed && (
        <div className="mt-3 flex flex-wrap gap-1.5 px-0.5">
          <span className={tag}>{count(p.visits, "visit", "visits")}</span>
          <span className={tag}>
            {count(p.days, "day in all", "days in all")}
          </span>
        </div>
      )}
    </li>
  );
}
