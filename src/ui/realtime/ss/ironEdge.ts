// Iron Edge Sword, "the steel cut" (jlaxionships docs/atlas/fam_style_held_iron_edge.js, look D, settled by Jan
// on 2026-11-15: "YESSS THAT LOOKS GOOD"), brought over line for line as the real-time crescent's look (plan.md,
// R1; Jan's pick). What it draws:
//   - the forming: the edge whitens from the grip to the point, the kit's motes curl in, and the glint at the tip
//     is born small, grows with an overshoot and breathes while the blade is held back;
//   - the cut: a tilted swing, so from above an ellipse; the crescent starts thin beside the cultivator, whips out
//     along the aim and ends in a sharp horn past it, a bundle of steel strokes under a white-hot razor edge,
//     left hanging where it was cut, the tail eating it slowly and a thin cold line left on its path;
//   - every swing its own cut (Jan: "I dont want each slash to be the same"): forehand then backhand by turns,
//     one of his three curvatures and never the same twice running, its roll, reach round and width jittered;
//   - the hit, when the head sweeps over the foe: the cut's line flashed across it, few heavy shards of steel
//     light thrown out the far side, sparks, embers of the cut, the kit's strike, and the gash cooling from
//     white through orange to a dull red. No rings: it is a cut (hard rule 11).
// The Studio's arm rig is not brought over: the blade here is drawn back over the forming, sweeps with the cut's
// head and settles back after it. The cut's reach is the rules' (the crescent's reach with its hold), and the
// crescent keeps its Studio proportions at that reach.
import { RT_ARTS, RT_BODY, type RtArt } from '../../../content/realtime.ts';
import type { RtEvent } from '../../../core/realtime/fight.ts';
import { Color, DETAIL, GL11, U, type Vec } from './engine.ts';
import { M, clamp, fcos, fsin, hash, outBack, outExpo, smooth, toDeg, type Pt } from './motion.ts';
import { Kit } from './fxkit.ts';
import { Look, type LookWorld, type Target } from './look.ts';

const C = (r: number, g: number, b: number, a = 255) => new Color(r, g, b, a);
const WHITE = Color.WHITE;
const HOT = C(232, 241, 255);
const PALE = C(184, 201, 232);
const TINT = C(140, 168, 206);
const SPARK = [C(255, 243, 166), C(255, 226, 107), C(255, 138, 42)];
const GASH = [
  WHITE,
  C(255, 243, 166),
  C(255, 194, 61),
  C(255, 138, 42),
  C(190, 70, 38),
  C(110, 40, 30),
];
const STEEL = {
  white: WHITE,
  hot: HOT,
  pale: PALE,
  tint: TINT,
  deep: C(62, 88, 135),
  smoke: C(90, 96, 110, 150),
  grit: C(190, 200, 215, 160),
};
const BLADE = C(196, 210, 232);
const BLADE_DARK = C(70, 82, 104);

// JlaxHeldSword's slash marks: length MARK_MIN..MARK_MAX, opened in MARK_DRAW s, MARK_POP s of extra thickness.
const MARK_MIN = 70;
const MARK_MAX = 150;
const MARK_DRAW = 0.03;
const MARK_CORE = 5;
const MARK_GLOW = 22;
const MARK_POP = 0.08;

/** A four-armed glint: arm length L, thin arms, a white heart. */
function glint(x: number, y: number, L: number, w: number, a: number) {
  if (L <= 0.5 || a <= 0.003) return;
  M.blob(x, y, L * 2.6, L * 2.6, 0, TINT, a * 0.35);
  M.blob(x, y, L * 2.2, w, 0, HOT, a);
  M.blob(x, y, L * 2.2, w, 90, HOT, a);
  M.blob(x, y, L * 1.1, w * 0.7, 45, PALE, a * 0.7);
  M.blob(x, y, L * 1.1, w * 0.7, 135, PALE, a * 0.7);
  M.blob(x, y, L * 0.7, L * 0.7, 0, WHITE, a);
}

// ── the cut's shape ──
/** slash.ts's comma: a needle tail, fat at 73%. */
const prof = (v: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(v), 2.2))), 0.6);
const TONE = [
  WHITE,
  C(232, 241, 255),
  C(196, 210, 232),
  C(150, 170, 202),
  C(104, 124, 160),
  C(66, 84, 120),
  C(40, 52, 82),
  C(24, 31, 52),
];
const tone = (i: number) => TONE[Math.max(0, Math.min(TONE.length - 1, Math.round(i)))]!;
const EMBER = [C(255, 250, 230), C(255, 226, 107), C(255, 150, 50), C(210, 80, 35), C(120, 40, 28)];
/** Jan's three curvatures: [squash against the knob's, degrees to one side where it starts, degrees past the aim where its horn ends, width]. */
const CURVES: readonly [number, number, number, number][] = [
  [1.36, 114, 33, 0.86],
  [1, 105, 38, 1],
  [0.7, 96, 45, 1.14],
];

