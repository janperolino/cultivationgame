// Water Escape (jlaxionships: the game's water motion, docs/atlas/fam_arts.js water(), and the movement art rework's
// running water, fam_arts_rework.js R.water with JlaxWaterFx from fam_spell.js), brought over line for line (plan.md,
// R1). Jan: "how fucking smooth the water escape" was, "like an anime/donghua fight". Its look block is the row's
// in arts.json, Jan's saved sliders: flow 0.4 s, bow 0.33, 4 drops a frame, a running water body (tide 1.1, 80 u
// long, 17 u wide, swaying 6 u) that drains from its tail into the landing over 0.3 s, drops shed off its head, the
// cultivator seen at 0.45 while flowing, no crown.
//   - the stream of drops: the game's hit particles round the body every frame, in its colour and a paler one;
//   - the body of running water along the real path, walked back from the head a point every 8 u, swaying like
//     the ink dragon: a soft band of glow, body, sheen and foam, a foam head and a crest rolling over and over;
//   - where it lands, a soft splash of light, and the body drains into it.
// The flow's curve and timing are the rules' (src/core/realtime: the dash); this draws along where the fighter went.
import { Color, GL11, U, stacked } from './engine.ts';
import { M, clamp } from './motion.ts';
import { Look, type LookWorld } from './look.ts';

// JlaxWaterFx (fam_spell.js), the water half: drops, clumps, mist, rings, crowns, flashes and the running body.
/** Metres the running water stands under a tilted view: a little over a body's height. */
const BODY_TALL = 2;
const W_DROP = 0;
const W_CLUMP = 1;
const W_MIST = 2;
const W_RING = 3;
const W_CROWN = 4;
const W_FLASH = 6;
const FOAM = new Color(225, 245, 255);
const W_MAX_BITS = 260;
const wSettle = (u: number) => 1 - Math.pow(1 - clamp(u), 5);
const wOut = (u: number) => {
  u = clamp(u);
  return 1 - (1 - u) * (1 - u) * (1 - u);
};
const wHash = (a: number, b = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const wJitter = (i: number, salt: number, amt: number) => (wHash(i, salt) - 0.5) * 2 * amt;
const cosd = (d: number) => Math.cos((d * Math.PI) / 180);
const sind = (d: number) => Math.sin((d * Math.PI) / 180);
const wBegin = () => {
  GL11.glDisable(GL11.GL_TEXTURE_2D);
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE);
};
const wEnd = () => {
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
  GL11.glEnable(GL11.GL_TEXTURE_2D);
};

/** [kind, x, y, vx, vy, t, life, w, f, seed, broke] */
type WBit = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

