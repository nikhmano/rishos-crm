"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { useMutation } from "convex/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Cat, Dog, PawPrint } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { shortDay, today } from "@/lib/day";
import { photos } from "@/lib/photos";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";
import { BreedPicker } from "./breed-picker";
import { Label, field } from "./app/kit";
import { VisitField, primary, timeLabel } from "./app/enquiries/shared";

type Form = {
  name: string;
  phone: string;
  species?: "dog" | "cat";
  petName: string;
  breed: string;
  visitDate?: string;
  visitTime?: string;
  website: string; // never shown; bots fill it
};

const empty: Form = {
  name: "",
  phone: "",
  petName: "",
  breed: "",
  website: "",
};

const ease = [0.16, 1, 0.3, 1] as const;

/**
 * The public form: a pet parent books a free visit to see the place. It lands
 * in Enquiries as a new lead, on the Visits calendar. Laid out like the
 * sign-in screen: the lounge photo fills the screen, the form sits on a light
 * card in front of it.
 */
export function EnquiryForm() {
  const submit = useMutation(api.enquiries.submit);
  const reduce = Boolean(useReducedMotion());
  const [f, setF] = useState<Form>(empty);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Form | null>(null);
  const [now] = useState(today);
  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setF((x) => ({ ...x, [k]: v }));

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

  const phoneOk = f.phone.replace(/\D/g, "").length >= 10;
  const steps = [
    f.name.trim() !== "" && phoneOk,
    f.species !== undefined && f.breed.trim() !== "",
    Boolean(f.visitDate) && Boolean(f.visitTime),
  ];
  const ready = steps.every(Boolean);
  const pet = f.petName.trim();
  const hero = photos.lawnPoolAerial;

  const send = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!ready) return;
    setSending(true);
    setError(null);
    try {
      await submit({
        name: f.name,
        phone: f.phone,
        species: f.species,
        petName: f.petName || undefined,
        breed: f.breed || undefined,
        visitDate: f.visitDate,
        visitTime: f.visitTime,
        website: f.website || undefined,
      });
      setSent(f);
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="paper relative isolate min-h-[100dvh] w-full text-ink">
      {/* Pinned to the screen, so the card scrolls over it. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-black"
      >
        <Image
          src={hero.src}
          alt=""
          fill
          priority
          sizes="100vw"
          placeholder="blur"
          blurDataURL={hero.blur}
          className="object-cover object-[35%_80%] saturate-[0.82] brightness-[0.97] contrast-[0.97]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/30 lg:bg-gradient-to-r lg:from-black/10 lg:via-transparent lg:to-black/25" />
      </div>

      <header className="px-5 py-5 md:px-10 md:py-7 lg:fixed lg:top-0 lg:left-0">
        <Brand tone="light" />
      </header>

      <div className="px-3 pt-[22vh] pb-6 sm:px-6 lg:flex lg:justify-end lg:px-[6vw] lg:pt-10 lg:pb-10">
        <div className="animate-in fade-in slide-in-from-bottom-3 w-full rounded-[28px] border border-white/60 bg-[#fafaf7]/95 p-6 shadow-[0_1px_0_rgb(255_255_255/0.7)_inset,0_30px_80px_-20px_rgb(6_14_32/0.55)] duration-700 motion-reduce:animate-none sm:p-10 lg:max-w-[620px]">
          <AnimatePresence mode="wait" initial={false}>
            {sent ? (
              <Done
                key="done"
                sent={sent}
                reduce={reduce}
                onAgain={() => {
                  setF(empty);
                  setSent(null);
                }}
              />
            ) : (
              <motion.div
                key="form"
                exit={reduce ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
              >
                <h1 className="font-heading text-[32px] leading-[1.08] font-semibold tracking-[-0.03em] text-ink sm:text-[40px]">
                  Come meet the pack.
                </h1>
                <p className="mt-3 max-w-[44ch] text-[16px] leading-relaxed text-ink-soft">
                  Book a free visit. See the pool, the lawns and where your pet
                  will sleep.
                </p>

                <PawTrail done={steps} reduce={reduce} />

                <form onSubmit={send} className="mt-9 grid gap-11" noValidate>
                  {/* Bots fill this in; people never see it. */}
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden
                    value={f.website}
                    onChange={(e) => set("website", e.target.value)}
                    className="absolute -left-[9999px] h-0 w-0 opacity-0"
                  />

                  <Section title="First, you">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="ef-name">Your name</Label>
                        <input
                          id="ef-name"
                          className={field}
                          value={f.name}
                          onChange={(e) => set("name", e.target.value)}
                          autoComplete="name"
                          maxLength={80}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor="ef-phone" hint="WhatsApp is best">
                          Phone
                        </Label>
                        <input
                          id="ef-phone"
                          className={cn(field, "tabular-nums")}
                          value={f.phone}
                          onChange={(e) => set("phone", e.target.value)}
                          inputMode="tel"
                          autoComplete="tel"
                          maxLength={16}
                          required
                          aria-invalid={
                            f.phone !== "" && !phoneOk ? true : undefined
                          }
                        />
                      </div>
                    </div>
                  </Section>

                  <Section
                    title={pet ? `Now, ${pet}` : "Now, the star of the show"}
                  >
                    <div
                      role="radiogroup"
                      aria-label="Dog or cat"
                      className="grid grid-cols-2 gap-3"
                    >
                      {(
                        [
                          { value: "dog", label: "Dog", Icon: Dog },
                          { value: "cat", label: "Cat", Icon: Cat },
                        ] as const
                      ).map(({ value, label, Icon }) => {
                        const on = f.species === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() =>
                              // A dog breed can't stay on a cat.
                              setF((x) => ({
                                ...x,
                                species: value,
                                breed: x.species === value ? x.breed : "",
                              }))
                            }
                            className={cn(
                              "group flex h-20 cursor-pointer items-center gap-4 rounded-2xl border px-4 text-left transition-colors active:scale-[0.98] sm:h-24 sm:px-5",
                              on
                                ? "border-sunflower bg-sunflower/15"
                                : "border-line bg-surface hover:bg-surface-2",
                            )}
                          >
                            <motion.span
                              animate={
                                on && !reduce
                                  ? {
                                      rotate: [0, -12, 10, 0],
                                      scale: [1, 1.15, 1],
                                    }
                                  : { rotate: 0, scale: 1 }
                              }
                              transition={{ duration: 0.45, ease }}
                              className={cn(
                                "grid size-11 place-items-center rounded-full transition-colors sm:size-12",
                                on
                                  ? "bg-sunflower text-black"
                                  : "bg-surface-2 text-ink-soft group-hover:text-ink",
                              )}
                            >
                              <Icon className="size-6" strokeWidth={2} />
                            </motion.span>
                            <span className="text-[17px] font-semibold text-ink">
                              {label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="ef-pet" hint="Optional">
                          Their name
                        </Label>
                        <input
                          id="ef-pet"
                          className={field}
                          value={f.petName}
                          onChange={(e) => set("petName", e.target.value)}
                          autoComplete="off"
                          maxLength={80}
                        />
                      </div>
                      <div>
                        <Label htmlFor="ef-breed">Breed</Label>
                        <BreedPicker
                          id="ef-breed"
                          species={f.species}
                          value={f.breed}
                          onChange={(b) => set("breed", b)}
                        />
                      </div>
                    </div>
                  </Section>

                  <Section title="When can you drop by?">
                    <VisitField
                      date={f.visitDate}
                      time={f.visitTime}
                      notBefore={now}
                      clearable={false}
                      onChange={(visitDate, visitTime) =>
                        setF((x) => ({ ...x, visitDate, visitTime }))
                      }
                    />
                  </Section>

                  <div className="grid gap-3">
                    {error && (
                      <p role="alert" className="text-[14px] text-[#c4502e]">
                        {error}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={!ready || sending}
                      className={cn(
                        primary,
                        "h-13 w-full rounded-2xl text-[16px] sm:w-fit sm:px-9",
                      )}
                    >
                      <PawPrint className="size-4.5" />
                      {sending
                        ? "Booking..."
                        : pet
                          ? `Book ${pet}'s visit`
                          : "Book my visit"}
                    </button>
                    <p className="text-[13px] text-ink-soft">
                      Free, no strings. We&rsquo;ll call to confirm.
                    </p>
                  </div>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </main>
  );
}

/** Three paws that fill in as each part of the form is done. */
function PawTrail({ done, reduce }: { done: boolean[]; reduce: boolean }) {
  const count = done.filter(Boolean).length;
  return (
    <div className="mt-7 flex items-center gap-3">
      {done.map((d, i) => (
        <motion.span
          key={i}
          aria-hidden
          animate={{ scale: d && !reduce ? [1, 1.35, 1] : 1 }}
          transition={{ duration: 0.4, ease }}
          className={cn(
            "transition-colors",
            d ? "text-[#e0a800]" : "text-[#cfcdc4]",
          )}
          style={{
            rotate: i % 2 ? "14deg" : "-14deg",
            marginTop: i % 2 ? -8 : 0,
          }}
        >
          <PawPrint className="size-5" strokeWidth={2.2} />
        </motion.span>
      ))}
      <span className="ml-1 text-[13px] text-ink-soft" aria-live="polite">
        {count === 3
          ? "All set"
          : count === 0
            ? "Three quick bits"
            : `${3 - count} to go`}
      </span>
    </div>
  );
}

function Done({
  sent,
  reduce,
  onAgain,
}: {
  sent: Form;
  reduce: boolean;
  onAgain: () => void;
}) {
  const who = sent.petName.trim();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease }}
    >
      <div className="relative h-16 w-40" aria-hidden>
        {[0, 1, 2, 3, 4].map((i) => (
          <motion.span
            key={i}
            initial={reduce ? false : { opacity: 0, y: 20, scale: 0.4 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.45, delay: 0.15 + i * 0.12, ease }}
            className="absolute text-[#e0a800]"
            style={{
              left: i * 30,
              top: i % 2 ? 0 : 22,
              rotate: i % 2 ? "18deg" : "-12deg",
            }}
          >
            <PawPrint className="size-6" strokeWidth={2.2} />
          </motion.span>
        ))}
      </div>
      <h1 className="mt-6 font-heading text-[32px] leading-[1.08] font-semibold tracking-[-0.03em] text-ink sm:text-[40px]">
        {who
          ? `See you and ${who} soon!`
          : `See you soon, ${sent.name.trim().split(" ")[0]}!`}
      </h1>
      <p className="mt-3 max-w-[44ch] text-[16px] leading-relaxed text-ink-soft">
        {`${shortDay(sent.visitDate!)} at ${timeLabel(sent.visitTime!)}. We'll call you before then to confirm.`}
      </p>

      <div className="mt-9 flex items-center gap-4">
        <div className="relative size-16 shrink-0 overflow-hidden rounded-full border-4 border-white shadow-[0_6px_16px_-6px_rgb(11_25_60/0.35)]">
          <Image
            src="/photos/team/poornima.jpg"
            alt="Dr. Poornima, our vet"
            fill
            sizes="64px"
            className="object-cover object-top"
          />
        </div>
        <p className="max-w-[40ch] text-[14.5px] leading-relaxed text-ink-soft">
          Dr. Poornima, our vet. Bring any health questions along to your visit.
        </p>
      </div>

      <button
        type="button"
        onClick={onAgain}
        className="mt-10 cursor-pointer text-[14px] font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
      >
        Book another visit
      </button>
    </motion.div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4">
      <legend className="mb-4 w-full border-b border-line pb-3 font-heading text-[18px] font-semibold tracking-[-0.01em] text-ink">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}