interface Cut {
  t: number;
  h: number;
  nf: number;
  sign: number;
  cx: number;
  cy: number;
  base: number;
  a: number;
  b: number;
  th0: number;
  th1: number;
  ua: number;
  W: number;
  k: number;
  sw: number;
  hold: number;
  trail: number;
  seed: number;
  L: number;
}
/** A point of cut s: u along its arc (0 the tail's start, 1 the horn), d units in toward the cultivator from its outer edge. */
function cPt(s: Cut, u: number, d: number): Pt {
  const th = s.th0 - (s.th0 + s.th1) * u;
  const x = s.a * fcos(th);
  const y = s.b * fsin(th);
  const r = Math.hypot(x, y) || 1;
  const k = 1 - d / r;
  const lx = x * k;
  const ly = -s.sign * y * k;
  const cb = fcos(s.base);
  const sb = fsin(s.base);
  return [s.cx + lx * cb - ly * sb, s.cy + lx * sb + ly * cb];
}
/** The way the blade is going at u, in world degrees. */
function cDir(s: Cut, u: number) {
  const th = s.th0 - (s.th0 + s.th1) * u;
  return s.base + toDeg(Math.atan2(s.sign * s.b * fcos(th), s.a * fsin(th)));
}
/** Where along cut s's arc the world point (x, y) lies. */
function cArc(s: Cut, x: number, y: number) {
  const dx = x - s.cx;
  const dy = y - s.cy;
  const cb = fcos(s.base);
  const sb = fsin(s.base);
  const lx = dx * cb + dy * sb;
  const ly = (-dx * sb + dy * cb) / -s.sign;
  return clamp((s.th0 - toDeg(Math.atan2(ly / s.b, lx / s.a))) / (s.th0 + s.th1));
}
// ── light (additive, soft-edged) ──
function glowOn() {
  GL11.glDisable(GL11.GL_TEXTURE_2D);
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE);
}
function glowOff() {
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
  GL11.glEnable(GL11.GL_TEXTURE_2D);
}
/** The strip between edges A[i] and B[i], its light aA along A and aB along B, each point's scaled by fa[i]. */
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
/** A soft ribbon: bright along its spine Cn, nothing at its edges L and Rr. */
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
/** A shard of light from (bx, by) to its tip: brightest on its spine near the base, nothing at its shoulders and tip. */
function shard(bx: number, by: number, tx: number, ty: number, w: number, col: Color, a: number) {
  if (a <= 0.003) return;
  const dx = tx - bx;
  const dy = ty - by;
  const L = Math.hypot(dx, dy) || 1;
  const nx = (-dy / L) * w;
  const ny = (dx / L) * w;
  const mx = bx + dx * 0.26;
  const my = by + dy * 0.26;
  const r = col.r / 255;
  const g = col.g / 255;
  const b = col.b / 255;
  const k = clamp(a);
  GL11.glBegin(GL11.GL_TRIANGLE_FAN);
  GL11.glColor4f(r, g, b, k);
  GL11.glVertex2f(mx, my);
  GL11.glColor4f(r, g, b, k * 0.55);
  GL11.glVertex2f(bx, by);
  GL11.glColor4f(r, g, b, 0);
  GL11.glVertex2f(mx + nx, my + ny);
  GL11.glColor4f(r, g, b, 0);
  GL11.glVertex2f(tx, ty);
  GL11.glColor4f(r, g, b, 0);
  GL11.glVertex2f(mx - nx, my - ny);
  GL11.glColor4f(r, g, b, k * 0.55);
  GL11.glVertex2f(bx, by);
  GL11.glEnd();
}
/** JlaxHeldSword.streak: a slash mark of light opening along (ux, uy). */
function streak(
  cx: number,
  cy: number,
  ux: number,
  uy: number,
  len: number,
  drawn: number,
  width: number,
  r: number,
  g: number,
  b: number,
  alpha: number,
) {
  const half = len / 2;
  const from = -half;
  const to = -half + len * drawn;
  const mid = (from + to) / 2;
  const w = (width / 2) * drawn;
  const nx = -uy;
  const ny = ux;
  GL11.glBegin(GL11.GL_TRIANGLE_FAN);
  GL11.glColor4f(r, g, b, alpha);
  GL11.glVertex2f(cx + ux * mid, cy + uy * mid);
  GL11.glColor4f(r, g, b, alpha * 0.6);
  GL11.glVertex2f(cx + ux * from, cy + uy * from);
  GL11.glColor4f(r, g, b, 0);
  GL11.glVertex2f(cx + ux * mid + nx * w, cy + uy * mid + ny * w);
  GL11.glColor4f(r, g, b, alpha * 0.6);
  GL11.glVertex2f(cx + ux * to, cy + uy * to);
  GL11.glColor4f(r, g, b, 0);
  GL11.glVertex2f(cx + ux * mid - nx * w, cy + uy * mid - ny * w);
  GL11.glColor4f(r, g, b, alpha * 0.6);
  GL11.glVertex2f(cx + ux * from, cy + uy * from);
  GL11.glEnd();
}
const turnTo = (from: number, to: number) => {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
};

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
interface OnFoe {
  tgt: Target;
  lx: number;
  ly: number;
  la: number;
  t: number;
}
interface Flash extends OnFoe {
  len: number;
  K: number;
}
interface Gash extends OnFoe {
  life: number;
  len: number;
  seed: number;
}
interface Burst {
  x: number;
  y: number;
  t: number;
  life: number;
  K: number;
  G: number;
}
interface Splash {
  x: number;
  y: number;
  dir: number;
  spread: number;
  n: number;
  seed: number;
  t: number;
  k: number;
}
interface Chunk {
  x: number;
  y: number;
  a: number;
  sp: number;
  s: number;
  t: number;
  life: number;
}
interface Pending {
  tgt: Target;
  dx: number;
  dy: number;
  blow: number;
  wait: number;
}

/** The blade's length and where the hand holds it (u, from the body's middle: along the facing, across). */
const BLADE_L = 26;
const HAND_ALONG = 2;
const HAND_ACROSS = 7;
/**
 * The blade at rest, degrees off the facing (toward the hand's side). R4: held close, back along the right side by the
 * rig's hip (Jan: not pointed at the foe); it was 22, out in front.
 */
const REST = 150;

export class IronEdgeLook extends Look {
  private readonly kit: Kit;
  private clk = 0;
  private swingN = 0;
  private lastCurve = -1;
  private lastSign = 1;
  private cuts: Cut[] = [];
  private pending: Pending[] = [];
  private sparks: Spark[] = [];
  private flecks: Spark[] = [];
  private flashes: Flash[] = [];
  private gashes: Gash[] = [];
  private bursts: Burst[] = [];
  private splashes: Splash[] = [];
  private chunks: Chunk[] = [];
  /** The blade, degrees off the facing, and where it eases back from after a cut. */
  private bladeRel = REST;
  /** Metres from the cut's middle out to its head on the crescent's outer edge, as it sweeps. */
  private headOut = 0;
  /** Where the cut's head is on the crescent's outer edge, and the cut's middle, in the fight's metres. */
  private headAt = { x: 0, y: 0, cx: 0, cy: 0 };
  private settleFrom = REST;
  private settleT = 1;

  constructor(w: LookWorld, fi: number) {
    super(w, 'iron-edge', fi);
    this.kit = new Kit(this, STEEL);
  }

