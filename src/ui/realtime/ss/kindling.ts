// Kindling Ring, the recipe look with its homing (jlaxionships docs/atlas/fam_style_fire_kindling_ring.js, drawn
// from the Effect Shelf's mana burst and flame pillar; Jan's saved sliders: gap 0.09, turn 230, column width 16),
// brought over line for line (plan.md, R1).
//   - the gather: streaks rush in from all round, slowing as they arrive; a ball with a white heart swells inside a
//     ring that closes on it;
//   - the release: a white disc, a flare, two rings rolling out by outCubic, a big light, a spray of motes and
//     sparks; eight runes flung out round the body, slowing to rest on the ring;
//   - one after another each turns and homes into a foe, heating from dark red to gold as it flies, a trail of fire
//     behind it, white just before it strikes;
//   - each erupts into a column of fire standing up toward the camera (from above a stack of slices, each nearer
//     and leaning out): white at the foot, a crown of tongues, puffs and embers shed, then it falls into smoke;
//     what was in the blast keeps burning, little flames licking out of the spot.
// The runes' flight is the rules' (src/core/realtime, homing since R1); this draws them.
import type { RtEvent } from '../../../core/realtime/fight.ts';
import {
  RT_ARTS,
  RT_BODY,
  type RtAreaPart,
  type RtOrbitPart,
  type RtBoltPart,
} from '../../../content/realtime.ts';
import { rtHunts } from '../../../core/realtime/parts.ts';

/** The Kindling Ring's parts: an orbit, then homing bolts, then a blast where each strikes. */
const KINDLING = RT_ARTS['kindling-ring'].forms[0]!.parts as [
  RtOrbitPart,
  RtBoltPart,
  RtAreaPart,
];
import { Color, DETAIL, U, type Vec } from './engine.ts';
import { M, clamp, fcos, fsin, hash, type PathPt } from './motion.ts';
import { Look, type LookWorld, type Target } from './look.ts';

const smoothR = (a: number, b: number, x: number) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const outCubic = (u: number) => 1 - Math.pow(1 - clamp(u), 3);
const inQuad = (u: number) => clamp(u) * clamp(u);
const TAU = 360;
/** Value noise in −1..1: smooth between seeded points. */
const noise = (x: number, seed: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const k = f * f * (3 - 2 * f);
  return (hash(i, seed) * (1 - k) + hash(i + 1, seed) * k) * 2 - 1;
};
const hex = (h: string) =>
  new Color(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16));
/** sim.js FIRE_RAMP, hottest first. */
const F = [
  '#ffffff',
  '#fff3a6',
  '#ffe26b',
  '#ffc23d',
  '#ff8a2a',
  '#f2561d',
  '#c9281f',
  '#8a1f17',
  '#4a1712',
].map(hex);
const f = (i: number) => F[i]!;
const GLOW = new Color(255, 196, 120);
const SMOKE = new Color(91, 85, 102);
const WHITE = Color.WHITE;
// the pillar's numbers, in its own seconds; the pixel sizes are scaled by the knobs
const RISE = 0.12;
const W_PX = 12;
const H_PX = 140;
/** fire/_lib.js LAYERS: [width share, length share, ramp index]: red rim, orange, yellow, white heart. */
const LAYERS: readonly [number, number, number][] = [
  [1, 1, 6],
  [0.76, 0.86, 4],
  [0.54, 0.68, 2],
  [0.3, 0.42, 0],
];

interface Streak {
  a: number;
  D: number;
  T: number;
  age: number;
  hot: boolean;
}
interface RuneLook {
  ph: number;
  seed: number;
  lickAcc: number;
  hist: PathPt[];
  homing: boolean;
  last: Vec;
  ang: number;
}
interface Column {
  x: number;
  y: number;
  out: number;
  t: number;
  seed: number;
  FALL: number;
  GONE: number;
  gone: number;
  strands: { o: number; w: number; f: number; ang: number }[];
}
interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  s: number;
  smoke: boolean;
  big?: boolean;
  f: number;
}
interface Burn {
  tgt: Target;
  ox: number;
  oy: number;
  t: number;
  life: number;
  acc: number;
}

