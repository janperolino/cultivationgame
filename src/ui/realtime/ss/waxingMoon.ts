// Waxing Moon Edge, "the sharp crescent" (jlaxionships docs/atlas/fam_style_held_waxing_moon.js, reworked 2026-11-15,
// on fam_style_held_base.js; the sliver of fam_melee.js's launchCrescent), brought over by hand as the real-time
// wave's look (plan.md, RA2). Jan's call here: one swing a press, not the Studio's two. What it draws:
//   - the forming (the form's windup): a thread of moonlight along the blade that fattens into a slim crescent,
//     bowed to the side the coming cut will lean, the kit's motes curling in and a four-point glint at the point;
//   - the chop: a slim, nearly straight streak from the cultivator out to the reach, its body lying to one side of
//     a white razor (one side going down, the other up: the rules' tilt), drawn out with the rules' cut and eaten
//     by its tail, a sheen running down the razor;
//   - the crescent: thrown on from the cut's end (the rules' wave), a very sharp crescent across its flight, its
//     razor edge leading and long needle horns swept back, opening from a hairline as it flies and leaning one way
//     and then the other (the wave's tilt); pale motes drift off behind; when its flight ends it drifts on, slowing,
//     and breaks up (the base's dissipation), shedding dust;
//   - the hit: a crescent flashed across the blow, a four-point glint, pale motes, a few sparks, the kit's strike,
//     and a pale crescent left glowing on the foe.
// Its string (the left button) is the same chop drawn plainer and thinner, with no crescent.
// What the rules decide (where the cut and the wave are, what they hit, when they end) comes from src/core/realtime;
// the Studio's own clock for the cut (sweep) and its swing rig are not brought over: the blade is Iron Edge's, which
// draws it for every sword art, and this look lights it. The Studio drew the flier in its
// last pass (11-16) as a straight sliver along its path; the rules' wave is a front across its flight, which is the
// row's description and Jan's "very sharp crescent" of 11-15, so that is what is drawn.
import { RT_BODY } from '../../../content/realtime.ts';
import type { RtBody, RtEvent } from '../../../core/realtime/fight.ts';
import { Color, DETAIL, GL11, U, type Vec } from './engine.ts';
import { M, clamp, fcos, fsin, hash, outBack, smooth, toDeg, type Pt } from './motion.ts';
import { Kit } from './fxkit.ts';
import { Look, air, type LookWorld, type Target } from './look.ts';

const ID = 'waxing-moon';
const C = (r: number, g: number, b: number, a = 255) => new Color(r, g, b, a);
const WHITE = Color.WHITE;
/** The moon's tones, white down to the deepest blue (the row's tint, 210 225 255, is T[2]). */
const T = [
  WHITE,
  C(240, 244, 255),
  C(210, 225, 255),
  C(166, 186, 232),
  C(116, 136, 192),
  C(72, 88, 142),
  C(42, 52, 94),
  C(24, 30, 56),
];
const tone = (i: number) => T[Math.max(0, Math.min(T.length - 1, Math.round(i)))]!;
const SPARK = [WHITE, T[2]!, T[3]!];
const KIT = {
  white: WHITE,
  hot: T[1]!,
  pale: T[2]!,
  tint: T[3]!,
  deep: T[5]!,
  smoke: C(90, 96, 120, 150),
  grit: C(195, 205, 228, 160),
};
/** Three depths of bow: shallow, middling, deep. */
const DEPTH = [0.6, 1, 1.55];
/** The Studio's sizes were drawn round a frigate; on a cultivator about 0.9 m across they are drawn at this share. */
const SHIP = 0.5;

// ── light (additive, soft-edged; Iron Edge's) ──
function glowOn() {
  GL11.glDisable(GL11.GL_TEXTURE_2D);
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE);
}
function glowOff() {
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
  GL11.glEnable(GL11.GL_TEXTURE_2D);
}
function grad(
  A: readonly Pt[],
  B: readonly Pt[],
  col: Color,
  aA: number,
  aB: number,
  fa?: readonly number[],
) {
  if (aA <= 0.003 && aB <= 0.003) return;
  const r = col.r / 255;
  const g = col.g / 255;
  const b = col.b / 255;
  GL11.glBegin(GL11.GL_TRIANGLE_STRIP);
  for (let i = 0; i < A.length; i++) {
    const f = fa ? fa[i]! : 1;
    GL11.glColor4f(r, g, b, clamp(aA * f));
    GL11.glVertex2f(A[i]![0], A[i]![1]);
    GL11.glColor4f(r, g, b, clamp(aB * f));
    GL11.glVertex2f(B[i]![0], B[i]![1]);
  }
  GL11.glEnd();
}
function ribbon(
  L: readonly Pt[],
  Cn: readonly Pt[],
  Rr: readonly Pt[],
  col: Color,
  a: number,
  fa?: readonly number[],
) {
  grad(L, Cn, col, 0, a, fa);
  grad(Cn, Rr, col, a, 0, fa);
}
/** A four-armed glint (the base's glint4): arm length L, thin arms, a white heart. */
function glint4(x: number, y: number, L: number, w: number, a: number) {
  if (L <= 0.5 || a <= 0.003) return;
  M.blob(x, y, L * 2.6, L * 2.6, 0, T[3]!, a * 0.35);
  M.blob(x, y, L * 2.2, w, 0, T[1]!, a);
  M.blob(x, y, L * 2.2, w, 90, T[1]!, a);
  M.blob(x, y, L * 1.1, w * 0.7, 45, T[2]!, a * 0.7);
  M.blob(x, y, L * 1.1, w * 0.7, 135, T[2]!, a * 0.7);
  M.blob(x, y, L * 0.7, L * 0.7, 0, WHITE, a);
}

