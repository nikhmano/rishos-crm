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
import Image from "next/image";
import { photoFor } from "@/lib/breed-photo";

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
    dot: "bg-[#e6e6ea]",
    tile: "border-[#e6e6ea]/45 bg-[#e6e6ea]/8",
  },
  arriving: {
    label: "Arriving today",
    dot: "bg-sunflower",
    tile: "border-sunflower/60 bg-sunflower/10",
  },
  leaving: {
    label: "Leaving today",
    dot: "bg-[#8a8a92]",
    tile: "border-[#8a8a92]/60 bg-[#8a8a92]/10",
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
      (s.status === "checked_in" && s.until >= date) ||
      (s.status === "booked" && s.checkIn <= date && s.checkOut >= date),
  );
  const stateOf = (s: Stay): Status =>
    s.status === "booked"
      ? "arriving"
      : s.checkOut === date || s.overdue
        ? "leaving"
        : "occupied";

  const tiles = data.rooms
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((room) => {
      const stays = live.filter((s) => s.roomId === room._id);
      // A kennel shows what matters most at the desk: who's leaving, then
      // who's in, then who's coming.
      const order: Status[] = ["leaving", "occupied", "arriving"];
      const status =
        order.find((st) => stays.some((s) => stateOf(s) === st)) ?? "vacant";
      return { room, stays, status };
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
      {/* The day at a glance: four numbers on one sheet of glass. */}
      <div className="grid grid-cols-2 gap-y-6 rounded-[28px] border border-white/10 bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-2xl px-5 py-6 sm:grid-cols-4 sm:px-7">
        {(["occupied", "arriving", "leaving", "vacant"] as const).map(
          (st, i) => (
            <div
              key={st}
              className={cn(
                "px-1 sm:px-6",
                i > 0 && "sm:border-l sm:border-white/10",
                i === 0 && "sm:pl-0",
              )}
            >
              <p className="flex items-center gap-2 text-[13px] text-ink-soft">
                <span className={cn("size-1.5 rounded-full", STATUS[st].dot)} />
                {STATUS[st].label}
              </p>
              <p className="mt-2.5 font-heading text-[34px] leading-none font-semibold tracking-[-0.035em] text-ink tabular-nums">
                {counts[st]}
                {st === "occupied" && (
                  <span className="ml-1.5 text-[15px] font-medium tracking-normal text-ink-soft">
                    of {tiles.length}
                  </span>
                )}
              </p>
              {st === "occupied" && (
                // How full the place is, as a thin line.
                <span
                  aria-hidden
                  className="mt-3 block h-[3px] w-full max-w-40 overflow-hidden rounded-full bg-line/70"
                >
                  <span
                    className="block h-full rounded-full bg-[#e6e6ea]"
                    style={{
                      width: `${tiles.length ? (counts.occupied / tiles.length) * 100 : 0}%`,
                    }}
                  />
                </span>
              )}
            </div>
          ),
        )}
      </div>

      {waiting.length > 0 && (
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <p className="flex items-center gap-2 text-[13.5px] font-medium text-sunflower">
            <span className="size-1.5 rounded-full bg-sunflower" />
            Not in a kennel yet
            <span className="text-ink-soft tabular-nums">{waiting.length}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {waiting.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => onOpen(s.key)}
                className="flex cursor-pointer items-center gap-2.5 rounded-full border border-sunflower/35 bg-sunflower/[0.05] py-1 pr-3.5 pl-1 text-[13.5px] transition-colors hover:border-sunflower/70"
              >
                <Face species={s.species} breed={s.breed} size={26} />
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
          <div className="flex items-baseline justify-between">
            <h2 className="font-heading text-[17px] font-semibold tracking-[-0.01em] text-ink">
              {g}
            </h2>
            <p className="text-[13px] text-ink-soft tabular-nums">
              {
                tiles.filter((t) => t.room.group === g && t.status !== "vacant")
                  .length
              }{" "}
              of {tiles.filter((t) => t.room.group === g).length} taken
            </p>
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {tiles
              .filter((t) => t.room.group === g)
              .map(({ room, stays, status }) => (
                <li key={room._id}>
                  <Tile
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
  room,
  stays,
  status,
  stateOf,
  onOpen,
  onNew,
}: {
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
          "group relative flex h-[112px] w-full cursor-pointer flex-col overflow-hidden rounded-2xl border px-3.5 pt-3 pb-3 text-left transition-[border-color,background-color,transform] duration-200 hover:-translate-y-px",
          // In the kennel: solid yellow. Coming today: dotted yellow.
          // Empty: plain grey.
          status === "vacant"
            ? "border-[#3a3a42] bg-transparent hover:border-[#55555e] hover:bg-surface/40"
            : status === "arriving"
              ? "border-dashed border-sunflower/70 bg-sunflower/[0.035] hover:border-sunflower"
              : "border-sunflower/80 bg-surface hover:border-sunflower",
        )}
      >
        <span className="flex items-center justify-between text-[12px]">
          <span
            className={cn(
              "font-semibold tracking-wide tabular-nums",
              status === "vacant" ? "text-ink-soft/50" : "text-ink-soft",
            )}
          >
            {short}
          </span>
          {status === "leaving" ? (
            <span className="rounded-full bg-[#ff6369]/14 px-2 py-0.5 text-[11px] font-medium text-[#ff6369]">
              Leaving
            </span>
          ) : status === "arriving" ? (
            // Coming today: said up here, so the Check in button below has
            // the bottom of the tile to itself.
            <span className="rounded-full bg-sunflower/12 px-2 py-0.5 text-[11px] font-medium text-sunflower">
              Arriving
            </span>
          ) : (
            <span className={cn("size-1.5 rounded-full", STATUS[status].dot)} />
          )}
        </span>
        {main ? (
          <span
            className={cn(
              "min-w-0",
              // Yet to come: name sits up top, the Check in button takes the bottom.
              canCheckIn ? "mt-1.5" : "mt-auto",
            )}
          >
            <span className="flex items-center gap-2">
              <Face species={main.species} breed={main.breed} size={26} />
              <PetLink
                petId={main.petId}
                className="truncate text-[14.5px] font-semibold text-ink"
              >
                {main.petName}
              </PetLink>
            </span>
            {canCheckIn && !busy ? null : busy ? (
              // Checking in: the tick takes the "arriving" line, so nothing overlaps.
              <span className="mt-1.5 block">
                <Moving>
                  <InlineMark yes label="Checked in" />
                </Moving>
              </span>
            ) : (
              <span className="mt-1 block truncate pl-[34px] text-[12px] text-ink-soft">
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
          <span className="mt-auto flex items-center gap-1 text-[12.5px] text-ink-soft/0 transition-colors group-hover:text-ink-soft">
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
          className="absolute right-3 bottom-3 h-7 cursor-pointer rounded-full bg-sunflower px-3 text-[12px] font-semibold text-black shadow-[0_4px_14px_-4px_rgba(242,194,48,0.55)] transition-[filter,transform] hover:brightness-110 active:scale-95"
        >
          Check in
        </button>
      )}
    </div>
  );
}

/** A small round photo of the breed, or a dog or cat line icon. */
export function Face({
  species,
  breed,
  size,
}: {
  species: string;
  breed: string | null;
  size: number;
}) {
  const photo = breed
    ? photoFor(breed, species === "cat" ? "cat" : "dog")
    : undefined;
  const Icon = species === "cat" ? Cat : Dog;
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-surface-2 ring-1 ring-line"
      style={{ width: size, height: size }}
    >
      {photo ? (
        <Image
          src={photo}
          alt=""
          width={size * 2}
          height={size * 2}
          draggable={false}
          className="size-full object-cover"
        />
      ) : (
        <Icon
          aria-hidden
          className="size-[55%] text-ink-soft"
          strokeWidth={1.75}
        />
      )}
    </span>
  );
}
