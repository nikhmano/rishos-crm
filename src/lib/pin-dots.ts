/**
 * What the 4 PIN dots do after the last digit, drawn on a full-screen canvas
 * so they can leave the card.
 *
 *  hold()  - the dots lift and ripple while the PIN is checked.
 *  fling() - wrong PIN: the dots shoot straight up off the screen.
 *  ring()  - right PIN: the dots multiply into a circle of dots, close into
 *            a green ring and a tick draws inside it.
 *
 * Plain canvas + requestAnimationFrame, no React state per frame.
 */

export type DotPoint = { x: number; y: number; r: number };

const WHITE: [number, number, number] = [255, 255, 255];
const GREEN: [number, number, number] = [62, 170, 80];
const TAU = Math.PI * 2;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeIn = (t: number) => t * t * t;
const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const mix = (a: number[], b: number[], t: number) =>
  `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(" ")})`;

export class PinDots {
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private dots: DotPoint[] = [];
  private holdStart = 0;
  private lift = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D not available");
    this.ctx = ctx;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(window.innerWidth * dpr);
    this.canvas.height = Math.round(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.clear();
  }

  private clear() {
    this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  private dot(x: number, y: number, r: number, color: string, alpha = 1) {
    const { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(r, 0), 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** Where each dot is drawn while held: lifted a little, rippling left to right. */
  private heldAt(i: number, t: number) {
    const d = this.dots[i];
    return {
      x: d.x,
      y: d.y - this.lift - Math.sin(t * 9 - i * 0.9) * 2.5 * clamp01(t / 0.3),
    };
  }

  /** Takes over the real dots (screen positions and sizes) until fling() or ring(). */
  hold(dots: DotPoint[]) {
    cancelAnimationFrame(this.raf);
    this.dots = dots;
    this.holdStart = performance.now();
    const frame = (now: number) => {
      const t = (now - this.holdStart) / 1000;
      this.lift = 5 * easeOut(clamp01(t / 0.25));
      this.clear();
      this.dots.forEach((d, i) => {
        const p = this.heldAt(i, t);
        this.dot(p.x, p.y, d.r, "white");
      });
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  /** How long the dots have been held, so callers can wait for a readable beat. */
  heldFor() {
    return performance.now() - this.holdStart;
  }

  /** Wrong PIN: each dot shoots straight up, one after another, and is gone. */
  fling(): Promise<void> {
    cancelAnimationFrame(this.raf);
    const t0 = (performance.now() - this.holdStart) / 1000;
    const from = this.dots.map((_, i) => this.heldAt(i, t0));
    const start = performance.now();
    const STAGGER = 45;
    const TRAVEL = 520;
    return new Promise((resolve) => {
      const frame = (now: number) => {
        const ms = now - start;
        this.clear();
        let done = true;
        this.dots.forEach((d, i) => {
          const p = clamp01((ms - i * STAGGER) / TRAVEL);
          if (p < 1) done = false;
          // A small dip first, like a sling being drawn, then up and away.
          const dip =
            Math.sin(clamp01(p / 0.22) * Math.PI) * 6 * (p < 0.22 ? 1 : 0);
          const y = from[i].y + dip - easeIn(p) * (from[i].y + 80);
          this.dot(
            from[i].x,
            y,
            d.r * (1 - p * 0.3),
            "white",
            1 - clamp01((p - 0.7) / 0.3),
          );
        });
        if (done) {
          this.clear();
          resolve();
          return;
        }
        this.raf = requestAnimationFrame(frame);
      };
      this.raf = requestAnimationFrame(frame);
    });
  }

  /** Right PIN: the dots split into many, form a circle at `center`, close it and tick. */
  ring(center: { x: number; y: number }): Promise<void> {
    cancelAnimationFrame(this.raf);
    const t0 = (performance.now() - this.holdStart) / 1000;
    const from = this.dots.map((_, i) => this.heldAt(i, t0));
    const R = 40;
    const N = 32;
    const per = N / from.length;
    const r0 = this.dots[0]?.r ?? 6;

    // Each source dot owns an arc of the circle; its copies peel off one by one.
    const seeds = Array.from({ length: N }, (_, i) => {
      const src = Math.min(from.length - 1, Math.floor(i / per));
      const order = Math.abs(i - (src + 0.5) * per);
      const angle = -Math.PI / 2 + (i / N) * TAU + Math.PI / from.length;
      return { src, delay: order * 20, angle };
    });

    const SPLIT = 300; // travel time for one copy
    const GATHER = Math.max(...seeds.map((s) => s.delay)) + SPLIT;
    const CLOSE = 160;
    const TICK = 220;
    const HOLD = 120;
    const OUT = 180;

    return new Promise((resolve) => {
      const frame = (now: number) => {
        const ms = now - start;
        const { ctx } = this;
        this.clear();

        const closeP = clamp01((ms - GATHER) / CLOSE);
        const tickP = clamp01((ms - GATHER - CLOSE) / TICK);
        const outP = clamp01((ms - GATHER - CLOSE - TICK - HOLD) / OUT);
        const scale = 1 + easeOut(outP) * 0.3;

        ctx.save();
        ctx.translate(center.x, center.y);
        ctx.scale(scale, scale);
        ctx.translate(-center.x, -center.y);
        ctx.globalAlpha = 1;

        // Dots travelling to the circle, then shrinking into the solid ring.
        for (const s of seeds) {
          const p = easeInOut(clamp01((ms - s.delay) / SPLIT));
          const a = from[s.src];
          const tx = center.x + Math.cos(s.angle) * R;
          const ty = center.y + Math.sin(s.angle) * R;
          // Bow the path outwards so copies fan out instead of sliding in a line.
          const bow = Math.sin(p * Math.PI) * 24;
          const x = lerp(a.x, tx, p) + Math.cos(s.angle) * bow;
          const y = lerp(a.y, ty, p) + Math.sin(s.angle) * bow;
          const r = lerp(r0, 3, p) * (1 - closeP * 0.6);
          this.dot(x, y, r, mix(WHITE, GREEN, p), (1 - closeP) * (1 - outP));
        }

        if (closeP > 0) {
          ctx.globalAlpha = closeP * (1 - outP);
          ctx.fillStyle = "rgb(62 170 80 / 0.14)";
          ctx.beginPath();
          ctx.arc(center.x, center.y, R, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = mix(GREEN, GREEN, 1);
          ctx.lineWidth = lerp(6, 3.5, closeP);
          ctx.stroke();
        }

        if (tickP > 0) {
          const a = { x: center.x - 16, y: center.y + 1 };
          const b = { x: center.x - 5, y: center.y + 12 };
          const c = { x: center.x + 17, y: center.y - 11 };
          const l1 = Math.hypot(b.x - a.x, b.y - a.y);
          const l2 = Math.hypot(c.x - b.x, c.y - b.y);
          const drawn = easeOut(tickP) * (l1 + l2);
          ctx.globalAlpha = 1 - outP;
          ctx.strokeStyle = mix(GREEN, GREEN, 1);
          ctx.lineWidth = 4;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          if (drawn <= l1) {
            ctx.lineTo(lerp(a.x, b.x, drawn / l1), lerp(a.y, b.y, drawn / l1));
          } else {
            ctx.lineTo(b.x, b.y);
            const r = (drawn - l1) / l2;
            ctx.lineTo(lerp(b.x, c.x, r), lerp(b.y, c.y, r));
          }
          ctx.stroke();
        }
        ctx.restore();

        if (outP >= 1) {
          this.clear();
          resolve();
          return;
        }
        this.raf = requestAnimationFrame(frame);
      };
      const start = performance.now();
      this.raf = requestAnimationFrame(frame);
    });
  }
}