interface LuneOpts {
  a: number;
  v0?: number;
  v1?: number;
  /** 1 = fattest in the middle; more = nearer the v = 1 end. */
  belly?: number;
  age?: number;
  seed?: number;
  strokes?: number;
  hot?: boolean;
  /** How needle-sharp the horns are (the Studio's 0.85). */
  sharp?: number;
  /** The light left at v (the dissipation). */
  fade?: (v: number) => number;
  /** The halo's fixed reach, as a share of the Studio's 9 u. */
  px?: number;
}
/**
 * The Studio's lune: a crescent of moonlight lying along `ang` through (cx, cy), 2 × half long, its convex edge bowed
 * `sag` to the side `bow`, `thick` at its fattest, sharp at both horns. Call it between glowOn and glowOff.
 */
function lune(
  cx: number,
  cy: number,
  ang: number,
  half: number,
  sag: number,
  thick: number,
  bow: number,
  o: LuneOpts,
) {
  const c = fcos(ang);
  const sn = fsin(ang);
  const v0 = o.v0 ?? 0;
  const v1 = o.v1 ?? 1;
  const e = o.belly ?? 1;
  const age = o.age ?? 0;
  const al = o.a;
  const hot = !!o.hot;
  const sharp = o.sharp ?? 0.85;
  if (al <= 0.003 || v1 - v0 < 0.02) return;
  const arc = (v: number) => 1 - (2 * v - 1) * (2 * v - 1);
  const fat = (v: number) =>
    Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(v), e))), sharp) *
    clamp(Math.min((v - v0) / 0.1, (v1 - v) / 0.05));
  const P = (v: number, q: number, ex = 0): Pt => {
    const x = -half + 2 * half * v;
    const y = bow * (sag * arc(v) - q * thick * fat(v) + ex);
    return [cx + c * x - sn * y, cy + sn * x + c * y];
  };
  const N = DETAIL.k < 1 ? Math.max(12, Math.round(40 * DETAIL.k)) : 40;
  const V: number[] = [];
  const fa: number[] = [];
  for (let i = 0; i <= N; i++) {
    const v = v0 + ((v1 - v0) * i) / N;
    V.push(v);
    fa.push(
      (0.4 + 0.6 * v) *
        clamp(Math.min((v - v0) / 0.06, (v1 - v) / 0.03)) *
        (o.fade ? o.fade(v) : 1),
    );
  }
  const edge = (q: number, ex: number) => V.map((v) => P(v, q, ex));
  const E0 = edge(0, 0);
  grad(edge(0, 9 * (o.px ?? 1) + thick * 0.35), E0, tone(3 + age * 2), 0, al * 0.3, fa); // the halo outside the bowed edge
  grad(E0, edge(1.05, 0), tone(4 + age * 2), al * 0.45, 0, fa); // the body: a sheen falling off inward
  grad(E0, edge(0.5, 0), tone(3 + age * 2), al * 0.26, 0, fa);
  const stroke = (
    a0: number,
    a1: number,
    q0: number,
    dq: number,
    hw: number,
    col: Color,
    alpha: number,
  ) => {
    if (a1 <= v0 || a0 >= v1) return;
    const Lf: Pt[] = [];
    const Cn: Pt[] = [];
    const Rt: Pt[] = [];
    const f: number[] = [];
    for (let i = 0; i <= 16; i++) {
      const m = i / 16;
      const v = a0 + (a1 - a0) * m;
      const tp = Math.pow(Math.sin(Math.PI * m), 0.7);
      const q = q0 + dq * (m - 0.5);
      const vis = clamp(Math.min((v - v0) / 0.05, (v1 - v) / 0.03)) * (o.fade ? o.fade(v) : 1);
      Lf.push(P(v, q - hw * tp));
      Cn.push(P(v, q));
      Rt.push(P(v, q + hw * tp));
      f.push(Math.sqrt(tp) * vis);
    }
    ribbon(Lf, Cn, Rt, col, alpha, f);
  };
  const n = Math.round((o.strokes ?? 0) * Math.min(1, DETAIL.k + 0.3));
  const sd = o.seed ?? 1;
  for (let i = 0; i < n; i++) {
    // Jan's bundle of strokes, following the bow
    const h = (j: number) => hash(i * 7 + j, 401 + sd);
    const q0 = 0.16 + (0.7 * (i + 0.5)) / n + (h(0) - 0.5) * 0.1;
    stroke(
      0.05 + 0.3 * q0 * h(1),
      1 - 0.3 * q0 * h(2),
      q0,
      (h(3) - 0.5) * 0.2,
      0.1 + 0.08 * h(4),
      tone(2 + q0 * 1.6 + age * 2),
      al * (0.5 - 0.16 * q0),
    );
  }
  for (let i = 0; i < (n > 0 ? 8 : 0); i++) {
    // the inner edge is broken: short dashes of it, gaps between (the board's pin13, the crumbled edge)
    const h = (j: number) => hash(i * 5 + j, 433 + sd);
    const a0 = 0.1 + (0.8 * (i + h(0) * 0.7)) / 8;
    stroke(
      a0,
      Math.min(0.97, a0 + 0.05 + 0.07 * h(1)),
      0.86 + 0.2 * h(2),
      0.06,
      0.1 + 0.08 * h(3),
      tone(4 + h(4) + age * 2),
      al * 0.34,
    );
  }
  // the razor on the bowed edge: the only white, in units so that a hairline still has it
  const hair = 1 + Math.min(1.4, thick * 0.08);
  ribbon(edge(0, 2.4 * hair), E0, edge(0, -3.4 * hair), tone(2 + age * 2), al * 0.6, fa);
  ribbon(
    edge(0, 0.9 * hair),
    E0,
    edge(0, -1.2 * hair),
    hot ? WHITE : T[1]!,
    al * 0.95 * Math.max(0, 1 - age * 1.2),
    fa,
  );
}

