"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  Cake,
  Cat,
  Check,
  Dog,
  GraduationCap,
  Minus,
  Moon,
  Plus,
  Scissors,
  Search,
  Sun,
  Syringe,
  Waves,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Moving } from "@/components/still";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { addDays, dayMonth, diffDays, stayLabel, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Label, PetMark, field, formatPhone } from "../kit";
import { DatesField, primary, quiet, toIso } from "../enquiries/shared";
import { Calendar } from "@/components/ui/calendar";
import { useMe } from "../me";
import {
  BOARD_SIZES,
  PER_BOOKING_GROUPS,
  PRICE_LIST,
  boardSizeFromKg,
  extrasQuote,
  priceItem,
  stayQuote,
  type BoardSize,
} from "@/convex/lib/prices";
import { BreedPicker } from "@/components/breed-picker";

export type NewBookingPrefill = { checkIn?: string; roomId?: string };

type Species = "dog" | "cat";
type NewPet = {
  name: string;
  species?: Species;
  breed: string;
  vaccinated: boolean;
};
type Owner = {
  _id: Id<"customers">;
  name: string;
  phone: string;
  pets: Doc<"pets">[];
};

// Soft, no-bounce glide for things moving into place; a small pop for ticks.
const SPRING = { type: "spring", duration: 0.45, bounce: 0 } as const;
const POP = { type: "spring", duration: 0.35, bounce: 0.45 } as const;

const SPECIES = [
  { value: "dog" as const, label: "Dog" },
  { value: "cat" as const, label: "Cat" },
];

