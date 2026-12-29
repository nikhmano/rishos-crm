"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useAction, useConvex } from "convex/react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowLeft, Check, Lock } from "lucide-react";
import { estimate, rupees } from "@/convex/lib/bookingEstimate";
import { api } from "@/convex/_generated/api";
import {
  AGREEMENT,
  PAY_WAYS,
  PLANS,
  coreVaccine,
  digits,
  type Problems,
  MAX_PETS,
} from "@/convex/lib/bookingForm";
import { errorText } from "@/lib/convex-error";
import { dayMonth, diffDays, shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { Brand } from "../brand";
import { formatPhone } from "../app/kit";
import { primary, timeLabel } from "../app/enquiries/shared";
import {
  dropDraft,
  keepDraft,
  newDraft,
  newPet,
  problemsOn,
  savedDraft,
  stepsFor,
  toForm,
  type Draft,
  type StepId,
  isPetStep,
} from "./draft";
import { Mascot, type Mood } from "./mascot";
import { Runner } from "./runner";
import { Pass, Visas } from "./travel";
import {
  PhoneBox,
  Section,
  TextBox,
  Tick,
  tenDigits,
  type Shot,
} from "./parts";
import { PetFields, PetTabs } from "./pets";
import { StayFields } from "./stay";

// Paws, a bone and a little plane, scattered faintly over the cream.
const PATTERN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" fill="#ebe4d0"><g id="p" transform="translate(44 52) rotate(-20)"><ellipse cy="9" rx="13" ry="11"/><ellipse cx="-16" cy="-5" rx="5.5" ry="7.5"/><ellipse cx="-6" cy="-13" rx="5.5" ry="8"/><ellipse cx="6" cy="-13" rx="5.5" ry="8"/><ellipse cx="16" cy="-5" rx="5.5" ry="7.5"/></g><g transform="translate(166 178) rotate(24)"><ellipse cy="9" rx="13" ry="11"/><ellipse cx="-16" cy="-5" rx="5.5" ry="7.5"/><ellipse cx="-6" cy="-13" rx="5.5" ry="8"/><ellipse cx="6" cy="-13" rx="5.5" ry="8"/><ellipse cx="16" cy="-5" rx="5.5" ry="7.5"/></g><g transform="translate(172 58) rotate(35)"><rect x="-16" y="-5" width="32" height="10"/><circle cx="-17" cy="-6" r="7"/><circle cx="-17" cy="6" r="7"/><circle cx="17" cy="-6" r="7"/><circle cx="17" cy="6" r="7"/></g><g transform="translate(52 176) rotate(-38)"><ellipse rx="4.5" ry="21"/><path d="M0 -7 L23 6 V11 L0 4 L-23 11 V6 Z"/><path d="M0 12 L9 19 V23 L0 20 L-9 23 V19 Z"/></g></svg>`,
)}")`;

/** What the front desk pet has to say about where they are. */
function chatter(
  step: StepId,
  d: Draft,
  pet: Draft["pets"][number],
  missing: boolean,
): string {
  const cat = pet.species === "cat";
  if (missing)
    return cat
      ? "You missed a bit. I noticed. I always notice."
      : "Hmm. I sniffs sumthing missing, hooman.";
  switch (step) {
    case "phone":
      return "Welcome to check-in. I is the pilot. No thumbs tho.";
    case "you":
      return "Furst, the hooman. Who carries the luggage?";
    case "shots":
      return cat
        ? "Needles. I shall remember who signed this."
        : "Evry poke gets a stamp. I cried a smol bit for mine.";
    case "food":
      return cat
        ? "Dinner is served at six. Not one minute past."
        : "In-flight nom noms? I is suddenly very availabul.";
    case "pets": {
      const name = pet.name.trim();
      if (!pet.species) return "Passport pls. Doggo or catto? No preshur.";
      if (cat)
        return name
          ? `${name}. Acceptable. I shall fly first class.`
          : "I've taken over from the dog. Carry on.";
      if (name && pet.breed)
        return `${name}! Window seat, next to me. I has decided.`;
      return "A doggo! Heckin good choice. Best one.";
    }
    case "stay":
      if (d.want.pool)
        return cat
          ? "The pool is for the dog. I do not get wet."
          : "Goggols on. I was born reddy. Splish splosh.";
      if (d.want.boarding)
        return cat
          ? "A sleepover. I will need the warmest spot."
          : "Sleepova! I calls the big cushun.";
      if (d.want.daycare)
        return cat
          ? "Day care. I shall supervise from a shelf."
          : "Day care. Like skool, but with bettr naps.";
      return cat
        ? "Choose. I'll be judging."
        : "Evry visit is a visa. Pick all of dem, I is a profeshunal.";
    case "review":
      return cat
        ? "Security. I read it. It's fine."
        : "Security chek. I sniffed it twice.";
    case "terms":
      return cat
        ? "Read it. I'll sit on it if you don't."
        : "Customs ated the last copy. Pls read dis one, hooman.";
  }
}