export class KindlingLook extends Look {
  private streaks: Streak[] = [];
  private streakAcc = 0;
  private readonly runes = new Map<number, RuneLook>();
  private cols: Column[] = [];
  private puffs: Puff[] = [];
  private burns: Burn[] = [];
  private rel: { t: number; x: number; y: number } | null = null;

  constructor(w: LookWorld, fi: number) {
    super(w, 'kindling-ring', fi);
  }

  // knobs: the columns' size and timing (the runes' flight and turn are the rules' since R1)
  colW() {
    return (
      this.knob('width', 14, 6, 30, { label: 'Column width', unit: 'u', step: 1 }) *
      this.big('size') *
      this.big('hit')
    );
  }
  colH() {
    return (
      this.knob('height', 160, 40, 400, {
        label: 'Column height (toward you)',
        unit: 'u',
        step: 5,
      }) *
      this.big('size') *
      this.big('hit')
    );
  }
  lean() {
    return this.knob('lean', 0.12, 0, 0.4, { label: 'Lean outward', unit: '×', step: 0.01 });
  }
  kindle() {
    return this.knob('kindle', 0.3, 0.05, 0.8, { label: 'Rune kindles', unit: 's', step: 0.01 });
  }
  roar() {
    return (
      this.knob('roar', 0.3, 0.3, 3, { label: 'Column roars', unit: 's', step: 0.05 }) *
      this.big('linger')
    );
  }
  fall() {
    return (
      this.knob('fall', 0.15, 0.15, 1.5, { label: 'Column falls', unit: 's', step: 0.05 }) *
      this.big('linger')
    );
  }
  burnTime() {
    return KINDLING[2].burn!.seconds * this.big('linger');
  }
  /** The ring's distance (u): where the runes come to rest. */
  ringDist() {
    return KINDLING[0].dist * this.fighter.reach * U;
  }
  /** mana-burst's px to units: its runes come to rest about 45 px out. */
  kg() {
    return (this.ringDist() / 45) * Math.sqrt(this.big('size') / Math.sqrt(this.fighter.reach));
  }
  /** flame-pillar's px to units, from the column's width. */
  kp() {
    return this.colW() / W_PX;
  }
  /** Where a point at height z above base (bx, by) shows from above: leaning out along `out`, bigger nearer the camera. */
  lift(bx: number, by: number, out: number, z: number) {
    const l = this.lean() * z;
    return { x: bx + fcos(out) * l, y: by + fsin(out) * l, s: 1 + z / 420 };
  }
  private rr(a: number, b: number) {
    return a + (b - a) * this.R();
  }
  /** The gather's charge, 0 to 1 over the windup; −1 when not gathering. */
  charge() {
    const c = this.fighter.cast;
    if (!c || c.art !== 'kindling-ring' || !this.fighter.alive) return -1;
    return clamp(c.t / Math.max(0.01, c.windup));
  }

  onEvent(e: RtEvent) {
    if (e.kind === 'release' && e.art === 'kindling-ring' && e.fighter === this.fi)
      this.onRelease();
    else if (e.kind === 'pop') {
      const r = this.runes.get(e.body);
      if (!r) return;
      this.runes.delete(e.body);
      this.erupt(r, { x: e.x * U, y: e.y * U });
    } else if (e.kind === 'hit' && e.art === 'kindling-ring' && e.by === this.fi) {
      const tgt = this.w.target(e.fighter);
      const tl = tgt.getLocation();
      this.burns.push({
        tgt,
        ox: e.x * U - tl.x,
        oy: e.y * U - tl.y,
        t: 0,
        life: this.burnTime(),
        acc: 0,
      });
    }
  }

  private onRelease() {
    const o = this.loc();
    const kg = this.kg();
    const P = this.w.particles;
    this.rel = { t: 0, x: o.x, y: o.y };
    this.streaks = [];
    // the spray: motes and stars, then sparks
    for (let i = 0; i < 96; i++) {
      const a = this.rr(0, TAU);
      const sp = this.rr(100, 250) * kg * 0.5;
      P.addHitParticle(
        o,
        { x: fcos(a) * sp, y: fsin(a) * sp },
        this.rr(2, 4.5),
        1,
        this.rr(0.25, 0.55),
        [WHITE, f(1), f(3)][Math.floor(this.R() * 3)]!,
      );
    }
    for (let i = 0; i < 20; i++) {
      const a = this.rr(0, TAU);
      const sp = this.rr(130, 280) * kg * 0.6;
      P.addHitParticle(
        o,
        { x: fcos(a) * sp, y: fsin(a) * sp },
        this.rr(2, 3.5),
        1,
        this.rr(0.2, 0.45),
        f(2),
      );
    }
  }