class WaterFx {
  readonly lite: Color;
  bits: WBit[] = [];
  constructor(
    readonly tint: Color,
    private readonly rnd: () => number,
  ) {
    const t = tint;
    this.lite = new Color(
      t.r + Math.trunc(((255 - t.r) * 2) / 5),
      t.g + Math.trunc(((255 - t.g) * 2) / 5),
      t.b + Math.trunc(((255 - t.b) * 2) / 5),
    );
  }
  busy() {
    return this.bits.length > 0;
  }
  add(
    kind: number,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    w: number,
    f: number,
    delay: number,
  ) {
    if (
      this.bits.length >= W_MAX_BITS &&
      kind !== W_CLUMP &&
      kind !== W_RING &&
      kind !== W_CROWN &&
      kind !== W_MIST
    )
      return;
    this.bits.push([kind, x, y, vx, vy, -delay, life, w, f, this.rnd() * 100, 0]);
  }
  advance(amount: number) {
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]!;
      b[5] += amount;
      if (b[5] < 0) continue;
      const kind = b[0];
      const drag = kind === W_DROP ? 2.2 : kind === W_CLUMP ? 1.6 : kind === W_MIST ? 0.6 : 0;
      const k = Math.exp(-drag * amount);
      b[3] *= k;
      b[4] *= k;
      b[1] += b[3] * amount;
      b[2] += b[4] * amount;
      const u = b[5] / b[6];
      if (kind === W_CLUMP && u > 0.45 && b[10] === 0) {
        // a clump comes apart into drops
        b[10] = 1;
        for (let j = 0; j < 3; j++) {
          const a = (Math.atan2(b[4], b[3]) * 180) / Math.PI + wJitter(b[9] + j, 3, 60);
          const v = Math.sqrt(b[3] * b[3] + b[4] * b[4]) * 0.6 + 30;
          this.add(W_DROP, b[1], b[2], cosd(a) * v, sind(a) * v, 0.7, b[7] * 0.3, 0, 0);
        }
      }
      if (kind === W_CROWN && u > 0.45 && b[10] === 0) {
        // the sheet of water breaks along its rim into drops
        b[10] = 1;
        for (let j = 0; j < 12; j++) {
          const t = -70 + (140 * j) / 11;
          const r = b[7];
          const c = cosd(b[8]);
          const s = sind(b[8]);
          const along = -cosd(t) * r * 0.35;
          const across = sind(t) * r;
          const x = b[1] + c * along - s * across;
          const y = b[2] + s * along + c * across;
          const out = (Math.atan2(y - b[2], x - b[1]) * 180) / Math.PI;
          const v = 60 + 90 * wHash(b[9], j);
          this.add(
            W_DROP,
            x,
            y,
            cosd(out) * v - c * 40,
            sind(out) * v - s * 40,
            0.9,
            2.5 + b[7] * 0.04,
            0,
            0,
          );
        }
      }
      if (b[5] >= b[6]) this.bits.splice(i, 1);
    }
  }
  /** Drops falling off the running water. */
  shed(x: number, y: number, vx: number, vy: number, w: number) {
    const sp = Math.sqrt(vx * vx + vy * vy);
    const side = this.rnd() < 0.5 ? 1 : -1;
    const f = (Math.atan2(vy, vx) * 180) / Math.PI;
    const a = f + 180 + side * (25 + 50 * this.rnd());
    const v = sp * 0.12 + 20 + 40 * this.rnd();
    this.add(
      W_DROP,
      x,
      y,
      cosd(a) * v,
      sind(a) * v,
      0.5 + 0.3 * this.rnd(),
      w * (0.08 + 0.06 * this.rnd()),
      0,
      0,
    );
  }
  /** The running body along xs, ys (head first): glow, body, sheen and foam, a foam head and a rolling crest. */
  tideBody(
    xs: readonly number[],
    ys: readonly number[],
    n: number,
    w: number,
    H: number,
    alpha: number,
    clock: number,
    phase: number,
  ) {
    if (n < 2 || alpha <= 0) return;
    const cum = [0];
    for (let k = 1; k < n; k++)
      cum.push(cum[k - 1]! + Math.hypot(xs[k]! - xs[k - 1]!, ys[k]! - ys[k - 1]!));
    const L = Math.max(1, Math.min(cum[n - 1]!, H * 2.4));
    let m = 0;
    while (m < n && L >= cum[m]!) m++;
    if (m < 2) return;
    const half: number[] = [];
    const aGlow: number[] = [];
    const aBody: number[] = [];
    const aSheen: number[] = [];
    const aFoam: number[] = [];
    for (let k = 0; k < m; k++) {
      const t = cum[k]! / L;
      const wave = 1 + 0.16 * Math.sin(cum[k]! * 0.07 - clock * 12 + phase);
      half.push(
        w *
          0.5 *
          (0.55 + 0.45 * Math.sin((Math.min(1, t * 5) * Math.PI) / 2)) *
          (1 - Math.pow(t, 1.6)) *
          wave *
          (k === 0 ? 0.6 : 1),
      );
      const flow = 0.65 + 0.35 * Math.sin(cum[k]! * 0.11 - clock * 15 + phase);
      aGlow.push(0.22 * (1 - t));
      aBody.push(0.65 * (1 - 0.5 * t));
      aSheen.push(0.5 * flow * (1 - 0.6 * t));
      aFoam.push(0.85 * Math.max(0, 1 - t * 3));
    }
    wBegin();
    WaterFx.band(xs, ys, m, half, 2.2, this.tint, aGlow, alpha);
    WaterFx.band(xs, ys, m, half, 1, this.tint, aBody, alpha);
    WaterFx.band(xs, ys, m, half, 0.55, this.lite, aSheen, alpha);
    WaterFx.band(xs, ys, m, half, 0.35, FOAM, aFoam, alpha);
    wEnd();
    const f = (Math.atan2(ys[0]! - ys[1]!, xs[0]! - xs[1]!) * 180) / Math.PI;
    M.blob(xs[0]!, ys[0]!, w * 1.4, w * 1.1, f, FOAM, alpha * 0.55);
    const curl = 0.5 + 0.5 * Math.sin(clock * 6 + phase); // the crest rolls over and over
    M.uprightArc(
      xs[0]! - cosd(f) * w * 0.15,
      ys[0]! - sind(f) * w * 0.15,
      f,
      w * (0.5 + 0.1 * curl),
      0.35,
      -60 - 15 * curl,
      60 + 15 * curl,
      Math.max(1, w * 0.1),
      FOAM,
      alpha * 0.7,
    );
  }
  /** A soft band along xs: full out to 0.6 of the half width, soft to the edge (GL state set by the caller). */
  static band(
    xs: readonly number[],
    ys: readonly number[],
    n: number,
    half: readonly number[],
    hm: number,
    col: Color,
    am: readonly number[],
    alpha: number,
  ) {
    const cr = col.r / 255;
    const cg = col.g / 255;
    const cb = col.b / 255;
    for (let side = -1; side <= 1; side += 2) {
      for (let part = 0; part < 2; part++) {
        const i0 = part === 0 ? 0 : 0.6;
        const i1 = part === 0 ? 0.6 : 1;
        const f0 = part === 0 ? 1 : 0.9;
        const f1 = part === 0 ? 0.9 : 0;
        GL11.glBegin(GL11.GL_TRIANGLE_STRIP);
        for (let k = 0; k < n; k++) {
          const q = Math.min(n - 1, k + 1);
          const o = Math.max(0, k - 1);
          let dx = xs[o]! - xs[q]!;
          let dy = ys[o]! - ys[q]!;
          let d = Math.sqrt(dx * dx + dy * dy);
          if (d < 0.0001) d = 1;
          dx /= d;
          dy /= d;
          const h = Math.max(0.5, half[k]! * hm) * side;
          const a = Math.min(1, alpha * am[k]!);
          GL11.glColor4f(cr, cg, cb, a * f0);
          GL11.glVertex2f(xs[k]! - dy * h * i0, ys[k]! + dx * h * i0);
          GL11.glColor4f(cr, cg, cb, a * f1);
          GL11.glVertex2f(xs[k]! - dy * h * i1, ys[k]! + dx * h * i1);
        }
        GL11.glEnd();
      }
    }
  }
  render(alpha: number) {
    const tint = this.tint;
    for (const b of this.bits) {
      if (b[5] < 0) continue;
      const kind = b[0];
      const u = Math.min(1, b[5] / b[6]);
      const x = b[1];
      const y = b[2];
      const w = b[7];
      const sp = Math.sqrt(b[3] * b[3] + b[4] * b[4]);
      const f = (Math.atan2(b[4], b[3]) * 180) / Math.PI;
      if (kind === W_DROP) {
        // a bead of water stretched along its flight, mid blue, a foam core
        const ww = w * (1 - 0.5 * u);
        M.blob(x, y, ww * 2 * (1 + sp / 90), ww * 2, f, tint, alpha * (1 - u) * 0.8);
        M.blob(x, y, ww * 0.9, ww * 0.9, 0, FOAM, alpha * (1 - u) * 0.6);
      } else if (kind === W_CLUMP) {
        const r = w * (0.6 + 0.9 * wOut(u));
        const k = Math.pow(1 - u, 1.2);
        M.blob(x, y, r * 2.2, r * 1.6, f, tint, alpha * 0.55 * k);
        M.blob(x, y, r * 0.9, r * 0.7, f, FOAM, alpha * 0.4 * (1 - u) * (1 - u));
      } else if (kind === W_MIST) {
        const r = w * (0.5 + 0.9 * wSettle(u));
        const k = (1 - u) * (1 - u);
        M.blob(x, y, r * 2, r * 2, 0, tint, alpha * 0.28 * k);
        M.blob(x, y, r, r, 0, FOAM, alpha * 0.12 * k);
      } else if (kind === W_RING) {
        const e = wSettle(u);
        const rr = w * (0.25 + 0.75 * e);
        const fade = u < 0.4 ? 1 : Math.pow(1 - (u - 0.4) / 0.6, 1.5);
        M.ring(x, y, b[8], rr, 0.3, rr * (0.3 - 0.14 * e), FOAM, alpha * 0.8 * fade);
      } else if (kind === W_CROWN) {
        const rise = wOut(Math.min(1, u / 0.45));
        const r = w * (0.3 + 0.7 * rise);
        const k = u < 0.45 ? 1 : 1 - (u - 0.45) / 0.55;
        M.uprightArc(
          x,
          y,
          b[8],
          r,
          0.35,
          -75,
          75,
          Math.max(1.5, w * 0.16 * (1 - 0.6 * u)),
          tint,
          alpha * 0.55 * k,
        );
        M.uprightArc(
          x,
          y,
          b[8],
          r * 0.96,
          0.35,
          -70,
          70,
          Math.max(0.8, w * 0.05),
          FOAM,
          alpha * 0.45 * k,
        );
      } else if (kind === W_FLASH) {
        M.blob(x, y, w * (1 + u), w * (1 + u), 0, Color.WHITE, alpha * (1 - u));
        M.blob(x, y, w * 1.8, w * 1.8, 0, tint, alpha * 0.6 * (1 - u));
      }
    }
  }
}

