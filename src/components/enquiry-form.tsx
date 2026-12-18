"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { useMutation } from "convex/react";
import { motion, useReducedMotion } from "motion/react";
import { Check } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { errorText } from "@/lib/convex-error";
import { shortDay, today } from "@/lib/day";
import { cn } from "@/lib/utils";
import { BreedPicker } from "./breed-picker";
import { Choice, Label, field } from "./app/kit";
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

/**
 * The public form: a pet parent books a free visit to see the place. It lands
 * in Enquiries as a new lead, on the Visits calendar.
 */
export function EnquiryForm() {
  const submit = useMutation(api.enquiries.submit);
  const reduce = useReducedMotion();
  const [f, setF] = useState<Form>(empty);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Form | null>(null);
  const [now] = useState(today);
  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setF((x) => ({ ...x, [k]: v }));

  const phoneOk = f.phone.replace(/\D/g, "").length >= 10;
  const ready =
    f.name.trim() !== "" &&
    phoneOk &&
    f.species !== undefined &&
    f.breed.trim() !== "" &&
    Boolean(f.visitDate) &&
    Boolean(f.visitTime);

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
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="min-h-[100dvh] bg-app text-ink">
      <header className="mx-auto flex h-16 max-w-[640px] items-center gap-2.5 px-5">
        <Image src="/brand/mark.png" alt="" width={28} height={28} priority />
        <span className="font-heading text-[15px] font-semibold tracking-[-0.01em]">
          Risho&rsquo;s Paw Lounge
        </span>
      </header>

      <div className="mx-auto max-w-[640px] px-5 pt-8 pb-24 sm:pt-14">
        {sent ? (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="pt-10"
          >
            <span className="grid size-14 place-items-center rounded-full bg-sunflower text-black">
              <Check className="size-7" strokeWidth={2.6} />
            </span>
            <h1 className="mt-8 font-heading text-[32px] leading-tight font-semibold tracking-[-0.025em] sm:text-[40px]">
              Thanks, {sent.name.trim().split(" ")[0]}.
            </h1>
            <p className="mt-3 max-w-[48ch] text-[16px] leading-relaxed text-ink-soft">
              {`See you ${shortDay(sent.visitDate!)} at ${timeLabel(sent.visitTime!)}. We'll call you before then to confirm.`}
            </p>
            <button
              type="button"
              onClick={() => {
                setF(empty);
                setSent(null);
              }}
              className="mt-10 cursor-pointer text-[14px] font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
            >
              Book another visit
            </button>
          </motion.div>
        ) : (
          <>
            <h1 className="font-heading text-[32px] leading-tight font-semibold tracking-[-0.025em] sm:text-[40px]">
              Book a free visit
            </h1>
            <p className="mt-3 max-w-[48ch] text-[16px] leading-relaxed text-ink-soft">
              Come and see where your pet will stay. Pick a time that suits you.
            </p>

            <form onSubmit={send} className="mt-12 grid gap-10" noValidate>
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

              <Section title="You">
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

              <Section title="Your pet">
                <Choice
                  label="Dog or cat"
                  value={f.species}
                  options={[
                    { value: "dog", label: "Dog" },
                    { value: "cat", label: "Cat" },
                  ]}
                  onChange={(v) =>
                    // A dog breed can't stay on a cat.
                    setF((x) => ({
                      ...x,
                      species: v,
                      breed: x.species === v ? x.breed : "",
                    }))
                  }
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="ef-pet" hint="Optional">
                      Name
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

              <Section title="When can you come?">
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
                  <p role="alert" className="text-[14px] text-terracotta">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={!ready || sending}
                  className={cn(
                    primary,
                    "h-12 w-full text-[15px] sm:w-fit sm:px-8",
                  )}
                >
                  {sending ? "Booking" : "Book my visit"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </main>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="grid gap-4">
      <legend className="mb-4 flex w-full items-baseline justify-between border-b border-line pb-3 text-[15px] font-semibold text-ink">
        {title}
        {hint && (
          <span className="text-[13px] font-normal text-ink-soft">{hint}</span>
        )}
      </legend>
      {children}
    </fieldset>
  );
}