  /** A rune pops: the pillar erupts from it. */
  private erupt(r: RuneLook, p: Vec) {
    const kp = this.kp();
    const roar = this.roar();
    const fall = this.fall();
    const c: Column = {
      x: p.x,
      y: p.y,
      out: r.ang,
      t: 0,
      seed: r.seed * 13,
      FALL: roar,
      GONE: roar + fall,
      gone: roar + fall,
      strands: [],
    };
    for (let i = 0; i < 7; i++)
      c.strands.push({
        o: (hash(i, c.seed + 1) - 0.5) * 1.4,
        w: 0.05 + hash(i, c.seed + 2) * 0.06,
        f: 1 + hash(i, c.seed + 3) * 2,
        ang: hash(i, c.seed + 4) * 360,
      });
    this.cols.push(c);
    // 70 sparks up a cone round the up axis: from above, a spray out from the foot
    for (let i = 0; i < 70; i++) {
      const off = this.rr(-1.1, 1.1);
      const a = this.rr(0, TAU);
      const sp = this.rr(100, 260) * Math.abs(Math.sin(off)) * kp;
      this.w.particles.addHitParticle(
        p,
        { x: fcos(a) * sp, y: fsin(a) * sp },
        this.rr(2, 3.5),
        1,
        this.rr(0.25, 0.7),
        [f(1), f(2), f(4), f(5)][Math.floor(this.R() * 4)]!,
      );
    }
  }

  height(c: Column) {
    const t = c.t;
    const H = this.colH();
    return t < RISE
      ? H * outCubic(t / RISE)
      : t < c.FALL
        ? H * (1 + 0.05 * noise(t * 3, c.seed))
        : H * (1 - inQuad((t - c.FALL) / (c.GONE - c.FALL)));
  }
  width(c: Column) {
    const t = c.t;
    const W = this.colW();
    return t < c.FALL
      ? W * (1 + 0.45 * Math.exp(-t * 7)) * (0.94 + 0.06 * noise(t * 9, c.seed + 1))
      : W * (1 - smoothR(c.FALL, c.GONE, t)) + (W / 8) * (1 - smoothR(c.GONE - 0.1, c.GONE, t));
  }

  private puff(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    s: number,
    smoke: boolean,
    big: boolean,
  ) {
    this.puffs.push({ x, y, vx, vy, age: 0, life, s, smoke, big, f: this.R() });
  }

  private stepColumn(c: Column, amount: number, kp: number) {
    c.t += amount;
    const h = this.height(c);
    const w = this.width(c);
    const t = c.t;
    const top = this.lift(c.x, c.y, c.out, h);
    if (c.GONE > t && h > 4 * kp) {
      // shed off the sides: from above, out from the column's side at some height, drifting away
      if (this.R() < 54 * amount * DETAIL.k) {
        const z = this.rr(4 * kp, h * 0.9);
        const at = this.lift(c.x, c.y, c.out, z);
        const a = this.rr(0, TAU);
        const d = w * this.rr(0.7, 1.1) * at.s;
        const sp = this.rr(15, 40) * kp;
        this.puff(
          at.x + fcos(a) * d,
          at.y + fsin(a) * d,
          fcos(a) * sp,
          fsin(a) * sp,
          this.rr(0.25, 0.5),
          this.rr(1.6, 3.2) * kp * at.s,
          this.R() < 0.35,
          false,
        );
      }
      // off the top, billowing
      if (this.R() < 42 * amount * DETAIL.k) {
        const a = this.rr(0, TAU);
        const d = this.rr(0, w) * top.s;
        const sp = this.rr(10, 30) * kp;
        this.puff(
          top.x + fcos(a) * d,
          top.y + fsin(a) * d,
          fcos(a) * sp + fcos(c.out) * 10 * kp,
          fsin(a) * sp + fsin(c.out) * 10 * kp,
          this.rr(0.35, 0.7),
          this.rr(3, 5.5) * kp * top.s,
          this.R() < 0.6,
          c.FALL - 0.3 > t,
        );
      }
      // embers spewed from the top, until it falls
      if (c.FALL > t && this.R() < 30 * amount) {
        const a = this.rr(0, TAU);
        const sp = this.rr(50, 110) * kp;
        this.w.particles.addHitParticle(
          top,
          { x: fcos(a) * sp, y: fsin(a) * sp },
          this.rr(2, 3.5),
          1,
          this.rr(0.7, 1.3),
          f(3),
        );
      }
    }
    // the fall: the top breaks into puffs that roll off as smoke
    if (t >= c.FALL && c.GONE - 0.1 > t && this.R() < 96 * amount * DETAIL.k) {
      const a = this.rr(0, TAU);
      const d = (w + 2 * kp) * this.rr(0, 1) * top.s;
      const sp = this.rr(10, 50) * kp;
      this.puff(
        top.x + fcos(a) * d,
        top.y + fsin(a) * d,
        fcos(a) * sp,
        fsin(a) * sp,
        this.rr(0.4, 0.75),
        this.rr(3.5, 6.5) * kp * top.s,
        true,
        false,
      );
    }
  }

