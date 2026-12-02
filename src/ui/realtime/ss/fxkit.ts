// The mod's forming, launch and impact kit (jlaxionships docs/atlas/fxkit.js, JlaxFxKit.Kit), brought over line
// for line for the pieces the real-time looks use (plan.md, R1): Ice Shard's gather motes and whitening heart,
// its muzzle burst, its strike (core, leaning star, three shards skidding off, grit, mist), its rime, and the
// style runner's upright rings that roll out and settle. The kit reads the look's big sliders, as there.
import { Color, type Vec } from './engine.ts';
import { M, clamp, fcos, fsin, poly } from './motion.ts';
import type { Look, Target } from './look.ts';

export interface Palette {
  white: Color;
  hot: Color;
  pale: Color;
  tint: Color;
  deep: Color;
  smoke: Color;
  grit: Color;
}
const WHITE = Color.WHITE;
const C = (r: number, g: number, b: number, a = 255) => new Color(r, g, b, a);
export const PAL = {
  ice: {
    white: WHITE,
    hot: C(230, 248, 255),
    pale: C(205, 238, 255),
    tint: C(150, 210, 255),
    deep: C(60, 130, 210),
    smoke: C(120, 140, 170, 150),
    grit: C(170, 190, 215, 160),
  },
  blood: {
    white: WHITE,
    hot: C(255, 220, 210),
    pale: C(255, 150, 140),
    tint: C(200, 30, 40),
    deep: C(90, 8, 14),
    smoke: C(60, 20, 22, 190),
    grit: C(150, 60, 60, 170),
  },
} satisfies Record<string, Palette>;

/** Ice Shard's muzzle star: [degrees off the line, length, width]. */
const MUZZLE_ARMS: readonly [number, number, number][] = [
  [0, 26, 5],
  [-28, 15, 3.5],
  [28, 15, 3.5],
  [-75, 8, 3],
  [75, 8, 3],
  [180, 7, 3],
];

interface Mote {
  a0: number;
  r0: number;
  age: number;
  life: number;
  spin: number;
}
interface Bit {
  kind: 'mist' | 'grit' | 'shard';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  drag: number;
  s: number;
  a?: number;
  va?: number;
  l?: number;
  w?: number;
}
interface Fx {
  kind: 'muzzle' | 'core' | 'star' | 'ring' | 'rime';
  x: number;
  y: number;
  tgt?: Target;
  ox?: number;
  oy?: number;
  f: number;
  t: number;
  life: number;
  K: number;
  seed?: number;
  r?: number;
  delay?: number;
  col?: Color;
  drift?: number;
  linger?: boolean;
}

export class Kit {
  fx: Fx[] = [];
  bits: Bit[] = [];
  motes: Mote[] = [];
  private acc = 0;
  private clock = 0;
  constructor(
    private readonly r: Look,
    readonly pal: Palette,
  ) {}
  kForm() {
    return this.r.big('gather') * this.r.big('size');
  }
  kLaunch() {
    return this.r.big('launch') * this.r.big('size');
  }
  kHit() {
    return this.r.big('hit') * this.r.big('size');
  }
  kBody() {
    return this.r.big('size');
  }
  kLinger() {
    return this.r.big('linger');
  }
  kick(amp: number, dur: number) {
    if (amp > 0) this.r.shake(amp, dur);
  }
  busy() {
    return this.fx.length > 0 || this.bits.length > 0;
  }
  private R() {
    return this.r.R();
  }