  // ── knobs: fine detail (the big sliders are the viewer's) ──
  hookW() {
    return this.knob('cutW', 40, 10, 120, { label: 'Crescent width', unit: 'u', step: 1 });
  }
  cSizeK() {
    return this.knob('cSize', 1, 0.2, 1.5, {
      label: 'Crescent size (the drawing; the reach stays)',
      unit: '×',
      step: 0.01,
    });
  }
  squash() {
    return this.knob('squash', 0.62, 0.3, 1, {
      label: 'Swing tilt (1 = a flat circle)',
      unit: '',
      step: 0.01,
    });
  }
  varyK() {
    return this.knob('vary', 1, 0, 2, {
      label: 'Every swing differs (0 = all the same)',
      unit: '×',
      step: 0.05,
    });
  }
  weightK() {
    return this.knob('weight', 2.2, 1, 4, { label: 'Swing weight', unit: '', step: 0.1 });
  }
  sweepT() {
    return this.knob('sweep', 0.1, 0.03, 0.4, { label: 'Sweep time', unit: 's', step: 0.01 });
  }
  holdT() {
    return this.knob('cHold', 0.07, 0, 0.3, { label: 'Cut hangs', unit: 's', step: 0.01 });
  }
  trailT() {
    return this.knob('trail', 0.24, 0.06, 0.8, { label: 'Tail eats it in', unit: 's', step: 0.01 });
  }
  strokeN() {
    return Math.round(
      this.knob('strokes', 16, 0, 32, { label: 'Steel strokes', unit: '', step: 1 }),
    );
  }
  glintK() {
    return this.knob('glint', 1, 0, 3, { label: 'Glint size', unit: '×', step: 0.05 });
  }
  spikeK() {
    return this.knob('spikes', 1, 0, 3, { label: 'Spike burst', unit: '×', step: 0.05 });
  }
  sparkK() {
    return this.knob('sparks', 1, 0, 3, { label: 'Sparks', unit: '×', step: 0.05 });
  }
  /** The forming's length (the Studio row's cast, 0.5 s): a held swing let go sooner is loosed half-formed. */
  formT() {
    return this.knob('form', 0.5, 0.15, 1.5, {
      label: 'Forming time (the glint and edge; the hold is the rules)',
      unit: 's',
      step: 0.05,
    });
  }

  /** How far the forming has come: 0 to 1 over formT while the crescent is held; −1 when not. */
  gatherQ() {
    const c = this.fighter.cast;
    if (!c || c.art !== 'crescent' || !this.fighter.alive) return -1;
    return clamp(c.t / this.formT());
  }
  primed() {
    return this.gatherQ() >= 1;
  }
  /** The sign the next swing will cut with (vary(): forehand then backhand by turns). */
  nextSign() {
    return this.varyK() > 0 && this.swingN % 2 ? 1 : -1;
  }
  /** R5.6: the blade floats by a 3D figure (floatSword.ts draws it there), so it is not drawn in the hand. */
  floating = false;
  /**
   * The blade's way in the world (degrees) while it is at work: drawn back as a cut forms, sweeping with the cut's
   * head (`cutting`), or easing back after; null at rest.
   */
  get swing(): {
    a: number;
    cutting: boolean;
    /** A cut forming (not one settling back after). */
    forming: boolean;
    sign: number;
    out?: number;
    head?: { x: number; y: number; cx: number; cy: number };
  } | null {
    const cur = this.cuts.length ? this.cuts[this.cuts.length - 1]! : null;
    const cutting = !!cur && cur.t < cur.sw;
    if (!cutting && this.gatherQ() < 0 && this.settleT >= 1) return null;
    return { a: this.facing() + this.bladeRel, cutting, forming: !cutting && this.gatherQ() >= 0, sign: cutting ? cur.sign : this.nextSign(), out: cutting ? this.headOut : undefined, head: cutting ? this.headAt : undefined };
  }
  /** The blade's angle off the facing in degrees (toward the hand's side), for the figure's arm (figureBody.ts). */
  get bladeAngle(): number | null {
    return this.bladeRel;
  }
  private hand(): Vec {
    // the figure's hand holds it (figureBody.ts handAt), once the figure has stepped
    const held = this.w.handOf?.(this.fi);
    if (held) return held;
    const l = this.loc();
    const f = this.facing();
    const s = this.big('size');
    return {
      x: l.x + (fcos(f) * HAND_ALONG - fsin(f) * HAND_ACROSS) * s,
      y: l.y + (fsin(f) * HAND_ALONG + fcos(f) * HAND_ACROSS) * s,
    };
  }
  /** A point u of the way from the grip (0) to the point (1) of the blade in the hand. */
  bladeAt(u: number) {
    const h = this.hand();
    const a = this.facing() + this.bladeRel;
    const L = BLADE_L * this.big('size');
    return { x: h.x + fcos(a) * L * u, y: h.y + fsin(a) * L * u, a, L };
  }
  /** The head's place along cut s's arc: it gathers speed into the aim (at 60% of the time) and slows as it bites. */
  headF(s: Cut, p: number) {
    const k = this.weightK();
    const pm = 0.6;
    const sm = s.ua;
    p = clamp(p);
    return pm > p
      ? sm * Math.pow(p / pm, k)
      : sm + (1 - sm) * (1 - Math.pow(1 - (p - pm) / (1 - pm), 2.4));
  }
  /** This swing's own cut: forehand then backhand by turns; one of his three curvatures, never twice running. */
  vary() {
    const V = this.varyK();
    const n = this.swingN++;
    const j = (k: number) => 1 + (this.R() * 2 - 1) * k * Math.min(2, V);
    let c = 1;
    if (V > 0) {
      do c = Math.floor(this.R() * 3) % 3;
      while (c === this.lastCurve);
      this.lastCurve = c;
    }
    const [sq, t0, t1, wk] = CURVES[c]!;
    return {
      sign: V > 0 && n % 2 ? 1 : -1,
      squash: Math.max(0.3, Math.min(1, this.squash() * sq * j(0.06))),
      th0: t0 * j(0.07),
      th1: t1 * j(0.15),
      w: wk * j(0.1),
      roll: (this.R() * 2 - 1) * 7 * V,
      sw: j(0.12),
    };
  }

