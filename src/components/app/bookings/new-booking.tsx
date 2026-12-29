"use client";

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  ArrowLeft,
  Cake,
  ChevronDown,
  Cat,
  Check,
  Dog,
  GraduationCap,
  Minus,
  Moon,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Sun,
  Syringe,
  Waves,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Moving } from "@/components/still";
import { Ants, FILL, NEXT, RING, keepFocus, scrollToNext } from "../next-ring";
import { toast } from "sonner";
import { weekdayOf } from "@/convex/lib/repeat";
import { Autopay, RepeatPicker, type Sub } from "./subscription";
import { RecordPayment } from "../payments/record";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { errorText } from "@/lib/convex-error";
import { addDays, dayMonth, diffDays, stayLabel, today } from "@/lib/day";
import { Scribble } from "../scribble";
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

export type NewBookingPrefill = {
  checkIn?: string;
  roomId?: string;
  /** Someone who asked or visited: the form starts with their details. */
  leadId?: Id<"enquiries">;
};
type Lead = FunctionReturnType<typeof api.customers.leads>[number];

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
  topBack,
}: {
  prefill?: NewBookingPrefill;
  onDone: () => void;
  // Shown in the Pet menu, where a Back (asks, then leaves) sits top right. On the
  // price page this covers it with a plain Back to the details.
  topBack?: boolean;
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
  // No note box for now; bookings save with an empty note.
  const notes = "";
  // No rate box now: bookings always use the usual rate.
  const rate = "";
  // Money off the whole booking, in rupees. Admins only, like the rate.
  const [discountOn, setDiscountOn] = useState(false);
  // Paying only part now: the rest is left on the booking to pay later.
  const [partOn, setPartOn] = useState(false);
  const [part, setPart] = useState("");
  // Which of Discount / Partial payment is expanded, like the Pet and Money
  // menus: the button becomes a tab and the box grows out of it.
  const [shown, setShown] = useState<"discount" | "part" | null>(null);
  // Full or part payment has to be chosen before Proceed to pay.
  const [payFull, setPayFull] = useState(false);
  // Nothing now: the whole bill is paid when they pick the pet up.
  const [payLater, setPayLater] = useState(false);
  // The booking repeats and Razorpay autopay collects for it.
  const [subOn, setSubOn] = useState(false);
  const [sub, setSub] = useState<Sub>({
    repeat: { every: 1, unit: "week" },
    ends: { kind: "never" },
  });
  const [autopay, setAutopay] = useState<Id<"bookings"> | null>(null);
  // "Discount?" has to be answered Yes or No before paying.
  const [offAsked, setOffAsked] = useState(false);
  const [discount, setDiscount] = useState("");
  // How the discount is given: what they pay, money off, % off, or ours.
  // Nothing is picked until they choose one.
  const [offWay, setOffWay] = useState<
    "pay" | "amount" | "percent" | "auto" | null
  >(null);
  const [saving, setSaving] = useState(false);
  // What went wrong or changed, said inside the form: a toast would sit
  // behind it where nobody sees it.
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  // After Book: a tick draws itself over the form, then the panel closes.
  const [booked, setBooked] = useState<string | null>(null);
  // Two pages: the details, then the price. Next goes from one to the other.
  const [step, setStep] = useState<"details" | "price">("details");
  // Once booked, the form turns into "Proceed to pay".
  const [paying, setPaying] = useState<Id<"bookings"> | null>(null);
  // Leaving the pay screen without paying clears the booking, however it's
  // closed. A booking that was paid is left alone on the server.
  const dropUnpaid = useMutation(api.removals.dropUnpaid);
  const payingRef = useRef<Id<"bookings"> | null>(null);
  useEffect(() => {
    payingRef.current = paying;
  }, [paying]);
  useEffect(
    () => () => {
      if (payingRef.current)
        void dropUnpaid({ bookingId: payingRef.current }).catch(() => {});
    },
    [dropUnpaid],
  );

  const results = useQuery(
    api.customers.search,
    mode === "find" && !owner ? { q } : "skip",
  );
  // People who asked or came to visit, but aren't customers yet.
  const asked = useQuery(
    api.customers.leads,
    mode === "find" && !owner && q.trim() ? { q } : "skip",
  );
  const leads = (asked ?? []).filter(
    (l) => !results?.some((c) => c.phone === l.phone),
  );
  // Nobody found? Guess who was meant, typos and all.
  const guessed = useQuery(
    api.customers.guess,
    mode === "find" &&
      !owner &&
      results !== undefined &&
      results.length === 0 &&
      asked !== undefined &&
      leads.length === 0
      ? { q }
      : "skip",
  );
  const digits = phone.replace(/\D/g, "");
  const clash = useQuery(
    api.customers.byPhone,
    mode === "new" && digits.length >= 10 ? { phone } : "skip",
  );

  const boardSvc = services?.find((s) => s.unit === "night");
  const careSvc = services?.find((s) => s.unit === "day" && !s.groups);
  // Nothing is picked until someone taps a service.
  const picks = chosen ?? [];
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
      const now = cur ?? [];
      // Tap again to take it off; it can be left with nothing picked.
      return now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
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
  const boardNow = useQuery(
    api.rooms.board,
    datesOk ? { from: from!, to: checkOut! } : "skip",
  );
  // While new dates load, keep showing the last kennels instead of a blank
  // box, so the grid doesn't shrink and the Note below doesn't jump up.
  const [lastBoard, setLastBoard] = useState(boardNow);
  if (boardNow !== undefined && boardNow !== lastBoard) setLastBoard(boardNow);
  const board = boardNow ?? (datesOk ? lastBoard : undefined);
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
    return nights.some((d) => {
      const there = board.stays.filter(
        (s) =>
          s.roomId === roomId &&
          s.status !== "cancelled" &&
          (s.unit === "night"
            ? s.checkIn <= d && d < s.until
            : s.checkIn <= d && d <= s.until),
      ).length;
      // Pets on this booking can share: only other families fill it.
      return there >= room.capacity;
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

  // When each saved pet is next due for each vaccine, for the vaccine chips.
  const savedPetIds = pets
    .filter((p) => !p.key.startsWith("new-"))
    .map((p) => p.key as Id<"pets">);
  const shots = useQuery(
    api.pets.nextShots,
    savedPetIds.length > 0 ? { petIds: savedPetIds } : "skip",
  );
  const nextDue = (itemName: string, petId?: string) => {
    const parts = itemName.split("+").map((x) => x.trim().toLowerCase());
    const dues = (shots ?? [])
      .filter(
        (r) =>
          (!petId || r.petId === petId) &&
          parts.includes(r.vaccine.trim().toLowerCase()) &&
          r.dueOn,
      )
      .map((r) => r.dueOn!)
      .sort();
    return dues[0];
  };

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
  // Every pet gets a kennel before it can be booked.
  const kennelsOk =
    addOnOnly || pets.every((p) => roomFor(p.key, p.species) !== "");
  // What to fill in next gets a yellow outline, so nothing is missed:
  // stay, dates, number of nights, each dog's size, then each kennel.
  const next =
    !ownerOk || !petsOk
      ? null
      : picks.length === 0
        ? "stay"
        : !datesOk && !both
          ? "dates"
          : !sizesOk
            ? `size:${needSize.find((p) => p.size === undefined)?.key}`
            : !kennelsOk
              ? `kennel:${pets.find((p) => roomFor(p.key, p.species) === "")?.key}`
              : null;
  // The form scrolls so whatever is next sits in the middle of the box.
  useEffect(() => {
    if (!next) return;
    return scrollToNext();
  }, [next]);
  const ready =
    kennelsOk &&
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
  const loyal = useQuery(
    api.customers.loyalty,
    admin && discountOn ? { customerId: owner?._id } : "skip",
  );
  // Whole rupees off, worked out from whichever way it was given.
  const offFrom = (): number => {
    if (!admin || !discountOn || total === undefined) return 0;
    const pct = (p: number) => Math.round((total * p) / 100 / 100) * 100;
    if (offWay === "auto") return loyal ? pct(loyal.percent) : 0;
    if (!offWay || discount === "") return 0;
    const n = Number(discount);
    if (offWay === "pay") return total - n * 100;
    if (offWay === "percent") return n > 100 ? total + 1 : pct(n);
    return n * 100;
  };
  const offPaise = offFrom();
  const tooMuch = total !== undefined && (offPaise > total || offPaise < 0);
  // What the owner pays once the discount is taken off.
  const due = total === undefined ? undefined : Math.max(0, total - offPaise);
  const partPaise =
    admin && partOn && part !== "" ? Number(part) * 100 : undefined;
  const partWrong =
    partOn &&
    (partPaise === undefined ||
      partPaise <= 0 ||
      (due !== undefined && partPaise >= due));
  const payChosen = payFull || payLater || subOn || (partOn && !partWrong);
  // On the price page, only the one thing to fill in next gets the ring.
  const payNext = !offAsked
    ? "ask"
    : discountOn && !offWay
      ? "way"
      : discountOn && offWay !== "auto" && discount === ""
        ? "amount"
        : payChosen
          ? null
          : shown === "part"
            ? "part"
            : "pay";
  useEffect(() => {
    if (step !== "price" || !payNext) return;
    return scrollToNext();
  }, [payNext, step]);
  const savings = typed === undefined ? (quote?.savings ?? []) : [];
  // When each add-on happens: grooming on the way home from boarding,
  // everything else on the first day.
  const extraDate = (itemId: string) =>
    priceItem(itemId)?.group.grooming && hasBoard && to ? to : from!;

  // Today or Tomorrow is one night (or that one day). Longer stays are
  // picked with Custom.
  const startOn = (day: string) => {
    setFrom(day);
    setTo(unit === "day" ? day : addDays(day, 1));
  };

  // What is being booked, in words: "boarding 12 to 14 Dec, day care ...".
  const stayText = () =>
    addOnOnly
      ? `${joinNames(addOns.map((s) => s.name.toLowerCase()))} on ${dayMonth(from!)}`
      : [
          hasBoard ? `boarding ${stayLabel(from!, to!, "night")}` : "",
          hasCare
            ? `day care ${stayLabel(both ? cFrom! : from!, both ? cTo! : checkOut!, "day")}`
            : "",
        ]
          .filter(Boolean)
          .join(", ");

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!ready || !service) return;
    // The first page only moves on to the price.
    if (step === "details") {
      setStep("price");
      return;
    }
    setSaving(true);
    setSaid(null);
    try {
      const id = await save({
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
        discountPaise: offPaise > 0 ? offPaise : undefined,
        payAtPickup: payLater || undefined,
        subscription: subOn
          ? {
              ends: sub.ends,
              repeat:
                sub.repeat.unit === "week" && !sub.repeat.weekdays?.length
                  ? { ...sub.repeat, weekdays: [weekdayOf(from!)] }
                  : sub.repeat,
            }
          : undefined,
        unitPricePaise:
          admin && rate.trim() !== ""
            ? Math.round(Number(rate) * 100)
            : undefined,
      });
      if (subOn) {
        setAutopay(id);
        return;
      }
      if (payLater) {
        toast(`Booked. They'll pay at pickup.`);
        onDone();
        return;
      }
      setBooked(`${joinNames(pets.map((p) => p.name))}, ${stayText()}`);
      setPaying(id);
    } catch (err) {
      setSaid({ text: errorText(err), bad: true });
    } finally {
      setSaving(false);
    }
  };

  // Typed digits become the phone; anything else, the name.
  const startNew = () => {
    setMode("new");
    setFresh([blankPet()]);
    if (/^[\d\s+]+$/.test(q)) setPhone(tenDigits(q));
    else setName(q);
  };
  const pickOwner = (o: Owner) => {
    setOwner(o);
    setPicked(o.pets.length === 1 ? [o.pets[0]._id] : []);
    setFresh(o.pets.length === 0 ? [blankPet()] : []);
    setRooms({});
  };

  // Everything they told us when they asked or visited goes straight in.
  const pickLead = (l: Lead) => {
    const petName = l.petName?.trim() ?? "";
    const pet: NewPet = {
      name: petName,
      species: l.species === "other" ? undefined : l.species,
      breed: l.breed ?? "",
      vaccinated: false,
    };
    if (l.owner) {
      const mine = l.owner.pets.find(
        (p) => p.name.trim().toLowerCase() === petName.toLowerCase(),
      );
      pickOwner(l.owner);
      if (mine) setPicked([mine._id]);
      else if (petName) {
        setPicked([]);
        setFresh([pet]);
      }
    } else {
      setMode("new");
      setName(l.name);
      setPhone(tenDigits(l.phone));
      setFresh([pet]);
    }
    if (l.serviceId && services?.some((s) => s._id === l.serviceId))
      setChosen([l.serviceId]);
    if (l.from && l.from >= today()) {
      setFrom(l.from);
      setTo(l.to && l.to > l.from ? l.to : addDays(l.from, 1));
    }
  };
  // Opened from a visit: fill it in once, as soon as it's loaded.
  const opened = useQuery(
    api.customers.lead,
    prefill?.leadId ? { id: prefill.leadId } : "skip",
  );
  const [filled, setFilled] = useState(false);
  if (opened && services && !filled) {
    setFilled(true);
    pickLead(opened);
  }

  if (autopay) return <Autopay bookingId={autopay} onDone={onDone} />;
  if (paying)
    return (
      <div className="h-full">
        <RecordPayment
          bookingId={paying}
          afterBooking
          firstPaise={partOn ? partPaise : undefined}
          onDone={onDone}
        />
      </div>
    );

  return (
    <Moving>
      <motion.form
        onSubmit={submit}
        onMouseDown={keepFocus}
        data-tab-boxes
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className="relative flex h-full min-h-0 flex-col"
      >
        {topBack && step === "price" && (
          // One tap back to the details; it sits over the leave-the-form Back.
          <button
            type="button"
            onClick={() => setStep("details")}
            className="absolute top-5 right-5 z-20 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium text-ink-soft hover:text-ink"
          >
            <ArrowLeft className="size-3.5" />
            Back
          </button>
        )}
        <div className="px-6 pt-7 pb-6">
          <h2 className="font-heading text-[22px] font-semibold tracking-[-0.02em] text-ink">
            Add booking
          </h2>
          <p className="mt-1 text-[13.5px] text-ink-soft">
            {step === "details"
              ? "Who, which pets, when, and where they sleep."
              : "Check the price, then take payment."}
          </p>
        </div>

        <div key={step} className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid gap-8 px-6 pb-8">
            {step === "details" && (
              <>
                <Group step={1} title="Parent" done={ownerOk}>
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
                          placeholder="Parent's name, phone or pet's name"
                          value={q}
                          onChange={(e) => setQ(e.target.value)}
                          // Enter picks the first suggestion (or the guess),
                          // and never sends the form.
                          onKeyDown={(e) => {
                            if (e.key !== "Enter") return;
                            e.preventDefault();
                            if (!q.trim()) return;
                            const first = results?.[0];
                            if (first) pickOwner(first);
                            else if (leads[0]) pickLead(leads[0]);
                            else if (guessed) pickOwner(guessed.owner);
                          }}
                          autoFocus
                          autoComplete="off"
                          aria-label="Find an owner"
                        />
                        {q.trim() !== "" && (
                          <div className="absolute inset-x-0 top-full z-30 mt-2 grid max-h-72 overflow-y-auto rounded-xl border border-line bg-app shadow-2xl">
                            <button
                              type="button"
                              onClick={startNew}
                              className="sticky top-0 z-10 flex cursor-pointer items-center gap-2 border-b border-line bg-app px-4 py-3 text-left text-[14px] font-medium text-sunflower hover:bg-surface"
                            >
                              <Plus className="size-4" />
                              New parent
                            </button>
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
                            {leads.map((l) => (
                              <button
                                key={l._id}
                                type="button"
                                onClick={() => pickLead(l)}
                                className="flex cursor-pointer items-center gap-3 border-b border-line px-4 py-2.5 text-left last:border-b-0 hover:bg-surface"
                              >
                                <PetMark
                                  name={l.petName || l.name}
                                  species={l.species ?? "other"}
                                  breed={l.breed}
                                  size={32}
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[14.5px] text-ink">
                                    {l.petName || l.name}
                                    {l.petName && (
                                      <span className="text-ink-soft">
                                        , {l.name}
                                      </span>
                                    )}
                                  </span>
                                  <span className="block truncate text-[12.5px] text-sunflower">
                                    {!l.visitDate
                                      ? "From Leads"
                                      : l.visitDate <= today()
                                        ? `Visited ${dayMonth(l.visitDate)}`
                                        : `Visit on ${dayMonth(l.visitDate)}`}
                                  </span>
                                </span>
                                <span className="shrink-0 text-[12.5px] text-ink-soft tabular-nums">
                                  {formatPhone(l.phone)}
                                </span>
                              </button>
                            ))}
                            {results !== undefined &&
                              results.length === 0 &&
                              asked !== undefined &&
                              leads.length === 0 &&
                              (guessed ? (
                                <button
                                  type="button"
                                  onClick={() => pickOwner(guessed.owner)}
                                  className="flex cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-surface"
                                >
                                  <Faces pets={guessed.owner.pets} size={32} />
                                  <span className="min-w-0 flex-1">
                                    <Scribble
                                      tone="sun"
                                      className="text-[24px]"
                                      tilt={-2}
                                      delay={0}
                                    >
                                      guessing it is{" "}
                                      <span className="relative inline-block">
                                        {guessed.said}
                                        {/* Two quick pen strokes under the name. */}
                                        <svg
                                          aria-hidden
                                          viewBox="0 0 100 12"
                                          preserveAspectRatio="none"
                                          className="absolute -bottom-2.5 left-0 h-3 w-full overflow-visible"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth={1.8}
                                          strokeLinecap="round"
                                          vectorEffect="non-scaling-stroke"
                                        >
                                          <path
                                            d="M2 3 C 30 1, 70 2, 98 4"
                                            vectorEffect="non-scaling-stroke"
                                          />
                                          <path
                                            d="M6 10 C 35 7, 65 8, 94 9"
                                            vectorEffect="non-scaling-stroke"
                                          />
                                        </svg>
                                      </span>
                                      ...
                                    </Scribble>
                                    <span className="mt-1 block truncate text-[12.5px] text-ink-soft">
                                      {guessed.said === guessed.owner.name
                                        ? guessed.owner.pets
                                            .map((p) => p.name)
                                            .join(", ") || "No pets yet"
                                        : `${guessed.owner.name}'s pet`}
                                    </span>
                                  </span>
                                  <span className="shrink-0 text-[12.5px] text-ink-soft tabular-nums">
                                    {formatPhone(guessed.owner.phone)}
                                  </span>
                                </button>
                              ) : (
                                <p className="px-4 py-3 text-[13.5px] text-ink-soft">
                                  Nobody saved by that name or number.
                                </p>
                              ))}
                          </div>
                        )}
                      </div>
                      {/* New owner sits right under the search. Suggestions only
                      come once something is typed, floating over the form so
                      Stay below doesn't move, with New owner pinned on top. */}
                      <button
                        type="button"
                        onClick={startNew}
                        className="flex cursor-pointer items-center gap-2 justify-self-start rounded-lg py-1 text-[14px] font-medium text-sunflower hover:underline"
                      >
                        <Plus className="size-4" />
                        New parent
                      </button>
                    </div>
                  ) : (
                    <div className="grid gap-3">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <Label htmlFor="nb-name">Parent&rsquo;s name</Label>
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
                          <Label htmlFor="nb-phone">Parent&rsquo;s phone</Label>
                          <input
                            id="nb-phone"
                            className={cn(field, "tabular-nums")}
                            value={phone}
                            onChange={(e) =>
                              setPhone(tenDigits(e.target.value))
                            }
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
                                  {p.breed ||
                                    (p.species === "cat" ? "Cat" : "Dog")}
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
                                    <Check
                                      className="size-3.5"
                                      strokeWidth={3}
                                    />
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
                            onChange={(e) =>
                              editPet(i, { name: e.target.value })
                            }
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
                          onClick={() =>
                            editPet(i, { vaccinated: !p.vaccinated })
                          }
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
                        ? "Any sibling or friend joining too?"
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
                    className={cn(
                      "grid grid-cols-4 gap-2",
                      next === "stay" && NEXT,
                    )}
                  >
                    {next === "stay" && <Ants />}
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
                      <div className={cn(next === "dates" && NEXT)}>
                        {next === "dates" && <Ants />}
                        <DatesField
                          quick={[
                            { label: "Today", day: today() },
                            { label: "Tomorrow", day: addDays(today(), 1) },
                          ].map((c) => ({
                            ...c,
                            onPick: () => startOn(c.day),
                          }))}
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
                      </div>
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
                          className={cn(
                            "grid grid-cols-[minmax(0,7rem)_1fr] items-center gap-3",
                            next === `size:${p.key}` && NEXT,
                          )}
                        >
                          {next === `size:${p.key}` && <Ants />}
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
                                    setSizes((x) => ({
                                      ...x,
                                      [p.key]: o.value,
                                    }))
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
                                      on
                                        ? "text-sunflower/80"
                                        : "text-ink-soft",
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
                                              !i.species ||
                                              p.species === i.species,
                                          )
                                          .map((p) => p.key);
                                    const keys = fits.map(
                                      (k) => `${i.id}|${k}`,
                                    );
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
                                          "flex min-h-9 cursor-pointer flex-col items-center justify-center rounded-xl border px-3 py-1 text-[13px] leading-tight font-medium transition-colors",
                                          on
                                            ? "border-sunflower/70 bg-sunflower/[0.08] text-sunflower"
                                            : "border-line bg-surface text-ink hover:bg-surface-2",
                                        )}
                                      >
                                        {i.name}
                                        {/* When it's next due, from their record. */}
                                        {gid === "vaccination" &&
                                          savedPetIds.length > 0 &&
                                          (() => {
                                            const due = nextDue(i.name);
                                            const late =
                                              due !== undefined &&
                                              due <= today();
                                            return (
                                              <span
                                                className={cn(
                                                  "mt-0.5 text-[11px] font-normal",
                                                  late
                                                    ? "text-terracotta"
                                                    : "text-ink-soft",
                                                )}
                                              >
                                                {due === undefined
                                                  ? "no record"
                                                  : late
                                                    ? `was due ${dayMonth(due)}`
                                                    : `next ${dayMonth(due)}`}
                                              </span>
                                            );
                                          })()}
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
                              item.per !== undefined ||
                              item.minQty !== undefined;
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
                                  {/* A shot given on this day: when the next
                                      one falls due (a yearly booster). */}
                                  {priceItem(x.itemId)?.group.id ===
                                    "vaccination" && (
                                    <span className="ml-2 text-[12px] text-sunflower">
                                      next due{" "}
                                      {nextBooster(
                                        extraDate(x.itemId) ?? today(),
                                      )}
                                    </span>
                                  )}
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
                                    {(-l.amountPaise / 100).toLocaleString(
                                      "en-IN",
                                    )}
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
                        // A sibling or friend of the same kind, already in a
                        // kennel, that this one can bunk with.
                        const at = pets.findIndex((o) => o.key === p.key);
                        const mate = pets
                          .slice(0, at)
                          .find(
                            (o) =>
                              o.species === p.species &&
                              roomFor(o.key, o.species) !== "",
                          );
                        const mateRoom = mate
                          ? roomFor(mate.key, mate.species)
                          : "";
                        const together =
                          mate !== undefined && value === mateRoom;
                        return (
                          <div
                            key={p.key}
                            className={cn(
                              "grid gap-2",
                              next === `kennel:${p.key}` && NEXT,
                            )}
                          >
                            {next === `kennel:${p.key}` && <Ants />}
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
                              {mate && (
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={together}
                                  onClick={() =>
                                    setRooms((x) => ({
                                      ...x,
                                      [p.key]: together ? "" : mateRoom,
                                    }))
                                  }
                                  className={cn(
                                    "inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
                                    together
                                      ? "border-sunflower/70 bg-sunflower/[0.08] text-sunflower"
                                      : "border-line bg-surface text-ink hover:bg-surface-2",
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "grid size-4 place-items-center rounded-[5px] border",
                                      together
                                        ? "border-sunflower bg-sunflower text-black"
                                        : "border-ink-soft/50",
                                    )}
                                  >
                                    {together && (
                                      <Check
                                        className="size-3"
                                        strokeWidth={3}
                                      />
                                    )}
                                  </span>
                                  Same kennel as {mate.name}
                                </button>
                              )}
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
                                    r.name.match(/\d+/)?.[0] ??
                                    r.name.slice(0, 3);
                                  return (
                                    <button
                                      key={r._id}
                                      type="button"
                                      role="radio"
                                      aria-checked={on}
                                      aria-label={`${r.name}${busy ? ", taken" : ""}`}
                                      title={
                                        busy ? `${r.name} is taken` : r.name
                                      }
                                      disabled={busy}
                                      onClick={() =>
                                        setRooms((x) => ({
                                          ...x,
                                          [p.key]: r._id,
                                        }))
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
              </>
            )}

            {step === "price" && ready && (
              <Group title="Booking">
                <div className="grid gap-2.5 text-[14px]">
                  <p className="flex justify-between gap-4">
                    <span className="text-ink-soft">Parent</span>
                    <span className="truncate text-right font-medium text-ink">
                      {owner?.name ?? name}
                    </span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-ink-soft">
                      {pets.length === 1 ? "Pet" : "Pets"}
                    </span>
                    <span className="text-right font-medium text-ink">
                      {joinNames(pets.map((p) => p.name))}
                    </span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-ink-soft">When</span>
                    <span className="text-right font-medium text-ink first-letter:uppercase">
                      {stayText()}
                    </span>
                  </p>
                </div>
              </Group>
            )}

            {admin && step === "price" && (
              <Group title="Price">
                {/* The usual rate is used; only the total is shown. */}
                <p className="flex items-baseline justify-between gap-4">
                  <span className="text-[14px] text-ink-soft">
                    {total === undefined ? "No price set yet" : "Total"}
                  </span>
                  <span className="flex items-baseline gap-2.5">
                    {offPaise > 0 && !tooMuch && total !== undefined && (
                      <span className="text-[13px] text-ink-soft tabular-nums line-through">
                        ₹{(total / 100).toLocaleString("en-IN")}
                      </span>
                    )}
                    <span className="font-heading text-[22px] font-semibold text-ink tabular-nums">
                      {due !== undefined && units > 0
                        ? `₹${(due / 100).toLocaleString("en-IN")}`
                        : "–"}
                    </span>
                  </span>
                </p>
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
                {total !== undefined && (
                  <div className="grid gap-5">
                    {/* Discount? Yes or No. Yes grows the choices out below. */}
                    <div
                      className={cn(
                        "flex w-fit items-center gap-4",
                        payNext === "ask" && FILL,
                      )}
                    >
                      {payNext === "ask" && <Ants />}
                      <span className="text-[14px] font-medium text-ink">
                        Discount?
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Discount"
                        className="flex gap-2"
                      >
                        {(
                          [
                            ["Yes", true],
                            ["No", false],
                          ] as const
                        ).map(([label, yes]) => {
                          const on = offAsked && discountOn === yes;
                          return (
                            <button
                              key={label}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => {
                                setOffAsked(true);
                                if (discountOn !== yes) {
                                  setDiscountOn(yes);
                                  setOffWay(null);
                                  setDiscount("");
                                }
                              }}
                              className={cn(
                                "h-9 min-w-14 cursor-pointer rounded-lg border px-3.5 text-[13.5px] font-medium transition-colors",
                                // Plain until picked; a picked Yes fills yellow, a picked No stays grey.
                                on && yes
                                  ? "border-sunflower bg-sunflower text-black"
                                  : on
                                    ? "border-ink-soft bg-surface-2 text-ink"
                                    : "border-line text-ink hover:bg-surface-2",
                              )}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      {offPaise > 0 && !tooMuch && (
                        <span className="text-[13px] text-sunflower tabular-nums">
                          ₹{(offPaise / 100).toLocaleString("en-IN")} off
                        </span>
                      )}
                    </div>
                    <AnimatePresence initial={false}>
                      {discountOn && (
                        <motion.div
                          key="off"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={SPRING}
                          className="overflow-hidden"
                        >
                          <div className="grid gap-3 rounded-xl border border-line bg-surface p-4">
                            {discountOn && (
                              <div className="grid gap-3">
                                <div
                                  role="radiogroup"
                                  aria-label="How to give the discount"
                                  className={cn(
                                    "grid grid-cols-2 gap-2",
                                    payNext === "way" && FILL,
                                  )}
                                >
                                  {payNext === "way" && <Ants />}
                                  {(
                                    [
                                      ["pay", "Amount to pay"],
                                      ["amount", "Money off"],
                                      ["percent", "% off"],
                                      ["auto", "Recommend"],
                                    ] as const
                                  ).map(([k, label]) => {
                                    const on = offWay === k;
                                    // Recommend is worked out for them, so it
                                    // gets the gradient and an AI tag.
                                    const ai = k === "auto";
                                    return (
                                      <button
                                        key={k}
                                        type="button"
                                        role="radio"
                                        aria-checked={on}
                                        onClick={() => {
                                          setOffWay(k);
                                          setDiscount("");
                                        }}
                                        className={cn(
                                          "inline-flex h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-[13.5px] font-medium whitespace-nowrap transition-colors",
                                          ai
                                            ? on
                                              ? // Picked: a dark tint, so the gradient words stay readable.
                                                "border-transparent [background:linear-gradient(110deg,#2b2410,#2b1a14,#2a1522,#1f1730)_padding-box,linear-gradient(110deg,#f2c230,#f97316,#ec4899,#8b5cf6)_border-box]"
                                              : "border-transparent [background:linear-gradient(var(--color-surface),var(--color-surface))_padding-box,linear-gradient(110deg,#f2c230,#f97316,#ec4899,#8b5cf6)_border-box]"
                                            : on
                                              ? "border-sunflower/70 bg-sunflower/[0.08] text-sunflower"
                                              : "border-line text-ink hover:bg-surface-2",
                                        )}
                                      >
                                        {/* Same round mark as the steps on the first page. */}
                                        <span
                                          className={cn(
                                            "grid size-5 shrink-0 place-items-center rounded-full transition-colors",
                                            on
                                              ? "bg-sunflower text-black"
                                              : "border border-line",
                                          )}
                                        >
                                          {on && (
                                            <Check
                                              className="size-3"
                                              strokeWidth={3}
                                            />
                                          )}
                                        </span>
                                        {ai ? (
                                          <>
                                            <span className="bg-[linear-gradient(110deg,#f2c230,#f97316,#ec4899,#8b5cf6)] bg-clip-text font-semibold text-transparent">
                                              {label}
                                            </span>
                                            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[linear-gradient(110deg,#f2c230,#f97316,#ec4899,#8b5cf6)] px-2 py-0.5 text-[11px] font-bold text-black">
                                              <Sparkles
                                                className="size-3"
                                                strokeWidth={2.5}
                                              />
                                              AI
                                            </span>
                                          </>
                                        ) : (
                                          label
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                                {offWay === "auto" ? (
                                  <p className="flex items-baseline justify-between gap-4">
                                    <Scribble
                                      tone="sun"
                                      className="text-[19px]"
                                    >
                                      {loyal === undefined
                                        ? "working it out..."
                                        : loyal.visits === 0
                                          ? `new here, ${loyal.percent}% to welcome them`
                                          : `${loyal.visits} ${loyal.visits === 1 ? "stay" : "stays"} with us, ${loyal.percent}% off`}
                                    </Scribble>
                                    {offPaise > 0 && (
                                      <span className="text-[14px] text-ink tabular-nums">
                                        −₹
                                        {(offPaise / 100).toLocaleString(
                                          "en-IN",
                                        )}
                                      </span>
                                    )}
                                  </p>
                                ) : offWay ? (
                                  <div>
                                    <Label
                                      htmlFor="nb-off"
                                      hint={
                                        tooMuch
                                          ? offWay === "percent"
                                            ? "Can't be over 100%"
                                            : "More than the total"
                                          : offPaise > 0
                                            ? `₹${(offPaise / 100).toLocaleString("en-IN")} off`
                                            : offWay === "pay"
                                              ? "What they pay after the discount"
                                              : offWay === "percent"
                                                ? "Taken off the total"
                                                : "Money taken off the total"
                                      }
                                    >
                                      {offWay === "pay"
                                        ? "Amount to pay"
                                        : offWay === "percent"
                                          ? "Discount %"
                                          : "Discount"}
                                    </Label>
                                    <div
                                      className={cn(
                                        "relative",
                                        payNext === "amount" &&
                                          cn("is-next rounded-xl", RING),
                                      )}
                                    >
                                      {payNext === "amount" && <Ants out={5} />}
                                      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
                                        {offWay === "percent" ? "%" : "₹"}
                                      </span>
                                      <input
                                        id="nb-off"
                                        autoFocus
                                        className={cn(
                                          field,
                                          "pl-8 tabular-nums",
                                          tooMuch && "border-terracotta",
                                        )}
                                        inputMode="numeric"
                                        value={discount}
                                        onChange={(e) =>
                                          setDiscount(
                                            e.target.value
                                              .replace(/[^\d]/g, "")
                                              .slice(
                                                0,
                                                offWay === "percent" ? 3 : 7,
                                              ),
                                          )
                                        }
                                        autoComplete="off"
                                      />
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    {/* How they pay, with a little room above the dotted ring. */}
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      {(() => {
                        const tabs = (
                          [
                            [
                              "discount",
                              "Discount",
                              discountOn,
                              offPaise > 0
                                ? `₹${(offPaise / 100).toLocaleString("en-IN")} off`
                                : undefined,
                              () => setDiscountOn(true),
                            ],
                            [
                              "part",
                              "Partial payment",
                              partOn,
                              partPaise !== undefined && partPaise > 0
                                ? `₹${(partPaise / 100).toLocaleString("en-IN")} now`
                                : undefined,
                              () => {
                                setPartOn(true);
                                setSubOn(false);
                                setPayFull(false);
                                setPayLater(false);
                              },
                            ],
                          ] as const
                        ).map(([k, label, on, sum, turnOn]) => {
                          const open = shown === k;
                          // Picked only once something is actually filled in.
                          const set = on && sum !== undefined;
                          return (
                            <button
                              key={k}
                              type="button"
                              aria-expanded={open}
                              onClick={() => {
                                // Folding a box that was left empty takes it off.
                                if (shown === "discount" && offPaise <= 0) {
                                  setDiscountOn(false);
                                  setOffWay(null);
                                  setDiscount("");
                                }
                                if (
                                  shown === "part" &&
                                  (partPaise === undefined || partPaise <= 0)
                                ) {
                                  setPartOn(false);
                                  setPart("");
                                }
                                if (open) setShown(null);
                                else {
                                  turnOn();
                                  setShown(k);
                                }
                              }}
                              className={cn(
                                "relative inline-flex cursor-pointer items-center gap-2 border px-4 text-[14px] font-medium transition-[border-radius,background-color,color] duration-200",
                                open
                                  ? "z-10 -mb-[9px] h-[49px] rounded-t-xl rounded-b-none border-line border-b-transparent bg-surface pb-[9px] text-ink"
                                  : set
                                    ? "h-10 rounded-xl border-sunflower bg-sunflower/[0.08] text-sunflower"
                                    : "h-10 rounded-xl border-line text-ink hover:bg-surface-2",
                              )}
                            >
                              {set ? (
                                <Check className="size-4" strokeWidth={2.5} />
                              ) : (
                                <Plus className="size-4" />
                              )}
                              {label}
                              {sum && !open && (
                                <span className="text-[13px] opacity-80 tabular-nums">
                                  {sum}
                                </span>
                              )}
                              <ChevronDown
                                className={cn(
                                  "size-3.5 opacity-60 transition-transform duration-200",
                                  open && "rotate-180",
                                )}
                              />
                            </button>
                          );
                        });
                        return (
                          <>
                            {/* Discount is its own thing; how they pay sits
                                apart, with the ring until it's chosen. */}
                            <div
                              className={cn(
                                "flex flex-wrap items-end gap-2 [&>button]:whitespace-nowrap",
                                payNext === "pay" && FILL,
                              )}
                            >
                              {payNext === "pay" && <Ants />}
                              {tabs[1]}
                              {/* The whole bill now: picking it closes Partial payment. */}
                              <button
                                type="button"
                                aria-pressed={payFull}
                                onClick={() => {
                                  setPayFull((on) => !on);
                                  setSubOn(false);
                                  setPayLater(false);
                                  setPartOn(false);
                                  setPart("");
                                  if (shown === "part") setShown(null);
                                  if (shown === "discount" && offPaise <= 0) {
                                    setDiscountOn(false);
                                    setOffWay(null);
                                    setDiscount("");
                                    setShown(null);
                                  }
                                }}
                                className={cn(
                                  "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-4 text-[14px] font-medium transition-colors",
                                  payFull
                                    ? "border-sunflower bg-sunflower/[0.08] text-sunflower"
                                    : "border-line text-ink hover:bg-surface-2",
                                )}
                              >
                                {payFull ? (
                                  <Check className="size-4" strokeWidth={2.5} />
                                ) : (
                                  <Plus className="size-4" />
                                )}
                                Full payment
                              </button>
                              {/* Nothing now; the whole bill at pickup. */}
                              <button
                                type="button"
                                aria-pressed={payLater}
                                onClick={() => {
                                  setPayLater((on) => !on);
                                  setSubOn(false);
                                  setPayFull(false);
                                  setPartOn(false);
                                  setPart("");
                                  if (shown === "part") setShown(null);
                                }}
                                className={cn(
                                  "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-4 text-[14px] font-medium transition-colors",
                                  payLater
                                    ? "border-sunflower bg-sunflower/[0.08] text-sunflower"
                                    : "border-line text-ink hover:bg-surface-2",
                                )}
                              >
                                {payLater ? (
                                  <Check className="size-4" strokeWidth={2.5} />
                                ) : (
                                  <Plus className="size-4" />
                                )}
                                Pay at pickup
                              </button>
                              {/* It repeats, and autopay collects each round. */}
                              <button
                                type="button"
                                aria-pressed={subOn}
                                onClick={() => {
                                  setSubOn((on) => !on);
                                  setPayFull(false);
                                  setPayLater(false);
                                  setPartOn(false);
                                  setPart("");
                                  if (shown === "part") setShown(null);
                                }}
                                className={cn(
                                  "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-4 text-[14px] font-medium transition-colors",
                                  subOn
                                    ? "border-sunflower bg-sunflower/[0.08] text-sunflower"
                                    : "border-line text-ink hover:bg-surface-2",
                                )}
                              >
                                {subOn ? (
                                  <Check className="size-4" strokeWidth={2.5} />
                                ) : (
                                  <Plus className="size-4" />
                                )}
                                Subscription
                              </button>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                    {subOn && from && (
                      <RepeatPicker
                        start={from}
                        value={sub}
                        onChange={setSub}
                        perVisitPaise={admin ? due : undefined}
                      />
                    )}
                    <AnimatePresence initial={false}>
                      {shown && (
                        <motion.div
                          key="box"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={SPRING}
                          className="-mt-3 overflow-hidden"
                        >
                          <div
                            className={cn(
                              "grid gap-3 rounded-xl border border-line bg-surface p-4",
                              shown === "discount" && "rounded-tl-none",
                            )}
                          >
                            <motion.div
                              key={shown}
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.2 }}
                              className="grid gap-3"
                            >
                              {shown === "part" && (
                                // Two boxes side by side: what they pay now and
                                // what they'll pay later. Fill either one; the
                                // other is worked out from the total.
                                <div
                                  className={cn(
                                    "grid grid-cols-[1fr_auto_1fr] items-end gap-3",
                                    payNext === "part" && FILL,
                                  )}
                                >
                                  {payNext === "part" && <Ants />}
                                  {(
                                    [
                                      ["nb-part", "Paying now", "now"],
                                      ["nb-later", "Will pay later", "later"],
                                    ] as const
                                  ).map(([id, label, side]) => {
                                    const shownValue =
                                      side === "now"
                                        ? part
                                        : partPaise !== undefined &&
                                            due !== undefined
                                          ? String(
                                              Math.max(0, due - partPaise) /
                                                100,
                                            )
                                          : "";
                                    return (
                                      <Fragment key={id}>
                                        {side === "later" && (
                                          // Fill one or the other.
                                          <span className="grid h-11 place-items-center font-hand text-[22px] text-ink-soft">
                                            or
                                          </span>
                                        )}
                                        <div>
                                          <Label htmlFor={id}>{label}</Label>
                                          <div className="relative">
                                            <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-ink-soft">
                                              ₹
                                            </span>
                                            <input
                                              id={id}
                                              autoFocus={side === "now"}
                                              className={cn(
                                                field,
                                                "pl-8 tabular-nums",
                                                part !== "" &&
                                                  partWrong &&
                                                  "border-terracotta",
                                              )}
                                              inputMode="numeric"
                                              value={shownValue}
                                              onChange={(e) => {
                                                const v = e.target.value
                                                  .replace(/[^\d]/g, "")
                                                  .slice(0, 7);
                                                const now =
                                                  side === "now" ||
                                                  v === "" ||
                                                  due === undefined
                                                    ? v
                                                    : String(
                                                        Math.max(
                                                          0,
                                                          due / 100 - Number(v),
                                                        ),
                                                      );
                                                // Nothing now is Pay at pickup.
                                                if (
                                                  now !== "" &&
                                                  Number(now) === 0
                                                ) {
                                                  setPayLater(true);
                                                  setPartOn(false);
                                                  setPart("");
                                                  setShown(null);
                                                  setSaid({
                                                    text: "Nothing paid now, so it's Pay at pickup.",
                                                    bad: false,
                                                  });
                                                  return;
                                                }
                                                // Paying it all now is just Full
                                                // payment: switch to it.
                                                if (
                                                  now !== "" &&
                                                  due !== undefined &&
                                                  Number(now) * 100 >= due
                                                ) {
                                                  setPayFull(true);
                                                  setPartOn(false);
                                                  setPart("");
                                                  setShown(null);
                                                  setSaid({
                                                    text: "That's the whole amount, so it's Full payment.",
                                                    bad: false,
                                                  });
                                                  return;
                                                }
                                                setPart(now);
                                              }}
                                              autoComplete="off"
                                            />
                                          </div>
                                        </div>
                                      </Fragment>
                                    );
                                  })}
                                  {part !== "" && partWrong && (
                                    <p className="col-span-3 text-[13px] text-terracotta">
                                      {partPaise !== undefined &&
                                      due !== undefined &&
                                      partPaise >= due
                                        ? "That's the full amount."
                                        : "Enter more than ₹0."}
                                    </p>
                                  )}
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (shown === "discount") {
                                    setDiscountOn(false);
                                    setOffWay(null);
                                    setDiscount("");
                                  } else {
                                    setPartOn(false);
                                    setPart("");
                                  }
                                  setShown(null);
                                }}
                                className="w-fit cursor-pointer text-[13px] text-ink-soft underline-offset-4 hover:text-ink hover:underline"
                              >
                                {shown === "discount"
                                  ? "Remove discount"
                                  : "Pay in full instead"}
                              </button>
                            </motion.div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    {/* The money in one place: what's owed, what comes in now,
                        and the balance left on the booking. */}
                    {payChosen && due !== undefined && total !== undefined && (
                      <div className="mt-1 grid gap-2 border-t border-line pt-4 text-[14px] tabular-nums">
                        {(
                          [
                            ["Total", total, "plain"],
                            ...(offPaise > 0 && !tooMuch
                              ? ([
                                  ["Discount", -offPaise, "plain"],
                                  ["After discount", due, "plain"],
                                ] as const)
                              : []),
                            [
                              "Paying now",
                              payFull ? due : payLater ? 0 : (partPaise ?? 0),
                              "now",
                            ],
                            [
                              "Balance",
                              payFull
                                ? 0
                                : payLater
                                  ? due
                                  : due - (partPaise ?? 0),
                              "left",
                            ],
                          ] as const
                        ).map(([label, paise, kind]) => (
                          <p
                            key={label}
                            className={cn(
                              "flex justify-between gap-4",
                              kind === "plain" ? "text-ink-soft" : "text-ink",
                              kind === "left" && "font-semibold",
                            )}
                          >
                            <span>{label}</span>
                            <span
                              className={cn(
                                kind === "now" &&
                                  "font-semibold text-sunflower",
                              )}
                            >
                              {paise < 0 ? "−" : ""}₹
                              {(Math.abs(paise) / 100).toLocaleString("en-IN")}
                            </span>
                          </p>
                        ))}
                      </div>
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

        {said && (
          <p
            role={said.bad ? "alert" : "status"}
            className={cn(
              "flex items-start gap-3 border-t px-6 py-3 text-[14px] leading-snug font-medium",
              said.bad
                ? "border-terracotta/40 bg-terracotta/12 text-terracotta"
                : "border-sunflower/30 bg-sunflower/10 text-sunflower",
            )}
          >
            <span className="min-w-0 flex-1">{said.text}</span>
            <button
              type="button"
              onClick={() => setSaid(null)}
              className="shrink-0 cursor-pointer text-[13px] underline-offset-[3px] hover:underline"
            >
              OK
            </button>
          </p>
        )}
        <div className="flex items-center gap-3 border-t border-line px-6 py-4">
          {/* The booking so far, in one line: it fills in as you go. */}
          <p className="min-w-0 flex-1 truncate text-[13.5px] text-ink-soft">
            {pets.length > 0 && picks.length === 0 ? (
              <>
                <span className="font-medium text-ink">
                  {joinNames(pets.map((p) => p.name))}
                </span>
                , pick a service
              </>
            ) : pets.length > 0 ? (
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
            {step === "price" &&
              admin &&
              due !== undefined &&
              units > 0 &&
              pets.length > 0 && (
                <span className="text-ink tabular-nums">
                  {", "}₹{(due / 100).toLocaleString("en-IN")}
                </span>
              )}
          </p>
          {step === "price" ? (
            !topBack && (
              <button
                type="button"
                onClick={() => setStep("details")}
                className={quiet}
              >
                Back
              </button>
            )
          ) : (
            <button
              data-cancel
              type="button"
              onClick={onDone}
              className={quiet}
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={
              !ready ||
              saving ||
              (step === "price" &&
                (tooMuch || partWrong || !payChosen || !offAsked))
            }
            className={primary}
          >
            {step === "details" ? "Next" : saving ? "Booking" : "Proceed"}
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
            which === "board" ? "bg-sunflower" : "bg-ink",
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
            care: "[&_button]:!bg-white/15 [&_button]:!text-ink",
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

/** The yellow outline on whatever is to be filled in next. */

/**
 * Adult boosters in India are yearly for every vaccine we give (DHPPi,
 * Rabies, Kennel Cough, Lepto, Tricat), so the next shot is a year on.
 * "20 Dec 2027". 29 Feb rolls to 28 Feb.
 */
function nextBooster(given: string) {
  const [y, m, d] = given.split("-").map(Number);
  const day = m === 2 && d === 29 ? 28 : d;
  return new Date(Date.UTC(y + 1, m - 1, day)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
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
  pets: {
    _id: string;
    name: string;
    species: "dog" | "cat" | "other";
    breed?: string;
  }[];
  size?: number;
}) {
  if (pets.length === 0) return null;
  return (
    <span className="flex shrink-0 -space-x-2">
      {pets.slice(0, 3).map((p) => (
        <span key={p._id} className="rounded-full ring-2 ring-app">
          <PetMark
            name={p.name}
            species={p.species}
            breed={p.breed}
            size={size}
          />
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
