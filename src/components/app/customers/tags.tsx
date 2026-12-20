"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { cn } from "@/lib/utils";

const chip =
  "inline-flex h-7 max-w-full items-center gap-1 rounded-full bg-surface-2 px-2.5 text-[12.5px] font-medium text-ink";

/** Tags as small chips, for rows and headers. */
export function TagChips({
  tags,
  className,
}: {
  tags: string[];
  className?: string;
}) {
  if (tags.length === 0) return null;
  return (
    <span className={cn("inline-flex min-w-0 flex-wrap gap-1", className)}>
      {tags.map((t) => (
        <span
          key={t}
          className="inline-flex h-5 items-center rounded-full bg-surface-2 px-2 text-[11.5px] font-medium text-ink-soft"
        >
          {t}
        </span>
      ))}
    </span>
  );
}

/** Add and remove an owner's tags. Saves as you go. */
export function TagEditor({
  customerId,
  tags,
}: {
  customerId: Id<"customers">;
  tags: string[];
}) {
  const setTags = useMutation(api.customers.setTags);
  const known = useQuery(api.customers.allTags);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);

  const save = async (next: string[]) => {
    try {
      await setTags({ customerId, tags: next });
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  const add = (raw: string) => {
    const t = raw.trim().toLowerCase().replace(/\s+/g, " ");
    setText("");
    if (!t || tags.includes(t)) return;
    void save([...tags, t]);
  };

  const q = text.trim().toLowerCase();
  const ideas = (known ?? [])
    .filter((t) => !tags.includes(t) && (!q || t.includes(q)))
    .slice(0, 8);

  return (
    <div>
      <p className="mb-2.5 text-[12.5px] text-ink-soft">Tags</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((t) => (
          <span key={t} className={chip}>
            <span className="truncate">{t}</span>
            <button
              type="button"
              aria-label={`Remove tag ${t}`}
              onClick={() => void save(tags.filter((x) => x !== t))}
              className="-mr-1 grid size-5 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-surface hover:text-ink"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        {open ? (
          <input
            autoFocus
            aria-label="New tag"
            value={text}
            maxLength={30}
            placeholder="regular, staff family"
            onChange={(e) => setText(e.target.value.replace(",", ""))}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                add(text);
              } else if (e.key === "Escape") {
                setText("");
                setOpen(false);
              }
            }}
            onBlur={() => {
              if (text.trim()) add(text);
              setOpen(false);
            }}
            className="h-7 w-44 min-w-0 rounded-full border border-line bg-surface px-3 text-[12.5px] text-ink outline-none placeholder:text-[#6b6b73] focus:border-sunflower/70"
          />
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-dashed border-line px-2.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Plus className="size-3" strokeWidth={2.4} />
            Tag
          </button>
        )}
      </div>
      {open && ideas.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {ideas.map((t) => (
            <button
              key={t}
              type="button"
              // Keep focus in the input so blur doesn't close the list first.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(t)}
              className="inline-flex h-7 cursor-pointer items-center rounded-full border border-line px-2.5 text-[12.5px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