const NEXT_TEXT: Record<Exclude<StepId, "terms">, string> = {
  phone: "Check in",
  you: "Yep, I'm the hooman",
  pets: "That's my floof",
  shots: "All stamped",
  food: "Belly sorted",
  stay: "Visas pls",
  review: "To the gate",
};

const ease = [0.16, 1, 0.3, 1] as const;
const names = (list: string[]) =>
  list.length < 2
    ? (list[0] ?? "")
    : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

/**
 * The public booking link. A parent fills in themselves, their pets and what
 * they want; it lands in Booking requests for the owners to accept. No
 * sign-in, so it never shows anything we already have for a number.
 */
export function BookingForm() {
  const submit = useAction(api.bookingRequests.submit);
  const convex = useConvex();
  const reduce = Boolean(useReducedMotion());
  const [now] = useState(today);
  const [d, setD] = useState<Draft>(newDraft);
  const [step, setStep] = useState<StepId>("phone");
  const [tried, setTried] = useState(false);
  const [pet, setPet] = useState(0);
  // Pictures by "id", "photo-<pet key>" and "vaccine-<pet key>".
  const [shots, setShots] = useState<Record<string, Shot | undefined>>({});
  // Vaccine booklet pages, by pet key. Up to five each.
  const [books, setBooks] = useState<Record<string, Shot[]>>({});
  const [found, setFound] = useState<Draft | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Draft | null>(null);
  const confirmPaid = useAction(api.bookingPay.confirm);
  const [bill, setBill] = useState<Bill | null>(null);
  /** Opens Razorpay's own window. The card or UPI details never touch us. */
  const checkout = async (due: Due) => {
    const mark = (state: Bill["state"]) =>
      setBill((b) => (b && b.state !== "paid" ? { ...b, state } : b));
    try {
      await razorpayScript();
      const Razorpay = (window as unknown as { Razorpay: RazorpayCtor })
        .Razorpay;
      mark("open");
      new Razorpay({
        key: due.keyId,
        order_id: due.orderId,
        amount: due.amountPaise,
        currency: "INR",
        name: "Risho's Paw Lounge",
        description: "Booking request",
        prefill: {
          name: d.owner.name.trim(),
          contact: `+91${digits(d.owner.phone)}`,
        },
        theme: { color: "#171717" },
        modal: { ondismiss: () => mark("unpaid") },
        handler: (r) => {
          mark("checking");
          confirmPaid({
            orderId: r.razorpay_order_id,
            paymentId: r.razorpay_payment_id,
            signature: r.razorpay_signature,
          }).then(
            () => mark("paid"),
            // Paid, but we couldn't check it just now. The server looks
            // again by itself, so they aren't asked to pay twice.
            () => mark("checking-later"),
          );
        },
      }).open();
    } catch {
      mark("unpaid");
    }
  };
  const card = useRef<HTMLDivElement>(null);

  // The front desk pet follows what they type, and hides from the number.
  const [look, setLook] = useState(-0.4);
  const [hiding, setHiding] = useState(false);

  const steps = stepsFor(d.kind);
  const at = steps.indexOf(step);
  // The server can't see a missing picture until the form is sent, so the
  // pets step checks for them itself.
  const problems = (): Problems => {
    const all = problemsOn(step, d, now);
    d.pets.forEach((p, i) => {
      if ((step === "pets" || step === "review") && !shots[`photo-${p.key}`])
        all[`pet.${i}.photo`] = "Add a photo.";
      if ((step === "shots" || step === "review") && !books[p.key]?.length)
        all[`pet.${i}.vaccine`] = "Add a photo of the booklet.";
    });
    return all;
  };
  const bad: Problems = tried ? problems() : {};

  // The pickers open in pop-ups outside this page's tree, so the light look
  // goes on the whole document while this page is open.
  useEffect(() => {
    const html = document.documentElement;
    const wasDark = html.classList.contains("dark");
    html.classList.remove("dark");
    html.classList.add("paper");
    return () => {
      html.classList.remove("paper");
      if (wasDark) html.classList.add("dark");
    };
  }, []);

  // The phone's own Back goes one step back, not off the page.
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
    const back = () => {
      const want = new URLSearchParams(window.location.search).get("step");
      setTried(false);
      setError(null);
      setStep(
        want && stepsFor("visit").includes(want as StepId)
          ? (want as StepId)
          : "phone",
      );
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  useEffect(() => {
    if (step !== "phone" && !sent) keepDraft(d);
  }, [d, step, sent]);

  const toTop = () =>
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  const go = (to: StepId) => {
    setTried(false);
    setError(null);
    // Each of the pet pages starts with the first pet.
    if (to === "shots" || to === "food") setPet(0);
    setStep(to);
    window.history.pushState(null, "", `?step=${to}`);
    toTop();
  };
  const edit = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const owner = (patch: Partial<Draft["owner"]>) =>
    setD((x) => ({ ...x, owner: { ...x.owner, ...patch } }));

  const dropPet = (i: number) => {
    const less = (list: number[]) =>
      list.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x));
    setD((x) => {
      const { boarding, daycare, pool } = x.want;
      return {
        ...x,
        pets: x.pets.filter((_, n) => n !== i),
        want: {
          boarding: boarding && { ...boarding, pets: less(boarding.pets) },
          daycare: daycare && { ...daycare, pets: less(daycare.pets) },
          pool: pool && { ...pool, pets: less(pool.pets) },
        },
      };
    });
    setPet(0);
    toTop();
  };

  const next = async (ev: FormEvent) => {
    ev.preventDefault();
    if (sending) return;
    const wrong = problems();
    if (Object.keys(wrong).length > 0) {
      setTried(true);
      if (
        isPetStep(step) &&
        !Object.keys(wrong).some((k) => k.startsWith(`pet.${pet}.`))
      )
        setPet(Number(Object.keys(wrong)[0].split(".")[1]));
      // Once the messages are on the page, go to the first one.
      setTimeout(() => {
        const el = card.current?.querySelector("[data-bad]");
        el?.scrollIntoView({
          block: "center",
          behavior: reduce ? "auto" : "smooth",
        });
        el?.querySelector<HTMLElement>("input, select, button")?.focus({
          preventScroll: true,
        });
      }, 30);
      return;
    }
    if (step === "phone") {
      // A number with a request still waiting can't send another.
      const no = await convex
        .query(api.bookingRequests.canSend, { phone: d.owner.phone })
        .catch(() => null);
      if (no) {
        setError(no);
        return;
      }
      const old = savedDraft();
      // Only their own half-filled form: the number has to match.
      if (old && digits(old.owner.phone) === digits(d.owner.phone)) {
        setFound(old);
        return;
      }
    }
    if (step !== "terms") {
      go(steps[at + 1]);
      return;
    }
    if (!agreed) return;
    if (d.kind === "visit" && !(d.pay ?? "now")) {
      setError("Pick how you'd like to pay.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const files = [];
      for (const [key, s] of [
        ...d.pets.flatMap((p, i) => [
          [`photo-${i}`, shots[`photo-${p.key}`]] as const,
          ...(books[p.key] ?? []).map((s) => [`vaccine-${i}`, s] as const),
        ]),
      ]) {
        if (!s) continue;
        const [kind, n] = key.split("-");
        files.push({
          kind: kind as "id" | "photo" | "vaccine",
          pet: n === undefined ? undefined : Number(n),
          data: await s.blob.arrayBuffer(),
        });
      }
      if (files.reduce((n, f) => n + f.data.byteLength, 0) > 12 * 1024 * 1024) {
        setError("That's too many pictures. Take a few booklet photos off.");
        return;
      }
      const due = await submit({
        form: toForm(d),
        files,
        agreed,
        website: website || undefined,
      });
      dropDraft();
      setSent(d);
      // Pay now: the request is in, and checkout opens over the thank-you.
      if (due) {
        setBill({ ...due, state: "open" });
        void checkout(due);
      } else if (d.kind === "visit" && (d.pay ?? "now") === "now") {
        setBill({ orderId: "", keyId: "", amountPaise: 0, state: "later" });
      }
      window.history.replaceState(null, "", window.location.pathname);
      toTop();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  const p = d.pets[pet] ?? d.pets[0];
  const petAt = d.pets.indexOf(p);
  const missing = Object.keys(bad).length > 0;
  const kind = p.species === "cat" ? "cat" : "dog";
  const mood: Mood = sent
    ? "happy"
    : missing
      ? "puzzled"
      : hiding
        ? "shy"
        : step === "stay" && d.want.pool && kind === "dog"
          ? "swim"
          : found
            ? "happy"
            : "calm";
  const watch = (el: EventTarget) => {
    if (el instanceof HTMLInputElement && el.type !== "checkbox")
      setLook(Math.min(1, -1 + el.value.length / 9));
  };

  return (
    <main
      className="paper relative min-h-[100dvh] w-full overflow-x-clip bg-[#f5f0e2] text-ink [--ink-soft:#5a5548] [--ink:#171717] [--line:#cdc6b0]"
      style={{ backgroundImage: PATTERN }}
    >
      <div className="mx-auto w-full max-w-[660px] px-3 pt-5 pb-12 sm:px-6 sm:pt-8">
        <Brand tone="dark" className="px-2" />
        <div className="mt-8 sm:mt-10">
          <Mascot
            kind={kind}
            mood={mood}
            look={look}
            says={
              sent
                ? kind === "cat"
                  ? "Good. I'll allow it."
                  : "Bags packed. Snoot reddy. When we flies?"
                : found
                  ? "U came back! I waited by the door. Whole time."
                  : chatter(step, d, p, missing)
            }
            still={reduce}
          />
        </div>
        <div
          ref={card}
          onFocus={(e) => {
            setHiding(e.target.id === "bf-phone");
            watch(e.target);
          }}
          onBlur={() => setHiding(false)}
          onInput={(e) => watch(e.target)}
          className="relative rounded-[28px] border-2 border-[#171717] bg-[#fffdf6] px-5 pt-7 pb-8 sm:p-10"
        >
          {sent ? (
            <Done
              sent={sent}
              bill={bill}
              onPay={() => bill && void checkout(bill)}
              still={!!reduce}
            />
          ) : (
            <form onSubmit={next} noValidate>
              {/* Bots fill this in; people never see it. */}
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
              />
              {at > 0 && (
                // Stays at the top of the screen while the form scrolls under it.
                <div className="sticky top-0 z-20 -mx-5 -mt-3 mb-5 flex items-center gap-4 rounded-t-[26px] border-b border-line bg-[#fffdf6] px-5 pt-3 pb-2 sm:-mx-10 sm:px-10">
                  <button
                    type="button"
                    onClick={() => window.history.back()}
                    aria-label="Back"
                    className="-ml-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink hover:bg-surface-2"
                  >
                    <ArrowLeft className="size-5" />
                  </button>
                  <Runner
                    at={at - 1}
                    stops={steps.length - 1}
                    still={reduce}
                    kind={kind}
                  />
                </div>
              )}

              <motion.div
                key={step}
                initial={reduce ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease }}
              >
                {step === "phone" &&
                  (found ? (
                    <Resume
                      onResume={() => {
                        setD(found);
                        setFound(null);
                        go("you");
                      }}
                      onNew={() => {
                        dropDraft();
                        setD(newDraft(d.owner.phone));
                        setFound(null);
                        go("you");
                      }}
                    />
                  ) : (
                    <>
                      <Title text="Ur floof is going places">
                        Sleepovas, day care or a splish splosh: evry visit gets
                        a visa. Leave ur number at check-in and one of our
                        hoomans will call u.
                      </Title>
                      <PhoneBox
                        id="bf-phone"
                        label="Your mobile number"
                        value={d.owner.phone}
                        onChange={(phone) => owner({ phone })}
                        error={bad["owner.phone"]}
                      />
                    </>
                  ))}

                {step === "you" && (
                  <>
                    <Title text="Who's the hooman at check-in?">
                      Takes 10 minutes, or one gud belly rub. Keep the vaccine
                      booklet close, fren.
                    </Title>
                    <div className="grid gap-11">
                      <div className="grid gap-4">
                        <TextBox
                          id="bf-name"
                          label="Your full name"
                          autoComplete="name"
                          value={d.owner.name}
                          onChange={(name) => owner({ name })}
                          error={bad["owner.name"]}
                        />
                      </div>
                      <Section title="The backup hooman">
                        <div className="grid items-start gap-4 sm:grid-cols-2">
                          <TextBox
                            id="bf-ename"
                            label="Emergency contact name"
                            autoComplete="off"
                            value={d.owner.emergencyName}
                            onChange={(emergencyName) =>
                              owner({ emergencyName })
                            }
                            error={bad["owner.emergencyName"]}
                          />
                          <TextBox
                            id="bf-ephone"
                            label="Emergency contact number"
                            inputMode="tel"
                            autoComplete="off"
                            max={16}
                            value={d.owner.emergencyPhone}
                            onChange={(v) =>
                              owner({ emergencyPhone: tenDigits(v) })
                            }
                            error={bad["owner.emergencyPhone"]}
                          />
                        </div>
                      </Section>
                    </div>
                  </>
                )}

                {isPetStep(step) && (
                  <>
                    <Title
                      text={
                        step === "shots"
                          ? `Stamps for ${p.name.trim() || "ur floof"}'s pokes`
                          : step === "food"
                            ? `${p.name.trim() || "Ur floof"}'s in-flight nom noms`
                            : p.name.trim()
                              ? `${p.name.trim()}'s passport`
                              : "Now, the passport"
                      }
                    />
                    <div className={d.pets.length > 1 ? "mb-8" : undefined}>
                      <PetTabs
                        pets={d.pets}
                        at={petAt}
                        bad={bad}
                        onPick={(i) => {
                          setPet(i);
                          toTop();
                        }}
                        onRemove={dropPet}
                      />
                    </div>
                    <PetFields
                      key={p.key}
                      pet={p}
                      i={petAt}
                      now={now}
                      bad={bad}
                      set={(patch) =>
                        setD((x) => ({
                          ...x,
                          pets: x.pets.map((y) =>
                            y.key === p.key ? { ...y, ...patch } : y,
                          ),
                        }))
                      }
                      photo={shots[`photo-${p.key}`]}
                      vaccine={books[p.key] ?? []}
                      onPhoto={(s) =>
                        setShots((x) => ({ ...x, [`photo-${p.key}`]: s }))
                      }
                      onVaccine={(s) => setBooks((x) => ({ ...x, [p.key]: s }))}
                      onRemove={
                        d.pets.length > 1 ? () => dropPet(petAt) : undefined
                      }
                      part={step}
                      onAdd={
                        d.pets.length < MAX_PETS
                          ? () => {
                              edit({ pets: [...d.pets, newPet()] });
                              setPet(d.pets.length);
                              setTried(false);
                              toTop();
                            }
                          : undefined
                      }
                    />
                  </>
                )}

                {step === "stay" && (
                  <>
                    <Title text="Pick ur visas">
                      Evry visit is a visa. One, two or all of dem.
                    </Title>
                    <StayFields
                      pets={d.pets}
                      want={d.want}
                      now={now}
                      bad={bad}
                      set={(want) => edit({ want })}
                    />
                  </>
                )}

                {step === "review" && (
                  <>
                    <Title text="Sniff chek at security" />
                    <Pass d={d} />
                    <Review
                      d={d}
                      onEdit={(to, i) => {
                        if (i !== undefined) setPet(i);
                        go(to);
                      }}
                    />
                    {Object.keys(bad).length > 0 && (
                      <p
                        data-bad=""
                        role="alert"
                        className="mt-6 text-[14px] text-[#c4502e]"
                      >
                        {Object.values(bad)[0]} Tap Edit to fix it.
                      </p>
                    )}
                  </>
                )}

                {step === "terms" && (
                  <>
                    <Terms agreed={agreed} onAgree={setAgreed} />
                    {d.kind === "visit" && <Quote d={d} />}
                    {d.kind === "visit" && (
                      <div className="mt-9">
                        <p className="font-heading text-[20px] font-semibold tracking-[-0.01em] text-ink">
                          How wud u like to pay?
                        </p>
                        <div
                          role="group"
                          aria-label="How would you like to pay?"
                          className="mt-4 grid gap-3 sm:grid-cols-2"
                        >
                          {PAY_WAYS.map((w) => {
                            const on = (d.pay ?? "now") === w.value;
                            const dark = w.value === "now";
                            return (
                              <button
                                key={w.value}
                                type="button"
                                aria-pressed={on}
                                onClick={() => {
                                  setError(null);
                                  setD((x) => ({ ...x, pay: w.value }));
                                }}
                                className={cn(
                                  "flex min-h-[68px] cursor-pointer flex-col items-start justify-center rounded-2xl border-2 border-[#171717] px-4 py-3 text-left transition-colors active:translate-y-px",
                                  // Pay now is a soft black, and goes to
                                  // full black once it's picked.
                                  dark
                                    ? on
                                      ? "bg-[#171717] text-white ring-4 ring-sunflower"
                                      : "border-[#55555b] bg-[#55555b] text-white hover:bg-[#45454a]"
                                    : on
                                      ? "bg-sunflower text-ink"
                                      : "bg-white text-ink hover:bg-surface-2",
                                )}
                              >
                                <span className="flex w-full items-center justify-between gap-2 text-[16px] font-semibold">
                                  {w.label}
                                  {on && (
                                    <Check
                                      className="size-4.5 shrink-0"
                                      strokeWidth={3}
                                    />
                                  )}
                                </span>
                                {"note" in w && (
                                  <span className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-white/80">
                                    <Lock className="size-3" /> Secured by
                                    <RazorpayMark />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </motion.div>

              {!found && (
                <div className="mt-10 grid gap-3">
                  {error && (
                    <p role="alert" className="text-[14px] text-[#c4502e]">
                      {error}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={sending || (step === "terms" && !agreed)}
                    className={cn(
                      primary,
                      "h-14 w-full rounded-full border-2 border-[#171717] text-[17px] disabled:border-[#b9b29c] sm:w-fit sm:px-10",
                    )}
                  >
                    {step !== "terms"
                      ? d.pets.length > 1 && step === "pets"
                        ? "That's the whole pack"
                        : NEXT_TEXT[step]
                      : sending
                        ? "Fetching, wait pls..."
                        : d.kind === "visit"
                          ? "Apply for the visa"
                          : "Save our details"}
                  </button>
                  {step === "terms" && d.kind === "visit" && (
                    <p className="text-[13px] text-ink-soft">
                      {(d.pay ?? "now") === "now"
                        ? "Razorpay opens next, on their secure page."
                        : "We'll call u to confirm."}
                    </p>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </main>
  );
}

type Due = { orderId: string; keyId: string; amountPaise: number };
type Bill = Due & {
  state: "open" | "unpaid" | "checking" | "checking-later" | "paid" | "later";
};
type RazorpayCtor = new (o: {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name: string; contact: string };
  theme: { color: string };
  modal: { ondismiss: () => void };
  handler: (r: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => void;
}) => { open: () => void };

/** Razorpay's mark and name, as they ask for it beside a pay button. */
function RazorpayMark() {
  return (
    <span className="inline-flex items-center gap-1 font-semibold tracking-[-0.01em] text-white italic">
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="size-3.5 shrink-0"
        fill="#3395ff"
      >
        <path d="M22.436 0l-11.91 7.773-1.174 4.276 6.625-4.297L11.65 24h4.391l6.395-24zM14.26 10.098L3.389 17.166 1.564 24h9.008l3.688-13.902Z" />
      </svg>
      Razorpay
    </span>
  );
}

/** Razorpay's checkout script, loaded the first time it's needed. */
let razorpayLoading: Promise<void> | undefined;
const razorpayScript = () =>
  (razorpayLoading ??= new Promise<void>((done, fail) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => done();
    s.onerror = () => {
      razorpayLoading = undefined;
      fail(new Error("Razorpay didn't load"));
    };
    document.head.appendChild(s);
  }));

/** What the stay is likely to cost, shown before they pick how to pay. */
function Quote({ d }: { d: Draft }) {
  const q = estimate(toForm(d));
  if (q.lines.length === 0) return null;
  return (
    <div className="mt-9">
      <p className="font-heading text-[20px] font-semibold tracking-[-0.01em] text-ink">
        Wat it mite cost
      </p>
      <dl className="mt-4 grid gap-3 text-[15px]">
        {q.lines.map((l) => (
          <div
            key={l.name}
            className="flex items-baseline justify-between gap-4"
          >
            <dt className="min-w-0 text-ink">
              {l.name}
              <span className="block text-[13px] text-ink-soft">
                {l.detail}
              </span>
            </dt>
            <dd className="shrink-0 tabular-nums text-ink">
              {rupees(l.rupees)}
            </dd>
          </div>
        ))}
        {q.savings.map((l) => (
          <div
            key={l.name}
            className="flex items-baseline justify-between gap-4"
          >
            <dt className="text-[#2f8a2b]">{l.name}</dt>
            <dd className="shrink-0 tabular-nums text-[#2f8a2b]">
              -{rupees(l.rupees)}
            </dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 border-t-2 border-[#171717] pt-3">
          <dt className="font-heading text-[17px] font-semibold text-ink">
            About
          </dt>
          <dd className="font-heading text-[24px] font-semibold tabular-nums text-ink">
            {rupees(q.total)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
        An estimate at our usual rates. {q.notes.join(" ")} We confirm the final
        amount on the call.
      </p>
    </div>
  );
}

function Title({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="mb-9">
      <h1 className="font-heading text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-balance text-ink sm:text-[36px]">
        {text}
      </h1>
      {children && (
        <p className="mt-3 max-w-[46ch] text-[16px] leading-relaxed text-ink-soft">
          {children}
        </p>
      )}
    </div>
  );
}

function Resume({
  onResume,
  onNew,
}: {
  onResume: () => void;
  onNew: () => void;
}) {
  return (
    <>
      <Title text="I kept ur form safe, hooman">
        Sat on it the whole time. Carry on, or start fresh? The fotos need
        adding again, sorry.
      </Title>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onResume}
          className={cn(
            primary,
            "h-14 rounded-full border-2 border-[#171717] px-8 text-[17px]",
          )}
        >
          {" "}
          Carry on, fren
        </button>
        <button
          type="button"
          onClick={onNew}
          className="h-14 cursor-pointer rounded-full border-2 border-[#171717] bg-white px-6 text-[17px] font-semibold text-ink hover:bg-surface-2"
        >
          {" "}
          Start fresh
        </button>
      </div>
    </>
  );
}

function Review({
  d,
  onEdit,
}: {
  d: Draft;
  onEdit: (to: StepId, pet?: number) => void;
}) {
  const o = d.owner;
  const { boarding: b, daycare: c, pool: s } = d.kind === "visit" ? d.want : {};
  const who = (list: number[]) => names(list.map((i) => d.pets[i]?.name ?? ""));
  return (
    <div className="grid gap-8">
      <Block title="You" onEdit={() => onEdit("you")}>
        <Line a="Name" b={o.name} />
        <Line a="Phone" b={formatPhone(digits(o.phone))} />
        <Line
          a="Emergency"
          b={`${o.emergencyName}, ${formatPhone(digits(o.emergencyPhone))}`}
        />
      </Block>
      {d.pets.map((p, i) => (
        <Block key={p.key} title={p.name} onEdit={() => onEdit("pets", i)}>
          <Line
            a={p.species === "cat" ? "Cat" : "Dog"}
            b={[
              p.breed,
              p.sex === "male" ? "male" : p.sex === "female" ? "female" : "",
              p.weightBand ?? (p.weightKg ? `${p.weightKg} kg` : ""),
            ]
              .filter(Boolean)
              .join(", ")}
          />
          <Line
            a="Shots"
            b={[
              p.rabiesOn &&
                `Rabies ${dayMonth(p.rabiesOn)} ${p.rabiesOn.slice(0, 4)}`,
              p.coreOn &&
                `${coreVaccine(p.species ?? "dog")} ${dayMonth(p.coreOn)} ${p.coreOn.slice(0, 4)}`,
            ]
              .filter(Boolean)
              .join(", ")}
          />
          {p.meds.some((m) => m.name.trim()) && (
            <Line
              a="Medicines"
              b={p.meds
                .map((m) => [m.name, m.dose, m.time].filter(Boolean).join(", "))
                .join("; ")}
            />
          )}
          {p.meals.some((m) => m.food.trim()) && (
            <Line
              a="Meals"
              b={p.meals
                .map((m) => [m.food, m.qty, m.time].filter(Boolean).join(", "))
                .join("; ")}
            />
          )}
          {p.allergies && <Line a="Allergies" b={p.allergies} />}
        </Block>
      ))}
      {b && b.from && b.to && (
        <Block title="Boarding" onEdit={() => onEdit("stay")}>
          <Line a="For" b={who(b.pets)} />
          <Line
            a="Drop-off"
            b={`${shortDay(b.from)}, ${timeLabel(b.inTime)}`}
          />
          <Line a="Pick-up" b={`${shortDay(b.to)}, ${timeLabel(b.outTime)}`} />
          <Line a="Nights" b={String(diffDays(b.from, b.to))} />
          {b.pickup && <Line a="From home" b="Please pick up" />}
        </Block>
      )}
      {c && (
        <Block title="Day care" onEdit={() => onEdit("stay")}>
          <Line a="For" b={who(c.pets)} />
          <Line a="Days" b={c.dates.map(shortDay).join("; ")} />
          <Line
            a="Plan"
            b={`${PLANS.find((x) => x.value === c.plan)!.label}, from ${timeLabel(c.time)}`}
          />
          {c.pickup && <Line a="From home" b="Please pick up" />}
        </Block>
      )}
      {s && s.date && (
        <Block title="Pool" onEdit={() => onEdit("stay")}>
          <Line a="For" b={who(s.pets)} />
          <Line a="When" b={`${shortDay(s.date)}, ${timeLabel(s.time)}`} />
        </Block>
      )}
    </div>
  );
}

function Block({
  title,
  onEdit,
  children,
}: {
  title: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="flex items-center justify-between border-b border-line pb-1">
        <h2 className="truncate font-heading text-[18px] font-semibold tracking-[-0.01em] text-ink">
          {title}
        </h2>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${title}`}
          className="-mr-3 h-11 cursor-pointer px-3 text-[14px] font-medium text-ink-soft underline underline-offset-4 hover:text-ink"
        >
          Edit
        </button>
      </div>
      <dl className="mt-3 grid gap-2">{children}</dl>
    </section>
  );
}

function Line({ a, b }: { a: string; b: string }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 text-[15px]">
      <dt className="text-ink-soft">{a}</dt>
      <dd className="min-w-0 break-words text-ink">{b}</dd>
    </div>
  );
}

/** The terms have to be scrolled to the end before the box can be ticked. */
function Terms({
  agreed,
  onAgree,
}: {
  agreed: boolean;
  onAgree: (v: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState(agreed);
  useEffect(() => {
    if (!box.current || !end.current) return;
    const seen = new IntersectionObserver(
      ([e]) => e.isIntersecting && setRead(true),
      { root: box.current },
    );
    seen.observe(end.current);
    return () => seen.disconnect();
  }, []);
  return (
    <>
      <Title text="Customs. Boring but impawtant">
        No jokes in here. Read to the end, then tick the box.
      </Title>
      <div
        ref={box}
        tabIndex={0}
        role="region"
        aria-label="Terms"
        className="max-h-[46dvh] overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-5 outline-none focus-visible:ring-3 focus-visible:ring-sunflower/40"
      >
        <div className="grid gap-6">
          {AGREEMENT.map((s) => (
            <section key={s.title}>
              <h2 className="text-[15.5px] font-semibold text-ink">
                {s.title}
              </h2>
              <ul className="mt-2 grid gap-2 text-[14.5px] leading-relaxed text-ink-soft">
                {s.points.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div ref={end} className="h-px" />
        {!read && (
          <button
            type="button"
            onClick={() =>
              box.current?.scrollTo({
                top: box.current.scrollHeight,
                behavior: "smooth",
              })
            }
            className="sticky bottom-0 mt-4 ml-auto flex h-11 cursor-pointer items-center gap-1.5 rounded-full border-2 border-[#171717] bg-sunflower px-4 text-[14px] font-semibold text-[#171717] active:translate-y-px"
          >
            Jump to the end <ArrowDown className="size-4" strokeWidth={2.5} />
          </button>
        )}
      </div>
      <div className="mt-6">
        <Tick on={agreed} onChange={onAgree} disabled={!read}>
          {read
            ? "I've read the terms and agree to them"
            : "Scroll to the end of the terms to tick this"}
        </Tick>
      </div>
    </>
  );
}

function Done({
  sent,
  bill,
  onPay,
  still,
}: {
  sent: Draft;
  bill: Bill | null;
  onPay: () => void;
  still: boolean;
}) {
  const first = sent.owner.name.trim().split(" ")[0];
  const sum = bill ? rupees(bill.amountPaise / 100) : "";
  return (
    <div role="status">
      <h1 className="font-heading text-[30px] leading-[1.1] font-semibold tracking-[-0.03em] text-balance text-ink sm:text-[36px]">
        Visa applied! Thank u, {first}
      </h1>
      <p className="mt-3 max-w-[46ch] text-[16px] leading-relaxed text-ink-soft">
        {sent.kind === "visit"
          ? `Our visa officer (a hooman) will check ur dates and call ${formatPhone(digits(sent.owner.phone))} to approve it. The booking isn't fixed until then.`
          : `The passport for ${names(sent.pets.map((p) => p.name.trim()))} is on file. Call us when you have dates, and we'll sort the visa.`}
      </p>
      <Visas sent={sent} still={still} />
      <p className="mt-4 max-w-[46ch] text-[16px] leading-relaxed text-ink-soft">
        At the gate, bring the vaccine booklet and their favourite stinky toy.
      </p>
      {bill && (
        <div className="mt-8 border-t-2 border-[#171717] pt-6">
          {bill.state === "paid" ? (
            <p className="flex items-center gap-2 font-heading text-[20px] font-semibold text-[#2f8a2b]">
              <Check className="size-5" strokeWidth={3} /> Paid {sum}. Much
              thank.
            </p>
          ) : bill.state === "checking" ? (
            <p className="text-[16px] text-ink">Checking ur payment...</p>
          ) : bill.state === "checking-later" ? (
            <p className="max-w-[46ch] text-[16px] leading-relaxed text-ink">
              Ur payment went through at Razorpay. We&rsquo;re matching it on
              our side, no need to pay again.
            </p>
          ) : bill.state === "later" ? (
            <p className="max-w-[46ch] text-[16px] leading-relaxed text-ink">
              Online payment isn&rsquo;t open right now. We&rsquo;ll send u a
              secure pay link when we call.
            </p>
          ) : (
            <>
              <p className="max-w-[46ch] text-[16px] leading-relaxed text-ink">
                {bill.state === "open"
                  ? `Razorpay is opening for ${sum}.`
                  : "Whoops, the payment didn't come in. No worries, u can also pay at the drop off."}
              </p>
              <button
                type="button"
                onClick={onPay}
                className="mt-4 flex h-14 cursor-pointer items-center gap-2 rounded-full border-2 border-[#171717] bg-[#171717] px-8 text-[17px] font-semibold text-white active:translate-y-px"
              >
                <Lock className="size-4" />{" "}
                {bill.state === "open" ? `Pay ${sum}` : `Try again, ${sum}`}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