/** Water Escape's colour (arts.json: [120, 190, 255]) and the game's paler drop. */
const COLOUR = new Color(120, 190, 255);
const DROP = new Color(170, 215, 255);

interface Flow {
  pts: [number, number][];
  len: number;
  t0: number;
  tStop: number;
  seed: number;
  fx: WaterFx;
}

export class WaterEscapeLook extends Look {
  private flow: Flow | null = null;
  private clock = 0;
  private dropAcc = 0;
  private readonly xs: number[] = [];
  private readonly ys: number[] = [];

  constructor(w: LookWorld, fi: number) {
    super(w, 'water-escape', fi);
  }

  // The rework's knobs, each at the row's look value (Jan's saved numbers). Flow time and the curve's bow are the
  // rules' here, so they are not sliders.
  drops() {
    return Math.round(
      this.knob('drops', 2, 0, 8, {
        label: 'Drops a frame (the game’s stream)',
        unit: '',
        step: 1,
      }),
    );
  }
  tide() {
    return this.knob('tide', 0, 0, 1, {
      label: 'Running water body (0: drops alone)',
      unit: '×',
      step: 0.05,
    });
  }
  tideLen() {
    return (
      this.knob('tideLen', 170, 40, 420, { label: 'Water body length', unit: 'u', step: 5 }) *
      this.big('size')
    );
  }
  tideWidth() {
    return (
      this.knob('tideWidth', 30, 8, 70, { label: 'Water body width', unit: 'u', step: 1 }) *
      this.big('size')
    );
  }
  sway() {
    return this.knob('sway', 10, 0, 30, { label: 'Water body sway', unit: 'u', step: 1 });
  }
  drain() {
    return (
      this.knob('drain', 0.3, 0.1, 1.2, { label: 'Tail drains in', unit: 's', step: 0.05 }) *
      this.big('linger')
    );
  }
  shedDrops() {
    return this.knob('shedDrops', 0.6, 0, 1, {
      label: 'Drops shed off its head',
      unit: '×',
      step: 0.05,
    });
  }
  bodyShow() {
    return this.knob('bodyShow', 0.45, 0, 1, {
      label: 'Cultivator seen while flowing (the game: 0.45)',
      unit: '×',
      step: 0.05,
    });
  }
  crown() {
    return this.knob('crown', 0, 0, 1, {
      label: 'Crown of water where it lands',
      unit: '×',
      step: 0.05,
    });
  }