  onEvent(e: RtEvent) {
    if (e.kind === 'release' && e.art === 'crescent' && e.fighter === this.fi) {
      const shot = this.w.fight.bodies[e.body];
      const reach = shot ? shot.reach : 3.2;
      this.cutStarts(reach * U + RT_BODY.radius * U, (e.angle * 180) / Math.PI, e.hold);
    } else if (e.kind === 'hit' && e.art === 'crescent' && e.by === this.fi) {
      const tgt = this.w.target(e.fighter);
      const at = { x: e.x * U, y: e.y * U };
      const c = this.loc();
      this.hit(tgt, at, toDeg(Math.atan2(at.y - c.y, at.x - c.x)));
    }
  }

  /** The swing's cut begins: the glint snaps into the cut (a burst at the point) and this swing's crescent sets off. */
  cutStarts(Rr: number, aim: number, hold: number) {
    const tip = this.bladeAt(1);
    const L = this.big('launch') * this.big('size') * (1 + 0.4 * hold);
    const K = this.glintK() * this.big('size');
    const c = this.loc();
    const v = this.vary();
    this.lastSign = v.sign;
    const k = (Rr / 180) * Math.sqrt(this.big('size'));
    this.cuts.push({
      t: 0,
      h: 0,
      nf: 0,
      sign: v.sign,
      cx: c.x,
      cy: c.y,
      base: aim + v.roll,
      a: Rr,
      b: Rr * v.squash,
      th0: v.th0 * this.cSizeK(),
      th1: v.th1 * this.cSizeK(),
      ua: v.th0 / (v.th0 + v.th1),
      // the Studio's width at its 180 u reach, kept in proportion at this reach (and wider with the hold)
      W:
        this.hookW() *
        v.w *
        this.big('size') *
        Math.sqrt(L / this.big('size')) *
        this.cSizeK() *
        Math.min(1.2, Rr / 180) *
        (1 + 0.25 * hold),
      k,
      sw: this.sweepT() * v.sw,
      hold: this.holdT(),
      trail: this.trailT(),
      seed: Math.floor(this.R() * 997),
      L,
    });
    this.bursts.push({ x: tip.x, y: tip.y, t: 0, life: 0.16, K: L, G: K });
    const n = Math.round(12 * this.sparkK() * Math.min(3, this.big('launch')));
    const out = toDeg(Math.atan2(tip.y - c.y, tip.x - c.x));
    for (let i = 0; i < n; i++) {
      const a = out + (this.R() - 0.5) * 140;
      const sp = (150 + this.R() * 220) * Math.sqrt(L);
      this.sparks.push({
        x: tip.x,
        y: tip.y,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.15 + this.R() * 0.2,
        drag: 3.5,
        w: 0.8,
      });
    }
    this.shake(0.8 * Math.sqrt(L), 0.12);
  }
  /** The blade stops: sparks thrown off the horn the way it was going. */
  cutEnds(s: Cut) {
    const p = cPt(s, 1, 0);
    const tan = cDir(s, 1);
    for (let i = 0; i < Math.round(10 * this.sparkK()); i++) {
      const a = tan + (this.R() - 0.5) * 60;
      const sp = (250 + this.R() * 400) * Math.sqrt(this.big('size')) * Math.min(1, s.k * 1.5);
      this.sparks.push({
        x: p[0],
        y: p[1],
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.12 + this.R() * 0.23,
        drag: 2.2,
        w: 0.8,
      });
    }
    this.settleFrom = turnTo(this.facing(), toDeg(Math.atan2(p[1] - s.cy, p[0] - s.cx)));
    this.settleT = 0;
  }
  /** A cut landed: its look plays when the crescent's head sweeps over the place. */
  hit(tgt: Target, at: Vec, blow: number) {
    const tl = tgt.getLocation();
    this.pending.push({ tgt, dx: at.x - tl.x, dy: at.y - tl.y, blow, wait: 0 });
  }
  /** The hit, apart from the damage: the cut's line flashed across the foe, shards of steel light, sparks, embers, the gash. */
  landLook(tgt: Target, dx: number, dy: number, blow: number) {
    const tl = tgt.getLocation();
    const at = { x: tl.x + dx, y: tl.y + dy };
    const K = this.big('hit') * this.big('size');
    const back = (-tgt.getFacing() * Math.PI) / 180;
    const lx = dx * Math.cos(back) - dy * Math.sin(back);
    const ly = dx * Math.sin(back) + dy * Math.cos(back);
    const cur = this.cuts.length ? this.cuts[this.cuts.length - 1]! : null;
    const cut = cur ? cDir(cur, cArc(cur, at.x, at.y)) : blow + 90 * this.lastSign; // the way the blade is going where it lands
    const len =
      Math.max(MARK_MIN, Math.min(MARK_MAX, tgt.getCollisionRadius() * 2.2)) * Math.sqrt(K) * 0.6;
    const k = Math.sqrt(K);
    this.flashes.push({
      tgt,
      lx,
      ly,
      la: cut - tgt.getFacing(),
      t: 0,
      len: len * 1.25,
      K: K * 0.8,
    });
    if (!tgt.air)
      this.gashes.push({
        tgt,
        lx,
        ly,
        la: cut - tgt.getFacing(),
        t: 0,
        life: 0.9 * this.big('linger'),
        len: len * 0.55,
        seed: Math.floor(this.R() * 89),
      });
    this.splashes.push({
      x: at.x,
      y: at.y,
      dir: cut + turnTo(cut, blow) * (0.55 + this.R() * 0.2),
      spread: 42 + this.R() * 10,
      n: 6 + Math.floor(this.R() * 2),
      seed: Math.floor(this.R() * 97),
      t: 0,
      k: k * this.spikeK(),
    });
    for (let i = 0; i < 9; i++) {
      const a = cut + turnTo(cut, blow) * 0.5 + (this.R() * 2 - 1) * 60;
      const sp = (110 + this.R() * 220) * k;
      this.chunks.push({
        x: at.x,
        y: at.y,
        a,
        sp,
        s: (1.6 + this.R() * 2.2) * k,
        t: 0,
        life: (0.8 + this.R() * 0.7) * this.big('linger'),
      });
    }
    for (let i = 0; i < Math.round(22 * this.sparkK() * Math.min(3, this.big('hit'))); i++) {
      const thru = i % 3 > 0;
      const a = thru ? cut + (this.R() - 0.5) * 70 : blow + 180 + (this.R() - 0.5) * 120;
      const sp = (160 + this.R() * 380) * k;
      this.sparks.push({
        x: at.x,
        y: at.y,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.2 + this.R() * 0.4,
        drag: 2.6,
        w: 0.9,
      });
    }
    this.kit.strike(tgt, at, blow, 0.7);
    this.shake(2.4 * Math.sqrt(K), 0.28);
  }