/** A chop: the rules' cut, followed from where it was swung (the cultivator's middle) out along the aim. */
interface Cut {
  slot: number;
  t: number;
  x0: number;
  y0: number;
  ang: number;
  len: number;
  /** How far out the head is, 0 to 1 of len. */
  v: number;
  done: boolean;
  tStop: number;
  bow: number;
  W: number;
  k: number;
  seed: number;
  basic: boolean;
  hold: number;
  trail: number;
}
/** The crescent: the rules' wave while it flies, then drifting on while it breaks up. */
interface Wave {
  slot: number;
  x: number;
  y: number;
  hd: number;
  vx: number;
  vy: number;
  half: number;
  /** Its flight, 0 to 1 (the rules' t ÷ life). */
  f: number;
  ft: number;
  tilt: number;
  seed: number;
  depth: number;
  wK: number;
  gone: number;
  hits: number;
  nm: number;
  nd: number;
}
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  drag: number;
  w: number;
  s?: number;
  col?: Color;
}
interface Snap {
  x: number;
  y: number;
  t: number;
  life: number;
  K: number;
}
interface Star {
  x: number;
  y: number;
  t: number;
  life: number;
  k: number;
}
interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  ph: number;
  s: number;
}
/** A crescent on the foe: the flash, or the pale one left glowing (scar). */
interface Mark {
  scar: boolean;
  tgt: Target;
  lx: number;
  ly: number;
  la: number;
  t: number;
  life: number;
  len: number;
  k: number;
  seed: number;
}

/** The blade's length and where the hand holds it (u, from the body's middle: along the facing, across). */
const BLADE_L = 26;
const HAND_ALONG = 2;
const HAND_ACROSS = 7;
/** The blade at rest, degrees off the facing (toward the hand's side). */
const REST = 22;
/** A flash's length on a cultivator (the Studio's slash marks were 70 to 150 u on a hull). */
const MARK_LEN = 34;

export class WaxingMoonLook extends Look {
  private readonly kit: Kit;
  private clk = 0;
  private lastCurve = -1;
  private lastBow = 1;
  private formBow = 1;
  private cuts: Cut[] = [];
  private waves: Wave[] = [];
  private sparks: Spark[] = [];
  private flecks: Spark[] = [];
  private snaps: Snap[] = [];
  private stars: Star[] = [];
  private motes: Mote[] = [];
  private marks: Mark[] = [];

  constructor(w: LookWorld, fi: number) {
    super(w, ID, fi);
    this.kit = new Kit(this, KIT);
  }

  // ── knobs: the Studio's names, ranges and labels ──
  moonW() {
    return this.knob('cutW', 9, 3, 60, { label: 'Crescent at its fattest', unit: 'u', step: 1 });
  }
  bowK() {
    return this.knob('bow', 1, 0.2, 3, { label: 'How far it bows', unit: '×', step: 0.05 });
  }
  waxK() {
    return this.knob('wax', 0.7, 0.2, 1, {
      label: 'Full by this share of its flight',
      unit: '',
      step: 0.05,
    });
  }
  holdT() {
    return this.knob('cHold', 0.05, 0, 0.3, { label: 'Cut hangs', unit: 's', step: 0.01 });
  }
  trailT() {
    return this.knob('trail', 0.24, 0.06, 0.8, { label: 'Tail eats it in', unit: 's', step: 0.01 });
  }
  strokeN() {
    return Math.round(
      this.knob('strokes', 2, 0, 14, { label: 'Strokes of moonlight', unit: '', step: 1 }),
    );
  }
  moteK() {
    return this.knob('motes', 1, 0, 3, { label: 'Pale motes', unit: '×', step: 0.05 });
  }
  varyK() {
    return this.knob('vary', 1, 0, 2, {
      label: 'Every swing differs (0 = all the same)',
      unit: '×',
      step: 0.05,
    });
  }
  sparkK() {
    return this.knob('sparks', 1, 0, 3, { label: 'Sparks', unit: '×', step: 0.05 });
  }
  glintK() {
    return this.knob('glint', 1, 0, 3, { label: 'Glint size', unit: '×', step: 0.05 });
  }
  cSizeK() {
    return this.knob('cSize', 1, 0.2, 1.5, {
      label: 'Crescent size (the drawing; the reach stays)',
      unit: '×',
      step: 0.01,
    });
  }
  dissT() {
    return this.knob('dissolve', 0.6, 0.05, 2, {
      label: 'Crescents dissipate over',
      unit: 's',
      step: 0.01,
    });
  }
  dustK() {
    return this.knob('dust', 1, 0, 3, {
      label: 'Dust left as they dissipate',
      unit: '×',
      step: 0.05,
    });
  }

  /** One of three, never the same twice running; the middle one when "Every swing differs" is 0. */
  pick3() {
    if (this.varyK() <= 0) return 1;
    let c: number;
    do c = Math.floor(this.R() * 3) % 3;
    while (c === this.lastCurve);
    this.lastCurve = c;
    return c;
  }
  /** 1 give or take k, scaled by "Every swing differs". */
  jit(k: number) {
    return 1 + (this.R() * 2 - 1) * k * Math.min(2, this.varyK());
  }
  /**
   * The base's dissipation: the light left at v along a crescent that has broken up by u (1 whole, 0 gone), a
   * threshold subtracted through seeded noise, `bias` how late this place goes (the horns first, the apex last).
   */
  dis(v: number, u: number, seed: number, bias: number) {
    if (u <= 0) return 1;
    const nz = (x: number, sd: number) => {
      const i = Math.floor(x);
      const f = x - i;
      const a0 = hash(i, sd);
      const a1 = hash(i + 1, sd);
      return a0 + (a1 - a0) * f * f * (3 - 2 * f);
    };
    const sd = 31 + seed;
    const n = 0.6 * nz(v * 7, sd) + 0.4 * nz(v * 19, sd + 26);
    return clamp((n * 0.6 + bias * 0.4 - (u * 1.25 - 0.2)) / 0.12);
  }