  step(amount: number) {
    const kp = this.kp();
    const kg = this.kg();
    const P = this.w.particles;
    // the gather: streaks rush in from all round, two a frame at 60 fps, until just before the release
    const q = this.charge();
    if (q >= 0) {
      const c = this.fighter.cast!;
      if (c.windup - 0.03 > c.t) {
        this.streakAcc += 120 * amount;
        while (this.streakAcc >= 1) {
          this.streakAcc -= 1;
          this.streaks.push({
            a: this.rr(0, TAU),
            D: this.rr(24, 52) * kg,
            T: this.rr(0.12, 0.18),
            age: 0,
            hot: this.R() < 0.5,
          });
        }
      }
    }
    for (const s of this.streaks) s.age += amount;
    this.streaks = this.streaks.filter((s) => s.T > s.age);
    if (this.rel) this.rel.t += amount;
    // the runes: as the rules fly them, kindling as they home
    const fight = this.w.fight;
    const kin = this.kindle();
    for (let i = 0; i < fight.bodies.length; i++) {
      const r = fight.bodies[i]!;
      if (!r.active || r.owner !== this.fi || !rtHunts(r.parts[r.part]!)) continue;
      let L = this.runes.get(i);
      if (!L) {
        L = {
          ph: this.rr(0, 6.28),
          seed: this.rr(0, 100),
          lickAcc: 0,
          hist: [],
          homing: false,
          last: { x: 0, y: 0 },
          ang: r.a * (180 / Math.PI),
        };
        this.runes.set(i, L);
      }
      const p = { x: r.x * U, y: r.y * U };
      L.last = p;
      L.ang = ((r.homing ? r.head : r.a) * 180) / Math.PI;
      if (r.homing) {
        if (!L.homing) P.addHitParticle(p, null, 14 * kp, 1, 0.12, f(1)); // it turns and homes: a flash as it goes
        L.hist.unshift({ x: p.x, y: p.y });
        if (L.hist.length > 30) L.hist.pop();
      }
      L.homing = r.homing;
      const heat = r.homing ? smoothR(0, kin, r.age) : smoothR(0, 0.15, r.t) * 0.3;
      // little flames lick out of it and embers leak, more as it heats
      if (heat > 0) {
        L.lickAcc += 36 * DETAIL.k * smoothR(0.15, 1, heat) * amount;
        while (L.lickAcc >= 1) {
          L.lickAcc -= 1;
          this.puffs.push({
            x: p.x + this.rr(-5, 5) * kp,
            y: p.y + this.rr(-5, 5) * kp,
            vx: this.rr(-6, 6) * kp,
            vy: this.rr(-6, 6) * kp,
            age: 0,
            life: this.rr(0.15, 0.3),
            s: this.rr(1, 2.2) * kp,
            smoke: false,
            f: this.R(),
          });
        }
        if (this.R() < 30 * heat * amount) {
          const a = this.rr(0, TAU);
          const sp = this.rr(30, 70) * kp;
          P.addHitParticle(
            p,
            { x: fcos(a) * sp, y: fsin(a) * sp },
            this.rr(2, 3),
            1,
            this.rr(0.5, 1),
            f(3),
          );
        }
      }
    }
    // runes the rules let go of without a pop (a fight reset) are dropped
    for (const [i] of this.runes) {
      const r = fight.bodies[i];
      if (!r || !r.active || r.owner !== this.fi || !r.hunts) this.runes.delete(i);
    }
    // the columns: roar, shed, fall
    for (const c of this.cols) this.stepColumn(c, amount, kp);
    this.cols = this.cols.filter((c) => c.gone + 0.05 > c.t);
    // fire puffs (sim.js FIRE): drag, smoke left behind when flagged
    for (const p of this.puffs) {
      p.age += amount;
      if (p.age < 0) continue;
      p.vx -= p.vx * 4 * amount;
      p.vy -= p.vy * 4 * amount;
      p.x += p.vx * amount;
      p.y += p.vy * amount;
      if (p.age >= p.life && p.smoke)
        P.addSmokeParticle(
          p,
          { x: p.vx * 0.6, y: p.vy * 0.6 },
          p.s * (p.big ? 0.85 : 0.7) * 5,
          0.5,
          p.big ? this.rr(1.3, 2.3) : this.rr(0.8, 1.4),
          SMOKE,
          () => this.R(),
        );
    }
    this.puffs = this.puffs.filter((p) => p.life > p.age);
    // the burn: the pillar's charge licks, on the struck foe, dying down over the burn time
    for (const b of this.burns) {
      b.t += amount;
      const left = 1 - b.t / b.life;
      const tl = b.tgt.getLocation();
      b.acc += 24 * left * amount * DETAIL.k;
      while (b.acc >= 1) {
        b.acc -= 1;
        this.puffs.push({
          x: tl.x + b.ox + this.rr(-5, 5) * kp,
          y: tl.y + b.oy + this.rr(-5, 5) * kp,
          vx: this.rr(-6, 6) * kp,
          vy: this.rr(-6, 6) * kp,
          age: 0,
          life: this.rr(0.15, 0.3),
          s: this.rr(1, 2.2) * kp,
          smoke: this.R() < 0.3,
          f: this.R(),
        });
      }
    }
    this.burns = this.burns.filter((b) => b.life > b.t && b.tgt.isAlive());
  }