export function NewBooking({
  prefill,
  onDone,
}: {
  prefill?: NewBookingPrefill;
  onDone: () => void;
}) {
  const me = useMe();
  const admin = me.access === "admin";
  const services = useQuery(api.services.list);
  const save = useMutation(api.newBooking.save);

  // Owner: someone saved, or a new person.
  const [mode, setMode] = useState<"find" | "new">("find");
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState<Owner | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  // Pets: saved ones ticked, plus new ones typed in.
  const [picked, setPicked] = useState<Id<"pets">[]>([]);
  const [fresh, setFresh] = useState<NewPet[]>([]);

  // What they're coming for: one or more services. Boarding unless changed.
  const [chosen, setChosen] = useState<string[] | null>(null);
  // Day care dates, when it's booked alongside boarding.
  const [cFrom, setCFrom] = useState<string | undefined>();
  const [cTo, setCTo] = useState<string | undefined>();
  // Add-ons: "itemId|petKey" (or "itemId|all") to how many.
  const [extras, setExtras] = useState<Record<string, number>>({});
  const [from, setFrom] = useState<string | undefined>(prefill?.checkIn);
  const [to, setTo] = useState<string | undefined>(
    prefill?.checkIn ? addDays(prefill.checkIn, 1) : undefined,
  );
  const [rooms, setRooms] = useState<Record<string, string>>({});
  // Boarding size per dog (by the same key as kennels), for the price.
  const [sizes, setSizes] = useState<Record<string, BoardSize>>({});
  const [notes, setNotes] = useState("");
  const [rate, setRate] = useState("");
  const [saving, setSaving] = useState(false);
  // After Book: a tick draws itself over the form, then the panel closes.
  const [booked, setBooked] = useState<string | null>(null);

  const results = useQuery(
    api.customers.search,
    mode === "find" && !owner ? { q } : "skip",
  );
  const digits = phone.replace(/\D/g, "");
  const clash = useQuery(
    api.customers.byPhone,
    mode === "new" && digits.length >= 10 ? { phone } : "skip",
  );

  const boardSvc = services?.find((s) => s.unit === "night");
  const careSvc = services?.find((s) => s.unit === "day" && !s.groups);
  const picks = chosen ?? (boardSvc ? [boardSvc._id as string] : []);
  const hasBoard = !!boardSvc && picks.includes(boardSvc._id);
  const hasCare = !!careSvc && picks.includes(careSvc._id);
  const both = hasBoard && hasCare;
  const addOns = (services ?? []).filter(
    (s) => s.groups && picks.includes(s._id),
  );
  const addOnOnly = !hasBoard && !hasCare;
  // The stay the dates, kennels and rate box are about.
  const service = hasBoard ? boardSvc : hasCare ? careSvc : addOns[0];
  const unit = service?.unit ?? "night";
  // Only admins get prices from the server.
  const usual: number | undefined = addOnOnly
    ? undefined
    : ((service as { pricePaise?: number } | undefined)?.pricePaise ??
      undefined);
  const checkOut = unit === "day" ? (addOnOnly ? from : (to ?? from)) : to;
  const toggleService = (id: string) =>
    setChosen((cur) => {
      const now = cur ?? (boardSvc ? [boardSvc._id as string] : []);
      const next = now.includes(id)
        ? now.filter((x) => x !== id)
        : [...now, id];
      // Something always stays picked.
      return next.length > 0 ? next : now;
    });

  const datesOk =
    from !== undefined &&
    checkOut !== undefined &&
    (unit === "day" ? checkOut >= from : checkOut > from);

  // Who's on this booking, in order, with a key for their kennel choice.
  const pets = [
    ...(owner?.pets ?? [])
      .filter((p) => picked.includes(p._id))
      .map((p) => ({
        key: p._id as string,
        name: p.name,
        species: p.species,
        size: sizes[p._id] ?? p.boardSize ?? boardSizeFromKg(p.weightKg),
      })),
    ...fresh.map((p, i) => ({
      key: `new-${i}`,
      name: p.name.trim() || `New pet ${i + 1}`,
      species: p.species,
      size: sizes[`new-${i}`] as BoardSize | undefined,
    })),
  ];

  // Who's in which kennel on those nights, to grey out taken ones.
  const board = useQuery(
    api.rooms.board,
    datesOk ? { from: from!, to: checkOut! } : "skip",
  );
  const taken = (roomId: string) => {
    if (!board || !from || !checkOut) return false;
    const room = board.rooms.find((r) => r._id === roomId);
    if (!room) return false;
    const nights =
      unit === "day"
        ? Array.from({ length: diffDays(from, checkOut) + 1 }, (_, i) =>
            addDays(from, i),
          )
        : Array.from({ length: diffDays(from, checkOut) }, (_, i) =>
            addDays(from, i),
          );
    const mine = Object.values(rooms).filter((r) => r === roomId).length;
    return nights.some((d) => {
      const there = board.stays.filter(
        (s) =>
          s.roomId === roomId &&
          s.status !== "cancelled" &&
          (s.unit === "night"
            ? s.checkIn <= d && d < s.checkOut
            : s.checkIn <= d && d <= s.checkOut),
      ).length;
      return there + mine >= room.capacity;
    });
  };

  // A kennel picked on the board goes to the first pet it suits.
  const roomFor = (key: string, species?: string) => {
    if (rooms[key] !== undefined) return rooms[key];
    if (!prefill?.roomId || !board) return "";
    const room = board.rooms.find((r) => r._id === prefill.roomId);
    const first = pets.find((p) => p.species === room?.species);
    return first?.key === key && room?.species === species
      ? prefill.roomId
      : "";
  };

  const ownerOk =
    owner !== null ||
    (mode === "new" && name.trim() !== "" && digits.length >= 10 && !clash);
  const petsOk =
    pets.length > 0 &&
    fresh.every(
      (p) =>
        p.name.trim() !== "" &&
        p.species !== undefined &&
        p.breed.trim() !== "",
    );
  // Day care next to boarding: its own days, not on the boarding ones.
  const careDays = both && cFrom && cTo ? diffDays(cFrom, cTo) + 1 : 0;
  const careClash =
    both && !!from && !!to && !!cFrom && !!cTo && cFrom <= to && cTo >= from;
  const careOk = !both || (careDays > 0 && !careClash);

  // Add-ons picked, for the services still on and pets still on the booking.
  const groupsOn = new Set(addOns.flatMap((s) => s.groups ?? []));
  const extraPicks = Object.entries(extras)
    .map(([k, qty]) => {
      const [itemId, who] = k.split("|");
      const pet =
        who === "all" ? undefined : pets.findIndex((p) => p.key === who);
      return { key: k, itemId, qty, pet };
    })
    .filter(
      (x) =>
        x.pet !== -1 &&
        groupsOn.has(
          PRICE_LIST.find((g) => g.items.some((i) => i.id === x.itemId))?.id ??
            "",
        ),
    );
  const sizedFor = new Set(
    extraPicks
      .filter(
        (x) =>
          x.pet !== undefined &&
          priceItem(x.itemId)?.item.price instanceof Object,
      )
      .map((x) => pets[x.pet!].key),
  );
  // Boarding and size-priced add-ons need each dog's size.
  const dogs = pets.filter((p) => p.species === "dog");
  const needSize = dogs.filter((p) => hasBoard || sizedFor.has(p.key));
  const sizesOk = needSize.every((p) => p.size !== undefined);
  const ready =
    ownerOk &&
    petsOk &&
    sizesOk &&
    careOk &&
    (!addOnOnly || extraPicks.length > 0) &&
    service !== undefined &&
    datesOk &&
    !saving;

  const units = datesOk
    ? unit === "day"
      ? diffDays(from!, checkOut!) + 1
      : diffDays(from!, checkOut!)
    : 0;
  // The menu's price, with its savings, unless a price is set on the service
  // or an admin types their own rate.
  const quote =
    !addOnOnly && usual === undefined && pets.every((p) => p.species)
      ? stayQuote(
          unit,
          units,
          pets.map((p) => ({ species: p.species!, size: p.size })),
        )
      : undefined;
  const typed = rate.trim() !== "" ? Math.round(Number(rate) * 100) : undefined;
  const flat = typed ?? usual;
  const stayPaise =
    pets.length === 0 || units === 0
      ? undefined
      : addOnOnly
        ? 0
        : flat !== undefined && !Number.isNaN(flat)
          ? flat * units * pets.length
          : quote?.totalPaise;
  const careQuote =
    both && careDays > 0 && pets.every((p) => p.species)
      ? stayQuote(
          "day",
          careDays,
          pets.map((p) => ({ species: p.species!, size: p.size })),
        )
      : undefined;
  const carePaise = both
    ? (careSvc as { pricePaise?: number } | undefined)?.pricePaise !== undefined
      ? (careSvc as { pricePaise: number }).pricePaise * careDays * pets.length
      : careQuote?.totalPaise
    : 0;
  let extrasQ: ReturnType<typeof extrasQuote> | undefined;
  try {
    extrasQ = extrasQuote(
      extraPicks.map((x) => ({
        itemId: x.itemId,
        qty: x.qty,
        pet: x.pet,
        species: x.pet !== undefined ? pets[x.pet].species : undefined,
        size: x.pet !== undefined ? pets[x.pet].size : undefined,
      })),
      hasBoard ? units : 0,
    );
  } catch {
    extrasQ = undefined;
  }
  const total =
    stayPaise === undefined || carePaise === undefined || !extrasQ
      ? undefined
      : stayPaise + carePaise + extrasQ.totalPaise;
  const savings = typed === undefined ? (quote?.savings ?? []) : [];
  // When each add-on happens: grooming on the way home from boarding,
  // everything else on the first day.
  const extraDate = (itemId: string) =>
    priceItem(itemId)?.group.grooming && hasBoard && to ? to : from!;
  // One pet: its nightly rate shows in the box as the usual one.
  const oneRate =
    usual ?? (quote && pets.length === 1 ? quote.fullPaise / units : undefined);

  // Nights (or days) as a number you can nudge, instead of re-picking dates.
  const setLength = (n: number) => {
    if (!from) return;
    const len = Math.max(1, Math.min(60, n));
    setTo(unit === "day" ? addDays(from, len - 1) : addDays(from, len));
  };
  const startOn = (day: string) => {
    const len = datesOk ? units : 1;
    setFrom(day);
    setTo(unit === "day" ? addDays(day, len - 1) : addDays(day, len));
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!ready || !service) return;
    setSaving(true);
    try {
      await save({
        owner: owner ? { customerId: owner._id } : { name, phone },
        pets: [
          ...(owner?.pets ?? [])
            .filter((p) => picked.includes(p._id))
            .map((p) => ({
              petId: p._id,
              roomId: (roomFor(p._id, p.species) || undefined) as
                Id<"rooms"> | undefined,
              size: p.species === "dog" ? sizeOf(p._id) : undefined,
            })),
          ...fresh.map((p, i) => ({
            name: p.name,
            species: p.species,
            breed: p.breed || undefined,
            vaccinated: p.vaccinated,
            roomId: (roomFor(`new-${i}`, p.species) || undefined) as
              Id<"rooms"> | undefined,
            size: p.species === "dog" ? sizeOf(`new-${i}`) : undefined,
          })),
        ],
        stays: addOnOnly
          ? [{ serviceId: service._id, checkIn: from!, checkOut: from! }]
          : [
              ...(hasBoard
                ? [{ serviceId: boardSvc!._id, checkIn: from!, checkOut: to! }]
                : []),
              ...(hasCare
                ? [
                    {
                      serviceId: careSvc!._id,
                      checkIn: both ? cFrom! : from!,
                      checkOut: both ? cTo! : checkOut!,
                    },
                  ]
                : []),
            ],
        extras: extraPicks.map((x) => ({
          itemId: x.itemId,
          qty: x.qty,
          pet: x.pet,
          date: extraDate(x.itemId),
        })),
        notes: notes.trim() || undefined,
        unitPricePaise:
          admin && rate.trim() !== ""
            ? Math.round(Number(rate) * 100)
            : undefined,
      });
      setBooked(
        `${joinNames(pets.map((p) => p.name))}, ${
          addOnOnly
            ? `${joinNames(addOns.map((s) => s.name.toLowerCase()))} on ${dayMonth(from!)}`
            : [
                hasBoard ? `boarding ${stayLabel(from!, to!, "night")}` : "",
                hasCare
                  ? `day care ${stayLabel(both ? cFrom! : from!, both ? cTo! : checkOut!, "day")}`
                  : "",
              ]
                .filter(Boolean)
                .join(", ")
        }`,
      );
      window.setTimeout(onDone, 1500);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const pickOwner = (o: Owner) => {
    setOwner(o);
    setPicked(o.pets.length === 1 ? [o.pets[0]._id] : []);
    setFresh(o.pets.length === 0 ? [blankPet()] : []);
    setRooms({});
  };

  return (
    <Moving>
      <motion.form
        onSubmit={submit}
        data-tab-boxes
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className="relative flex h-full min-h-0 flex-col"
      >
        <div className="px-6 pt-7 pb-6">
          <h2 className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
            Add booking
          </h2>
          <p className="mt-1 text-[13.5px] text-ink-soft">
            Who, which pets, when, and where they sleep.
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid gap-8 px-6 pb-8">
            <Group step={1} title="Owner" done={ownerOk}>
              {owner ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
                  <Faces pets={owner.pets} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium text-ink">
                      {owner.name}
                    </p>
                    <p className="text-[13px] text-ink-soft tabular-nums">
                      {formatPhone(owner.phone)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOwner(null);
                      setPicked([]);
                      setFresh([]);
                      setRooms({});
                    }}
                    className="h-8 cursor-pointer rounded-lg px-2.5 text-[13px] font-medium text-ink-soft hover:bg-surface-2 hover:text-ink"
                  >
                    Change
                  </button>
                </div>
              ) : mode === "find" ? (
                <div className="grid gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-soft" />
                    <input
                      className={cn(field, "pl-10")}
                      placeholder="Owner's name, phone or pet's name"
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      autoFocus
                      autoComplete="off"
                      aria-label="Find an owner"
                    />
                  </div>
                  <div className="grid max-h-64 overflow-y-auto rounded-xl border border-line">
                    {(results ?? []).slice(0, 6).map((c) => (
                      <button
                        key={c._id}
                        type="button"
                        onClick={() => pickOwner(c)}
                        className="flex cursor-pointer items-center gap-3 border-b border-line px-4 py-2.5 text-left last:border-b-0 hover:bg-surface"
                      >
                        <Faces pets={c.pets} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14.5px] text-ink">
                            {c.name}
                          </span>
                          <span className="block truncate text-[12.5px] text-ink-soft">
                            {c.pets.map((p) => p.name).join(", ") ||
                              "No pets yet"}
                          </span>
                        </span>
                        <span className="shrink-0 text-[12.5px] text-ink-soft tabular-nums">
                          {formatPhone(c.phone)}
                        </span>
                      </button>
                    ))}
                    {results !== undefined && results.length === 0 && (
                      <p className="px-4 py-3 text-[13.5px] text-ink-soft">
                        Nobody saved by that name or number.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("new");
                      setFresh([blankPet()]);
                      if (/^[\d\s+]+$/.test(q)) setPhone(tenDigits(q));
                      else setName(q);
                    }}
                    className="justify-self-start text-[13.5px] font-medium text-sunflower hover:underline"
                  >
                    New owner
                  </button>
                </div>
              ) : (
                <div className="grid gap-3">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="nb-name">Name</Label>
                      <input
                        id="nb-name"
                        className={field}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        autoComplete="off"
                        autoFocus
                      />
                    </div>
                    <div>
                      <Label htmlFor="nb-phone">Phone</Label>
                      <input
                        id="nb-phone"
                        className={cn(field, "tabular-nums")}
                        value={phone}
                        onChange={(e) => setPhone(tenDigits(e.target.value))}
                        inputMode="tel"
                        autoComplete="off"
                      />
                    </div>
                  </div>
                  {clash && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-sunflower/30 bg-sunflower/[0.06] px-4 py-3 text-[13.5px]">
                      <span className="text-ink">
                        This number is saved for {clash.name}.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMode("find");
                          setQ(clash.phone);
                        }}
                        className="shrink-0 font-semibold text-sunflower hover:underline"
                      >
                        Use them
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("find");
                      setFresh([]);
                    }}
                    className="justify-self-start text-[13.5px] font-medium text-ink-soft hover:text-ink"
                  >
                    Find a saved owner instead
                  </button>
                </div>
              )}
            </Group>

            {(owner || mode === "new") && (
              <Group step={2} title="Pets" done={petsOk}>
                {owner && owner.pets.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {owner.pets.map((p) => {
                      const on = picked.includes(p._id);
                      return (
                        <button
                          key={p._id}
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          onClick={() =>
                            setPicked((x) =>
                              on
                                ? x.filter((id) => id !== p._id)
                                : [...x, p._id],
                            )
                          }
                          className={cn(
                            "relative flex cursor-pointer flex-col items-center gap-2 rounded-2xl border px-2 pt-3.5 pb-3 transition-colors",
                            on
                              ? "border-sunflower/70 bg-sunflower/[0.08]"
                              : "border-line bg-surface hover:bg-surface-2",
                          )}
                        >
                          <PetMark
                            name={p.name}
                            species={p.species}
                            size={48}
                          />
                          <span className="w-full min-w-0 text-center">
                            <span
                              className={cn(
                                "block truncate text-[14px] font-semibold",
                                on ? "text-sunflower" : "text-ink",
                              )}
                            >
                              {p.name}
                            </span>
                            <span className="block truncate text-[12px] text-ink-soft">
                              {p.breed || (p.species === "cat" ? "Cat" : "Dog")}
                            </span>
                          </span>
                          <AnimatePresence>
                            {on && (
                              <motion.span
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                exit={{ scale: 0 }}
                                transition={POP}
                                className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-sunflower text-black"
                              >
                                <Check className="size-3.5" strokeWidth={3} />
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </button>
                      );
                    })}
                  </div>
                )}

                {fresh.map((p, i) => (
                  <div
                    key={i}
                    className="grid gap-3 rounded-xl border border-line p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-medium text-ink">
                        New pet
                      </span>
                      {(owner || fresh.length > 1) && (
                        <button
                          type="button"
                          aria-label="Remove this pet"
                          onClick={() =>
                            setFresh((x) => x.filter((_, j) => j !== i))
                          }
                          className="grid size-7 cursor-pointer place-items-center rounded-lg text-ink-soft hover:bg-surface-2 hover:text-ink"
                        >
                          <X className="size-4" />
                        </button>
                      )}
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Dog or cat"
                      className="grid grid-cols-2 gap-2"
                    >
                      {SPECIES.map((o) => {
                        const on = p.species === o.value;
                        const Icon = o.value === "dog" ? Dog : Cat;
                        return (
                          <button
                            key={o.value}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() =>
                              editPet(
                                i,
                                o.value === p.species
                                  ? {}
                                  : { species: o.value, breed: "" },
                              )
                            }
                            className={cn(
                              "flex h-14 cursor-pointer items-center justify-center gap-2.5 rounded-xl border text-[15px] font-semibold transition-colors",
                              on
                                ? "border-sunflower/70 bg-sunflower/[0.08] text-sunflower"
                                : "border-line bg-surface text-ink hover:bg-surface-2",
                            )}
                          >
                            <Icon className="size-6" strokeWidth={1.6} />
                            {o.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        className={field}
                        placeholder="Name"
                        aria-label="Pet's name"
                        value={p.name}
                        onChange={(e) => editPet(i, { name: e.target.value })}
                        autoComplete="off"
                      />
                      <BreedPicker
                        species={p.species}
                        value={p.breed}
                        onChange={(breed) => editPet(i, { breed })}
                      />
                    </div>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={p.vaccinated}
                      onClick={() => editPet(i, { vaccinated: !p.vaccinated })}
                      className="flex cursor-pointer items-center gap-2.5 justify-self-start text-[14px] text-ink"
                    >
                      <span
                        className={cn(
                          "grid size-5 place-items-center rounded-md border transition-colors",
                          p.vaccinated
                            ? "border-sunflower bg-sunflower text-black"
                            : "border-line bg-surface",
                        )}
                      >
                        {p.vaccinated && (
                          <Check className="size-3.5" strokeWidth={3} />
                        )}
                      </span>
                      Vaccinations are up to date
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => setFresh((x) => [...x, blankPet()])}
                  className="inline-flex items-center gap-1.5 justify-self-start text-[13.5px] font-medium text-sunflower hover:underline"
                >
                  <Plus className="size-4" />
                  {owner && owner.pets.length > 0
                    ? "A pet that isn't saved"
                    : "Another pet"}
                </button>
              </Group>
            )}

            <Group
              step={3}
              title="Stay"
              done={service !== undefined && datesOk && careOk}
            >
              <div
                role="group"
                aria-label="Services"
                className="grid grid-cols-4 gap-2"
              >
                {(services ?? []).map((s) => {
                  const on = picks.includes(s._id);
                  const Icon = iconFor(s.name);
                  return (
                    <button
                      key={s._id}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggleService(s._id)}
                      className={cn(
                        "relative flex h-[76px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border px-1.5 text-center text-[12.5px] leading-tight font-semibold transition-colors",
                        on
                          ? "border-sunflower/70 bg-sunflower/[0.08] text-sunflower"
                          : "border-line bg-surface text-ink hover:bg-surface-2",
                      )}
                    >
                      <Icon className="size-5" strokeWidth={1.6} />
                      {s.name}
                    </button>
                  );
                })}
              </div>
              {both ? (
                <TwoStays
                  board={{ from, to }}
                  care={{ from: cFrom, to: cTo }}
                  onBoard={(a, b) => {
                    setFrom(a);
                    setTo(b);
                  }}
                  onCare={(a, b) => {
                    setCFrom(a);
                    setCTo(b);
                  }}
                  clash={careClash}
                />
              ) : (
                <>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {[
                      { label: "Today", day: today() },
                      { label: "Tomorrow", day: addDays(today(), 1) },
                    ].map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        onClick={() => startOn(c.day)}
                        className={cn(
                          "h-9 cursor-pointer rounded-xl border px-3.5 text-[13.5px] font-medium transition-colors",
                          from === c.day
                            ? "border-sunflower/70 bg-sunflower/[0.08] text-sunflower"
                            : "border-line bg-surface text-ink hover:bg-surface-2",
                        )}
                      >
                        {c.label}
                      </button>
                    ))}
                    <span className="text-[13px] text-ink-soft">
                      or pick dates
                    </span>
                  </div>
                  <DatesField
                    from={from}
                    to={unit === "day" ? to : to}
                    notBefore={today()}
                    optional={false}
                    label={
                      addOnOnly
                        ? "Day"
                        : unit === "day"
                          ? "Days"
                          : "Check-in to check-out"
                    }
                    placeholder={
                      addOnOnly
                        ? "Pick the day (click it twice)"
                        : unit === "day"
                          ? "Pick the day (click it twice for one day)"
                          : "Pick check-in, then check-out"
                    }
                    onChange={(a, b) => {
                      setFrom(a);
                      setTo(addOnOnly ? a : b);
                    }}
                  />
                  {datesOk && !addOnOnly && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5">
                      <span className="text-[14px] text-ink">
                        <span className="relative inline-flex h-7 min-w-[1ch] overflow-hidden align-bottom font-heading text-[22px] leading-7 font-semibold tabular-nums">
                          <AnimatePresence mode="popLayout" initial={false}>
                            <motion.span
                              key={units}
                              initial={{ y: "100%", opacity: 0 }}
                              animate={{ y: 0, opacity: 1 }}
                              exit={{ y: "-100%", opacity: 0 }}
                              transition={SPRING}
                            >
                              {units}
                            </motion.span>
                          </AnimatePresence>
                        </span>{" "}
                        {unit === "day"
                          ? units === 1
                            ? "day"
                            : "days"
                          : units === 1
                            ? "night"
                            : "nights"}
                        <span className="ml-2 text-[13px] text-ink-soft">
                          goes home {dayMonth(checkOut!)}
                        </span>
                      </span>
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="One less"
                          disabled={units <= 1}
                          onClick={() => setLength(units - 1)}
                          className="grid size-9 cursor-pointer place-items-center rounded-lg border border-line text-ink hover:bg-surface-2 disabled:cursor-default disabled:opacity-30"
                        >
                          <Minus className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="One more"
                          onClick={() => setLength(units + 1)}
                          className="grid size-9 cursor-pointer place-items-center rounded-lg border border-line text-ink hover:bg-surface-2"
                        >
                          <Plus className="size-4" />
                        </button>
                      </span>
                    </div>
                  )}
                </>
              )}
              {needSize.length > 0 && (
                <div className="grid gap-2.5 pt-1">
                  <p className="text-[13px] text-ink-soft">
                    Size, for the nightly rate
                  </p>
                  {needSize.map((p) => (
                    <div
                      key={p.key}
                      className="grid grid-cols-[minmax(0,7rem)_1fr] items-center gap-3"
                    >
                      <span className="truncate text-[14px] font-medium text-ink">
                        {p.name}
                      </span>
                      <div
                        role="radiogroup"
                        aria-label={`Size of ${p.name}`}
                        className="grid grid-cols-4 gap-1.5"
                      >
                        {BOARD_SIZES.map((o) => {
                          const on = p.size === o.value;
                          return (
                            <button
                              key={o.value}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              title={o.hint}
                              onClick={() =>
                                setSizes((x) => ({ ...x, [p.key]: o.value }))
                              }
                              className={cn(
                                "flex h-11 cursor-pointer flex-col items-center justify-center rounded-lg border leading-tight",
                                on
                                  ? "border-sunflower/70 bg-sunflower/[0.08] text-sunflower"
                                  : "border-line bg-surface text-ink hover:bg-surface-2",
                              )}
                            >
                              <span className="text-[13px] font-semibold">
                                {o.label}
                              </span>
                              <span
                                className={cn(
                                  "text-[10.5px]",
                                  on ? "text-sunflower/80" : "text-ink-soft",
                                )}
                              >
                                {o.hint}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {from && unit === "night" && to === from && (
                <p className="text-[13px] text-terracotta">
                  Boarding needs at least one night. Pick a later check-out.
                </p>
              )}
            </Group>

            {addOns.length > 0 && pets.length > 0 && (
              <Group title="Add-ons">
                <div className="grid gap-6">
                  {addOns.map((svc) => (
                    <div key={svc._id} className="grid gap-2.5">
                      <p className="flex items-center gap-2 text-[14px] font-semibold text-ink">
                        {(() => {
                          const Icon = iconFor(svc.name);
                          return (
                            <Icon
                              className="size-4 text-sunflower"
                              strokeWidth={1.8}
                            />
                          );
                        })()}
                        {svc.name}
                      </p>
                      {(svc.groups ?? []).map((gid) => {
                        const group = PRICE_LIST.find((g) => g.id === gid);
                        if (!group) return null;
                        const perBooking = PER_BOOKING_GROUPS.includes(gid);
                        const items = group.items.filter(
                          (i) =>
                            !i.species ||
                            pets.some((p) => p.species === i.species),
                        );
                        if (items.length === 0) return null;
                        return (
                          <div key={gid} className="grid gap-2">
                            {(svc.groups ?? []).length > 1 && (
                              <p className="text-[12.5px] text-ink-soft">
                                {group.name}
                              </p>
                            )}
                            <div className="flex flex-wrap gap-1.5">
                              {items.map((i) => {
                                const fits = perBooking
                                  ? ["all"]
                                  : pets
                                      .filter(
                                        (p) =>
                                          !i.species || p.species === i.species,
                                      )
                                      .map((p) => p.key);
                                const keys = fits.map((k) => `${i.id}|${k}`);
                                const on = keys.some((k) => extras[k]);
                                return (
                                  <button
                                    key={i.id}
                                    type="button"
                                    role="checkbox"
                                    aria-checked={on}
                                    title={i.note}
                                    onClick={() =>
                                      setExtras((x) => {
                                        const next = { ...x };
                                        for (const k of keys) {
                                          if (on) delete next[k];
                                          else next[k] = i.minQty ?? 1;
                                        }
                                        return next;
                                      })
                                    }
                                    className={cn(
                                      "h-9 cursor-pointer rounded-xl border px-3 text-[13px] font-medium transition-colors",
                                      on
                                        ? "border-sunflower/70 bg-sunflower/[0.08] text-sunflower"
                                        : "border-line bg-surface text-ink hover:bg-surface-2",
                                    )}
                                  >
                                    {i.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}

                  {extraPicks.length > 0 && (
                    <div className="grid gap-1.5">
                      {extraPicks.map((x) => {
                        const item = priceItem(x.itemId)!.item;
                        const pet =
                          x.pet !== undefined ? pets[x.pet] : undefined;
                        const line = extrasQ?.lines.find(
                          (l) => l.itemId === x.itemId && l.pet === x.pet,
                        );
                        const counted =
                          item.per !== undefined || item.minQty !== undefined;
                        return (
                          <div
                            key={x.key}
                            className="flex items-center gap-3 rounded-xl bg-surface px-3.5 py-2"
                          >
                            <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">
                              {item.name}
                              {pet && (
                                <span className="text-ink-soft">
                                  , {pet.name}
                                </span>
                              )}
                              <span className="ml-2 text-[12px] text-ink-soft">
                                {dayMonth(extraDate(x.itemId) ?? today())}
                              </span>
                            </span>
                            {counted && (
                              <span className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label="One less"
                                  disabled={x.qty <= (item.minQty ?? 1)}
                                  onClick={() =>
                                    setExtras((e) => ({
                                      ...e,
                                      [x.key]: x.qty - 1,
                                    }))
                                  }
                                  className="grid size-7 cursor-pointer place-items-center rounded-md border border-line hover:bg-surface-2 disabled:cursor-default disabled:opacity-30"
                                >
                                  <Minus className="size-3.5" />
                                </button>
                                <span className="w-12 text-center text-[13px] tabular-nums">
                                  {x.qty} {item.per ?? "wk"}
                                </span>
                                <button
                                  type="button"
                                  aria-label="One more"
                                  onClick={() =>
                                    setExtras((e) => ({
                                      ...e,
                                      [x.key]: Math.min(99, x.qty + 1),
                                    }))
                                  }
                                  className="grid size-7 cursor-pointer place-items-center rounded-md border border-line hover:bg-surface-2"
                                >
                                  <Plus className="size-3.5" />
                                </button>
                              </span>
                            )}
                            {admin && line && (
                              <span className="text-[13px] text-ink tabular-nums">
                                ₹
                                {(line.amountPaise / 100).toLocaleString(
                                  "en-IN",
                                )}
                              </span>
                            )}
                            <button
                              type="button"
                              aria-label={`Remove ${item.name}`}
                              onClick={() =>
                                setExtras((e) => {
                                  const next = { ...e };
                                  delete next[x.key];
                                  return next;
                                })
                              }
                              className="grid size-7 cursor-pointer place-items-center rounded-md text-ink-soft hover:bg-surface-2 hover:text-ink"
                            >
                              <X className="size-4" />
                            </button>
                          </div>
                        );
                      })}
                      {extrasQ?.lines
                        .filter((l) => l.amountPaise < 0)
                        .map((l) => (
                          <p
                            key={l.itemId}
                            className="flex justify-between px-3.5 text-[13px] text-lawn tabular-nums"
                          >
                            <span>{l.name}</span>
                            {admin && (
                              <span>
                                −₹
                                {(-l.amountPaise / 100).toLocaleString("en-IN")}
                              </span>
                            )}
                          </p>
                        ))}
                    </div>
                  )}
                </div>
              </Group>
            )}

            {pets.length > 0 && datesOk && !addOnOnly && (
              <Group
                step={4}
                title="Where they sleep"
                done={pets.every((p) => roomFor(p.key, p.species) !== "")}
              >
                <div className="grid gap-5">
                  {pets.map((p) => {
                    const value = roomFor(p.key, p.species);
                    const fits = (board?.rooms ?? [])
                      .filter((r) => !p.species || r.species === p.species)
                      .sort((a, b) => a.sortOrder - b.sortOrder);
                    // Kennels other pets on this booking already have.
                    const others = new Set(
                      pets
                        .filter((o) => o.key !== p.key)
                        .map((o) => roomFor(o.key, o.species))
                        .filter(Boolean),
                    );
                    return (
                      <div key={p.key} className="grid gap-2">
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex min-w-0 items-center gap-2">
                            {p.species && (
                              <PetMark
                                name={p.name}
                                species={p.species}
                                size={26}
                              />
                            )}
                            <span className="truncate text-[14.5px] font-medium text-ink">
                              {p.name}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRooms((x) => ({ ...x, [p.key]: "" }))
                            }
                            className={cn(
                              "h-8 cursor-pointer rounded-lg px-2.5 text-[12.5px] font-medium",
                              value === ""
                                ? "text-sunflower"
                                : "text-ink-soft hover:text-ink",
                            )}
                          >
                            {value === "" ? "Pick later" : "Clear"}
                          </button>
                        </div>
                        {board === undefined ? (
                          <div className="h-24 rounded-xl bg-surface-2/60" />
                        ) : (
                          <div
                            role="radiogroup"
                            aria-label={`Kennel for ${p.name}`}
                            className="grid grid-cols-7 gap-1.5"
                          >
                            {fits.map((r) => {
                              const on = value === r._id;
                              const busy = !on && taken(r._id);
                              const sibling = !on && others.has(r._id);
                              const short =
                                r.name.match(/\d+/)?.[0] ?? r.name.slice(0, 3);
                              return (
                                <button
                                  key={r._id}
                                  type="button"
                                  role="radio"
                                  aria-checked={on}
                                  aria-label={`${r.name}${busy ? ", taken" : ""}`}
                                  title={busy ? `${r.name} is taken` : r.name}
                                  disabled={busy}
                                  onClick={() =>
                                    setRooms((x) => ({ ...x, [p.key]: r._id }))
                                  }
                                  className={cn(
                                    "relative grid h-10 cursor-pointer place-items-center rounded-lg border text-[13px] font-semibold tabular-nums",
                                    on
                                      ? "border-transparent text-black"
                                      : busy
                                        ? "cursor-default border-transparent bg-surface-2/50 text-ink-soft/30"
                                        : sibling
                                          ? "border-sunflower/40 text-sunflower/70"
                                          : "border-line bg-surface text-ink hover:border-sunflower/60",
                                  )}
                                >
                                  {on && (
                                    <motion.span
                                      layoutId={`kennel-${p.key}`}
                                      transition={SPRING}
                                      className="absolute inset-0 rounded-lg bg-sunflower"
                                    />
                                  )}
                                  <span className="relative">
                                    {r.species === "cat"
                                      ? `C${short}`
                                      : `K${short}`}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Group>
            )}

            <Group title="Note">
              <textarea
                className={cn(field, "h-auto min-h-20 py-3")}
                placeholder="Food, medicines, anything the team should know"
                aria-label="Note"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
              />
            </Group>

            {admin && (
              <Group title="Price">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4">
                  <div>
                    <Label
                      htmlFor="nb-rate"
                      hint={
                        total === undefined
                          ? "No price set yet"
                          : "Leave empty for the usual rate"
                      }
                    >
                      Per pet, per {unit}
                    </Label>
                    <div className="relative">
                      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
                        ₹
                      </span>
                      <input
                        id="nb-rate"
                        className={cn(field, "pl-8 tabular-nums")}
                        inputMode="numeric"
                        value={rate}
                        placeholder={
                          oneRate !== undefined ? String(oneRate / 100) : ""
                        }
                        onChange={(e) =>
                          setRate(e.target.value.replace(/[^\d]/g, ""))
                        }
                        autoComplete="off"
                      />
                    </div>
                  </div>
                  <p className="pb-2.5 text-right">
                    <span className="block text-[12.5px] text-ink-soft">
                      Total
                    </span>
                    <span className="font-heading text-[20px] font-semibold text-ink tabular-nums">
                      {total !== undefined && units > 0
                        ? `₹${(total / 100).toLocaleString("en-IN")}`
                        : "–"}
                    </span>
                  </p>
                </div>
                {(both || (extrasQ && extrasQ.totalPaise !== 0)) &&
                  total !== undefined && (
                    <div className="grid gap-1 text-[13px] text-ink-soft tabular-nums">
                      {!addOnOnly && stayPaise !== undefined && (
                        <p className="flex justify-between">
                          <span>{hasBoard ? "Boarding" : "Day care"}</span>
                          <span>
                            ₹{(stayPaise / 100).toLocaleString("en-IN")}
                          </span>
                        </p>
                      )}
                      {both && carePaise !== undefined && (
                        <p className="flex justify-between">
                          <span>
                            Day care, {careDays}{" "}
                            {careDays === 1 ? "day" : "days"}
                          </span>
                          <span>
                            ₹{(carePaise / 100).toLocaleString("en-IN")}
                          </span>
                        </p>
                      )}
                      {extrasQ && extrasQ.totalPaise !== 0 && (
                        <p className="flex justify-between">
                          <span>Add-ons</span>
                          <span>
                            ₹
                            {(extrasQ.totalPaise / 100).toLocaleString("en-IN")}
                          </span>
                        </p>
                      )}
                    </div>
                  )}
                {savings.length > 0 && total !== undefined && (
                  <div className="grid gap-1 text-[13px]">
                    {savings.map((x) => (
                      <p
                        key={x.name}
                        className="flex justify-between text-lawn tabular-nums"
                      >
                        <span>{x.name}</span>
                        <span>−₹{(x.paise / 100).toLocaleString("en-IN")}</span>
                      </p>
                    ))}
                  </div>
                )}
              </Group>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-line px-6 py-4">
          {/* The booking so far, in one line: it fills in as you go. */}
          <p className="min-w-0 flex-1 truncate text-[13.5px] text-ink-soft">
            {pets.length > 0 ? (
              <span className="font-medium text-ink">
                {joinNames(pets.map((p) => p.name))}
              </span>
            ) : owner || mode === "new" ? (
              "Pick the pets"
            ) : (
              "Pick an owner to start"
            )}
            {datesOk &&
              `, ${units} ${unit === "day" ? (units === 1 ? "day" : "days") : units === 1 ? "night" : "nights"}`}
            {admin && total !== undefined && units > 0 && pets.length > 0 && (
              <span className="text-ink tabular-nums">
                {", "}₹{(total / 100).toLocaleString("en-IN")}
              </span>
            )}
          </p>
          <button type="button" onClick={onDone} className={quiet}>
            Cancel
          </button>
          <button type="submit" disabled={!ready} className={primary}>
            {saving ? "Booking" : "Book"}
          </button>
        </div>

        {booked && (
          <motion.div
            role="status"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-app px-8 text-center"
          >
            <svg viewBox="0 0 40 40" className="size-20" aria-hidden>
              <motion.circle
                cx="20"
                cy="20"
                r="17"
                fill="none"
                stroke="#6fd16a"
                strokeWidth="2"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.45, ease: [0.65, 0, 0.35, 1] }}
              />
              <motion.path
                d="M12 20.5 L17.5 26 L28 15"
                fill="none"
                stroke="#6fd16a"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{
                  duration: 0.3,
                  delay: 0.4,
                  ease: [0.65, 0, 0.35, 1],
                }}
              />
            </svg>
            <p className="font-heading text-[24px] font-semibold tracking-[-0.02em] text-ink">
              Booked
            </p>
            <p className="max-w-[320px] text-[14.5px] leading-relaxed text-ink-soft">
              {booked}
            </p>
          </motion.div>
        )}
      </motion.form>
    </Moving>
  );

  function sizeOf(key: string) {
    return pets.find((p) => p.key === key)?.size;
  }

  function editPet(i: number, patch: Partial<NewPet>) {
    setFresh((x) => x.map((p, j) => (j === i ? { ...p, ...patch } : p)));
    // A pet that changes from dog to cat can't keep its kennel.
    // Forgetting the choice lets the kennel clicked on the board apply again.
    if (patch.species) {
      setRooms((x) => {
        const next = { ...x };
        delete next[`new-${i}`];
        return next;
      });
    }
  }
}

function blankPet(): NewPet {
  return { name: "", species: undefined, breed: "", vaccinated: false };
}

/** A line icon for each service. */
function iconFor(name: string): LucideIcon {
  const n = name.toLowerCase();
  if (n.includes("board")) return Moon;
  if (n.includes("day care")) return Sun;
  if (n.includes("swim")) return Waves;
  if (n.includes("groom")) return Scissors;
  if (n.includes("train")) return GraduationCap;
  if (n.includes("vacc")) return Syringe;
  if (n.includes("party") || n.includes("birthday")) return Cake;
  return Plus;
}

const asDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/**
 * Boarding and day care on one calendar: yellow for boarding, blue for day
 * care. Pick which one you're setting, then tap the first and last day.
 */
function TwoStays({
  board,
  care,
  onBoard,
  onCare,
  clash,
}: {
  board: { from?: string; to?: string };
  care: { from?: string; to?: string };
  onBoard: (from: string, to: string) => void;
  onCare: (from: string, to: string) => void;
  clash: boolean;
}) {
  const [editing, setEditing] = useState<"board" | "care">(
    board.from ? "care" : "board",
  );
  const [anchor, setAnchor] = useState<string | null>(null);
  const pick = (day: Date) => {
    const iso = toIso(day);
    if (!anchor) {
      setAnchor(iso);
      return;
    }
    const [a, b] = anchor <= iso ? [anchor, iso] : [iso, anchor];
    setAnchor(null);
    if (editing === "board") {
      // Boarding needs at least one night.
      onBoard(a, a === b ? addDays(a, 1) : b);
      if (!care.from) setEditing("care");
    } else {
      onCare(a, b);
    }
  };
  const range = (r: { from?: string; to?: string }) =>
    r.from ? { from: asDate(r.from), to: asDate(r.to ?? r.from) } : undefined;
  const tab = (which: "board" | "care", label: string, r: typeof board) => {
    const on = editing === which;
    return (
      <button
        type="button"
        onClick={() => {
          setEditing(which);
          setAnchor(null);
        }}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left",
          on
            ? "border-ink/40 bg-surface-2"
            : "border-line bg-surface hover:bg-surface-2",
        )}
      >
        <span
          className={cn(
            "size-3 shrink-0 rounded-full",
            which === "board" ? "bg-sunflower" : "bg-pillar",
          )}
        />
        <span className="min-w-0">
          <span className="block text-[13.5px] font-semibold text-ink">
            {label}
          </span>
          <span className="block truncate text-[12.5px] text-ink-soft">
            {r.from
              ? `${dayMonth(r.from)} to ${dayMonth(r.to ?? r.from)}`
              : "Tap the first and last day"}
          </span>
        </span>
      </button>
    );
  };
  return (
    <div className="mt-4 grid gap-3">
      <div className="flex gap-2">
        {tab("board", "Boarding", board)}
        {tab("care", "Day care", care)}
      </div>
      <div className="rounded-xl border border-line bg-surface p-2">
        <Calendar
          onDayClick={pick}
          modifiers={{
            board: range(board) ?? [],
            care: range(care) ?? [],
            anchor: anchor ? asDate(anchor) : [],
          }}
          modifiersClassNames={{
            board: "[&_button]:!bg-sunflower/25 [&_button]:!text-sunflower",
            care: "[&_button]:!bg-pillar/35 [&_button]:!text-pillar-ink",
            anchor: "[&_button]:ring-2 [&_button]:ring-ink/60",
          }}
          defaultMonth={board.from ? asDate(board.from) : undefined}
          disabled={{ before: asDate(today()) }}
          showOutsideDays={false}
          className="mx-auto bg-transparent"
        />
      </div>
      {clash && (
        <p className="text-[13px] text-terracotta">
          Day care can&apos;t be on the boarding days. Pick other days.
        </p>
      )}
    </div>
  );
}

/** A numbered step; the number turns into a tick once the step is filled in. */
function Group({
  title,
  step,
  done,
  children,
}: {
  title: string;
  step?: number;
  done?: boolean;
  children: ReactNode;
}) {
  return (
    <motion.fieldset
      className="grid gap-3"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING, delay: (step ?? 5) * 0.04 }}
    >
      <legend className="mb-3 flex items-center gap-2.5 text-[14px] font-semibold text-ink">
        {step !== undefined && (
          <motion.span
            aria-hidden
            key={done ? "done" : "todo"}
            initial={{ scale: done ? 0.4 : 1 }}
            animate={{ scale: 1 }}
            transition={POP}
            className={cn(
              "grid size-6 place-items-center rounded-full text-[12px] font-semibold tabular-nums",
              done
                ? "bg-sunflower text-black"
                : "border border-line text-ink-soft",
            )}
          >
            {done ? <Check className="size-3.5" strokeWidth={3} /> : step}
          </motion.span>
        )}
        {title}
      </legend>
      {children}
    </motion.fieldset>
  );
}

/** A few pets' faces, overlapping. */
function Faces({
  pets,
  size = 40,
}: {
  pets: { _id: string; name: string; species: "dog" | "cat" | "other" }[];
  size?: number;
}) {
  if (pets.length === 0) return null;
  return (
    <span className="flex shrink-0 -space-x-2">
      {pets.slice(0, 3).map((p) => (
        <span key={p._id} className="rounded-full ring-2 ring-app">
          <PetMark name={p.name} species={p.species} size={size} />
        </span>
      ))}
    </span>
  );
}

/** "Bruno", "Bruno and Daisy", "Bruno, Daisy and Max". */
function joinNames(names: string[]) {
  return names.length <= 2
    ? names.join(" and ")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Phone numbers are 10 digits. A pasted +91 or leading 0 is dropped. */
function tenDigits(text: string) {
  const d = text.replace(/\D/g, "");
  const local =
    d.length > 10 && d.startsWith("91")
      ? d.slice(2)
      : d.replace(/^0+(?=\d{10})/, "");
  return local.slice(0, 10);
}
