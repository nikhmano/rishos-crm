"use client";

import { SearchBox } from "../search-box";

import { useTapped } from "@/lib/use-tapped";

import { useState } from "react";
import { motion } from "motion/react";
import { Moving } from "@/components/still";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Inbox,
  MapPin,
  Megaphone,
  UserPlus,
} from "lucide-react";
import { Stats, type Stat } from "../stats";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { errorText } from "@/lib/convex-error";
import { addDays, dayMonth, relativeDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { PetMark, Shimmer, formatPhone } from "../kit";
import { findStaff } from "@/lib/staff";
import { ColumnFilter, type Choice } from "../customers/column-filter";
import {
  SOURCES,
  STAGES,
  STAGE_COLOR,
  dayOf,
  sourceLabel,
  stageLabel,
  timeLabel,
  unroll,
  type Lead,
  type Stage,
} from "./shared";

type ColKey =
  | "name"
  | "phone"
  | "email"
  | "pet"
  | "species"
  | "breed"
  | "stay"
  | "from"
  | "to"
  | "visit"
  | "visitTime"
  | "visitStatus"
  | "source"
  | "stage"
  | "stageAt"
  | "lostReason"
  | "note"
  | "added"
  | "typedIn"
  | "addedBy"
  | "websiteId";
type Filter = "all" | Stage;

/** Every detail saved on a lead, one column each, like a sheet. Scrolls sideways. */
const COLUMNS: { key: ColKey; label: string; w: number }[] = [
  { key: "name", label: "Name", w: 190 },
  { key: "phone", label: "Phone", w: 140 },
  { key: "pet", label: "Pet", w: 170 },
  { key: "species", label: "Dog or cat", w: 120 },
  { key: "breed", label: "Breed", w: 170 },
  { key: "visit", label: "Visit day", w: 120 },
  { key: "visitTime", label: "Visit time", w: 110 },
  { key: "source", label: "Came from", w: 150 },
  { key: "stage", label: "Stage", w: 140 },
  { key: "stageAt", label: "Stage changed", w: 140 },
  { key: "lostReason", label: "Why lost", w: 200 },
  { key: "note", label: "Note", w: 260 },
  { key: "typedIn", label: "Added on", w: 130 },
];
const TABLE_W = COLUMNS.reduce((n, c) => n + c.w, 0);

const addedBy = (id: string) =>
  id === "website"
    ? "Website"
    : id === "form"
      ? "Visit form"
      : (findStaff(id)?.name ?? "Team");
const visitStatusText = (e: Lead) =>
  !e.visitDate
    ? ""
    : e.visitMovedAt
      ? "Waiting on their reply"
      : e.visitStatus === "pending"
        ? "Waiting for a tick"
        : "Confirmed";
const speciesText = (e: Lead) =>
  e.species === "dog"
    ? "Dog"
    : e.species === "cat"
      ? "Cat"
      : e.species
        ? "Other"
        : "";

const askedAt = (e: Lead) => e.askedAt ?? e._creationTime;
const petWord = (e: Lead) =>
  e.breed ||
  (e.species === "dog" ? "Dog" : e.species === "cat" ? "Cat" : "No pet given");

export function Leads() {
  const { slide, tap } = useTapped();
  const board = useQuery(api.enquiries.board);
  const services = useQuery(api.services.list);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  // Newest first until a column is sorted.
  const [sort, setSort] = useState<{ key: ColKey; desc: boolean }>({
    key: "typedIn",
    desc: true,
  });
  // Per column, the values kept by its filter. Missing means "everything".
  const [kept, setKept] = useState<Partial<Record<ColKey, Set<string>>>>({});

  const all = board
    ? [...board.new, ...board.visited, ...board.follow_up, ...board.lost]
    : [];

  // What a row shows in a column, for the column's filter list.
  const valueOf = (e: Lead, k: ColKey): string => {
    const or = (v?: string) => v?.trim() || "None";
    switch (k) {
      case "name":
        return e.name;
      case "phone":
        return formatPhone(e.phone);
      case "email":
        return or(e.email);
      case "pet":
        return or(e.petName);
      case "species":
        return or(speciesText(e));
      case "breed":
        return or(e.breed);
      case "stay":
        return or(e.serviceName);
      case "from":
        return e.from ? dayMonth(e.from) : "None";
      case "to":
        return e.to ? dayMonth(e.to) : "None";
      case "visit":
        return e.visitDate ? dayMonth(e.visitDate) : "None";
      case "visitTime":
        return e.visitTime ? timeLabel(e.visitTime) : "None";
      case "visitStatus":
        return or(visitStatusText(e));
      case "source":
        return sourceLabel(e.source);
      case "stage":
        return stageLabel(e.stage);
      case "stageAt":
        return relativeDay(dayOf(e.stageAt));
      case "lostReason":
        return or(e.lostReason);
      case "note":
        return or(e.note);
      case "added":
        return relativeDay(dayOf(askedAt(e)));
      case "typedIn":
        return relativeDay(dayOf(e._creationTime));
      case "addedBy":
        return addedBy(e.createdBy);
      case "websiteId":
        return or(e.websiteLeadId);
    }
  };
  // How a column sorts: dates and times by when, words A to Z.
  const sortValue = (e: Lead, k: ColKey): string | number => {
    switch (k) {
      case "pet":
        return (e.petName || "~").toLowerCase();
      case "from":
        return e.from ?? "~";
      case "to":
        return e.to ?? "~";
      case "visitTime":
        return e.visitTime ?? "~";
      case "stageAt":
        return e.stageAt;
      case "typedIn":
        return e._creationTime;
      case "stay":
        return e.from ?? (e.serviceName ? `~${e.serviceName}` : "~~");
      case "visit":
        // Leads without a visit sink to the bottom when sorted A to Z.
        return e.visitDate ? `${e.visitDate} ${e.visitTime ?? ""}` : "~";
      case "stage":
        return STAGES.findIndex((s) => s.value === e.stage);
      case "added":
        return askedAt(e);
      default:
        return valueOf(e, k).toLowerCase();
    }
  };
  const passes = (e: Lead, skip?: ColKey) =>
    COLUMNS.every(
      (c) =>
        c.key === skip || !kept[c.key] || kept[c.key]!.has(valueOf(e, c.key)),
    );
  const inChip = (e: Lead) => filter === "all" || e.stage === filter;

  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const rows = all
    .filter(inChip)
    .filter((e) => passes(e))
    .filter(
      (e) =>
        !q ||
        e.name.toLowerCase().includes(q) ||
        (e.petName ?? "").toLowerCase().includes(q) ||
        (e.breed ?? "").toLowerCase().includes(q) ||
        (e.email ?? "").toLowerCase().includes(q) ||
        (e.note ?? "").toLowerCase().includes(q) ||
        (digits.length >= 3 && e.phone.includes(digits)),
    )
    .sort((a, b) => {
      const dir = sort.desc ? -1 : 1;
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });

  // A column's choices come from rows the other filters leave, like Sheets.
  const choicesFor = (k: ColKey): Choice[] => {
    const counts = new Map<string, number>();
    const order = new Map<string, string | number>();
    for (const e of all) {
      if (!inChip(e) || !passes(e, k)) continue;
      const v = valueOf(e, k);
      counts.set(v, (counts.get(v) ?? 0) + 1);
      const o = k === "pet" ? v.toLowerCase() : sortValue(e, k);
      // Dates list soonest first, whichever row of that day is seen first.
      if (!order.has(v) || o < order.get(v)!) order.set(v, o);
    }
    return [...counts]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => {
        const x = order.get(a.value)!;
        const y = order.get(b.value)!;
        return x < y ? -1 : x > y ? 1 : 0;
      });
  };
  const filtered = Object.keys(kept).length;

  // The numbers above the sheet.
  const weekAgo = addDays(today(), -6);
  const fresh = all.filter((e) => dayOf(askedAt(e)) >= weekAgo).length;
  const comingVisits = all.filter(
    (e) => e.visitDate && e.visitDate >= today() && e.stage !== "lost",
  ).length;
  const bySource = new Map<string, number>();
  for (const e of all) {
    const k = sourceLabel(e.source);
    bySource.set(k, (bySource.get(k) ?? 0) + 1);
  }
  const top = [...bySource].sort((a, b) => b[1] - a[1])[0];
  // Pressing a number lists its leads; pressing a lead finds it in the sheet.
  const listed = (list: Lead[]) =>
    list.map((e) => ({
      key: e._id,
      title: e.name,
      sub: [e.petName, formatPhone(e.phone)].filter(Boolean).join(", "),
      side: relativeDay(dayOf(askedAt(e))),
      onOpen: () => {
        setFilter("all");
        setSearch(e.phone);
      },
    }));
  const stats: Stat[] = [
    {
      label: "Open leads",
      value: all.length,
      list: listed(all),
      hint: "Not paid yet",
      icon: Inbox,
    },
    {
      label: "New this week",
      value: fresh,
      list: listed(all.filter((e) => dayOf(askedAt(e)) >= weekAgo)),
      hint: "Last 7 days",
      icon: UserPlus,
      tone: "#4fae4a",
      bars: Array.from({ length: 7 }, (_, i) => {
        const d = addDays(today(), i - 6);
        return {
          label: dayMonth(d),
          n: all.filter((e) => dayOf(askedAt(e)) === d).length,
        };
      }),
    },
    {
      label: "Visits coming up",
      value: comingVisits,
      list: listed(
        all.filter(
          (e) => e.visitDate && e.visitDate >= today() && e.stage !== "lost",
        ),
      ),
      hint: "From today on",
      icon: MapPin,
      tone: "#6cc4d8",
    },
    {
      label: "Most leads from",
      value: top ? top[0] : "None yet",
      list: listed(
        top ? all.filter((e) => sourceLabel(e.source) === top[0]) : [],
      ),
      hint: top ? `${top[1]} ${top[1] === 1 ? "lead" : "leads"}` : undefined,
      icon: Megaphone,
      tone: "#f59e5b",
    },
  ];

  const count = (f: Filter) =>
    f === "all" ? all.length : (board?.[f].length ?? 0);

  return (
    <section aria-label="Leads">
      <Stats stats={stats} loading={board === undefined} className="mb-8" />
      {/* Toolbar: same height as the Visits one, so switching doesn't jump. */}
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <Moving>
          <div className="flex flex-wrap gap-1 rounded-full border border-line bg-surface p-1">
            {(["all", ...STAGES.map((s) => s.value)] as Filter[]).map((f) => {
              const on = filter === f;
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    tap();
                    setFilter(f);
                  }}
                  className={cn(
                    "relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap",
                    on ? "text-black" : "text-ink-soft hover:text-ink",
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId="lead-stage"
                      transition={slide}
                      className="absolute inset-0 rounded-full bg-sunflower"
                    />
                  )}
                  {f !== "all" && (
                    <span
                      className={cn(
                        "relative size-1.5 rounded-full",
                        on && "bg-black/60!",
                      )}
                      style={{ backgroundColor: STAGE_COLOR[f] }}
                    />
                  )}
                  <span className="relative">
                    {f === "all"
                      ? "All"
                      : STAGES.find((s) => s.value === f)?.label}
                  </span>
                  <span
                    className={cn(
                      "relative tabular-nums",
                      on ? "text-black/60" : "text-ink-soft",
                    )}
                  >
                    {board ? count(f) : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </Moving>
        <div className="flex items-center gap-3">
          {filtered > 0 && (
            <button
              type="button"
              onClick={() => setKept({})}
              className="h-9 cursor-pointer rounded-lg px-3 text-[13px] font-medium text-sunflower hover:bg-surface-2"
            >
              Clear {filtered === 1 ? "filter" : `${filtered} filters`}
            </button>
          )}
          <SearchBox
            value={search}
            onChange={setSearch}
            label="Search leads"
            hint="Name, pet, phone or note"
          />
        </div>
      </div>

      {/* Table */}
      <div className="mt-6 overflow-x-auto">
        <table
          style={{ width: TABLE_W }}
          className="stack-table table-fixed border-separate border-spacing-y-1 text-left"
        >
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    "h-9 px-4 text-[12px] font-medium whitespace-nowrap text-ink-soft",
                    c.key === "name" && "sticky left-0 z-10 bg-app",
                  )}
                  style={{ width: c.w }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {c.label}
                    {sort.key === c.key &&
                      (sort.desc ? (
                        <ArrowDown className="size-3.5" />
                      ) : (
                        <ArrowUp className="size-3.5" />
                      ))}
                    <ColumnFilter
                      label={c.label}
                      choices={board ? choicesFor(c.key) : []}
                      kept={kept[c.key]}
                      sorted={
                        sort.key === c.key ? (sort.desc ? "desc" : "asc") : null
                      }
                      onSort={(dir) =>
                        setSort({ key: c.key, desc: dir === "desc" })
                      }
                      onApply={(next) =>
                        setKept((k) => {
                          const n = { ...k };
                          if (next) n[c.key] = next;
                          else delete n[c.key];
                          return n;
                        })
                      }
                    />
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {board === undefined ? (
              [0, 1, 2].map((i) => (
                <tr key={i}>
                  <td colSpan={COLUMNS.length} className="h-16 px-0">
                    <Shimmer className="h-14 rounded-2xl" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={COLUMNS.length}
                  className="px-4 py-14 text-center text-[14px] text-ink-soft"
                >
                  {all.length === 0
                    ? "No leads yet. They show up here as people ask."
                    : "Nobody matches that."}
                </td>
              </tr>
            ) : (
              rows.map((e) => (
                <Row key={e._id} e={e} services={services ?? []} />
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type Edit = {
  field: FunctionArgs<typeof api.enquiries.editCell>["field"];
  kind: "text" | "long" | "tel" | "email" | "date" | "time" | "select";
  value: string;
  options?: { value: string; label: string }[];
};

function Row({
  e,
  services,
}: {
  e: Lead;
  services: { _id: string; name: string }[];
}) {
  const move = useMutation(api.enquiries.setStage);
  // One line each, with a quieter second line under it where there is one.
  const cell = "h-14 px-4 py-2 text-[13.5px] whitespace-nowrap";
  // Empty cells stay empty, like a sheet. Hovering one shows it can be filled.
  const none = (
    <span className="block h-5 text-ink-soft/0 transition-colors group-hover/cell:text-ink-soft/50">
      Add
    </span>
  );

  const changeStage = async (stage: Stage) => {
    if (stage === e.stage) return;
    try {
      await move({ id: e._id, stage });
      toast(
        `${e.name} moved to ${STAGES.find((s) => s.value === stage)?.label}`,
        {
          action: {
            label: "Undo",
            onClick: () =>
              void move({
                id: e._id,
                stage: e.stage,
                lostReason: e.lostReason,
              }),
          },
        },
      );
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const quiet = (v?: string) =>
    v?.trim() ? (
      <span className="block truncate" title={v}>
        {v}
      </span>
    ) : (
      none
    );
  const day = (iso?: string) => (iso ? dayMonth(iso) : undefined);

  const cellFor = (k: ColKey) => {
    switch (k) {
      case "name":
        return <span className="block truncate font-semibold">{e.name}</span>;
      case "phone":
        return <span className="tabular-nums">{formatPhone(e.phone)}</span>;
      case "email":
        return quiet(e.email);
      case "pet":
        return e.petName || e.breed || e.species ? (
          <span className="flex min-w-0 items-center gap-2.5">
            <PetMark
              name={e.petName || e.name}
              species={
                e.species === "cat"
                  ? "cat"
                  : e.species === "dog"
                    ? "dog"
                    : "other"
              }
              breed={e.breed}
              size={30}
            />
            <span className="truncate font-semibold">
              {e.petName || petWord(e)}
            </span>
          </span>
        ) : (
          none
        );
      case "species":
        return quiet(speciesText(e));
      case "breed":
        return quiet(e.breed);
      case "stay":
        return quiet(e.serviceName);
      case "from":
        return quiet(day(e.from));
      case "to":
        return quiet(day(e.to));
      case "visit":
        return quiet(day(e.visitDate));
      case "visitTime":
        return quiet(e.visitTime ? timeLabel(e.visitTime) : undefined);
      case "visitStatus":
        return e.visitDate ? (
          <span
            className={cn(
              "block truncate",
              e.visitStatus === "pending" ? "text-sunflower" : "text-ink",
            )}
          >
            {visitStatusText(e)}
          </span>
        ) : (
          none
        );
      case "source":
        return quiet(sourceLabel(e.source));
      case "stage":
        return (
          <span onClick={(ev) => ev.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger
                className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium outline-none"
                style={{
                  backgroundColor: `${STAGE_COLOR[e.stage]}1f`,
                  color: e.stage === "lost" ? "#a1a1aa" : STAGE_COLOR[e.stage],
                }}
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: STAGE_COLOR[e.stage] }}
                />
                {stageLabel(e.stage)}
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className={cn("min-w-36 border border-line bg-surface", unroll)}
              >
                {STAGES.map((s) => (
                  <DropdownMenuItem
                    key={s.value}
                    onClick={() => changeStage(s.value)}
                    className="gap-2"
                  >
                    <span
                      className="size-1.5 rounded-full"
                      style={{ backgroundColor: STAGE_COLOR[s.value] }}
                    />
                    {s.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        );
      case "stageAt":
        return quiet(relativeDay(dayOf(e.stageAt)));
      case "lostReason":
        return e.stage === "lost" ? quiet(e.lostReason) : null;
      case "note":
        // Long notes wrap, so the row grows taller instead of wider.
        return e.note?.trim() ? (
          <span className="block py-1 leading-snug break-words whitespace-pre-line">
            {e.note}
          </span>
        ) : (
          none
        );
      case "added":
        return quiet(relativeDay(dayOf(askedAt(e))));
      case "typedIn":
        return quiet(relativeDay(dayOf(e._creationTime)));
      case "addedBy":
        return quiet(addedBy(e.createdBy));
      case "websiteId":
        return quiet(e.websiteLeadId);
    }
  };

  // Cells that can be changed right here, like a sheet.
  const edits: Partial<Record<ColKey, Edit>> = {
    name: { field: "name", kind: "text", value: e.name },
    phone: { field: "phone", kind: "tel", value: e.phone },
    email: { field: "email", kind: "email", value: e.email ?? "" },
    pet: { field: "petName", kind: "text", value: e.petName ?? "" },
    species: {
      field: "species",
      kind: "select",
      value: e.species ?? "",
      options: [
        { value: "", label: "Clear" },
        { value: "dog", label: "Dog" },
        { value: "cat", label: "Cat" },
        { value: "other", label: "Other" },
      ],
    },
    breed: { field: "breed", kind: "text", value: e.breed ?? "" },
    stay: {
      field: "serviceId",
      kind: "select",
      value: e.serviceId ?? "",
      options: [
        { value: "", label: "Clear" },
        ...services.map((x) => ({ value: x._id, label: x.name })),
      ],
    },
    from: { field: "from", kind: "date", value: e.from ?? "" },
    to: { field: "to", kind: "date", value: e.to ?? "" },
    visit: { field: "visitDate", kind: "date", value: e.visitDate ?? "" },
    visitTime: { field: "visitTime", kind: "time", value: e.visitTime ?? "" },
    source: {
      field: "source",
      kind: "select",
      value: e.source,
      options: [
        ...SOURCES,
        ...(SOURCES.some((x) => x.value === e.source)
          ? []
          : [{ value: e.source, label: sourceLabel(e.source) }]),
      ],
    },
    // Only a lost lead has a reason to give.
    ...(e.stage === "lost"
      ? {
          lostReason: {
            field: "lostReason" as const,
            kind: "text" as const,
            value: e.lostReason ?? "",
          },
        }
      : {}),
    note: { field: "note", kind: "long", value: e.note ?? "" },
  };

  return (
    <tr className="group [&>td]:bg-surface [&>td]:transition-colors [&>td:first-child]:rounded-l-2xl [&>td:last-child]:rounded-r-2xl hover:[&>td]:bg-surface-2 max-md:mb-2 max-md:rounded-2xl max-md:bg-surface max-md:[&>td]:bg-transparent">
      {COLUMNS.map((c) => (
        <td
          key={c.key}
          className={cn(
            cell,
            c.key === "phone" || c.key === "name"
              ? "text-ink"
              : "text-ink-soft",
            c.key === "pet" && "text-ink",
            c.key === "name" && "sticky left-0 z-10",
            c.key === "note" && "whitespace-normal",
          )}
        >
          {edits[c.key] ? (
            <EditCell id={e._id} edit={edits[c.key]!}>
              {cellFor(c.key)}
            </EditCell>
          ) : (
            cellFor(c.key)
          )}
        </td>
      ))}
    </tr>
  );
}

/**
 * A cell you click to change, like Google Sheets. Enter or clicking away
 * saves, Escape puts it back. Drop-downs save as soon as you pick.
 */
function EditCell({
  id,
  edit,
  children,
}: {
  id: Lead["_id"];
  edit: Edit;
  children: React.ReactNode;
}) {
  const save = useMutation(api.enquiries.editCell);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(edit.value);
  const box =
    "-mx-2 h-9 w-[calc(100%+1rem)] rounded-lg bg-surface-2 px-2 text-[13.5px] text-ink outline-none ring-1 ring-sunflower/60 [color-scheme:dark]";

  const commit = async (value: string) => {
    setOpen(false);
    if (value.trim() === edit.value.trim()) return;
    try {
      await save({ id, field: edit.field, value });
      toast("Saved");
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  if (edit.kind === "select")
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          title="Click to change"
          className="group/cell -mx-2 block w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-1 text-left outline-none hover:bg-white/5 data-popup-open:bg-white/5"
        >
          {children}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className={cn(
            "max-h-72 min-w-44 overflow-y-auto border border-line bg-surface",
            unroll,
          )}
        >
          {edit.options?.map((o) => (
            <DropdownMenuItem
              key={o.value}
              onClick={() => void commit(o.value)}
              className="justify-between gap-3"
            >
              {o.label}
              {o.value === edit.value && (
                <Check className="size-3.5 text-sunflower" />
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );

  if (!open)
    return (
      <button
        type="button"
        onClick={() => {
          setText(edit.value);
          setOpen(true);
        }}
        title="Click to change"
        className="group/cell -mx-2 block w-[calc(100%+1rem)] cursor-text rounded-lg px-2 py-1 text-left hover:bg-white/5"
      >
        {children}
      </button>
    );

  if (edit.kind === "long")
    return (
      <textarea
        autoFocus
        value={text}
        rows={2}
        maxLength={1000}
        onChange={(ev) => setText(ev.target.value)}
        onBlur={() => void commit(text)}
        onKeyDown={(ev) => {
          // Enter saves; Shift+Enter starts a new line.
          if (ev.key === "Enter" && !ev.shiftKey) {
            ev.preventDefault();
            ev.currentTarget.blur();
          }
          if (ev.key === "Escape") {
            setText(edit.value);
            setOpen(false);
          }
        }}
        className={cn(
          box,
          "h-auto resize-none py-1.5 leading-snug [field-sizing:content]",
        )}
      />
    );

  return (
    <input
      autoFocus
      type={edit.kind}
      value={text}
      inputMode={edit.kind === "tel" ? "numeric" : undefined}
      onChange={(ev) => setText(ev.target.value)}
      onBlur={() => void commit(text)}
      onKeyDown={(ev) => {
        if (ev.key === "Enter") ev.currentTarget.blur();
        if (ev.key === "Escape") {
          setText(edit.value);
          setOpen(false);
        }
      }}
      className={box}
    />
  );
}