  /** The forming: 0 to 1 over the windup while this art's form (or its string, `basic`) is held; −1 when not. */
  gather(): { q: number; basic: boolean } {
    const c = this.fighter.cast;
    if (!c || c.art !== ID || !this.fighter.alive) return { q: -1, basic: false };
    return { q: clamp(c.t / Math.max(0.01, c.windup)), basic: c.basic !== undefined };
  }
  /** The side the coming cut leans to: the string's left cut then right; the form's the other way from its last. */
  nextBow() {
    const c = this.fighter.cast;
    if (c && c.basic !== undefined) return c.basic % 2 === 0 ? -1 : 1;
    return -this.formBow;
  }
  private hand(): Vec {
    const l = this.loc();
    const f = this.facing();
    const s = this.big('size');
    return {
      x: l.x + (fcos(f) * HAND_ALONG - fsin(f) * HAND_ACROSS) * s,
      y: l.y + (fsin(f) * HAND_ALONG + fcos(f) * HAND_ACROSS) * s,
    };
  }
  /**
   * A point u of the way from the grip (0) to the point (1) of the blade in the hand: Iron Edge's blade at rest, which
   * Iron Edge's look draws for every sword art (scene.ts), so this look lights it and does not draw a second one.
   */
  bladeAt(u: number) {
    const h = this.hand();
    const a = this.facing() + REST;
    const L = BLADE_L * this.big('size');
    return { x: h.x + fcos(a) * L * u, y: h.y + fsin(a) * L * u, a, L };
  }
  private mine(b: RtBody | undefined, part: number): b is RtBody {
    return !!b && b.active && b.art === ID && b.owner === this.fi && b.part === part;
  }

  onEvent(e: RtEvent) {
    if (e.kind === 'release' && e.art === ID && e.fighter === this.fi) {
      const b = this.w.fight.bodies[e.body];
      if (b) this.cutStarts(e.body, b, toDeg(e.angle));
    } else if (e.kind === 'throw' && e.art === ID && e.fighter === this.fi) {
      const b = this.w.fight.bodies[e.body];
      if (b) this.thrown(e.body, b);
    } else if (e.kind === 'hit' && e.art === ID && e.by === this.fi) {
      const tgt = this.w.target(e.fighter);
      const at = { x: e.x * U, y: e.y * U };
      // the cut's or the crescent's: whichever of this look's is nearest the place
      let best = Infinity;
      let wave = true;
      let basic = false;
      for (const c of this.cuts) {
        if (c.done && c.t - c.tStop > 0.1) continue;
        const d = Math.hypot(
          c.x0 + fcos(c.ang) * c.len * c.v - at.x,
          c.y0 + fsin(c.ang) * c.len * c.v - at.y,
        );
        if (d < best) {
          best = d;
          wave = false;
          basic = c.basic;
        }
      }
      for (const k of this.waves) {
        if (k.gone > 0.1) continue;
        const d = Math.hypot(k.x - at.x, k.y - at.y);
        if (d < best) {
          best = d;
          wave = true;
        }
      }
      if (wave) {
        const k = this.waves.find((w) => w.gone <= 0.1 && Math.hypot(w.x - at.x, w.y - at.y) <= best + 1e-6);
        if (k) k.hits++;
      }
      this.landLook(tgt, at, toDeg(e.angle), wave ? 1 : basic ? 0.6 : 0.8);
    }
  }