  /** How much of the fighter shows: the game's see-through while it flows, coming back as the water drains into it. */
  bodyAlpha() {
    const f = this.fighter;
    if (f.dash?.art === 'water-escape') return this.bodyShow();
    const W = this.flow;
    if (!W || W.tStop < 0) return 1;
    const back = clamp((this.clock - W.tStop) / 0.15);
    return this.bodyShow() + (1 - this.bodyShow()) * back;
  }

  step(amount: number) {
    this.clock += amount;
    const f = this.fighter;
    const p = { x: f.x * U, y: f.y * U };
    const moving = f.dash?.art === 'water-escape';
    if (moving && (!this.flow || this.flow.tStop >= 0)) {
      this.flow = {
        pts: [[p.x, p.y]],
        len: 0,
        t0: this.clock,
        tStop: -1,
        seed: this.R() * 100,
        fx: new WaterFx(COLOUR, () => this.R()),
      };
      this.dropAcc = 0;
    }
    const W = this.flow;
    if (!W) return;
    if (W.tStop < 0) {
      const q = W.pts[W.pts.length - 1]!;
      const d = Math.hypot(p.x - q[0], p.y - q[1]);
      if (d >= 5) {
        // a point every 5 units travelled: smooth at any speed
        W.pts.push([p.x, p.y]);
        W.len += d;
      }
      if (moving) {
        // the game's stream of drops, so many a frame at 60 frames a second
        this.dropAcc += 60 * amount;
        const n = this.drops();
        while (this.dropAcc >= 1) {
          this.dropAcc -= 1;
          for (let i = 0; i < n; i++) {
            const j = { x: p.x + (this.R() - 0.5) * 16, y: p.y + (this.R() - 0.5) * 16 };
            this.w.particles.addHitParticle(
              j,
              { x: (this.R() - 0.5) * 30, y: (this.R() - 0.5) * 30 },
              5 + this.R() * 5,
              0.8,
              0.45,
              i % 2 === 0 ? COLOUR : DROP,
            );
          }
          const sh = this.shedDrops();
          if (this.tide() > 0 && sh > 0 && W.len > 6 && this.R() < sh) {
            const k = W.pts.length;
            const a = k > 1 ? Math.atan2(p.y - W.pts[k - 2]![1], p.x - W.pts[k - 2]![0]) : 0;
            W.fx.shed(p.x, p.y, Math.cos(a) * 320, Math.sin(a) * 320, this.tideWidth());
          }
        }
      } else {
        // landed: a soft splash of light where it comes out of the water, and the crown if it has one
        W.tStop = this.clock;
        this.w.particles.addSmoothParticle(p, null, 70, 0.6, 0.3, COLOUR);
        const cr = this.crown();
        if (cr > 0) {
          const n = W.pts.length;
          const a =
            n > 1
              ? (Math.atan2(p.y - W.pts[n - 2]![1], p.x - W.pts[n - 2]![0]) * 180) / Math.PI
              : 0;
          W.fx.add(W_CROWN, p.x, p.y, 0, 0, 1.0, 70 * cr, a, 0);
          W.fx.add(W_RING, p.x, p.y, 0, 0, 1.6, 55 * cr, 0, 0.08);
        }
      }
    } else if (this.clock - W.tStop > this.drain() + 0.1 && !W.fx.busy()) {
      this.flow = null;
      return;
    }
    W.fx.advance(amount);
  }