  // ── Forming ──
  /** Ice Shard's gather, each step: motes curl in, a few at first, many at the end. */
  formStep(amount: number, q: number, on: boolean, S = 1) {
    if (on) {
      this.acc += (6 + 40 * Math.pow(q, 2.4)) * Math.max(1, Math.sqrt(S)) * amount;
      while (this.acc >= 1) {
        this.acc -= 1;
        this.motes.push({
          a0: this.R() * 360,
          r0: 18 + this.R() * 16,
          age: 0,
          life: 0.16 + this.R() * 0.1,
          spin: (this.R() < 0.5 ? -1 : 1) * (100 + this.R() * 80),
        });
      }
    }
    for (const m of this.motes) m.age += amount;
    this.motes = this.motes.filter((m) => m.life > m.age);
  }
  /** Ice Shard's gather drawn at (x, y): the motes curling in and the heart whitening. Returns how far it pulls in. */
  formDraw(x: number, y: number, q: number, hold: number, S: number, a: number) {
    const P = this.pal;
    const K = S * this.kForm();
    const e = q * q * (3 - 2 * q);
    const tight = M.ramp(clamp((q - 0.66) / 0.34)) * 0.12 + 0.03 * hold;
    for (const m of this.motes) {
      const u = m.age / m.life;
      const k = u * u;
      const r = m.r0 * K * (1 - k);
      const ang = m.a0 + m.spin * u;
      M.blob(
        x + fcos(ang) * r,
        y + fsin(ang) * r * 0.7,
        (4 + 6 * k) * K,
        1.8 * K,
        ang + 180 - Math.sign(m.spin) * 60,
        u > 0.6 ? P.hot : P.tint,
        a * Math.min(1, u * 3) * 0.85,
      );
    }
    const hr = (10 + 14 * tight * 8) * K * e;
    M.blob(x, y, hr, hr, 0, WHITE, a * (0.25 + 0.5 * M.ramp(q) + 0.3 * hold) * e);
    return tight;
  }

  // ── Launch ──
  /** Ice Shard's muzzle burst at (x, y) down f: core, leaning star, a cone of grit, mist, a small upright puff ring. */
  muzzle(x: number, y: number, f: number, S: number) {
    const B = this.kLaunch();
    const K = S * B;
    const P = this.pal;
    if (B <= 0) return;
    this.fx.push({ kind: 'muzzle', x, y, f, t: 0, life: 0.12, K });
    this.ring(x, y, f, 13 * K, 1, 0.4, P.pale, 6);
    for (let i = 0; i < Math.round(12 * Math.min(3, B)); i++) {
      const a = f + (this.R() - 0.5) * 50;
      const sp = (150 + this.R() * 200) * Math.sqrt(K);
      this.bits.push({
        kind: 'grit',
        x,
        y,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.2 + this.R() * 0.18,
        drag: 5,
        s: S,
      });
    }
    for (let i = 0; i < Math.round(4 * Math.min(3, B)); i++) {
      const a = f + (this.R() - 0.5) * 60;
      const sp = 40 + this.R() * 70;
      this.bits.push({
        kind: 'mist',
        x: x + fcos(f) * 4,
        y: y + fsin(f) * 4,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.35 + this.R() * 0.25,
        s: (6 + this.R() * 4) * K,
        drag: 3,
      });
    }
    this.kick(1.2 * Math.sqrt(S), 0.1);
  }

  // ── Impact ──
  /** Ice Shard's hit on tgt at `at`, flown along f: core, two-stage star, three shards, grit, mist, a small kick. */
  strike(tgt: Target, at: Vec, f: number, S: number, l = 12, w = 4) {
    const K = S * this.kHit();
    const tl = tgt.getLocation();
    const ox = at.x - tl.x;
    const oy = at.y - tl.y;
    this.fx.push({ kind: 'core', x: 0, y: 0, tgt, ox, oy, f, t: 0, life: 0.07, K });
    this.fx.push({
      kind: 'star',
      x: 0,
      y: 0,
      tgt,
      ox,
      oy,
      f,
      t: 0,
      life: 0.11,
      K,
      seed: this.clock,
    });
    const L = l * this.kBody();
    const W = w * this.kBody();
    const dirs: [number, number][] = [
      [f + 100 + this.R() * 30, 0.4],
      [f - 100 - this.R() * 30, 0.35],
      [f + 180 + (this.R() - 0.5) * 40, 0.3],
    ];
    for (const [a, len] of dirs) {
      const sp = (90 + this.R() * 80) * K;
      this.bits.push({
        kind: 'shard',
        x: at.x,
        y: at.y,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.55 + this.R() * 0.3,
        drag: 3.2,
        a: f + (this.R() - 0.5) * 60,
        va: (this.R() < 0.5 ? -1 : 1) * (300 + this.R() * 400),
        l: L * len * 2,
        w: W * 0.9,
        s: S,
      });
    }
    for (let i = 0; i < 12; i++) {
      const through = i < 3;
      const a = through ? f + (this.R() - 0.5) * 50 : f + 180 + (this.R() - 0.5) * 130;
      const sp = (80 + this.R() * 160) * K;
      this.bits.push({
        kind: 'grit',
        x: at.x,
        y: at.y,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.25 + this.R() * 0.3,
        drag: 4,
        s: S,
      });
    }
    for (let i = 0; i < 3; i++) {
      const a = f + 180 + (this.R() - 0.5) * 120;
      const sp = 20 + this.R() * 40;
      this.bits.push({
        kind: 'mist',
        x: at.x - fcos(f) * 4,
        y: at.y - fsin(f) * 4,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.6 + this.R() * 0.4,
        s: 8 * K,
        drag: 2,
      });
    }
    this.kick(1.6 * Math.sqrt(S), 0.12);
  }
  /** Ice Shard's rime on tgt at `at`: spreads in 0.2 s, holds for `seconds` (x bigLinger), goes from the edge in. */
  rime(tgt: Target, at: Vec, f: number, S: number, seconds: number) {
    if (tgt.air) return;
    const tl = tgt.getLocation();
    this.fx.push({
      kind: 'rime',
      x: 0,
      y: 0,
      linger: true,
      tgt,
      ox: at.x - tl.x - fcos(f) * 2,
      oy: at.y - tl.y - fsin(f) * 2,
      f,
      t: 0,
      life: seconds * this.kLinger() + 0.5,
      K: S * this.kHit(),
      seed: Math.floor(this.clock * 17) % 89,
    });
  }
  /** Upright rings across f that roll out fast and settle (hard rule 4); drift: back along f. */
  ring(x: number, y: number, f: number, r: number, n: number, life: number, col: Color, drift = 0) {
    for (let i = 0; i < n; i++)
      this.fx.push({
        kind: 'ring',
        x,
        y,
        f,
        r: r * (1 - i * 0.3),
        delay: i * 0.12,
        t: 0,
        life: life + i * 0.12,
        col,
        drift,
        K: 1,
      });
  }

