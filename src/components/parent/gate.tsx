"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Image from "next/image";
import { useMutation } from "convex/react";
import {
  Bell,
  ChevronLeft,
  CircleAlert,
  Delete,
  Download,
  EllipsisVertical,
  Share,
  SquarePlus,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Brand } from "@/components/brand";
import { GlassCard } from "@/components/glass-card";
import { photos } from "@/lib/photos";
import { cn } from "@/lib/utils";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];
const LOUNGE_PHONE = "9900006817";

/* ------------------------------------------------------------------ */
/* The frame: the staff sign-in's photo and frosted card               */
/* ------------------------------------------------------------------ */

export function GateFrame({ children }: { children: ReactNode }) {
  const hero = photos.lawnPoolAerial;
  return (
    <main className="dark fixed inset-0 z-50 isolate flex flex-col overflow-hidden overscroll-none bg-black text-white">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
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
        <div className="absolute inset-0 bg-black/10 bg-gradient-to-b from-black/35 via-transparent to-black/30" />
      </div>
      <header className="px-5 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-5">
        <Brand tone="light" />
      </header>
      <div className="flex min-h-0 flex-1 items-center px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:justify-center">
        <GlassCard
          image="/photos/location/location-01-glass.jpg"
          imageWidth={hero.width}
          imageHeight={hero.height}
          className="w-full rounded-[28px] border border-white/25 p-7 shadow-[0_1px_0_rgb(255_255_255/0.22)_inset,0_30px_80px_-20px_rgb(6_14_32/0.6)] sm:max-w-[440px] sm:p-9"
        >
          {children}
        </GlassCard>
      </div>
    </main>
  );
}

function Title({ title, line }: { title: string; line?: ReactNode }) {
  return (
    <div className="text-center">
      <h1 className="font-heading text-[24px] leading-tight font-semibold text-white sm:text-[26px]">
        {title}
      </h1>
      {line && (
        <p className="mx-auto mt-1.5 max-w-[32ch] text-[14.5px] leading-snug font-medium text-white/80">
          {line}
        </p>
      )}
    </div>
  );
}

function Problem({ text }: { text: string | null }) {
  return (
    <div className="flex min-h-[34px] justify-center">
      {text && (
        <p
          role="alert"
          className="flex w-fit items-center gap-2 rounded-[10px] bg-[#B42318] px-3 py-1.5 text-[13px] font-medium text-white"
        >
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          {text}
        </p>
      )}
    </div>
  );
}

const whiteButton =
  "inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-[15.5px] font-semibold text-black transition-[background-color,transform] hover:bg-white/90 active:scale-[0.98] disabled:cursor-default disabled:opacity-50";

/* ------------------------------------------------------------------ */
/* Keypad                                                              */
/* ------------------------------------------------------------------ */

function Keypad({
  onPress,
  disabled,
}: {
  onPress: (key: string) => void;
  disabled?: boolean;
}) {
  // The phone's own keyboard works too: numbers, and Backspace to fix one.
  const press = useRef(onPress);
  useEffect(() => {
    press.current = onPress;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || disabled) return;
      if (/^[0-9]$/.test(e.key)) press.current(e.key);
      else if (e.key === "Backspace") press.current("del");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [disabled]);

  return (
    <div className="mx-auto grid w-fit grid-cols-3 gap-x-5 gap-y-2.5">
      {KEYS.map((k) =>
        k === "" ? (
          <span key="blank" aria-hidden />
        ) : (
          <button
            key={k}
            type="button"
            onClick={() => onPress(k)}
            disabled={disabled}
            aria-label={k === "del" ? "Delete last digit" : k}
            className={cn(
              "grid size-[58px] cursor-pointer place-items-center rounded-full text-white transition-[background-color,transform] duration-150 select-none active:scale-95 disabled:cursor-default",
              k === "del"
                ? "hover:bg-white/12 active:bg-white/20"
                : "bg-white/14 font-heading text-[24px] font-medium tabular-nums hover:bg-white/24 active:bg-white/34",
            )}
          >
            {k === "del" ? <Delete className="size-6" aria-hidden /> : k}
          </button>
        ),
      )}
    </div>
  );
}

