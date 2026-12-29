"use client";

import { lastPage } from "@/lib/kept";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CircleAlert, ChevronLeft, Delete } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { signIn } from "@/app/actions";
import { PinDots, type DotPoint } from "@/lib/pin-dots";
import { ARRIVE_KEY } from "@/lib/arrive";
import { playChime, primeChime } from "@/lib/chime";
import { cn } from "@/lib/utils";
import { staff as fixedTeam, type StaffMember } from "@/lib/staff";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { StaffAvatar } from "@/components/staff-avatar";

type Phase = "idle" | "checking" | "flinging" | "success" | "leaving";

const PIN_LENGTH = 4;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];

const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia("(min-width: 640px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const HOLD_MIN_MS = 250; // let the dots lift long enough to read, even on a fast server

export function StaffSignIn() {
  // The fixed team, then anyone added from the People page.
  const added = useQuery(api.team.faces);
  const staff: StaffMember[] = [
    ...fixedTeam,
    ...(added ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      role: m.role,
      access: "staff" as const,
      photo: m.photo ?? undefined,
      tone: "sunflower" as const,
    })),
  ];
  const findStaff = (id: string) => staff.find((s) => s.id === id);
  const router = useRouter();
  const [staffId, setStaffId] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  // After a temporary PIN: pick a new one, then type it again.
  const [step, setStep] = useState<"pin" | "new" | "again">("pin");
  const [tempPin, setTempPin] = useState("");
  const [firstNew, setFirstNew] = useState("");
  const resetSteps = () => {
    setStep("pin");
    setTempPin("");
    setFirstNew("");
  };
  // true in the browser, false during server render (portal needs document.body)
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const wide = useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia("(min-width: 640px)").matches,
    () => true,
  );
  const gridFace = wide ? 100 : 80;
  const bigFace = wide ? 120 : 64;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<PinDots | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const busy = phase !== "idle";
  const open = Boolean(staffId);

  function pick(id: string) {
    // The PIN screen gets its own address, so the browser's Back button works.
    if (!staffId) window.history.pushState(null, "", "/profile");
    setStaffId(id);
    setPin("");
    setError(null);
    resetSteps();
    // Once the face has landed, move focus to the PIN so screen readers announce it.
    setTimeout(() => dotsRef.current?.focus({ preventScroll: true }), 380);
  }

  function back() {
    if (busy) return;
    // Going back through history plays the same glide (see the popstate handler).
    if (window.location.pathname === "/profile") window.history.back();
    else closePin();
  }

  function closePin() {
    const i = staff.findIndex((s) => s.id === staffId);
    setStaffId(null);
    setPin("");
    setError(null);
    resetSteps();
    setTimeout(() => tileRefs.current[Math.max(0, i)]?.focus(), 380);
  }

  // Arrow keys move between faces, like a native radio group.
  function onTileKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const cols = window.matchMedia("(min-width: 640px)").matches ? 4 : 3;
    const step: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: cols,
      ArrowUp: -cols,
    };
    if (!(e.key in step)) return;
    e.preventDefault();
    const next = (i + step[e.key] + staff.length) % staff.length;
    if (!staffId) window.history.pushState(null, "", "/profile");
    setStaffId(staff[next].id);
    setError(null);
    resetSteps();
    tileRefs.current[next]?.focus();
  }

  useEffect(() => {
    if (!mounted || !canvasRef.current) return;
    const fx = new PinDots(canvasRef.current);
    fxRef.current = fx;
    const onResize = () => fx.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      fx.stop();
      fxRef.current = null;
    };
  }, [mounted]);

  // Opened fresh at /profile (a reload), nobody is picked yet: show the faces' address.
  useEffect(() => {
    if (window.location.pathname === "/profile")
      window.history.replaceState(null, "", "/");
  }, []);

  // Browser Back from /profile returns to the faces.
  const onPopState = useEffectEvent(() => {
    if (window.location.pathname !== "/profile" && staffId && phase === "idle")
      closePin();
  });
  useEffect(() => {
    const handler = () => onPopState();
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);

  // Next keeps visited pages alive in the background. When this screen is hidden
  // (e.g. after a successful sign-in), reset it so coming back after sign-out
  // shows a fresh form instead of the finished animation.
  useEffect(
    () => () => {
      setPhase("idle");
      setPin("");
      setError(null);
      setStaffId(null);
      resetSteps();
    },
    [],
  );

  async function submit(code: string, newPin?: string) {
    if (phase !== "idle" || !staffId) return;

    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const fx = reduce ? null : fxRef.current;
    // Hand the real dots (where they are, how big) to the canvas.
    const dots: DotPoint[] = Array.from(dotsRef.current?.children ?? [])
      .slice(0, code.length)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          r: r.width / 2,
        };
      });

    // Still inside the key press, so the browser lets us make sound later.
    primeChime();
    setPhase("checking");
    if (fx && dots.length) fx.hold(dots);

    let result: Awaited<ReturnType<typeof signIn>>;
    try {
      result = newPin
        ? await signIn(staffId, tempPin, newPin)
        : await signIn(staffId, code);
    } catch {
      fx?.stop();
      setPhase("idle");
      setPin("");
      return setError("Couldn't reach the server. Try again.");
    }

    if (fx) {
      const wait = HOLD_MIN_MS - fx.heldFor();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }

    if (result.ok) {
      setPhase("success");
      playChime();
      // Start loading Home while the tick plays.
      // Back to where they left off, or Home the first time.
      const back = lastPage(staffId) ?? "/home";
      router.prefetch(back);
      const card = formRef.current?.closest("section")?.getBoundingClientRect();
      if (fx && card) {
        await fx.ring({
          x: card.left + card.width / 2,
          y: card.top + card.height / 2,
        });
      }
      // Straight to Home. This screen stays up until Home is ready, so there's
      // never a blank page in between.
      setPhase("leaving");
      sessionStorage.setItem(ARRIVE_KEY, staffId);
      router.replace(back);
      return;
    }

    setPin("");
    if (result.reason === "change" || result.reason === "bad-new") {
      fx?.stop();
      setPhase("idle");
      if (result.reason === "change") setTempPin(code);
      setFirstNew("");
      setStep("new");
      setError(result.reason === "bad-new" ? result.message : null);
      dotsRef.current?.focus({ preventScroll: true });
      return;
    }
    if (fx && result.reason === "wrong") {
      setPhase("flinging");
      await fx.fling();
    } else {
      fx?.stop();
    }
    setPhase("idle");
    setError(result.message);
    dotsRef.current?.focus({ preventScroll: true });
  }

  function press(key: string) {
    if (busy) return;
    if (key === "del") {
      setPin((p) => p.slice(0, -1));
      return;
    }
    if (pin.length >= PIN_LENGTH) return;
    const next = pin + key;
    setPin(next);
    setError(null);
    if (next.length < PIN_LENGTH) return;
    if (step === "pin") return void submit(next);
    if (step === "new") {
      setPin("");
      if (next === tempPin)
        return setError("Pick 4 digits that aren't your temporary PIN.");
      setFirstNew(next);
      setStep("again");
      return;
    }
    if (next !== firstNew) {
      setPin("");
      setFirstNew("");
      setStep("new");
      return setError("Those didn't match. Pick your new PIN again.");
    }
    void submit(next, next);
  }

  // On the PIN screen the keyboard types the PIN: numbers, and Backspace to fix one.
  const onWindowKey = useEffectEvent((e: globalThis.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      press(e.key);
    } else if (e.key === "Backspace") {
      e.preventDefault();
      press("del");
    }
  });
  useEffect(() => {
    if (!open) return;
    const handler = (e: globalThis.KeyboardEvent) => onWindowKey(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  const selected = staffId ? findStaff(staffId) : undefined;
  // While the canvas is animating them, the dots live there, not in the card.
  const hideDots = phase !== "idle";

  return (
    <>
      {mounted &&
        createPortal(
          <canvas
            ref={canvasRef}
            aria-hidden
            className="pointer-events-none fixed inset-0 z-50 h-full w-full"
          />,
          document.body,
        )}
      <form
        ref={formRef}
        onSubmit={(e) => e.preventDefault()}
        noValidate
        className={cn(
          "animate-in fade-in grid transition-opacity delay-150 duration-500 motion-reduce:animate-none",
          (phase === "success" || phase === "leaving") &&
            "pointer-events-none opacity-0 delay-0",
        )}
        aria-busy={busy}
      >
        <MotionConfig
          reducedMotion="user"
          transition={{ type: "spring", stiffness: 260, damping: 30 }}
        >
          {/* Both screens share one grid cell, so the card never changes size. */}
          <div className="grid">
            {/* Screen 1: pick your face */}
            <div
              className={cn("[grid-area:1/1]", open && "pointer-events-none")}
              aria-hidden={open}
              inert={open}
            >
              <h1
                id="staff-label"
                className={cn(
                  "font-heading mb-6 text-center text-[34px] leading-[1.1] font-semibold tracking-[-0.02em] text-white transition-opacity duration-300 sm:mb-8 sm:text-[38px]",
                  open && "opacity-0",
                )}
              >
                Who&rsquo;s signing in?
              </h1>
              <div
                role="radiogroup"
                aria-labelledby="staff-label"
                className="flex flex-wrap justify-center gap-y-4 sm:gap-y-7"
              >
                {staff.map((s, i) => (
                  <FaceTile
                    key={s.id}
                    member={s}
                    index={i}
                    on={s.id === staffId}
                    open={open}
                    size={gridFace}
                    tabbable={s.id === staffId || (!open && i === 0)}
                    tileRef={(el) => {
                      tileRefs.current[i] = el;
                    }}
                    onPick={() => pick(s.id)}
                    onKey={(e) => onTileKey(e, i)}
                  />
                ))}
              </div>
            </div>

            {/* Screen 2: your face, then your PIN on the keypad */}
            <div
              className={cn(
                "relative flex flex-col justify-center [grid-area:1/1]",
                !open && "pointer-events-none",
              )}
              aria-hidden={!open}
              inert={!open}
            >
              <AnimatePresence>
                {selected && (
                  <motion.div
                    key={selected.id}
                    className="contents"
                    exit={{ opacity: 1, transition: { duration: 0.45 } }}
                  >
                    <motion.button
                      type="button"
                      onClick={back}
                      disabled={busy}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{
                        opacity: 1,
                        x: 0,
                        transition: { delay: 0.15, duration: 0.25 },
                      }}
                      exit={{ opacity: 0, transition: { duration: 0.15 } }}
                      className="absolute top-0 left-0 z-10 -mt-2 -ml-2 inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-[14px] font-semibold text-white transition-colors hover:bg-white/15 sm:-mt-4 sm:-ml-4"
                    >
                      <ChevronLeft className="size-4" aria-hidden />
                      Not you?
                    </motion.button>

                    <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto] sm:gap-10 sm:pl-2">
                      {/* Who you are, and how much of the PIN is in */}
                      <div className="flex flex-col items-center text-center">
                        <motion.span
                          layoutId={`face-${selected.id}`}
                          className="rounded-full bg-white p-1.5 shadow-[0_14px_36px_-10px_rgb(6_14_32/0.7)]"
                        >
                          <StaffAvatar
                            member={selected}
                            size={bigFace}
                            className="bg-white/90 ring-0"
                          />
                        </motion.span>
                        <motion.div
                          initial={{ opacity: 0, y: 8 }}
                          animate={{
                            opacity: 1,
                            y: 0,
                            transition: { delay: 0.12, duration: 0.3 },
                          }}
                          exit={{
                            opacity: 0,
                            y: 6,
                            transition: { duration: 0.15 },
                          }}
                          className="mt-2.5 sm:mt-4"
                        >
                          <p className="font-heading text-[22px] leading-tight font-semibold text-white sm:text-[26px]">
                            Hi {selected.name}
                          </p>
                          <p className="mt-1 text-[14px] font-medium text-white/80">
                            {step === "pin"
                              ? "Enter your PIN"
                              : step === "new"
                                ? "Pick your new PIN"
                                : "Type your new PIN again"}
                          </p>

                          <div
                            ref={dotsRef}
                            // Lets number keys through the app's keyboard block.
                            data-pin-keys
                            tabIndex={-1}
                            role="status"
                            aria-label={`PIN, ${pin.length} of ${PIN_LENGTH} digits entered`}
                            className={cn(
                              "mx-auto mt-2 flex w-fit gap-4 sm:mt-4 rounded-full px-3 py-2 outline-none",
                              hideDots && "opacity-0",
                            )}
                          >
                            {Array.from({ length: PIN_LENGTH }, (_, i) => (
                              <span
                                key={i}
                                className={cn(
                                  "size-3.5 rounded-full border-2 transition-[background-color,border-color,transform] duration-150",
                                  i < pin.length
                                    ? "scale-110 border-white bg-white"
                                    : "border-white/70",
                                  error &&
                                    i >= pin.length &&
                                    "border-[#FFB4AB]",
                                )}
                              />
                            ))}
                          </div>

                          <div className="flex min-h-[30px] justify-center sm:mt-2">
                            {error && (
                              <p
                                id="signin-error"
                                role="alert"
                                className="flex w-fit items-center gap-2 rounded-[10px] bg-[#B42318] px-3 py-1.5 text-[13px] font-medium text-white"
                              >
                                <CircleAlert
                                  className="size-4 shrink-0"
                                  aria-hidden
                                />
                                {error}
                              </p>
                            )}
                          </div>
                        </motion.div>
                      </div>

                      {/* Keypad */}
                      <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{
                          opacity: 1,
                          y: 0,
                          transition: { delay: 0.2, duration: 0.32 },
                        }}
                        exit={{
                          opacity: 0,
                          y: 10,
                          transition: { duration: 0.15 },
                        }}
                        className="mx-auto grid grid-cols-3 gap-x-5 gap-y-2 sm:gap-x-3.5 sm:gap-y-2.5"
                      >
                        {KEYS.map((k) =>
                          k === "" ? (
                            <span key="blank" aria-hidden />
                          ) : (
                            <button
                              key={k}
                              type="button"
                              onClick={() => press(k)}
                              disabled={busy}
                              aria-label={k === "del" ? "Delete last digit" : k}
                              className={cn(
                                "grid size-[54px] cursor-pointer place-items-center rounded-full text-white transition-[background-color,transform] duration-150 select-none active:scale-95 disabled:cursor-default sm:size-[58px]",
                                k === "del"
                                  ? "hover:bg-white/12 active:bg-white/20"
                                  : "bg-white/14 font-heading text-[24px] font-medium tabular-nums hover:bg-white/24 active:bg-white/34",
                              )}
                            >
                              {k === "del" ? (
                                <Delete className="size-6" aria-hidden />
                              ) : (
                                k
                              )}
                            </button>
                          ),
                        )}
                      </motion.div>
                    </div>

                    <motion.p
                      initial={{ opacity: 0 }}
                      animate={{
                        opacity: 1,
                        transition: { delay: 0.28, duration: 0.3 },
                      }}
                      exit={{ opacity: 0, transition: { duration: 0.15 } }}
                      className="mt-4 text-center text-[13px] font-medium text-white/85 sm:mt-6 sm:text-[14px]"
                    >
                      Forgot PIN? Contact Nikhilesh ASAP{" "}
                      <a
                        href="tel:+919591317385"
                        className="font-semibold whitespace-nowrap text-white underline decoration-white/50 underline-offset-2 hover:decoration-white"
                      >
                        9591317385
                      </a>
                    </motion.p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </MotionConfig>
        <p className="sr-only" aria-live="polite">
          {phase === "success" ? "Signed in. Opening Home." : ""}
        </p>
      </form>
    </>
  );
}

/** One face in the picker: pointer cursor and a soft highlight on hover. */
function FaceTile({
  member: s,
  index,
  on,
  open,
  size,
  tabbable,
  tileRef,
  onPick,
  onKey,
}: {
  member: StaffMember;
  index: number;
  on: boolean;
  open: boolean;
  size: number;
  tabbable: boolean;
  tileRef: (el: HTMLButtonElement | null) => void;
  onPick: () => void;
  onKey: (e: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      ref={tileRef}
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={s.role ? `${s.name}, ${s.role}` : s.name}
      tabIndex={tabbable ? 0 : -1}
      onClick={onPick}
      onKeyDown={onKey}
      className={cn(
        "group flex w-1/3 cursor-pointer flex-col items-center gap-2 rounded-[16px] px-1 pt-2 pb-1.5 text-center outline-none select-none transition-[opacity,background-color] duration-[300ms,120ms] hover:bg-white/12 sm:w-1/4",
        open && !on && "opacity-0",
      )}
      // Only the fade back in after "Not you?" is staggered; the hover is instant.
      style={{
        transitionDelay: open ? "0ms, 0ms" : `${120 + index * 25}ms, 0ms`,
      }}
    >
      <motion.span
        layoutId={`face-${s.id}`}
        className={cn(
          "block rounded-full bg-white/35 p-1 transition-colors duration-120 group-hover:bg-white/75",
          // The big copy on the PIN screen is the visible one. Hide this one
          // outright: Motion can override opacity, but not visibility.
          on && open && "invisible",
        )}
      >
        <StaffAvatar member={s} size={size} className="bg-white/90 ring-0" />
      </motion.span>
      <span
        className={cn(
          "block w-full transition-opacity duration-300",
          open && "opacity-0",
        )}
      >
        <span className="block text-[14px] leading-tight font-semibold text-white sm:text-[17px]">
          {s.name}
        </span>
        <span className="mt-0.5 block text-[12px] leading-[1.25] font-medium text-balance text-white/85 sm:text-[13.5px]">
          {s.role}
        </span>
      </span>
    </button>
  );
}
