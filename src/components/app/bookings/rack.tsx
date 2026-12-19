"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Cat, Dog, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { cn } from "@/lib/utils";
import { Moving } from "@/components/still";
import { InlineMark } from "../enquiries/decided";
import type { NewBookingPrefill } from "./new-booking";
import { PetLink } from "@/components/app/pet-link";

type Board = FunctionReturnType<typeof api.rooms.board>;
type Room = Board["rooms"][number];
type Stay = Board["stays"][number];

type Status = "vacant" | "occupied" | "arriving" | "leaving";

// One colour per state, the same everywhere on this screen. Full kennels get
// a soft wash of their colour so they stand out from the empty ones.
const STATUS: Record<Status, { label: string; dot: string; tile: string }> = {
  vacant: { label: "Vacant", dot: "bg-[#4a4a52]", tile: "border-line" },
  occupied: {
    label: "Occupied",
    dot: "bg-[#4fae4a]",
    tile: "border-[#4fae4a]/55 bg-[#4fae4a]/12",
  },
  arriving: {
    label: "Arriving today",
    dot: "bg-sunflower",
    tile: "border-sunflower/60 bg-sunflower/10",
  },
  leaving: {
    label: "Leaving today",
    dot: "bg-[#ff8a4c]",
    tile: "border-[#ff8a4c]/60 bg-[#ff8a4c]/10",
  },
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const dayLabel = (d: string) =>
  `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

/**
 * The front desk: every kennel and cat room as a tile, showing who's in it
 * today, like a hotel's room rack. Tap a full one to open the stay, an empty
 * one to book it.
 */
export function RoomRack({
  data,
  date,
  onOpen,
  onNew,
}: {
  data: Board | undefined;
  date: string;
  onOpen: (key: string) => void;
  onNew: (prefill: NewBookingPrefill) => void;
}) {
  if (!data)
    return <div className="mt-5 h-[420px] rounded-xl bg-surface-2/60" />;

  // Today's stays that are still live: booked to come, or here now.
  const live = data.stays.filter(
    (s) =>
      (s.status === "checked_in" && s.checkOut >= date) ||
      (s.status === "booked" && s.checkIn <= date && s.checkOut >= date),
  );
  const stateOf = (s: Stay): Status =>
    s.status === "booked"
      ? "arriving"
      : s.checkOut === date
        ? "leaving"
        : "occupied";

  const tiles = data.rooms
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((room, i) => {
      const stays = live.filter((s) => s.roomId === room._id);
      // Every kennel has its own colour; the golden angle keeps neighbours
      // far apart on the colour wheel.
      const hue = Math.round((i * 137.508) % 360);
      // A kennel shows what matters most at the desk: who's leaving, then
      // who's in, then who's coming.
      const order: Status[] = ["leaving", "occupied", "arriving"];
      const status =
        order.find((st) => stays.some((s) => stateOf(s) === st)) ?? "vacant";
      return { room, stays, status, hue };
    });

  // Kennels for occupied and vacant; pets for who's coming and going, so it
  // matches the line at the top, kennel or not.
  const counts = {
    occupied: tiles.filter(
      (t) => t.status === "occupied" || t.status === "leaving",
    ).length,
    vacant: tiles.filter(
      (t) => t.status === "vacant" || t.status === "arriving",
    ).length,
    arriving: live.filter((s) => stateOf(s) === "arriving").length,
    leaving: live.filter((s) => stateOf(s) === "leaving").length,
  };
  const groups = [...new Set(tiles.map((t) => t.room.group))];
  const waiting = live.filter((s) => !s.roomId);

  return (
    <section aria-label="Kennels today" className="mt-5">
      <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-line sm:grid-cols-4 sm:divide-x sm:divide-line max-sm:[&>*:nth-child(odd)]:border-r max-sm:[&>*:nth-child(-n+2)]:border-b max-sm:[&>*]:border-line">
        {(["occupied", "arriving", "leaving", "vacant"] as const).map((st) => (
          <div key={st} className="px-5 py-4">
            <p className="flex items-center gap-2 text-[13.5px] text-ink-soft">
              <span className={cn("size-2 rounded-full", STATUS[st].dot)} />
              {STATUS[st].label}
            </p>
            <p className="mt-2 font-heading text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums">
              {counts[st]}
              {st === "occupied" && (
                <span className="ml-1 text-[15px] font-medium text-ink-soft">
                  of {tiles.length}
                </span>
              )}
            </p>
          </div>
        ))}
      </div>

      {waiting.length > 0 && (
        <div className="mt-6 rounded-xl border border-dashed border-sunflower/50 px-5 py-4">
          <p className="text-[14px] font-medium text-ink">
            Not in a kennel yet{" "}
            <span className="ml-1 text-ink-soft">{waiting.length}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {waiting.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => onOpen(s.key)}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-[13.5px] hover:bg-surface-2/50"
              >
                <Kind species={s.species} />
                <span className="font-semibold text-ink">{s.petName}</span>
                <span className="text-ink-soft">
                  {stateOf(s) === "arriving"
                    ? "arriving"
                    : `till ${dayLabel(s.checkOut)}`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {groups.map((g) => (
        <div key={g} className="mt-10">
          <h2 className="text-[14px] font-medium text-ink-soft">{g}</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {tiles
              .filter((t) => t.room.group === g)
              .map(({ room, stays, status, hue }) => (
                <li key={room._id}>
                  <Tile
                    hue={hue}
                    room={room}
                    stays={stays}
                    status={status}
                    stateOf={stateOf}
                    onOpen={onOpen}
                    onNew={() => onNew({ checkIn: date, roomId: room._id })}
                  />
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Tile({
  hue,
  room,
  stays,
  status,
  stateOf,
  onOpen,
  onNew,
}: {
  hue: number;
  room: Room;
  stays: Stay[];
  status: Status;
  stateOf: (s: Stay) => Status;
  onOpen: (key: string) => void;
  onNew: () => void;
}) {
  const main = stays.find((s) => stateOf(s) === status);
  const short = room.name.replace(/^Kennel\s+/, "K").replace(/^Cat\s+/, "C");
  const checkIn = useMutation(api.bookings.checkIn);
  const [busy, setBusy] = useState(false);
  const canCheckIn = status === "arriving" && main?.status === "booked";
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => (main ? onOpen(main.key) : onNew())}
        aria-label={
          main
            ? `${room.name}: ${main.petName}`
            : `${room.name}: vacant, book it`
        }
        className={cn(
          "group flex h-[104px] w-full cursor-pointer flex-col rounded-xl border border-line px-3 py-2.5 text-left hover:brightness-125",
        )}
        // A full kennel wears its own colour; an empty one stays plain.
        style={
          status === "vacant"
            ? undefined
            : {
                borderColor: `hsl(${hue} 70% 58% / 0.6)`,
                // Not in yet: just the outline, no fill.
                backgroundColor:
                  status === "arriving"
                    ? undefined
                    : `hsl(${hue} 70% 50% / 0.14)`,
              }
        }
      >
        <span className="flex items-center justify-between text-[12.5px] text-ink-soft">
          <span className="font-semibold tabular-nums">{short}</span>
          <span className={cn("size-2 rounded-full", STATUS[status].dot)} />
        </span>
        {main ? (
          <span
            className={cn(
              "min-w-0",
              // Yet to come: name sits up top, the Check in button takes the bottom.
              canCheckIn ? "mt-1.5" : "mt-auto",
            )}
          >
            <span className="flex items-center gap-1.5">
              <Kind species={main.species} />
              <PetLink
                petId={main.petId}
                className="truncate text-[14.5px] font-semibold text-ink"
              >
                {main.petName}
              </PetLink>
            </span>
            {busy ? (
              // Checking in: the tick takes the "arriving" line, so nothing overlaps.
              <span className="mt-1.5 block">
                <Moving>
                  <InlineMark yes label="Checked in" />
                </Moving>
              </span>
            ) : (
              <span className="mt-0.5 block truncate text-[12px] text-ink-soft">
                {status === "arriving"
                  ? "arriving"
                  : status === "leaving"
                    ? "leaving today"
                    : `till ${dayLabel(main.checkOut)}`}
                {stays.length > 1 && ` +${stays.length - 1}`}
              </span>
            )}
          </span>
        ) : (
          <span className="mt-auto flex items-center gap-1 text-[12.5px] text-ink-soft/60 group-hover:text-ink-soft">
            <Plus className="size-3.5" />
            Book
          </span>
        )}
      </button>
      {/* Yet to come: one tap to check them in, right from the tile. */}
      {canCheckIn && !busy && main && (
        <button
          type="button"
          onClick={async () => {
            setBusy(true);
            try {
              // Tick first, then save, so the tile changes after it draws.
              await new Promise((r) => setTimeout(r, 1000));
              await checkIn({ bookingId: main.bookingId });
            } catch (err) {
              toast.error(errorText(err));
            } finally {
              setBusy(false);
            }
          }}
          className="absolute right-2.5 bottom-2.5 h-7 cursor-pointer rounded-lg bg-sunflower px-2.5 text-[12px] font-semibold text-black hover:brightness-110"
        >
          Check in
        </button>
      )}
    </div>
  );
}

function Kind({ species }: { species: string }) {
  const Icon = species === "cat" ? Cat : Dog;
  return (
    <Icon
      aria-hidden
      className="size-3.5 shrink-0 text-ink-soft"
      strokeWidth={1.75}
    />
  );
}