function Dots({ filled, error }: { filled: number; error?: boolean }) {
  return (
    <div
      role="status"
      aria-label={`${filled} of 4 digits entered`}
      className="mx-auto flex w-fit gap-4 px-3 py-2"
    >
      {Array.from({ length: 4 }, (_, i) => (
        <span
          key={i}
          className={cn(
            "size-3.5 rounded-full border-2",
            i < filled ? "scale-110 border-white bg-white" : "border-white/70",
            error && i >= filled && "border-[#FFB4AB]",
          )}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sign in: Pet ID, then passcode. First time: phone, new passcode    */
/* ------------------------------------------------------------------ */

type Step = "id" | "pass" | "phone" | "new" | "again";

export function ParentSignIn() {
  const signIn = useMutation(api.parentLogin.signIn);
  const [step, setStep] = useState<Step>("id");
  const [digits, setDigits] = useState(""); // the number after RPL, typed in full (001)
  const [code, setCode] = useState(""); // what's being typed on this step
  const [phone, setPhone] = useState(""); // first time only: proves it's them
  const [fresh, setFresh] = useState(""); // their new one, first time only
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const petId = `RPL${digits}`;
  // The ID is at least 3 digits (RPL001), up to 4 once past 999.
  const idReady = digits.length >= 3;

  const finish = async (token: string) => {
    const res = await fetch("/api/parent-session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    });
    if (!res.ok) throw new Error();
    // A fresh load picks up the new sign-in everywhere.
    window.location.replace("/pet");
  };

  const send = async (proof: {
    passcode?: string;
    phone?: string;
    newPasscode?: string;
  }) => {
    setBusy(true);
    try {
      const r = await signIn({ petId, ...proof });
      if (r.ok) return await finish(r.token);
      if (r.reason === "change") {
        setStep("new");
        setCode("");
        return;
      }
      if (r.reason === "first") {
        toPhone();
        return;
      }
      setError(r.message);
      setCode("");
      if (r.reason === "bad-new") setStep("new");
    } catch {
      setError("Couldn't reach us. Check your internet and try again.");
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const toPhone = () => {
    setError(null);
    setCode("");
    setPhone("");
    setStep("phone");
  };

  const press = (k: string) => {
    if (busy) return;
    if (step === "id") {
      if (k === "del") setDigits((d) => d.slice(0, -1));
      else if (digits.length < 4) setDigits((d) => d + k);
      setError(null);
      return;
    }
    if (step === "phone") {
      if (k === "del") setPhone((p) => p.slice(0, -1));
      else if (phone.length < 10) setPhone((p) => p + k);
      setError(null);
      return;
    }
    if (k === "del") {
      setCode((c) => c.slice(0, -1));
      return;
    }
    if (code.length >= 4) return;
    const next = code + k;
    setCode(next);
    setError(null);
    if (next.length < 4) return;
    if (step === "pass") void send({ passcode: next });
    else if (step === "new") {
      if (next === "8888") {
        setError("Pick 4 digits that aren't 8888.");
        setCode("");
      } else {
        setFresh(next);
        setCode("");
        setStep("again");
      }
    } else if (next !== fresh) {
      setError("Those didn't match. Pick it again.");
      setCode("");
      setStep("new");
    } else void send({ phone, newPasscode: next });
  };

  const back = () => {
    setError(null);
    setCode("");
    setStep(step === "again" ? "new" : step === "new" ? "phone" : "id");
  };

  return (
    <div
      className={cn("relative flex flex-col gap-5", step !== "id" && "pt-8")}
    >
      {step !== "id" && (
        <button
          type="button"
          onClick={back}
          disabled={busy}
          className="absolute -top-2 -left-2 inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-[14px] font-semibold text-white transition-colors hover:bg-white/15"
        >
          <ChevronLeft className="size-4" aria-hidden />
          Back
        </button>
      )}

      {step === "id" ? (
        <>
          <Title
            title="Sign in"
            line="Enter your pet's ID. We sent it to you on WhatsApp."
          />
          <div
            aria-label="Pet ID"
            className="mx-auto flex h-14 w-52 items-center justify-center rounded-2xl border border-white/30 bg-white/10 font-heading text-[26px] font-semibold tracking-[0.06em] tabular-nums"
          >
            <span className="text-white/60">RPL</span>
            {digits ? (
              <span className="text-white">
                {digits}
                <span className="text-white/35">
                  {"001".slice(digits.length)}
                </span>
              </span>
            ) : (
              <span className="text-white/35">001</span>
            )}
          </div>
        </>
      ) : step === "phone" ? (
        <>
          <Title
            title="First time here"
            line="Enter the phone number you gave us, so we know it's you."
          />
          <div
            role="status"
            aria-label={`Phone number, ${phone.length} of 10 digits`}
            className="mx-auto flex h-14 w-full max-w-64 items-center justify-center rounded-2xl border border-white/30 bg-white/10 font-heading text-[22px] font-semibold tracking-[0.06em] tabular-nums"
          >
            {phone}
            <span className="text-white/35">
              {"0000000000".slice(phone.length)}
            </span>
          </div>
        </>
      ) : (
        <>
          <Title
            title={
              step === "pass"
                ? "Enter your passcode"
                : step === "new"
                  ? "Pick your own passcode"
                  : "Enter it once more"
            }
            line={
              step === "pass" ? (
                <>For {petId}, the 4 digits you picked.</>
              ) : step === "new" ? (
                "4 digits you'll use every time from now on."
              ) : (
                "Just to be sure."
              )
            }
          />
          <Dots filled={code.length} error={Boolean(error)} />
        </>
      )}

      <Problem text={error} />
      <Keypad onPress={press} disabled={busy} />

      {step === "id" && (
        <button
          type="button"
          disabled={!idReady || busy}
          onClick={() => {
            setError(null);
            setCode("");
            setStep("pass");
          }}
          className={whiteButton}
        >
          Next
        </button>
      )}

      {step === "phone" && (
        <button
          type="button"
          disabled={phone.length !== 10 || busy}
          onClick={() => void send({ phone })}
          className={whiteButton}
        >
          Next
        </button>
      )}
      {step === "pass" && (
        <button
          type="button"
          disabled={busy}
          onClick={toPhone}
          className="cursor-pointer text-center text-[14px] font-semibold text-white underline decoration-white/50 underline-offset-2"
        >
          First time here?
        </button>
      )}

      <p className="text-center text-[13px] font-medium text-white/85">
        {step === "id"
          ? "Don't have your Pet ID?"
          : step === "phone"
            ? "Number changed?"
            : "Forgot your passcode?"}{" "}
        <a
          href={`tel:+91${LOUNGE_PHONE}`}
          className="font-semibold whitespace-nowrap text-white underline decoration-white/50 underline-offset-2"
        >
          Call us
        </a>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Install: the app only runs from the Home Screen                     */
/* ------------------------------------------------------------------ */

type InstallPrompt = Event & { prompt: () => Promise<void> };

const still = () => () => {};
/** A value only the browser knows (the server gets `server`), read without a flash. */
export function useBrowser<T>(read: () => T, server: T): T {
  return useSyncExternalStore(still, read, () => server);
}

/** A phone or tablet, where the app must be installed before it opens. */
export const isPhone = () =>
  /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function InstallGate({
  onSkip,
  line = "Paw Lounge works from your Home Screen, so we can ping you with your pet's meals, walks and photos.",
}: {
  onSkip?: () => void;
  line?: string;
}) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [done, setDone] = useState(false);
  const ios = useBrowser(
    () =>
      /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    false,
  );

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setDone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const step = (icon: ReactNode, text: ReactNode) => (
    <li className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 text-[15px] font-medium text-white">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/15">
        {icon}
      </span>
      {text}
    </li>
  );

  return (
    <div className="flex flex-col gap-6">
      <Title
        title={done ? "Installed" : "Add the app first"}
        line={
          done ? "Open Paw Lounge from your Home Screen to carry on." : line
        }
      />
      {!done &&
        (prompt ? (
          <button
            type="button"
            onClick={async () => {
              await prompt.prompt();
            }}
            className={whiteButton}
          >
            <Download className="size-5" aria-hidden />
            Install Paw Lounge
          </button>
        ) : ios ? (
          <ol className="grid gap-2.5">
            {step(
              <Share className="size-[18px]" aria-hidden />,
              <span>
                Tap <b className="font-semibold">Share</b> in Safari&rsquo;s bar
              </span>,
            )}
            {step(
              <SquarePlus className="size-[18px]" aria-hidden />,
              <span>
                Choose <b className="font-semibold">Add to Home Screen</b>
              </span>,
            )}
            {step(
              <Image
                src="/app-icons/icon-192.png"
                alt=""
                width={22}
                height={22}
                className="rounded-md"
              />,
              <span>
                Open <b className="font-semibold">Paw Lounge</b> from your Home
                Screen
              </span>,
            )}
          </ol>
        ) : (
          <ol className="grid gap-2.5">
            {step(
              <EllipsisVertical className="size-[18px]" aria-hidden />,
              <span>Open your browser&rsquo;s menu, top right</span>,
            )}
            {step(
              <Download className="size-[18px]" aria-hidden />,
              <span>
                Choose <b className="font-semibold">Install app</b> or{" "}
                <b className="font-semibold">Add to Home screen</b>
              </span>,
            )}
            {step(
              <Image
                src="/app-icons/icon-192.png"
                alt=""
                width={22}
                height={22}
                className="rounded-md"
              />,
              <span>
                Open <b className="font-semibold">Paw Lounge</b> from your Home
                Screen
              </span>,
            )}
          </ol>
        ))}
      {onSkip && (
        <button
          type="button"
          onClick={onSkip}
          className="cursor-pointer text-center text-[13px] font-medium text-white/70 underline underline-offset-2"
        >
          Continue in this browser (testing only)
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Notifications: on before the app opens                              */
/* ------------------------------------------------------------------ */

function vapidKey(): Uint8Array<ArrayBuffer> | null {
  const raw = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!raw) return null;
  const b64 = (raw + "=".repeat((4 - (raw.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const canPush = () =>
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

/** Saves this phone for pings. Safe to run every time: keys can change. */
export function useSavePush() {
  const save = useMutation(api.parent.subscribe);
  return async () => {
    const key = vapidKey();
    if (!key) return;
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      }));
    const j = sub.toJSON();
    await save({
      endpoint: sub.endpoint,
      p256dh: j.keys?.p256dh ?? "",
      auth: j.keys?.auth ?? "",
    });
  };
}

export function NotifyGate({ onOn }: { onOn: () => void }) {
  const savePush = useSavePush();
  const [blocked, setBlocked] = useState(
    () => Notification.permission === "denied",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Turned on in the phone's Settings while we were away: carry on.
  useEffect(() => {
    const check = () => {
      if (Notification.permission === "granted")
        void savePush()
          .then(onOn)
          .catch(() => setError("That didn't work. Try again."));
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [savePush, onOn]);

  const turnOn = async () => {
    setBusy(true);
    setError(null);
    try {
      const answer = await Notification.requestPermission();
      if (answer !== "granted") {
        setBlocked(answer === "denied");
        setError(answer === "denied" ? null : "Tap Allow so we can ping you.");
        return;
      }
      await savePush();
      onOn();
    } catch {
      setError("That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <span className="mx-auto grid size-16 place-items-center rounded-full bg-white/15">
        <Bell className="size-7 text-white" aria-hidden />
      </span>
      <Title
        title="Turn on notifications"
        line={
          blocked
            ? "They're switched off for Paw Lounge. Open your phone's Settings, then Notifications, then Paw Lounge, and allow them. Come back here after."
            : "We ping you when your pet eats, goes for a walk, or when we send a photo. Notifications stay on so you never miss one."
        }
      />
      <Problem text={error} />
      {!blocked && (
        <button
          type="button"
          onClick={turnOn}
          disabled={busy}
          className={whiteButton}
        >
          <Bell className="size-5" aria-hidden />
          Turn on notifications
        </button>
      )}
    </div>
  );
}