  // ── Every step, every frame ──
  step(amount: number) {
    this.clock += amount;
    for (const m of this.fx) m.t += amount;
    this.fx = this.fx.filter(
      (m) => m.life > m.t && (!m.tgt || m.tgt.isAlive() || m.kind !== 'rime'),
    );
    for (const b of this.bits) {
      b.age += amount;
      if (b.age < 0) continue;
      b.x += b.vx * amount;
      b.y += b.vy * amount;
      const k = Math.max(0, 1 - b.drag * amount);
      b.vx *= k;
      b.vy *= k;
      if (b.va) {
        b.a! += b.va * amount;
        if (b.kind === 'shard') b.va *= k;
      }
    }
    this.bits = this.bits.filter((b) => b.life > b.age);
  }
  draw(a: number) {
    const P = this.pal;
    for (const p of this.bits) {
      if (p.age < 0) continue;
      const u = p.age / p.life;
      const S = p.s || 1;
      if (p.kind === 'mist')
        M.blob(
          p.x,
          p.y,
          p.s * (1 + u) * 2.2,
          p.s * (1 + u) * 2.2,
          0,
          P.pale,
          a * Math.min(1, u / 0.15) * Math.pow(1 - u, 1.5) * 0.35,
        );
      else if (p.kind === 'grit') {
        const ang = (Math.atan2(p.vy, p.vx) * 180) / Math.PI;
        const sp = Math.hypot(p.vx, p.vy);
        M.blob(p.x, p.y, (2 + sp * 0.02) * S, 1.6 * S, ang, u < 0.4 ? WHITE : P.hot, a * (1 - u));
      } else {
        const ca = fcos(p.a!);
        const sa = fsin(p.a!);
        const l = p.l! * 0.5;
        const w = p.w! * 0.5 * (0.35 + 0.65 * Math.abs(Math.cos(p.age * 9)));
        const fade = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1;
        poly(
          [
            [p.x + ca * l, p.y + sa * l],
            [p.x - sa * w, p.y + ca * w],
            [p.x - ca * l * 0.8, p.y - sa * l * 0.8],
            [p.x + sa * w, p.y - ca * w],
          ],
          P.pale,
          a * fade,
        );
        M.blob(p.x + ca * l * 0.6, p.y + sa * l * 0.6, 3 * S, 3 * S, 0, WHITE, a * fade * 0.8);
      }
    }
    for (const m of this.fx) {
      if (m.t < 0) continue;
      const u = m.t / m.life;
      let x = m.x;
      let y = m.y;
      if (m.tgt) {
        const tl = m.tgt.getLocation();
        x = tl.x + m.ox!;
        y = tl.y + m.oy!;
      }
      if (m.kind === 'muzzle') {
        const K = m.K;
        const fd = 1 - u;
        M.blob(x, y, 30 * K * (0.7 + 0.3 * fd), 30 * K * (0.7 + 0.3 * fd), 0, WHITE, a * fd);
        M.blob(x, y, 56 * K, 40 * K, m.f, P.pale, a * 0.6 * fd);
        for (const [off, len, wid] of MUZZLE_ARMS) {
          const ang = m.f + off;
          const L = len * K * (0.8 + 0.4 * u);
          M.blob(
            x + fcos(ang) * L * 0.5,
            y + fsin(ang) * L * 0.5,
            L * 1.4,
            wid * K * fd,
            ang,
            u < 0.4 ? WHITE : P.pale,
            a * fd,
          );
        }
      } else if (m.kind === 'core') {
        M.blob(x, y, 28 * m.K, 28 * m.K, 0, WHITE, a * (1 - u));
        M.blob(x, y, 50 * m.K, 50 * m.K, 0, P.pale, a * 0.6 * (1 - u));
      } else if (m.kind === 'star') {
        const two = m.t > m.life * 0.45;
        const len = two ? 1.25 : 1;
        const wid = two ? 0.55 : 1;
        const fade = two ? 1 - (m.t - m.life * 0.45) / (m.life * 0.55) : 1;
        for (let i = 0; i < 7; i++) {
          const off = (i - 3) * 38 + (M.hash(i, m.seed) - 0.5) * 22;
          const lean = Math.pow(Math.max(0, fcos(off * 0.75)), 3);
          const L = (8 + 18 * lean) * (0.75 + 0.5 * M.hash(i, m.seed! + 1)) * len * m.K;
          const ang = m.f + off;
          M.blob(
            x + fcos(ang) * L * 0.5,
            y + fsin(ang) * L * 0.5,
            L * 1.5,
            4.5 * wid * m.K,
            ang,
            two ? P.pale : P.hot,
            a * fade * 0.9,
          );
          if (!two)
            M.blob(
              x + fcos(ang) * L * 0.3,
              y + fsin(ang) * L * 0.3,
              L * 0.8,
              2.2 * m.K,
              ang,
              WHITE,
              a,
            );
        }
      } else if (m.kind === 'ring') {
        if (m.delay! > m.t) continue;
        const uu = clamp((m.t - m.delay!) / (m.life - m.delay!));
        const e = 1 - Math.pow(1 - uu, 5);
        const rr = m.r! * (0.15 + 0.85 * e);
        const fade = uu < 0.4 ? 1 : Math.pow(1 - (uu - 0.4) / 0.6, 1.5);
        const back = m.drift! * e;
        M.ring(
          x - fcos(m.f) * back,
          y - fsin(m.f) * back,
          m.f,
          rr,
          0.32,
          rr * (0.32 - 0.14 * e),
          m.col!,
          a * 0.95 * fade,
        );
      } else if (m.kind === 'rime') {
        drawRime(x, y, m.t, m.life, m.K, m.seed!, P, a);
      }
    }
  }
}