  step(amount: number) {
    this.clk += amount;
    const q = this.gatherQ();
    // the blade: drawn back over the forming (toward where the next cut starts), with the cut's head while it
    // sweeps, then eased back to rest
    const cur = this.cuts.length ? this.cuts[this.cuts.length - 1]! : null;
    if (cur && cur.t < cur.sw) {
      const p = cPt(cur, cur.h, 0);
      this.bladeRel = turnTo(this.facing(), toDeg(Math.atan2(p[1] - cur.cy, p[0] - cur.cx)));
      this.headOut = Math.hypot(p[0] - cur.cx, p[1] - cur.cy) / U;
      this.headAt = { x: p[0] / U, y: p[1] / U, cx: cur.cx / U, cy: cur.cy / U };
    } else if (q >= 0) {
      const sgn = this.nextSign();
      const wound = toDeg(Math.atan2(-sgn * this.squash() * fsin(108), fcos(108))) * 0.92;
      const breathe = this.primed() ? Math.sin(this.clk * 7) * 4 : 0;
      this.bladeRel = REST + turnTo(REST, wound) * M.inout(q) + breathe;
    } else {
      this.settleT = Math.min(1, this.settleT + amount / 0.35);
      this.bladeRel = this.settleFrom + turnTo(this.settleFrom, REST) * smooth(this.settleT);
    }
    for (const s of this.cuts) {
      const t0 = s.t;
      s.t += amount;
      // (once there the head creeps on a little, running out of momentum: the hang is a held breath, not a stop)
      s.h =
        s.sw > s.t ? this.headF(s, s.t / s.sw) : 1 + 0.05 * (1 - Math.exp(-(s.t - s.sw) / 0.15));
      // shavings shed off the outer edge as the head passes, flung out across the cut
      const want = Math.floor(16 * clamp((s.h - 0.25) / 0.75) * this.sparkK());
      while (s.nf < want) {
        s.nf++;
        const u = s.h - this.R() * 0.08;
        const p = cPt(s, u, 0);
        const o = cPt(s, u, -10);
        const n = Math.atan2(o[1] - p[1], o[0] - p[0]) + (this.R() - 0.5) * 0.9;
        const sp = (60 + this.R() * 150) * s.k;
        this.flecks.push({
          x: p[0],
          y: p[1],
          vx: Math.cos(n) * sp,
          vy: Math.sin(n) * sp,
          age: 0,
          life: 0.25 + this.R() * 0.3,
          drag: 1.2,
          w: 0,
          s: 1.1,
          col: this.R() < 0.5 ? TONE[2]! : TONE[3]!,
        });
      }
      if (s.sw > t0 && s.t >= s.sw) this.cutEnds(s);
    }
    // a landing's look waits until the head has swept over it
    this.pending = this.pending.filter((h) => {
      let due = !cur || cur.t >= cur.sw;
      if (!due && cur) {
        const tl = h.tgt.getLocation();
        due = cur.h >= cArc(cur, tl.x + h.dx, tl.y + h.dy) - 0.04;
      }
      if (due || h.wait > 0.3) {
        this.landLook(h.tgt, h.dx, h.dy, h.blow);
        return false;
      }
      h.wait += amount;
      return true;
    });
    this.cuts = this.cuts.filter((s) => s.t < s.sw + s.hold + s.trail + 0.35);
    // the forming's kit and every thrown piece
    this.kit.formStep(amount, Math.max(0, q), q > 0, 0.8);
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
    for (const f of this.flashes) f.t += amount;
    this.flashes = this.flashes.filter((f) => f.t < 0.35);
    for (const g of this.gashes) g.t += amount;
    this.gashes = this.gashes.filter((g) => g.t < g.life && g.tgt.isAlive());
    for (const b of this.bursts) b.t += amount;
    this.bursts = this.bursts.filter((b) => b.t < b.life);
    for (const s of this.splashes) s.t += amount;
    this.splashes = this.splashes.filter((s) => s.t < 0.75);
    for (const h of this.chunks) h.t += amount;
    this.chunks = this.chunks.filter((h) => h.t < h.life);
  }

  busy() {
    return true; // the blade is always drawn in the hand
  }