  busy() {
    return (
      this.charge() >= 0 ||
      this.runes.size > 0 ||
      this.cols.length > 0 ||
      this.puffs.length > 0 ||
      this.burns.length > 0 ||
      (this.rel !== null && this.rel.t < 0.6)
    );
  }

  /** A sim.js FIRE puff with life left k: cooling down the ramp by age^0.62, a darker rim, a lit core, its glow. */
  private firePuff(x: number, y: number, k: number, size: number, frac: number, a: number) {
    const age = 1 - k;
    const n = F.length;
    const heat = Math.min(0.999, Math.pow(age, 0.62) + frac * 0.1);
    const idx = Math.min(n - 2, Math.floor(heat * (n - 1)));
    const r = size * (0.55 + 0.45 * Math.min(1, age * 7)) * (1 - age * 0.55);
    const c = f(idx);
    if (idx >= n - 2) {
      M.blob(x, y, r * 2.6, r * 2.6, 0, c, a * Math.min(1, k * 3) * 0.6);
      return;
    }
    M.blob(x, y, r * 2.4, r * 2.4, 0, f(Math.min(n - 1, idx + 2)), a * 0.75);
    M.blob(x - r * 0.1, y - r * 0.1, r * 1.8, r * 1.8, 0, c, a * 0.85);
    if (idx <= 3 && r > 1.8)
      M.blob(x - r * 0.2, y - r * 0.2, r * 0.8, r * 0.8, 0, f(Math.max(0, idx - 1)), a * 0.8);
    if (idx < 6) M.blob(x, y, (r * 2.4 + 2) * 2, (r * 2.4 + 2) * 2, 0, c, a * 0.18 * k);
  }
  /** A flame tongue (fire/_lib.js flameTongue) from (x, y) along direction d, len long, w half-width: the four layers. */
  private tongue(x: number, y: number, d: number, len: number, w: number, a: number) {
    for (const [lw, lh, ri] of LAYERS) {
      const L = len * lh;
      M.blob(
        x + fcos(d) * L * 0.45,
        y + fsin(d) * L * 0.45,
        L * 1.15,
        w * lw * 2.2,
        d,
        f(ri),
        a * 0.85,
      );
    }
  }

