"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Cat, Check, ChevronDown, Dog, PawPrint, Search } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { breedsFor } from "@/lib/breeds";
import { photoFor } from "@/lib/breed-photo";
import { cn } from "@/lib/utils";
import { field } from "./app/kit";
import { unroll } from "./app/enquiries/shared";

const NOT_SURE = "Not sure";

/** A small round photo of the breed, or a plain icon when there isn't one. */
function Thumb({
  breed,
  species,
  size = 32,
}: {
  breed: string;
  species?: "dog" | "cat" | "other";
  size?: number;
}) {
  const src = photoFor(breed, species);
  const Icon = species === "cat" ? Cat : species === "dog" ? Dog : PawPrint;
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-surface-2"
      style={{ width: size, height: size }}
    >
      {src ? (
        <Image
          src={src}
          alt=""
          width={size * 2}
          height={size * 2}
          draggable={false}
          className="size-full object-cover"
        />
      ) : (
        <Icon className="size-[55%] text-ink-soft" strokeWidth={1.75} />
      )}
    </span>
  );
}

/** Best matches first: names that start with what's typed, then words that do, then the rest. */
function rank(list: string[], q: string) {
  const t = q.trim().toLowerCase();
  if (!t) return list;
  const starts: string[] = [];
  const word: string[] = [];
  const inside: string[] = [];
  for (const b of list) {
    const l = b.toLowerCase();
    if (l.startsWith(t)) starts.push(b);
    else if (l.split(/[\s(-]+/).some((w) => w.startsWith(t))) word.push(b);
    else if (l.includes(t)) inside.push(b);
  }
  return [...starts, ...word, ...inside];
}

/**
 * Pick a breed from every known one, with search. Lists dog or cat breeds to
 * match the species. A breed that isn't listed can still be typed and used.
 */
export function BreedPicker({
  id,
  species,
  value,
  onChange,
  invalid,
}: {
  id?: string;
  species?: "dog" | "cat" | "other";
  value: string;
  onChange: (breed: string) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const all = breedsFor(species);
  const found = rank(all, q);
  const typed = q.trim();
  const options = [
    ...found,
    ...(typed && found.length === 0 ? [`__typed__${typed}`] : []),
    NOT_SURE,
  ];

  // Keep the highlighted row in view while using the arrow keys.
  useEffect(() => {
    list.current
      ?.querySelector(`[data-i="${at}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const choose = (o: string) => {
    onChange(o.startsWith("__typed__") ? o.slice(9) : o);
    setOpen(false);
    setQ("");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        setQ("");
        setAt(0);
      }}
    >
      <PopoverTrigger
        id={id}
        aria-invalid={invalid || undefined}
        className={cn(
          field,
          "flex cursor-pointer items-center justify-between gap-2 text-left",
          !value && "text-[#6b6b73]",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {value && <Thumb breed={value} species={species} size={24} />}
          <span className="truncate">
            {value || (species ? "Pick the breed" : "Pick dog or cat first")}
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-ink-soft" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        // Opens right where it was clicked: the search box sits over the
        // breed box and the list drops down from there. Never flips above.
        sideOffset={({ anchor }) => -anchor.height}
        collisionAvoidance={{
          side: "none",
          align: "none",
          fallbackAxisSide: "none",
        }}
        className={cn(
          "w-(--anchor-width) min-w-64 gap-0 border border-line bg-surface p-0",
          unroll,
        )}
      >
        <div className="relative border-b border-line">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setAt((i) => Math.min(options.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setAt((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                choose(options[at]);
              }
            }}
            placeholder={`Search ${all.length} breeds`}
            aria-label="Search breeds"
            autoComplete="off"
            className="h-11 w-full bg-transparent pr-3 pl-10 text-[15px] text-ink outline-none placeholder:text-[#6b6b73]"
          />
        </div>
        <div
          ref={list}
          role="listbox"
          aria-label="Breeds"
          className="max-h-[max(9rem,min(18rem,calc(var(--available-height)-3.5rem)))] overflow-y-auto p-1"
        >
          {options.map((o, i) => {
            const isTyped = o.startsWith("__typed__");
            const label = isTyped ? `Use "${o.slice(9)}"` : o;
            const chosen = !isTyped && o === value;
            return (
              <button
                key={o}
                type="button"
                role="option"
                aria-selected={chosen}
                data-i={i}
                onMouseMove={() => setAt(i)}
                onClick={() => choose(o)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-left text-[14px]",
                  i === at ? "bg-surface-2 text-ink" : "text-ink",
                  (isTyped || o === NOT_SURE) && "text-ink-soft",
                  o === NOT_SURE && i > 0 && "mt-1",
                )}
              >
                <Thumb breed={isTyped ? "" : o} species={species} />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {chosen && <Check className="size-4 shrink-0 text-sunflower" />}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