  // ── drawing ──
  /** The blade in the hand: a slim steel shape with a lit edge (the Studio draws the sword's sprite here). */
  drawBlade(a: number) {
    const f = this.fighter;
    if (!f.alive || f.fled || f.dash || this.floating) return;
    // the sword is in the hand only while a sword art is held; holding a spell, the hand is bare (Jan, after RA1)
    const held = f.stance ? (RT_ARTS as Record<string, RtArt | undefined>)[f.stance] : undefined;
    if (!held?.tags.includes('sword')) return;
    const g = this.bladeAt(0);
    const t = this.bladeAt(1);
    const ux = fcos(g.a);
    const uy = fsin(g.a);
    const w = 1.3 * this.big('size');
    const nx = -uy * w;
    const ny = ux * w;
    // guard, then the blade tapering to its point
    M.seg(
      g.x - nx * 2.4,
      g.y - ny * 2.4,
      g.x + nx * 2.4,
      g.y + ny * 2.4,
      0.9,
      BLADE_DARK,
      a * 0.9,
      false,
    );
    const bx = g.x + ux * 2;
    const by = g.y + uy * 2;
    const quad: Pt[] = [
      [bx + nx, by + ny],
      [t.x - ux * w * 3 + nx * 0.6, t.y - uy * w * 3 + ny * 0.6],
      [t.x, t.y],
      [t.x - ux * w * 3 - nx * 0.6, t.y - uy * w * 3 - ny * 0.6],
      [bx - nx, by - ny],
    ];
    GL11.glDisable(GL11.GL_TEXTURE_2D);
    GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
    GL11.glColor4f(BLADE.r / 255, BLADE.g / 255, BLADE.b / 255, a * 0.95);
    GL11.glBegin(GL11.GL_TRIANGLE_FAN);
    for (const p of quad) GL11.glVertex2f(p[0], p[1]);
    GL11.glEnd();
    GL11.glEnable(GL11.GL_TEXTURE_2D);
    M.seg(bx, by, t.x, t.y, 0.5, PALE, a * 0.5, false);
  }
  drawForming(a: number) {
    const q = this.gatherQ();
    if (q <= 0) return;
    const K = this.big('gather') * this.big('size');
    const tip = this.bladeAt(1);
    const n = 8;
    // the edge whitens from the grip to the point, the front of it brightest
    const fillTo = M.inout(q);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      if (u > fillTo) break;
      const p = this.bladeAt(u);
      const lead = clamp(1 - (fillTo - u) * 4);
      M.blob(
        p.x,
        p.y,
        (p.L / n) * 3.4,
        (3 + 3 * lead) * Math.sqrt(K),
        p.a,
        lead > 0.5 ? WHITE : HOT,
        a * (0.4 + 0.5 * lead),
      );
    }
    // the kit's motes curling in and the heart whitening
    this.kit.formDraw(tip.x, tip.y, q, this.primed() ? 1 : 0, 0.8, a);
    // the glint: born small, grows with an overshoot as the forming ends, and breathes while the blade is held back
    const grow =
      q < 0.85 ? 0.15 + 0.6 * M.ramp(q / 0.85, 1.6) : 0.75 + 0.25 * outBack((q - 0.85) / 0.15);
    const breathe = this.primed()
      ? 1 + 0.12 * Math.sin(this.clk * 26)
      : 1 + 0.06 * Math.sin(this.clk * 40);
    const L = 18 * this.glintK() * K * grow * breathe;
    glint(tip.x, tip.y, L, 1.8 * Math.sqrt(K), a * (0.5 + 0.5 * q));
  }
  drawBursts(a: number) {
    for (const b of this.bursts) {
      const u = clamp(b.t / b.life);
      const e = M.out(u);
      glint(b.x, b.y, 13 * b.G * (1 + 0.9 * e), 2.2 * Math.sqrt(b.K) * (1 - u), a * (1 - u));
      M.blob(
        b.x,
        b.y,
        22 * b.K * (1 - 0.5 * u),
        22 * b.K * (1 - 0.5 * u),
        0,
        WHITE,
        a * Math.max(0, 1 - b.t / 0.08),
      );
      M.blob(
        b.x,
        b.y,
        40 * b.K * (0.6 + 0.4 * e),
        40 * b.K * (0.6 + 0.4 * e),
        0,
        PALE,
        a * 0.45 * (1 - u),
      );
    }
  }
  drawCuts(a: number) {
    for (const s of this.cuts) {
      const te = s.sw + s.hold;
      const tl =
        s.t > te
          ? 0.06 + 0.94 * smooth((s.t - te) / s.trail)
          : 0.06 * clamp((s.t - s.sw) / Math.max(0.01, s.hold));
      const sH = s.h;
      const sT = sH * tl;
      const span = sH - sT;
      const age = clamp(s.t / (te + s.trail));
      const sk = Math.sqrt(s.k);
      // the path it cut, a thin cold line left where the tail has eaten it
      if (tl > 0) {
        const fade = 1 - clamp((s.t - te) / (s.trail + 0.3));
        const pts: Pt[] = [];
        const n = Math.max(2, Math.round(40 * sT));
        for (let i = 0; i <= n; i++) pts.push(cPt(s, (sT * i) / n, 1));
        M.line(pts, 1.3 * sk, TONE[5]!, a * 0.85 * fade, false);
      }
      if (span < 0.012 || tl >= 1) continue;
      // born thin beside the cultivator, it fattens as it whips out; eaten, it thins to under half
      const W = s.W * clamp(span / 0.45) * (1 - 0.6 * tl);
      const al = a * clamp((1 - tl) * 2.2);
      const open = 1 + 0.3 * tl;
      const cool = 1 - 0.45 * age;
      const w = (v: number) => W * prof(v);
      const P = (v: number, q: number) => cPt(s, sT + span * v, (0.5 + (q - 0.5) * open) * w(v));
      // light under it, brightest toward the head, and a glow riding the head for the first third of a second
      for (let j = 0; j < 9; j++) {
        const v = 0.2 + (0.8 * j) / 8;
        const p = P(v, 0.45);
        const r = (12 * sk + w(v)) * 2.6;
        M.blob(p[0], p[1], r, r, 0, TONE[4]!, al * 0.2 * (1 - age) * v);
      }
      const hp = P(1, 0);
      const hg = Math.max(0, 1 - s.t / 0.3);
      M.blob(hp[0], hp[1], 130 * s.k, 130 * s.k, 0, TONE[4]!, a * 0.3 * hg);
      glowOn();
      // the body: a sheen of steel light that falls off inward from the rim, dimmer toward the tail
      const N = DETAIL.k < 1 ? Math.max(12, Math.round(48 * DETAIL.k)) : 48;
      const E0: Pt[] = [];
      const E1: Pt[] = [];
      const E2: Pt[] = [];
      const fa: number[] = [];
      for (let i = 0; i <= N; i++) {
        const v = i / N;
        E0.push(P(v, 0));
        E1.push(P(v, 0.5));
        E2.push(P(v, 1.05));
        fa.push(0.3 + 0.7 * v);
      }
      grad(E0, E2, tone(4 + age * 2), al * 0.4 * cool, 0, fa);
      grad(E0, E1, tone(3 + age * 2), al * 0.24 * cool, 0, fa);
      // Jan's bundle of strokes: ribbons of light, the outer ones long and bright, the inner short and dim, gaps between them
      const stroke = (
        v0: number,
        v1: number,
        q0: number,
        dq: number,
        thick: number,
        col: Color,
        alpha: number,
      ) => {
        const Lf: Pt[] = [];
        const Cn: Pt[] = [];
        const Rt: Pt[] = [];
        const f: number[] = [];
        for (let i = 0; i <= 18; i++) {
          const m = i / 18;
          const v = v0 + (v1 - v0) * m;
          const tp = Math.pow(Math.sin(Math.PI * m), 0.75);
          const hw = thick * tp;
          const q = q0 + dq * (m - 0.5);
          Lf.push(P(v, q - hw));
          Cn.push(P(v, q));
          Rt.push(P(v, q + hw));
          f.push(Math.sqrt(tp));
        }
        ribbon(Lf, Cn, Rt, col, alpha, f);
      };
      const n = Math.round(this.strokeN() * DETAIL.k);
      for (let i = 0; i < n; i++) {
        const h = (j: number) => hash(i * 7 + j, 77 + s.seed);
        const m = (i + 0.5) / n;
        const q0 = 0.2 + 0.78 * Math.pow(m, 0.9) + (h(0) - 0.5) * 0.08;
        const v0 = 0.04 + 0.5 * q0 * (0.35 + 0.65 * h(1));
        const v1 = 1 - 0.22 * q0 * h(2);
        const kind = h(5);
        if (kind < 0.14) continue; // a gap: the board's dark torn shapes
        const hot = kind < 0.3;
        const mid = kind < 0.62;
        stroke(
          v0,
          v1,
          q0,
          (h(4) - 0.5) * 0.28,
          0.07 + 0.1 * h(3),
          tone((hot ? 2 : mid ? 3 : 4) + q0 + age * 2),
          al * (hot ? 0.6 : mid ? 0.45 : 0.36) * cool,
        );
        if (hot) stroke(v0, v1, q0, (h(4) - 0.5) * 0.28, 0.022, WHITE, al * 0.5 * (1 - age));
      }
      for (let i = 0; i < 5; i++) {
        // tongues of light licking off the inner edge, back toward the tail
        const h = (j: number) => hash(i * 5 + j, 131 + s.seed);
        const v0 = 0.3 + 0.35 * h(0);
        const v1 = Math.min(0.97, v0 + 0.2 + 0.25 * h(1));
        stroke(
          v0,
          v1,
          1.03 + 0.22 * h(2),
          0.1,
          0.08 + 0.07 * h(3),
          tone(4 + h(4) + age * 2),
          al * 0.34 * cool,
        );
      }
      // the razor: the only white-hot light, on the outer edge, cooling as it ages
      const R0: Pt[] = [];
      const R1: Pt[] = [];
      const R2: Pt[] = [];
      const R3: Pt[] = [];
      const R4: Pt[] = [];
      const rf: number[] = [];
      for (let i = 0; i <= N; i++) {
        const v = i / N;
        R0.push(P(v, -0.1));
        R1.push(P(v, 0.02));
        R2.push(P(v, 0.09));
        R3.push(P(v, 0.16));
        R4.push(P(v, 0.34));
        rf.push(0.45 + 0.55 * v);
      }
      ribbon(R0, R2, R4, tone(3 + age * 2), al * 0.5, rf);
      ribbon(R1, R2, R3, TONE[1]!, al * 0.9 * Math.max(0, 1 - age * 1.3), rf);
      glowOff();
      const pts: Pt[] = [];
      for (let i = 0; i <= 30; i++) pts.push(P(0.22 + (0.74 * i) / 30, 0.07));
      M.line(pts, 1.0 * sk, TONE[2]!, al * 0.6 * Math.max(0, 1 - age * 1.5), true);
      // a sheen running down the razor to the horn while it whips out and hangs (steel rings)
      const vs = Math.pow(clamp(s.t / te), 0.8);
      const sp0 = P(0.15 + 0.85 * vs, 0.06);
      if (vs < 1)
        M.blob(
          sp0[0],
          sp0[1],
          60 * s.k,
          9 * sk,
          cDir(s, sT + span * (0.15 + 0.85 * vs)),
          WHITE,
          al * 0.9 * Math.sin(Math.PI * vs),
        );
      // the long glint at the horn as the blade stops, growing with an overshoot and gone by 0.26 s
      const gq = s.t - s.sw + 0.03;
      if (gq > 0 && gq < 0.26)
        glint(
          hp[0],
          hp[1],
          24 * s.k * this.glintK() * outBack(gq / 0.05) * (1 - gq / 0.26),
          1.8 * sk,
          a,
        );
    }
  }
  /** The shavings: short pale streaks flung off the edge. */
  drawFlecks(a: number) {
    for (const p of this.flecks) {
      const u = p.age / p.life;
      const sp = Math.hypot(p.vx, p.vy);
      const L = Math.min(14, 2 + sp * 0.05);
      const ux = p.vx / (sp || 1);
      const uy = p.vy / (sp || 1);
      M.seg(p.x - ux * L, p.y - uy * L, p.x, p.y, p.s!, p.col!, a * (1 - u) * 0.8, false);
    }
  }
  /** The burst off the foe: few, heavy shards of steel light with a white spine; embers of the cut; a pop of light. */
  drawSplashes(a: number) {
    for (const sp of this.splashes)
      M.blob(sp.x, sp.y, 120 * sp.k, 120 * sp.k, 0, TONE[3]!, a * 0.32 * Math.exp(-sp.t / 0.06));
    glowOn();
    for (const sp of this.splashes) {
      const q = sp.t;
      if (q > 0.42) continue;
      const grow = outExpo(q / 0.05);
      const fly = smooth((q - 0.1) / 0.32);
      const al = a * (1 - smooth((q - 0.2) / 0.22));
      for (let i = 0; i < sp.n; i++) {
        const h = (j: number) => hash(i * 4 + j, sp.seed);
        const m = sp.n > 1 ? i / (sp.n - 1) : 0.5;
        const mid = 1 - Math.abs(m - 0.5) * 1.2;
        const ang = sp.dir + (m - 0.5) * 2 * sp.spread + (h(0) - 0.5) * 14;
        const L =
          (34 + 76 * mid * (0.6 + 0.4 * h(2))) *
          (i % 2 ? 0.55 : 1) *
          sp.k *
          grow *
          (1 + 0.35 * fly);
        const wB = (5.5 + 6 * mid) * (i % 2 ? 0.7 : 1) * sp.k * (1 - 0.6 * fly);
        const b0 = L * 0.7 * fly;
        const ux = fcos(ang);
        const uy = fsin(ang);
        const bx = sp.x + ux * (b0 + 5 * sp.k);
        const by = sp.y + uy * (b0 + 5 * sp.k);
        const tx = sp.x + ux * L;
        const ty = sp.y + uy * L;
        shard(bx, by, tx, ty, wB * 1.5, TONE[4]!, al * 0.4);
        shard(bx, by, tx, ty, wB * 0.8, TONE[2]!, al * 0.45);
        shard(bx, by, sp.x + ux * L * 0.86, sp.y + uy * L * 0.86, wB * 0.26, WHITE, al * 0.8);
      }
    }
    glowOff();
    for (const h of this.chunks) {
      // embers of the cut thrown the way the blade went, cooling white to a dull red as they slow
      const d = (h.sp * (1 - Math.exp(-1.6 * h.t))) / 1.6;
      const x = h.x + fcos(h.a) * d;
      const y = h.y + fsin(h.a) * d;
      const u = h.t / h.life;
      const col = EMBER[Math.min(EMBER.length - 1, Math.floor(u * 1.25 * EMBER.length))]!;
      const v = h.sp * Math.exp(-1.6 * h.t);
      const st = Math.min(5, 1 + v * 0.02);
      const fade = 1 - smooth((u - 0.6) / 0.4);
      M.blob(x, y, h.s * 2.2 * st, h.s * 2.2, h.a, col, a * fade);
      if (u < 0.35) M.blob(x, y, h.s * 1.1, h.s * 1.1, 0, WHITE, a * (1 - u / 0.35));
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
  private onFoe(o: OnFoe) {
    const tl = o.tgt.getLocation();
    const fr = (o.tgt.getFacing() * Math.PI) / 180;
    return {
      x: tl.x + o.lx * Math.cos(fr) - o.ly * Math.sin(fr),
      y: tl.y + o.lx * Math.sin(fr) + o.ly * Math.cos(fr),
      ang: o.la + o.tgt.getFacing(),
    };
  }
  drawFlashes(a: number) {
    for (const f of this.flashes) {
      if (!f.tgt.isAlive()) continue;
      const { x, y, ang } = this.onFoe(f);
      const ux = fcos(ang);
      const uy = fsin(ang);
      const drawn = Math.min(1, f.t / MARK_DRAW);
      const alpha = f.t > MARK_DRAW ? Math.max(0, 1 - (f.t - MARK_DRAW) / (0.35 - MARK_DRAW)) : 1;
      const pop = 1 + 1.8 * Math.max(0, 1 - f.t / MARK_POP);
      const k = Math.sqrt(f.K);
      glowOn();
      streak(
        x,
        y,
        ux,
        uy,
        f.len,
        drawn,
        MARK_GLOW * pop * k * 0.6,
        PALE.r / 255,
        PALE.g / 255,
        PALE.b / 255,
        a * alpha * 0.7,
      );
      streak(x, y, ux, uy, f.len, drawn, MARK_CORE * pop * k * 0.6, 1, 1, 1, a * alpha);
      glowOff();
    }
  }
  drawGashes(a: number) {
    for (const g of this.gashes) {
      const { x: cx, y: cy, ang } = this.onFoe(g);
      const u = clamp(g.t / g.life);
      const heat = Math.pow(1 - u, 1.3);
      const ci = Math.min(GASH.length - 1, Math.floor((1 - heat) * (GASH.length - 0.01)));
      const col = GASH[ci]!;
      const fade = 1 - smooth((u - 0.6) / 0.4);
      const open = clamp(g.t / 0.05);
      const pts: Pt[] = []; // a slightly ragged line, its ends drawn in
      for (let i = 0; i <= 6; i++) {
        const s = (i / 6 - 0.5) * g.len * open;
        const j = (hash(i, g.seed) - 0.5) * 2.4 * (i > 0 && i < 6 ? 1 : 0);
        pts.push([cx + fcos(ang) * s - fsin(ang) * j, cy + fsin(ang) * s + fcos(ang) * j]);
      }
      M.blob(
        cx,
        cy,
        g.len * 1.8,
        30 * Math.min(1, g.len / 40),
        ang,
        GASH[3]!,
        a * 0.6 * Math.pow(1 - u, 0.6) * fade,
      ); // the glow of the hot cut: what lingers
      M.blob(
        cx,
        cy,
        g.len * 0.9,
        12 * Math.min(1, g.len / 40),
        ang,
        GASH[2]!,
        a * 0.4 * heat * heat * fade,
      );
      M.line(pts, 0.8 * (1 + heat), col, a * fade * (0.6 + 0.4 * heat), heat > 0.75);
      if (heat < 0.25) continue;
      for (let i = 0; i < 4; i++) {
        // embers lifting off the cut while it is hot
        const e = (g.t * (0.8 + 0.3 * i) + hash(i, g.seed + 3)) % 1;
        const s = (hash(i, g.seed + 5) - 0.5) * g.len;
        M.blob(
          cx + fcos(ang) * s + e * 14 * fcos(ang + 90),
          cy + fsin(ang) * s + e * 14 * fsin(ang + 90),
          3,
          3,
          0,
          SPARK[1 + (i % 2)]!,
          a * heat * (1 - e),
        );
      }
    }
  }
  draw(a: number, below: boolean) {
    if (below) return;
    this.drawGashes(a);
    this.drawBlade(a);
    this.drawCuts(a);
    this.drawFlecks(a);
    this.drawSplashes(a);
    this.drawFlashes(a);
    this.kit.draw(a);
    this.drawSparks(a);
    this.drawForming(a);
    this.drawBursts(a);
  }
}