  private drawColumn(c: Column, a: number) {
    const h = this.height(c);
    const w0 = this.width(c);
    const t = c.t;
    const kp = this.kp();
    // the eruption's light: warm and wide for 0.6 s, white and small for 0.1 s
    if (t < 0.6) M.blob(c.x, c.y, 180 * kp, 180 * kp, 0, GLOW, a * 0.7 * (1 - t / 0.6) * 0.6);
    if (t < 0.1) M.blob(c.x, c.y, 88 * kp, 88 * kp, 0, WHITE, a * 0.7 * (1 - t / 0.1));
    // the white flash at the foot (0.08 s)
    if (t < 0.08) {
      const q = t / 0.08;
      M.blob(c.x, c.y, 32 * kp * (1 - q * 0.3), 32 * kp * (1 - q * 0.3), 0, f(2), a);
      M.blob(
        c.x,
        c.y,
        22 * kp * (1 - q * 0.3),
        22 * kp * (1 - q * 0.3),
        0,
        q > 0.5 ? f(1) : WHITE,
        a,
      );
    }
    if (h < 1 || w0 < 0.3) return;
    // the column, foot first: each slice a little nearer the camera; the levels by distance from its axis
    const N = DETAIL.k < 1 ? Math.max(4, Math.round(12 * DETAIL.k)) : 12;
    for (let j = 0; j <= N; j++) {
      const v = j / N;
      const z = v * h;
      const at = this.lift(c.x, c.y, c.out, z);
      const zpx = v * H_PX;
      const foot = 1 + 0.7 * Math.pow(Math.max(0, 1 - zpx / 12), 2);
      const topk = 1 - smoothR(0.82, 1, v) * 0.7;
      const w = w0 * foot * topk * at.s;
      const pulse = (zpx * 0.032 + t * 3.6) % 1 < 0.09 ? 1 : 0;
      const L = (i: number) => f(Math.max(0, i - pulse));
      // licks bulging out of the sides and running up them: from above, round the rim
      for (let q = 0; q < 4; q++) {
        const ang = q * 90 + c.seed * 7;
        const bulge =
          1 + 0.65 * Math.pow(Math.max(0, noise(zpx * 0.2 + t * 8, c.seed + 3 + q)), 1.5);
        M.blob(
          at.x + fcos(ang) * w * 0.5 * bulge,
          at.y + fsin(ang) * w * 0.5 * bulge,
          w * 1.3 * bulge,
          w * 1.3 * bulge,
          0,
          L(6),
          a * 0.35,
        );
      }
      M.blob(at.x, at.y, w * 2.3, w * 2.3, 0, L(5), a * 0.45);
      M.blob(at.x, at.y, w * 1.7, w * 1.7, 0, L(3), a * 0.55);
      M.blob(at.x, at.y, w * 1.1, w * 1.1, 0, L(2), a * 0.6);
      M.blob(at.x, at.y, w * 0.55, w * 0.55, 0, L(1), a * 0.7);
      M.blob(at.x, at.y, w * 0.24, w * 0.24, 0, WHITE, a * 0.8);
      // the strands of hotter flame running up it
      for (const s of c.strands) {
        const off = (s.o + 0.06 * Math.sin(t * s.f * 3 + s.o * 9)) * w * 0.5;
        M.blob(
          at.x + fcos(s.ang) * off,
          at.y + fsin(s.ang) * off,
          w * s.w * 6,
          w * s.w * 6,
          0,
          L(1),
          a * 0.35,
        );
      }
      if (j % 3 === 0)
        M.blob(
          at.x,
          at.y,
          (w * 2.4 + 8 * kp) * 2,
          (w * 2.4 + 8 * kp) * 2,
          0,
          GLOW,
          a * 0.28 * clamp(w0 / this.colW()) * 0.5,
        );
    }
    const mid = this.lift(c.x, c.y, c.out, h * 0.45);
    M.blob(
      mid.x,
      mid.y,
      92 * kp * 2,
      92 * kp * 2,
      0,
      GLOW,
      a * 0.3 * clamp(w0 / this.colW()) * 0.5,
    );
    // the crown: five tongues where the column breaks into the air, swept out round its top
    if (c.FALL + 0.25 > t) {
      const k = clamp(w0 / this.colW());
      const top = this.lift(c.x, c.y, c.out, h);
      for (let i = 0; i < 5; i++) {
        const n = (c.seed + i) * 17;
        const th =
          (12 + 12 * (0.5 + 0.5 * noise(t * 3.3 + i, n))) *
          k *
          (i === 2 ? 1.2 : i % 4 === 0 ? 0.6 : 0.9) *
          kp *
          top.s;
        const d = c.out + (i - 2) * 62 + noise(t * 2.2, n + 1) * 20;
        const wd = 3.4 * k * (i % 4 === 0 ? 0.7 : 1) * kp * top.s;
        const root = this.colW() * 0.35 * top.s;
        this.tongue(top.x + fcos(d) * root, top.y + fsin(d) * root, d, th * 1.3, wd, a);
      }
    }
  }