  /** The chop begins (the rules' cut is loosed): the glint snaps at the point, a few sparks, the cut sets off. */
  cutStarts(slot: number, b: RtBody, aim: number) {
    const tip = this.bladeAt(1);
    const L = this.big('launch') * this.big('size');
    const z = this.big('size');
    const bow = b.tilt < 0 ? -1 : 1;
    if (!b.basic) this.formBow = bow;
    this.lastBow = bow;
    const ox = (fcos(aim) * RT_BODY.radius) * U;
    const oy = (fsin(aim) * RT_BODY.radius) * U;
    this.cuts.push({
      slot,
      t: 0,
      x0: b.x * U - ox,
      y0: b.y * U - oy,
      ang: aim,
      len: (b.reach + RT_BODY.radius) * U,
      v: RT_BODY.radius / (b.reach + RT_BODY.radius),
      done: false,
      tStop: 0,
      bow,
      W:
        4.5 *
        SHIP *
        z *
        Math.sqrt(L / Math.max(0.01, z)) *
        this.cSizeK() *
        this.jit(0.12) *
        (b.basic ? 0.7 : 1),
      k: Math.sqrt(z) * 0.6,
      seed: Math.floor(this.R() * 997),
      basic: b.basic,
      hold: this.holdT(),
      trail: this.trailT() * (b.basic ? 0.75 : 1),
    });
    const K = L * (b.basic ? 0.6 : 1);
    this.snaps.push({ x: tip.x, y: tip.y, t: 0, life: 0.18, K });
    const n = Math.round(4 * this.sparkK() * Math.min(3, this.big('launch')));
    for (let i = 0; i < n; i++)
      this.spark(
        tip.x,
        tip.y,
        aim + (this.R() - 0.5) * 60,
        (160 + this.R() * 300) * Math.sqrt(K) * SHIP,
        0.14 + this.R() * 0.2,
        3,
        0.5,
      );
    this.shake(0.8 * Math.sqrt(K), 0.12);
  }
  /** The crescent is thrown on from where the cut ended: it takes this swing's make. */
  thrown(slot: number, b: RtBody) {
    this.waves.push({
      slot,
      x: b.x * U,
      y: b.y * U,
      hd: toDeg(Math.atan2(b.vy, b.vx)),
      vx: b.vx * U,
      vy: b.vy * U,
      half: (b.width / 2) * U * this.cSizeK(),
      f: 0,
      ft: 0,
      tilt: b.tilt < 0 ? -1 : 1,
      seed: Math.floor(this.R() * 997),
      depth: DEPTH[this.pick3()]! * this.jit(0.12),
      wK: this.jit(0.15),
      gone: -1,
      hits: 0,
      nm: 0,
      nd: 0,
    });
  }
  spark(x: number, y: number, a: number, sp: number, life: number, drag: number, w: number) {
    this.sparks.push({ x, y, vx: fcos(a) * sp, vy: fsin(a) * sp, age: 0, life, drag, w });
  }
  mote(x: number, y: number, dir: number, spread: number, sp: number, life: number, s: number) {
    const a = dir + (this.R() * 2 - 1) * spread;
    this.motes.push({
      x,
      y,
      vx: fcos(a) * sp,
      vy: fsin(a) * sp,
      t: 0,
      life,
      ph: this.R() * 6.28,
      s,
    });
  }
  /**
   * The hit, apart from the damage: a crescent flashed across the blow, a four-point glint, pale motes drifting off,
   * a few sparks, and a pale crescent left glowing on the foe. S: the cut's hits a little smaller, the string's less.
   */
  landLook(tgt: Target, at: Vec, blow: number, S: number) {
    const Kh = this.big('hit') * this.big('size') * S;
    const k = Math.sqrt(Kh);
    const bow = this.lastBow;
    const len = MARK_LEN * k;
    const tl = tgt.getLocation();
    const dx = at.x - tl.x;
    const dy = at.y - tl.y;
    const back = (-tgt.getFacing() * Math.PI) / 180;
    const lx = dx * Math.cos(back) - dy * Math.sin(back);
    const ly = dx * Math.sin(back) + dy * Math.cos(back);
    const la = blow + 90 + bow * 11 - tgt.getFacing();
    const seed = Math.floor(this.R() * 97);
    this.marks.push({ scar: false, tgt, lx, ly, la, t: 0, life: 0.32, len: len * 1.1, k, seed });
    this.marks = this.marks.filter((m) => !(m.scar && m.tgt === tgt)); // one crescent left on a foe, the newest
    if (!tgt.air)
      this.marks.push({
        scar: true,
        tgt,
        lx,
        ly,
        la,
        t: 0,
        life: 0.6 * this.big('linger'),
        len: len * 0.95,
        k,
        seed,
      });
    this.stars.push({ x: at.x, y: at.y, t: 0, life: 0.24, k });
    for (let i = 0; i < Math.round(24 * this.moteK() * Math.min(1, S)); i++)
      this.mote(
        at.x + (this.R() - 0.5) * len * 0.7 * fcos(blow),
        at.y + (this.R() - 0.5) * len * 0.7 * fsin(blow),
        blow,
        110,
        (16 + this.R() * 70) * k * SHIP,
        (0.35 + this.R() * 0.25) * this.big('linger'),
        (3 + this.R() * 3) * k * SHIP,
      );
    for (let i = 0; i < Math.round(5 * this.sparkK() * Math.min(3, this.big('hit'))); i++)
      this.spark(
        at.x,
        at.y,
        blow + (this.R() - 0.5) * 100,
        (150 + this.R() * 340) * k * SHIP,
        0.2 + this.R() * 0.3,
        2.6,
        0.6,
      );
    this.kit.strike(tgt, at, blow, 0.4 * S);
    this.shake(2.0 * k, 0.24);
  }

