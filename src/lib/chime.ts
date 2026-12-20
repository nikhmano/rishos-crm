"use client";

// A short, soft two-note "done" chime, made in the browser (no sound file).
// Browsers only allow sound after a tap or key press, so prime() is called
// while the person is still typing their PIN, and play() once it's accepted.

let ctx: AudioContext | null = null;

export function primeChime() {
  if (typeof window === "undefined") return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

function bell(at: number, freq: number, out: AudioNode) {
  if (!ctx) return;
  // The note plus a quiet octave above it, for a little shine.
  for (const [mult, level] of [
    [1, 1],
    [2, 0.12],
  ] as const) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq * mult;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
    osc.connect(g).connect(out);
    osc.start(at);
    osc.stop(at + 0.75);
  }
}

// Sound may still be waking up from the tap that just happened: wait for it.
function whenAwake(play: () => void) {
  if (!ctx || ctx.state === "closed") return;
  if (ctx.state === "running") return play();
  void ctx.resume().then(() => {
    if (ctx?.state === "running") play();
  });
}

export function playChime() {
  whenAwake(chime);
}

function chime() {
  if (!ctx) return;
  const out = ctx.createGain();
  out.gain.value = 0.16;
  out.connect(ctx.destination);
  const t = ctx.currentTime + 0.01;
  bell(t, 1046.5, out); // C6
  bell(t + 0.095, 1568, out); // G6, a step up: "done"
}

// Any tap or key press on the page wakes the sound up, so later sounds
// (the money reels) are allowed to play.
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", primeChime, { passive: true });
  window.addEventListener("keydown", primeChime, { passive: true });
}

let reelsAt = -1;

/**
 * Slot-machine reels: fast clicks that slow down as the wheels stop, a soft
 * clunk at the end, and a bright coin ding on a long spin. Several numbers
 * spinning together make one sound, not a pile of them.
 */
export function playReels(seconds: number, ding: boolean) {
  whenAwake(() => reels(seconds, ding));
}

function reels(seconds: number, ding: boolean) {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - reelsAt < 0.4) return;
  reelsAt = now;

  const out = ctx.createGain();
  out.gain.value = 0.1;
  out.connect(ctx.destination);

  // A short burst of noise through a narrow filter: one click of a reel.
  const noise = ctx.createBuffer(
    1,
    Math.ceil(ctx.sampleRate * 0.02),
    ctx.sampleRate,
  );
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++)
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const click = (at: number, level: number, tone: number) => {
    const src = ctx!.createBufferSource();
    src.buffer = noise;
    const band = ctx!.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = tone;
    band.Q.value = 6;
    const g = ctx!.createGain();
    g.gain.value = level;
    src.connect(band).connect(g).connect(out);
    src.start(at);
  };

  const start = now + 0.02;
  const end = start + Math.max(0.3, seconds);
  // Clicks every 35ms at first, stretching to every 130ms by the end.
  for (let t = start; t < end;) {
    const p = (t - start) / (end - start);
    click(t, 0.9 - p * 0.4, 2600 + Math.random() * 500);
    t += 0.035 + p * p * 0.095;
  }
  click(end, 1.4, 900); // the reels lock

  if (ding) {
    for (const [freq, delay] of [
      [1975.5, 0.04],
      [2637, 0.12],
    ] as const) {
      const at = end + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.55, at + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
      osc.connect(g).connect(out);
      osc.start(at);
      osc.stop(at + 0.65);
    }
  }
}