  /** A rune: three strokes, seeded, lying flat; it heats from dark red to gold, white as it leaves and before it pops. */
  private drawRune(i: number, L: RuneLook, a: number) {
    const r = this.w.fight.bodies[i]!;
    const kg = this.kg();
    const p = L.last;
    const tgt = r.homing ? this.w.fight.fighters[r.target] : undefined;
    const gap = tgt ? Math.hypot(tgt.x * U - p.x, tgt.y * U - p.y) - RT_BODY.radius * U : 1e9;
    const life = KINDLING[1].homing!.life;
    const left = r.homing ? Math.min(gap / Math.max(1, r.spd * U), life - r.age) : 1e9;
    const white = r.t < 0.08 || left < 0.06;
    const heat = r.homing ? smoothR(0, this.kindle(), r.age) : 0.3 * smoothR(0, 0.15, r.t);
    if (r.homing) {
      // a trail of fire behind it: one soft ribbon, gold at the head going orange, its glow as wide as the old band's
      // (3 × the line), a hotter middle inside it (motion.ts ribbon)
      const pts = M.along(L.hist, (70 * kg) / 2);
      const lw = (u: number) => (1 + 3 * (1 - u)) * kg * 0.5;
      const hue = (u: number) => (u < 0.4 ? f(2) : f(4));
      M.ribbon(pts, (u) => lw(u) * 1.5, hue, (u) => a * (1 - u) * 0.55);
      M.ribbon(pts, (u) => lw(u) * 0.6, hue, (u) => a * (1 - u) * 0.8);
    }
    const col = white
      ? WHITE
      : heat > 0.85
        ? f(1)
        : heat > 0.65
          ? f(2)
          : heat > 0.45
            ? f(4)
            : heat > 0.25
              ? f(5)
              : f(6);
    const bob = Math.sin(r.t * 9 + L.ph) * 0.6 * kg;
    const x = p.x + fcos(L.ang) * bob;
    const y = p.y + fsin(L.ang) * bob;
    const s = 2.4 * kg;
    const rot = L.ang + 90;
    const P = (u: number, v: number): [number, number] => [
      x + fcos(rot) * u * s + fcos(rot + 90) * v * s,
      y + fsin(rot) * u * s + fsin(rot + 90) * v * s,
    ];
    for (let k = 0; k < 3; k++) {
      const a0 = P((hash(k, L.seed) - 0.5) * 2.4, (hash(k, L.seed + 1) - 0.5) * 3.2);
      const a1 = P((hash(k, L.seed + 2) - 0.5) * 2.4, (hash(k, L.seed + 3) - 0.5) * 3.2);
      M.seg(a0[0], a0[1], a1[0], a1[1], 1.1 * kg * 0.5, col, a * 0.9, white);
    }
    M.blob(x, y, 20 * kg, 20 * kg, 0, white ? f(1) : f(5), a * (white ? 0.7 : 0.35 + 0.35 * heat));
    if (left < 0.06) {
      const g = 1 - left / 0.06;
      M.blob(x, y, (3 + 4 * g) * kg * 2.4, 1.2 * kg, rot, f(1), a * 0.8);
      M.blob(x, y, (3 + 4 * g) * kg * 2.4, 1.2 * kg, rot + 90, f(1), a * 0.8);
    }
  }

