"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import { Check, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorText } from "@/lib/convex-error";
import { addDays, diffDays, stayLabel, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Choice, Label, field, formatPhone } from "../kit";
import { DatesField, primary, quiet, unroll } from "../enquiries/shared";
import { useMe } from "../me";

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

  const [serviceId, setServiceId] = useState<Id<"services"> | undefined>();
  const [from, setFrom] = useState<string | undefined>(prefill?.checkIn);
  const [to, setTo] = useState<string | undefined>(
    prefill?.checkIn ? addDays(prefill.checkIn, 1) : undefined,
  );
  const [rooms, setRooms] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [rate, setRate] = useState("");
  const [saving, setSaving] = useState(false);

  const results = useQuery(
    api.customers.search,
    mode === "find" && !owner ? { q } : "skip",
  );
  const digits = phone.replace(/\D/g, "");
  const clash = useQuery(
    api.customers.byPhone,
    mode === "new" && digits.length >= 10 ? { phone } : "skip",
  );

  const service =
    services?.find((s) => s._id === serviceId) ??
    // Boarding is what most people book: pick it unless someone chooses.
    services?.find((s) => s.unit === "night");
  const unit = service?.unit ?? "night";
  // Only admins get prices from the server.
  const usual: number | undefined =
    (service as { pricePaise?: number } | undefined)?.pricePaise ?? undefined;
  const checkOut = unit === "day" ? (to ?? from) : to;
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
      })),
    ...fresh.map((p, i) => ({
      key: `new-${i}`,
      name: p.name.trim() || `New pet ${i + 1}`,
      species: p.species,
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
    fresh.every((p) => p.name.trim() !== "" && p.species !== undefined);
  const ready =
    ownerOk && petsOk && service !== undefined && datesOk && !saving;

  const units = datesOk
    ? unit === "day"
      ? diffDays(from!, checkOut!) + 1
      : diffDays(from!, checkOut!)
    : 0;
  const ratePaise = rate.trim() !== "" ? Math.round(Number(rate) * 100) : usual;
  const total =
    ratePaise !== undefined && !Number.isNaN(ratePaise)
      ? ratePaise * units * pets.length
      : undefined;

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
            })),
          ...fresh.map((p, i) => ({
            name: p.name,
            species: p.species,
            breed: p.breed || undefined,
            vaccinated: p.vaccinated,
            roomId: (roomFor(`new-${i}`, p.species) || undefined) as
              Id<"rooms"> | undefined,
          })),
        ],
        serviceId: service._id,
        checkIn: from!,
        checkOut: checkOut!,
        notes: notes.trim() || undefined,
        unitPricePaise:
          admin && rate.trim() !== ""
            ? Math.round(Number(rate) * 100)
            : undefined,
      });
      toast(
        `Booked ${pets.map((p) => p.name).join(" and ")}, ${stayLabel(from!, checkOut!, unit)}`,
      );
      onDone();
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
    <form onSubmit={submit} className="flex h-full min-h-0 flex-col">
      <div className="px-6 pt-7 pb-6">
        <SheetTitle className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
          New booking
        </SheetTitle>
        <SheetDescription className="mt-1 text-[13.5px] text-ink-soft">
          Who, which pets, when, and where they sleep.
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-8 px-6 pb-8">
          <Group title="Owner">
            {owner ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
                <div className="min-w-0">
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
                      className="flex cursor-pointer items-center justify-between gap-3 border-b border-line px-4 py-2.5 text-left last:border-b-0 hover:bg-surface"
                    >
                      <span className="min-w-0">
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
                    if (/^[\d\s+]+$/.test(q)) setPhone(q);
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
                      onChange={(e) => setPhone(e.target.value)}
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
            <Group title="Pets">
              {owner && owner.pets.length > 0 && (
                <div className="flex flex-wrap gap-2">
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
                            on ? x.filter((id) => id !== p._id) : [...x, p._id],
                          )
                        }
                        className={cn(
                          "h-10 cursor-pointer rounded-xl border px-4 text-[14px] font-medium transition-colors",
                          on
                            ? "border-sunflower/70 bg-sunflower/12 text-sunflower"
                            : "border-line bg-surface text-ink hover:bg-surface-2",
                        )}
                      >
                        {p.name}
                        <span className="ml-1.5 text-[12.5px] font-normal opacity-70">
                          {p.breed || (p.species === "cat" ? "Cat" : "Dog")}
                        </span>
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
                  <Choice
                    label="Dog or cat"
                    value={p.species}
                    options={SPECIES}
                    onChange={(species) => editPet(i, { species })}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      className={field}
                      placeholder="Name"
                      aria-label="Pet's name"
                      value={p.name}
                      onChange={(e) => editPet(i, { name: e.target.value })}
                      autoComplete="off"
                    />
                    <input
                      className={field}
                      placeholder="Breed (optional)"
                      aria-label="Breed"
                      value={p.breed}
                      onChange={(e) => editPet(i, { breed: e.target.value })}
                      autoComplete="off"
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

          <Group title="Stay">
            <Choice
              label="Service"
              value={service?._id}
              options={(services ?? []).map((s) => ({
                value: s._id,
                label: s.name,
              }))}
              onChange={(id) => setServiceId(id)}
            />
            <DatesField
              from={from}
              to={unit === "day" ? to : to}
              notBefore={today()}
              optional={false}
              label={unit === "day" ? "Days" : "Check-in to check-out"}
              placeholder={
                unit === "day"
                  ? "Pick the day (click it twice for one day)"
                  : "Pick check-in, then check-out"
              }
              onChange={(a, b) => {
                setFrom(a);
                setTo(b);
              }}
            />
            {from && unit === "night" && to === from && (
              <p className="text-[13px] text-terracotta">
                Boarding needs at least one night. Pick a later check-out.
              </p>
            )}
          </Group>

          {pets.length > 0 && datesOk && (
            <Group title="Where they sleep">
              <div className="grid gap-3">
                {pets.map((p) => {
                  const options = [
                    { value: "", label: "Pick later" },
                    ...(board?.rooms ?? [])
                      .filter((r) => !p.species || r.species === p.species)
                      .sort((a, b) => a.sortOrder - b.sortOrder)
                      .map((r) => ({ value: r._id as string, label: r.name })),
                  ];
                  const value = roomFor(p.key, p.species);
                  return (
                    <div
                      key={p.key}
                      className="grid grid-cols-[minmax(0,1fr)_12rem] items-center gap-3"
                    >
                      <span className="truncate text-[14.5px] text-ink">
                        {p.name}
                      </span>
                      <Select
                        items={options}
                        value={value}
                        onValueChange={(v) =>
                          setRooms((x) => ({ ...x, [p.key]: v ?? "" }))
                        }
                      >
                        <SelectTrigger
                          aria-label={`Kennel for ${p.name}`}
                          className="h-10 w-full justify-between rounded-xl border-line bg-surface px-3 text-[14px] text-ink dark:bg-surface"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent
                          alignItemWithTrigger={false}
                          className={cn(
                            "max-h-72 border border-line bg-surface",
                            unroll,
                          )}
                        >
                          {options.map((o) => {
                            const busy =
                              o.value !== "" &&
                              o.value !== value &&
                              taken(o.value);
                            return (
                              <SelectItem
                                key={o.value || "later"}
                                value={o.value}
                                disabled={busy}
                              >
                                {o.label}
                                {busy && (
                                  <span className="ml-auto pl-3 text-[12px] text-ink-soft">
                                    Taken
                                  </span>
                                )}
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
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
                      usual === undefined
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
                        usual !== undefined ? String(usual! / 100) : ""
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
            </Group>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
        <button type="button" onClick={onDone} className={quiet}>
          Cancel
        </button>
        <button type="submit" disabled={!ready} className={primary}>
          {saving ? "Booking" : "Book"}
        </button>
      </div>
    </form>
  );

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

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-3 text-[13px] font-medium text-ink-soft">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}