  step(amount: number) {
    this.clk += amount;
    const g = this.gather();
    const bodies = this.w.fight.bodies;
    // the chops follow the rules' cuts; one ends when its body does
    for (const c of this.cuts) {
      c.t += amount;
      if (c.done) continue;
      const b = bodies[c.slot];
      if (this.mine(b, 0)) {
        const along = (b.x * U - c.x0) * fcos(c.ang) + (b.y * U - c.y0) * fsin(c.ang);
        c.v = clamp(along / c.len);
      } else {
        c.done = true;
        c.tStop = c.t;
        this.cutEnds(c);
      }
    }
    this.cuts = this.cuts.filter((c) => !c.done || c.t - c.tStop < c.hold + c.trail + 0.35);
    // the crescents follow the rules' waves; then drift on, slowing, and break up
    const D = this.dissT();
    for (const k of this.waves) {
      if (k.gone < 0) {
        const b = bodies[k.slot];
        if (this.mine(b, 1)) {
          k.x = b.x * U;
          k.y = b.y * U;
          k.vx = b.vx * U;
          k.vy = b.vy * U;
          k.f = clamp(b.t / Math.max(0.01, b.life));
          k.ft += amount;
        } else {
          k.gone = 0;
          if (k.hits === 0) {
            // one that flew out having cut nothing ends in its own hit, played in the air (every shot that misses)
            this.landLook(air(k.x, k.y, k.hd), { x: k.x, y: k.y }, k.hd, 0.7);
          }
        }
      } else {
        k.gone += amount;
        const slow = 0.55 * Math.exp(-7 * k.gone);
        k.x += k.vx * slow * amount;
        k.y += k.vy * slow * amount;
        // dust left where it breaks up, drifting on the way it flew
        const u = k.gone / D;
        while (k.nd < Math.floor(k.gone * 70 * this.dustK()) && u < 0.92) {
          k.nd++;
          const v = this.R();
          if (this.dis(v, u, k.seed, Math.sin(Math.PI * v)) > 0.9) continue;
          const p = this.wavePoint(k, v);
          const sp = Math.hypot(k.vx, k.vy) * (0.1 + 0.25 * this.R());
          const ang = k.hd + (this.R() - 0.5) * 50;
          this.flecks.push({
            x: p[0],
            y: p[1],
            vx: fcos(ang) * sp,
            vy: fsin(ang) * sp,
            age: 0,
            life: 0.25 + this.R() * 0.4,
            drag: 2.2,
            w: 0,
            s: 1.1,
            col: this.R() < 0.5 ? T[2]! : T[3]!,
          });
        }
      }
      // pale motes drift off behind it while it flies
      if (k.gone < 0)
        while (k.nm < Math.floor(k.ft * 26 * this.moteK())) {
          k.nm++;
          const p = this.wavePoint(k, this.R());
          this.mote(
            p[0],
            p[1],
            k.hd + 180,
            50,
            (10 + this.R() * 40) * SHIP,
            0.15 + this.R() * 0.15,
            (1.8 + this.R() * 1.6) * SHIP * Math.sqrt(this.big('size')),
          );
        }
    }
    this.waves = this.waves.filter((k) => k.gone < D);
    // the forming's kit and every thrown piece
    const fq = g.basic ? -1 : g.q;
    this.kit.formStep(amount, Math.max(0, fq), fq > 0, 0.7);
    this.kit.step(amount);
    for (const list of [this.sparks, this.flecks]) {
      for (const p of list) {
        p.age += amount;
        p.x += p.vx * amount;
        p.y += p.vy * amount;
        const k = Math.max(0, 1 - p.drag * amount);
        p.vx *= k;
        p.vy *= k;
      }
    }
    this.sparks = this.sparks.filter((p) => p.life > p.age);
    this.flecks = this.flecks.filter((p) => p.life > p.age);
    for (const s of this.snaps) s.t += amount;
    this.snaps = this.snaps.filter((s) => s.t < s.life);
    for (const s of this.stars) s.t += amount;
    this.stars = this.stars.filter((s) => s.t < s.life);
    for (const m of this.motes) m.t += amount;
    this.motes = this.motes.filter((m) => m.t < m.life);
    for (const m of this.marks) m.t += amount;
    this.marks = this.marks.filter((m) => m.t < m.life && m.tgt.isAlive());
  }
  /** The chop stops at its reach: a couple of sparks off its end the way it went. */
  cutEnds(c: Cut) {
    const x = c.x0 + fcos(c.ang) * c.len * c.v;
    const y = c.y0 + fsin(c.ang) * c.len * c.v;
    for (let i = 0; i < Math.round(3 * this.sparkK()); i++)
      this.spark(
        x,
        y,
        c.ang + (this.R() - 0.5) * 40,
        (200 + this.R() * 300) * SHIP * Math.sqrt(this.big('size')),
        0.1 + this.R() * 0.15,
        2.4,
        0.5,
      );
  }

  busy() {
    return (
      this.gather().q >= 0 ||
      this.cuts.length > 0 ||
      this.waves.length > 0 ||
      this.marks.length > 0 ||
      this.motes.length > 0 ||
      this.sparks.length > 0 ||
      this.kit.busy()
    );
  }

  // ── the crescent's shape ──
  /** Its make now: the axis across its flight (leaning by its tilt), half its length, its bow, its thickness. */
  private waveShape(k: Wave) {
    const u = k.gone < 0 ? 0 : clamp(k.gone / this.dissT());
    const wax = smooth(clamp(k.f / this.waxK()));
    const z = Math.sqrt(this.big('size'));
    const lean = k.tilt * 18 * Math.min(1.5, this.varyK());
    const ang = k.hd + 90 + lean;
    const half = k.half;
    const sag = half * 0.3 * k.depth * this.bowK();
    // the Studio's 9 u at its 55 u half length, drawn in proportion to the rules' front (never under a hairline)
    const full = this.moonW() * 0.9 * k.wK * (half / 55) * 1.3;
    const W = (0.8 + Math.max(0, full - 0.8) * wax) * (1 - 0.5 * u);
    // its middle sits a little behind the leading edge, so the crescent's mass is on the rules' front
    const cx = k.x - fcos(k.hd) * sag * 0.5;
    const cy = k.y - fsin(k.hd) * sag * 0.5;
    return { u, wax, z, ang, half, sag, W, cx, cy };
  }
  /** A place v along crescent k's razor. */
  private wavePoint(k: Wave, v: number): Pt {
    const s = this.waveShape(k);
    const x = -s.half + 2 * s.half * v;
    const y = -s.sag * (1 - (2 * v - 1) * (2 * v - 1));
    const c = fcos(s.ang);
    const sn = fsin(s.ang);
    return [s.cx + c * x - sn * y, s.cy + sn * x + c * y];
  }