/** The rime's bloom: spreads in 0.2 s, holds, goes from the edge in (the kit's and Ice Shard's, the same code). */
export function drawRime(
  x: number,
  y: number,
  t: number,
  life: number,
  K: number,
  seed: number,
  P: { deep: Color; hot: Color; pale: Color },
  a: number,
) {
  const grow = M.out(t / 0.2);
  const out = 1 - clamp((t - (life - 0.5)) / 0.5);
  const r = 13 * K * grow;
  M.blob(x, y, r * 2.4, r * 2.4, 0, P.deep, a * 0.25 * out);
  for (let i = 0; i < 16; i++) {
    const ang = M.hash(i, seed) * 360;
    const d = Math.sqrt(M.hash(i, seed + 1)) * r;
    const keep = clamp((out * 1.25 - d / Math.max(1, r)) / 0.25);
    if (keep <= 0) continue;
    const px = x + fcos(ang) * d;
    const py = y + fsin(ang) * d;
    const hh = M.hash(i, seed + 2);
    M.blob(px, py, 2 + hh * 2, 2 + hh * 2, 0, hh < 0.35 ? WHITE : P.hot, a * keep * 0.85);
    if (hh < 0.5) {
      const L = 2 + M.hash(i, seed + 3) * 4;
      M.seg(px, py, px + fcos(ang) * L, py + fsin(ang) * L, 0.5, P.pale, a * keep * 0.7, false);
    }
  }
}
