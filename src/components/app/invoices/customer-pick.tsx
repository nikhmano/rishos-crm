"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import { field, formatPhone } from "../kit";
import { petsText } from "../payments/record";

export type Customer = FunctionReturnType<typeof api.customers.search>[number];

/** Find a pet parent by name, pet or phone. Shows the chosen one with Change. */
export function CustomerPick({
  value,
  onChange,
}: {
  value: Customer | undefined;
  onChange: (c: Customer | undefined) => void;
}) {
  const [q, setQ] = useState("");
  const results = useQuery(api.customers.search, value ? "skip" : { q });

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
        <CustomerLine c={value} />
        <button
          type="button"
          onClick={() => onChange(undefined)}
          className="shrink-0 cursor-pointer text-[13px] font-medium text-ink-soft hover:text-ink"
        >
          Change
        </button>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <label className="relative">
        <span className="sr-only">Find a customer</span>
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft" />
        <input
          autoFocus
          className={cn(field, "pl-10")}
          placeholder="Owner, pet or phone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoComplete="off"
        />
      </label>
      {results === undefined ? (
        <p className="px-1 py-2 text-[13.5px] text-ink-soft">Loading</p>
      ) : results.length === 0 ? (
        <p className="px-1 py-2 text-[13.5px] text-ink-soft">
          Nobody matches that.
        </p>
      ) : (
        <ul className="mt-1 grid gap-1">
          {results.slice(0, 12).map((c) => (
            <li key={c._id}>
              <button
                type="button"
                onClick={() => onChange(c)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
              >
                <CustomerLine c={c} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CustomerLine({ c }: { c: Customer }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[14.5px] font-medium text-ink">
        {c.name}
        <span className="font-normal text-ink-soft">
          {" "}
          {petsText(c.pets.map((p) => p.name))}
        </span>
      </span>
      <span className="block truncate text-[12.5px] text-ink-soft tabular-nums">
        {formatPhone(c.phone)}
      </span>
    </span>
  );
}
