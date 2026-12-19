"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Search, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { cn } from "@/lib/utils";
import { primary } from "../enquiries/shared";
import { Shimmer } from "../kit";
import { PageHeader, PageTitle } from "@/components/app/page-header";

type Audience = "all" | "staying" | "one";
const AUDIENCES: { value: Audience; label: string }[] = [
  { value: "all", label: "Every parent" },
  { value: "staying", label: "Pets staying now" },
  { value: "one", label: "One parent" },
];

const field =
  "w-full rounded-xl border border-line bg-transparent px-3.5 text-[15px] text-ink outline-none placeholder:text-ink-soft/70 focus:border-ink-soft";

const when = (ms: number) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(ms);

/** Write once, and it lands on parents' phones through the Paw Lounge app. */
export function SendNotifications() {
  const [audience, setAudience] = useState<Audience>("all");
  const [parent, setParent] = useState<{
    id: Id<"customers">;
    name: string;
  } | null>(null);
  const [q, setQ] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  const data = useQuery(
    api.broadcasts.page,
    parent ? { customerId: parent.id } : {},
  );
  const found = useQuery(
    api.customers.search,
    audience === "one" && !parent ? { q } : "skip",
  );
  const send = useMutation(api.broadcasts.send);

  const reach = data?.counts[audience] ?? 0;
  const ready =
    title.trim() && body.trim() && reach > 0 && (audience !== "one" || parent);

  async function submit() {
    setBusy(true);
    try {
      await send({
        title,
        body,
        audience,
        customerId: audience === "one" ? parent?.id : undefined,
      });
      toast.success(
        reach === 1 ? "Sent to 1 parent" : `Sent to ${reach} parents`,
      );
      setTitle("");
      setBody("");
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="animate-in fade-in mx-auto w-full max-w-[1120px] px-5 pt-4 pb-20 duration-500 sm:px-8 lg:pt-8">
      <PageHeader>
        <PageTitle>Send notifications</PageTitle>
      </PageHeader>
      <p className="mt-1 text-[15px] text-ink-soft">
        Goes to parents who have the Paw Lounge app on their phone.
      </p>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-label="New message" className="grid content-start gap-6">
          <div className="grid gap-2">
            <span className="text-[14px] font-medium text-ink">
              Who gets it
            </span>
            <div
              role="radiogroup"
              aria-label="Who gets it"
              className="flex flex-wrap rounded-xl border border-line p-1 self-start"
            >
              {AUDIENCES.map((a) => (
                <button
                  key={a.value}
                  type="button"
                  role="radio"
                  aria-checked={audience === a.value}
                  onClick={() => setAudience(a.value)}
                  className={cn(
                    "flex h-8 cursor-pointer items-center rounded-lg px-3.5 text-[13.5px] font-medium transition-colors",
                    audience === a.value
                      ? "bg-surface-2 text-ink"
                      : "text-ink-soft hover:text-ink",
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <p className="text-[13.5px] text-ink-soft tabular-nums">
              {data === undefined
                ? " "
                : audience === "one" && !parent
                  ? "Find the parent below."
                  : reach === 0
                    ? audience === "one"
                      ? `${parent?.name} hasn't added the app yet. Send them the app link from their profile.`
                      : "Nobody in this group has the app yet."
                    : `Reaches ${reach} ${reach === 1 ? "parent" : "parents"}.`}
            </p>
          </div>

          {audience === "one" && (
            <div className="grid gap-2">
              <span className="text-[14px] font-medium text-ink">Parent</span>
              {parent ? (
                <div className="flex h-11 items-center justify-between rounded-xl border border-line px-3.5">
                  <span className="text-[15px] text-ink">{parent.name}</span>
                  <button
                    type="button"
                    aria-label="Pick someone else"
                    onClick={() => setParent(null)}
                    className="grid size-7 cursor-pointer place-items-center rounded-lg text-ink-soft hover:bg-surface-2 hover:text-ink"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ) : (
                <>
                  <label className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft" />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Name, phone or pet"
                      aria-label="Find a parent"
                      className={cn(field, "h-11 pl-10")}
                    />
                  </label>
                  <ul className="max-h-56 overflow-y-auto overscroll-contain">
                    {(found ?? []).slice(0, 8).map((c) => (
                      <li key={c._id}>
                        <button
                          type="button"
                          onClick={() => setParent({ id: c._id, name: c.name })}
                          className="flex w-full cursor-pointer items-baseline gap-2 rounded-lg px-2 py-2 text-left hover:bg-surface-2"
                        >
                          <span className="text-[14.5px] text-ink">
                            {c.name}
                          </span>
                          <span className="truncate text-[13px] text-ink-soft">
                            {c.pets.map((p) => p.name).join(", ")}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          <label className="grid gap-2">
            <span className="text-[14px] font-medium text-ink">Heading</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={60}
              placeholder="Closed on 25 December"
              className={cn(field, "h-11")}
            />
          </label>
          <label className="grid gap-2">
            <span className="flex justify-between text-[14px] font-medium text-ink">
              Message
              <span className="font-normal text-ink-soft tabular-nums">
                {body.length}/240
              </span>
            </span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={240}
              rows={4}
              placeholder="We're closed for walk-ins on Christmas Day. Pets staying with us are looked after as usual."
              className={cn(field, "resize-none py-3 leading-relaxed")}
            />
          </label>
          <button
            type="button"
            disabled={!ready || busy}
            onClick={() => void submit()}
            className={cn(primary, "justify-self-start")}
          >
            {busy ? "Sending" : "Send"}
          </button>
        </section>

        <section aria-labelledby="sent">
          <h2 id="sent" className="text-[14px] font-medium text-ink-soft">
            Sent before
          </h2>
          {data === undefined ? (
            <Shimmer className="mt-4 h-24 rounded-xl" />
          ) : data.history.length === 0 ? (
            <p className="mt-4 text-[14.5px] text-ink-soft">
              Nothing sent yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {data.history.map((b) => (
                <li key={b._id} className="py-4">
                  <p className="text-[15px] font-semibold text-ink">
                    {b.title}
                  </p>
                  <p className="mt-1 text-[14.5px] text-ink">{b.body}</p>
                  <p className="mt-1.5 text-[13px] text-ink-soft">
                    {b.to}, {when(b._creationTime)}, by {b.sentByName}
                    {b.phones !== undefined &&
                      `. Reached ${b.phones} ${b.phones === 1 ? "phone" : "phones"}`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