  // ── drawing ──
  /** A thread of moonlight along the blade that fattens into a slim crescent; the glint at the point. */
  drawForming(a: number) {
    const { q, basic } = this.gather();
    if (q <= 0) return;
    const Kg = this.big('gather') * this.big('size');
    const sk = Math.sqrt(Kg);
    const tip = this.bladeAt(1);
    if (basic) {
      // the string's quick windup: a glint at the point and the edge lit, no crescent
      glint4(tip.x, tip.y, 5 * this.glintK() * Kg * M.out(q), 1.2 * sk, a * 0.7);
      return;
    }
    const mid = this.bladeAt(0.5);
    const wax = 0.2 + 0.8 * M.inout(q); // a thread from the first moment (never blank), fattening
    const bm = this.bladeAt(0.6);
    M.blob(bm.x, bm.y, (22 + 14 * q) * sk * 0.8, (13 + 8 * q) * sk * 0.8, bm.a, T[2]!, a * 0.5 * (0.5 + 0.5 * q));
    const bow = this.nextBow();
    M.blob(mid.x, mid.y, mid.L * 1.9, (10 + 16 * wax) * sk * 0.6, mid.a, T[4]!, a * 0.22 * (0.35 + 0.65 * q));
    glowOn();
    lune(mid.x, mid.y, mid.a, mid.L * (0.35 + 0.3 * wax), 0, (0.6 + 5 * wax) * sk, bow, {
      a: a * (0.75 + 0.25 * q),
      seed: 7,
      strokes: wax > 0.5 ? 3 : 0,
      belly: 1.1,
      px: 0.5,
    });
    glowOff();
    const primed = q >= 1 ? 1 : 0;
    this.kit.formDraw(tip.x, tip.y, q, primed, 0.7, a);
    const grow =
      q < 0.85 ? 0.15 + 0.6 * M.ramp(q / 0.85, 1.6) : 0.75 + 0.25 * outBack((q - 0.85) / 0.15);
    const breathe = primed ? 1 + 0.12 * Math.sin(this.clk * 26) : 1 + 0.06 * Math.sin(this.clk * 40);
    glint4(tip.x, tip.y, 10 * this.glintK() * Kg * grow * breathe, 1.7 * sk, a * (0.5 + 0.5 * q));
  }
  /** The chops: a slim, nearly straight streak from the cultivator out to the reach, eaten by its tail. */
  drawCuts(a: number) {
    for (const s of this.cuts) {
      const te = s.tStop + s.hold;
      const tl = !s.done
        ? 0
        : s.t > te
          ? 0.06 + 0.94 * smooth((s.t - te) / s.trail)
          : 0.06 * clamp((s.t - s.tStop) / Math.max(0.01, s.hold));
      const vH = Math.min(1, s.v);
      const vT = vH * tl;
      const age = s.done ? clamp((s.t - s.tStop) / (s.hold + s.trail)) : 0;
      const sk = Math.sqrt(s.k);
      const c = fcos(s.ang);
      const sn = fsin(s.ang);
      const cx = s.x0 + c * s.len * 0.5;
      const cy = s.y0 + sn * s.len * 0.5;
      const on = (v: number): Pt => {
        const x = -s.len * 0.5 + s.len * v;
        return [cx + c * x, cy + sn * x];
      };
      if (tl > 0) {
        // the line it cut, left a moment
        const pts: Pt[] = [];
        const n = Math.max(2, Math.round(30 * vT));
        for (let i = 0; i <= n; i++) pts.push(on((vT * i) / n));
        M.line(pts, 1.0 * sk, T[5]!, a * 0.7 * (1 - clamp((s.t - te) / (s.trail + 0.3))), false);
      }
      if (vH - vT < 0.02 || tl >= 1) continue;
      const al = a * clamp((1 - tl) * 2.2) * (s.basic ? 0.8 : 1);
      const hp = on(vH);
      const mp = on(vT + (vH - vT) * 0.55);
      M.blob(mp[0], mp[1], s.len * (vH - vT) * 1.2, 34 * sk * SHIP, s.ang, T[4]!, al * 0.2 * (1 - age));
      M.blob(hp[0], hp[1], 100 * s.k * SHIP, 100 * s.k * SHIP, 0, T[4]!, a * 0.26 * Math.max(0, 1 - s.t / 0.3));
      glowOn();
      lune(cx, cy, s.ang, s.len * 0.5, 0, s.W * (1 - 0.5 * tl), s.bow, {
        a: al,
        v0: vT,
        v1: vH,
        belly: 1.6,
        age,
        seed: s.seed,
        strokes: s.basic ? 0 : this.strokeN(),
        px: 0.4,
      });
      glowOff();
      // a sheen running down the razor to the end while it is drawn out and hangs
      const vs = s.done ? 0.85 + 0.15 * clamp((s.t - s.tStop) / Math.max(0.01, s.hold)) : 0.85 * vH;
      const gp = on(vT + (vH - vT) * (0.15 + 0.85 * vs));
      if (vs < 1) M.blob(gp[0], gp[1], 50 * s.k * SHIP, 6 * sk * SHIP, s.ang, WHITE, al * 0.8 * Math.sin(Math.PI * vs));
    }
  }
  /** The crescents: across their flight, razor leading, needle horns swept back, leaning by turns. */
  drawWaves(a: number) {
    for (const k of this.waves) {
      const s = this.waveShape(k);
      const al = a * (1 - smooth((s.u - 0.55) / 0.45)); // it dissipates when its cutting is done, never just gone
      if (al <= 0.003) continue;
      M.blob(k.x, k.y, s.half * 2.4, (10 + s.W * 2) * s.z, s.ang, T[4]!, al * 0.28);
      glowOn();
      lune(s.cx, s.cy, s.ang, s.half, s.sag, s.W, -1, {
        a: al,
        belly: 1 + k.tilt * 0.3 * Math.min(1.5, this.varyK()),
        age: s.u * 0.6,
        seed: k.seed,
        strokes: s.wax > 0.4 ? this.strokeN() : 0,
        sharp: 1.25,
        px: 0.5,
        fade: s.u > 0 ? (v) => this.dis(v, s.u, k.seed, Math.sin(Math.PI * v)) : undefined,
      });
      glowOff();
      // a glint on its leading edge, flaring as it leaves
      if (s.u < 0.6) {
        const p = this.wavePoint(k, 0.5);
        const flare = k.ft < 0.2 ? outBack(k.ft / 0.06) * (1 - k.ft / 0.2) : 0;
        glint4(
          p[0],
          p[1],
          (2.5 + 2 * s.wax + 7 * flare) * this.glintK() * s.z * (1 + 0.25 * Math.sin(k.ft * 34)),
          1.0 * s.z,
          al * 0.85 * (1 - s.u / 0.6),
        );
      }
    }
  }
  drawSnaps(a: number) {
    for (const f of this.snaps) {
      const u = clamp(f.t / f.life);
      const sk = Math.sqrt(f.K);
      glint4(f.x, f.y, 12 * SHIP * this.glintK() * f.K * (1 + 0.9 * M.out(u)), 2 * sk * (1 - u), a * (1 - u));
      M.blob(f.x, f.y, 20 * SHIP * f.K, 20 * SHIP * f.K, 0, WHITE, a * Math.max(0, 1 - f.t / 0.08));
      const r = 44 * SHIP * f.K * (0.6 + 0.4 * M.out(u));
      M.blob(f.x, f.y, r, r, 0, T[2]!, a * 0.4 * (1 - u));
    }
  }
  drawStars(a: number) {
    for (const f of this.stars) {
      const u = clamp(f.t / f.life);
      glint4(f.x, f.y, 17 * SHIP * f.k * this.glintK() * outBack(f.t / 0.05) * (1 - u), 1.9 * Math.sqrt(f.k), a);
      M.blob(f.x, f.y, 120 * SHIP * f.k, 120 * SHIP * f.k, 0, T[3]!, a * 0.2 * Math.exp(-f.t / 0.06));
    }
  }
  drawMotes(a: number) {
    for (const f of this.motes) {
      const u = clamp(f.t / f.life);
      const d = (1 - Math.exp(-1.6 * f.t)) / 1.6;
      const x = f.x + f.vx * d;
      const y = f.y + f.vy * d;
      const tw = 0.55 + 0.45 * Math.sin(f.t * 20 + f.ph);
      const al = a * (1 - u) * Math.min(1, f.t * 20);
      M.blob(x, y, f.s * 3.4, f.s * 3.4, 0, T[3]!, al * 0.3);
      M.blob(x, y, f.s, f.s, 0, T[1]!, al * tw);
    }
  }
  /** The crescents on the foe: the flash across the blow, and the pale one left glowing (drawn under the figures). */
  drawMarks(a: number, scar: boolean) {
    for (const f of this.marks) {
      if (f.scar !== scar || !f.tgt.isAlive()) continue;
      const tl = f.tgt.getLocation();
      const fr = (f.tgt.getFacing() * Math.PI) / 180;
      const x0 = tl.x + f.lx * Math.cos(fr) - f.ly * Math.sin(fr);
      const y0 = tl.y + f.lx * Math.sin(fr) + f.ly * Math.cos(fr);
      const ang = f.la + f.tgt.getFacing();
      const half = f.len * 0.5;
      const sag = f.len * 0.16;
      const oy = sag * 0.5; // so the crescent's middle sits on the place
      const cx = x0 - fsin(ang) * oy;
      const cy = y0 + fcos(ang) * oy;
      const u = clamp(f.t / f.life);
      if (!scar) {
        const pop = 1 + Math.max(0, 1 - f.t / 0.08);
        const al = a * (f.t > 0.05 ? Math.max(0, 1 - (f.t - 0.05) / (f.life - 0.05)) : 1);
        M.blob(x0, y0, f.len * 1.3, 40 * SHIP * f.k, ang, T[4]!, al * 0.2);
        glowOn();
        lune(cx, cy, ang, half, sag, 4.5 * SHIP * 1.2 * f.k * pop, -1, {
          a: al * 0.85,
          v1: clamp(f.t / 0.035),
          belly: 1.2,
          seed: f.seed,
          strokes: 3,
          hot: true,
          px: 0.5,
        });
        glowOff();
      } else {
        const fade = 1 - smooth((u - 0.5) / 0.5);
        const al = a * Math.pow(1 - u, 0.6) * fade;
        M.blob(x0, y0, f.len * 1.4, 30 * SHIP * f.k, ang, T[4]!, al * 0.28);
        glowOn();
        lune(cx, cy, ang, half * 0.92, sag, (5 - 2.5 * u) * SHIP * 1.2 * f.k, -1, {
          a: al * 0.65,
          belly: 1.2,
          seed: f.seed,
          strokes: 2,
          age: 0.25 + 0.75 * u,
          px: 0.5,
        });
        glowOff();
      }
    }
  }
  drawSparks(a: number) {
    for (const p of this.sparks) {
      const u = p.age / p.life;
      const sp = Math.hypot(p.vx, p.vy);
      const L = Math.min(18, 2 + sp * 0.03);
      const ux = p.vx / (sp || 1);
      const uy = p.vy / (sp || 1);
      const col = u < 0.4 ? SPARK[0]! : u < 0.7 ? SPARK[1]! : SPARK[2]!;
      M.seg(p.x - ux * L, p.y - uy * L, p.x, p.y, p.w, col, a * (1 - u * 0.6), u < 0.3);
    }
  }
  drawFlecks(a: number) {
    for (const p of this.flecks) {
      const u = p.age / p.life;
      const sp = Math.hypot(p.vx, p.vy);
      const L = Math.min(16, 2 + sp * 0.05);
      const ux = p.vx / (sp || 1);
      const uy = p.vy / (sp || 1);
      M.seg(p.x - ux * L, p.y - uy * L, p.x, p.y, p.s!, p.col!, a * (1 - u) * 0.8, false);
    }
  }
  draw(a: number, below: boolean) {
    if (below) {
      this.drawMarks(a, true);
      return;
    }
    this.drawCuts(a);
    this.drawWaves(a);
    this.drawFlecks(a);
    this.drawMarks(a, false);
    this.drawMotes(a);
    this.drawStars(a);
    this.kit.draw(a);
    this.drawSparks(a);
    this.drawForming(a);
    this.drawSnaps(a);
  }
}