  draw(a: number, below: boolean) {
    if (below) return;
    const o = this.loc();
    const kg = this.kg();
    // the gather: streaks rushing in, the swelling ball and the ring closing on it
    const k = this.charge();
    if (k >= 0) {
      for (const s of this.streaks) {
        const u = s.age / s.T;
        const e = (1 - Math.exp(-3 * s.age)) / (1 - Math.exp(-3 * s.T));
        const d = s.D * (1 - e);
        const len = 6 * kg * (1 - u * 0.5);
        M.blob(
          o.x + fcos(s.a) * (d + len * 0.5),
          o.y + fsin(s.a) * (d + len * 0.5),
          len * 2,
          1.4 * kg,
          s.a,
          s.hot ? f(2) : f(4),
          a * 0.8,
        );
      }
      const r = (1 + 3.5 * k * k) * kg * this.big('gather');
      M.blob(o.x, o.y, (r + 1.2 * kg) * 2.2, (r + 1.2 * kg) * 2.2, 0, f(5), a * 0.8);
      M.blob(o.x, o.y, r * 2, r * 2, 0, f(2), a);
      M.blob(o.x, o.y, r, r, 0, WHITE, a);
      M.blob(
        o.x,
        o.y,
        (10 + 20 * k) * kg * 2 * this.big('gather'),
        (10 + 20 * k) * kg * 2 * this.big('gather'),
        0,
        f(4),
        a * (0.4 + 0.4 * k) * 0.6,
      );
      const q = clamp((k - 0.35) / 0.65);
      if (q > 0 && q < 1)
        M.ring(
          o.x,
          o.y,
          0,
          r + (2 + 16 * (1 - outCubic(q))) * kg,
          1,
          Math.max(1, kg),
          q > 0.6 ? WHITE : f(2),
          a * (1 - q * 0.5),
        );
    }
    // the release: the white disc, the flare, two rings rolling out and the light
    if (this.rel && this.rel.t < 0.6) {
      const q = this.rel.t / 0.6;
      const e = outCubic(q);
      const x = this.rel.x;
      const y = this.rel.y;
      const B = this.big('launch');
      if (q < 0.12) {
        M.blob(
          x,
          y,
          (12 * (1 - q / 0.12) + 2) * kg * 2 * B,
          (12 * (1 - q / 0.12) + 2) * kg * 2 * B,
          0,
          f(3),
          a,
        );
        M.blob(
          x,
          y,
          12 * (1 - q / 0.12) * kg * 2 * B,
          12 * (1 - q / 0.12) * kg * 2 * B,
          0,
          WHITE,
          a,
        );
      }
      if (q < 0.32) {
        const g = 1 - q / 0.32;
        const L = (30 * g + 4) * kg * B;
        M.blob(x, y, L * 2, L * 0.25, 0, f(1), a * g);
        M.blob(x, y, L * 0.25, L * 2, 0, f(1), a * g);
      }
      M.ring(
        x,
        y,
        0,
        (4 + 62 * e) * kg * B,
        1,
        Math.max(1, 5 * (1 - q)) * kg * 0.6,
        q < 0.2 ? WHITE : f(2),
        a * (1.2 - q),
      );
      M.ring(
        x,
        y,
        0,
        (2 + 38 * outCubic(Math.min(1, q * 1.4))) * kg * B,
        1,
        Math.max(1, 2 * (1 - q)) * kg * 0.6,
        f(4),
        a * (1 - q),
      );
      M.blob(
        x,
        y,
        60 * (0.4 + 0.6 * e) * kg * 2 * B,
        60 * (0.4 + 0.6 * e) * kg * 2 * B,
        0,
        f(4),
        a * 0.9 * (1 - q) * 0.5,
      );
    }
    // the puffs and the smoke's fire behind the columns
    for (const p of this.puffs) {
      if (p.age < 0) continue;
      this.firePuff(p.x, p.y, 1 - p.age / p.life, p.s, p.f, a);
    }
    for (const c of this.cols) this.drawColumn(c, a);
    for (const [i, L] of this.runes) this.drawRune(i, L, a);
  }
}