  busy() {
    return this.flow !== null;
  }

  draw(a: number, below: boolean) {
    if (below) return;
    const W = this.flow;
    if (!W) return;
    const now = this.clock;
    const tide = this.tide();
    if (tide > 0 && W.pts.length > 2) {
      const LEN = this.tideLen();
      const wid = this.tideWidth();
      const sway = this.sway();
      const drained = W.tStop < 0 ? 0 : clamp((now - W.tStop) / this.drain());
      const shown = LEN * (1 - drained);
      const grow = clamp((now - W.t0) / 0.12);
      if (shown > 4) {
        // walk back from the head along the real path, a point every 8 units, swaying like the ink dragon
        const pts = W.pts;
        const xs = this.xs;
        const ys = this.ys;
        xs.length = ys.length = 0;
        let i = pts.length - 1;
        let back = 0;
        let x = pts[i]![0];
        let y = pts[i]![1];
        xs.push(x);
        ys.push(y);
        while (i > 0 && back < shown) {
          const px = pts[i - 1]![0];
          const py = pts[i - 1]![1];
          const seg = Math.hypot(x - px, y - py);
          if (seg < 8) {
            i--;
            continue;
          }
          const ux = (px - x) / seg;
          const uy = (py - y) / seg;
          x += ux * 8;
          y += uy * 8;
          back += 8;
          const sw =
            Math.sin(back * 0.034 - now * 7 + W.seed) *
            sway *
            Math.min(1, back / 45) *
            (W.tStop < 0 ? 1 : 1 - drained);
          xs.push(x - uy * sw);
          ys.push(y + ux * sw);
        }
        // (Jan: "the wave from water escape doesnt cover the body entirely yet": under a tilted view the water stands
        // a body's height, in layers, so the cultivator is inside it)
        if (xs.length > 2)
          stacked(BODY_TALL, 7, (share) =>
            W.fx.tideBody(
              xs,
              ys,
              xs.length,
              wid * grow * (1 - 0.5 * drained),
              shown / 2.4,
              tide * a * share,
              now,
              W.seed,
            ),
          );
      }
    }
    W.fx.render(a);
  }
}
