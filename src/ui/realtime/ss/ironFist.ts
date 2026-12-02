// Iron Fist, the fist family's look (jlaxionships docs/atlas/fam_melee.js, JlaxFists, lines 712–1523, with the
// moves "punchL", "punchR" and "palm" of data/config/jlax/rig.json and the arm rig's easing and joints from
// fam_rig.js), brought over by hand as the five before it were (plan.md, RA2). The row (jlax_tech_iron_fist): glow.png
// at 0.7, the Qi fist fist_qi.png at 1.0, tint [255, 225, 170]; "Quick punches straight ahead, left then right, each
// one carrying a little Qi past the knuckles." It has no reworked style, so the family look is the one. What it draws:
//   - the arms: the guard (the upper arm back along the side, the forearm folded forward, the fist beside the
//     shoulder), and each blow's move: chambered, then thrown straight out along the aim with an ease-in, held a
//     breath and brought back to the guard, the next blow starting from wherever the arms are (the rig's chaining);
//   - while the blow lands, Qi round the knuckles (the glow at 0.7);
//   - the Qi fist (fist_qi.png, drawn here from its own pixels) flying from the knuckles along the strike, an
//     after-image behind it and a halo, swelling a little where it lands and fading;
//   - M5m's r2_fist_impact where a blow lands: a white-hot flash, an upright shock ring standing across the blow and a
//     second inside it, chips thrown back off the struck face toward the striker and a few on through, grey grit, and
//     one camera kick a moment.
// What the rules give and the Studio didn't: the string. Basic 0 is punchL, basic 1 punchR, basic 2 the palm (the
// mod's "palm" move, its Qi palm_qi.png, and the palm's print left glowing on the foe a moment, Echoing Palm's
// renderPrints without its echo); the form is a heavy punch (punchR chambered deeper, a bigger Qi fist and impact),
// Qi gathering in the fist while it winds up (the clap's renderGather), more as a linked finisher.
// Ship to ground: the mod's fists were sized to a frigate; GROUND (the Qi), GLOW_GROUND and IMPACT_GROUND shrink them to a cultivator about
// 0.9 m across, and the arms are the rig's proportions on our figure. The rules decide where the strike goes and what
// it hits: the Qi's head is pinned to the strike's body, and the impact plays at the rules' hit.
import { RT_ARTS, RT_BODY, type RtArt } from '../../../content/realtime.ts';
import type { RtEvent } from '../../../core/realtime/fight.ts';
import { Color, DETAIL, GL11, U, type Vec } from './engine.ts';
import { M, clamp, fcos, fsin, poly, toDeg, type Pt } from './motion.ts';
import { Look, type LookWorld, type Target } from './look.ts';

const ID = 'iron-fist';
const C = (r: number, g: number, b: number, a = 255) => new Color(r, g, b, a);
const WHITE = Color.WHITE;
/** The row's tint. */
const TINT = C(255, 225, 170);
const CHIP = C(255, 210, 150);
const GRIT = C(120, 112, 104);
const SKIN = C(230, 196, 164);
const DARK = C(28, 22, 18);
/** The figures' robe and trim by side (scene.ts SIDE_COLOURS): the sleeves are the robe's, the cuffs its trim. */
const SIDES = [
  { robe: C(0xd8, 0xdd, 0xe6), trim: C(0x4f, 0xb3, 0xa5) },
  { robe: C(0x6b, 0x27, 0x30), trim: C(0xd9, 0xa4, 0x41) },
];
const shade = (c: Color, k: number) =>
  C(Math.trunc(c.r * k), Math.trunc(c.g * k), Math.trunc(c.b * k));

/** The mod's fists on a frigate-sized figure, against ours (0.9 m across): its Qi, glow and rings at this share. */
const GROUND = 0.6;
/** The impact (its ring, flash and chips) a little smaller again: its additive flash swamped both fighters at 0.6. */
const IMPACT_GROUND = 0.35;
/** The glows (the knuckles' Qi, the Qi fist's halo): stacked with the flash at arm's length they washed the caster out at 0.6. */
const GLOW_GROUND = 0.4;
// JlaxFists: s the Qi takes from the knuckles to the hull; the shock ring's life and depth; the glow at the row's 0.7.
const BURST = 0.12;
const IMPACT_LIFE = 0.45;
const IMPACT_ASP = 0.3;
const GLOW_SIZE = 32 * 0.7;

// ── the rig (rig.json): our figure's shoulders, and the arm in its proportions (u at figure scale 1) ──
const SHOULDER = 7;
const UPPER = 7;
const FORE = 6.5;
const HAND_R = 2.2;
const SLEEVE = 3.6;
const CUFF = 4.4;
/** rig.json's aimMax: how far a blow turns off the facing toward its aim. */
const AIM_MAX = 20;

/** A pose: the right arm's upper and elbow, the left's (degrees in the figure's frame, counter-clockwise toward the left). */
type Pose = [number, number, number, number];
const GUARD: Pose = [-168, 150, 168, -150];
type Kind = 'L' | 'R' | 'palm' | 'heavy';
interface MoveDef {
  /** The striking arm: 0 right, 1 left. */
  hand: 0 | 1;
  /** The drawn-back key, the blow's key (the hit), its hold and the way back. */
  chamber: Pose;
  strike: Pose;
  hold: Pose;
  back: Pose;
  /** The windup's share spent drawing back (the rest throws the blow), and the hold's and the way back's seconds. */
  draw: number;
  holdT: number;
  backT: number;
}
const MOVES: Record<Kind, MoveDef> = {
  // rig.json punchR: Chamber 0.07, Punch 0.14 (hit), Hold 0.2, Guard 0.32
  R: {
    hand: 0,
    chamber: [-168, 152, 168, -150],
    strike: [4, 0, 170, -152],
    hold: [2, 10, 170, -152],
    back: GUARD,
    draw: 0.5,
    holdT: 0.06,
    backT: 0.12,
  },
  // rig.json punchL
  L: {
    hand: 1,
    chamber: [-168, 150, 168, -152],
    strike: [-170, 152, -4, 0],
    hold: [-170, 152, -2, -10],
    back: GUARD,
    draw: 0.5,
    holdT: 0.06,
    backT: 0.12,
  },
  // rig.json palm: Draw back 0.2, Push 0.3 (hit), Hold 0.42, Recover 0.6
  palm: {
    hand: 0,
    chamber: [-162, 156, 160, -20],
    strike: [4, -2, 162, -24],
    hold: [3, 0, 162, -24],
    back: [-165, 140, 158, -20],
    draw: 0.67,
    holdT: 0.12,
    backT: 0.18,
  },
  // the form (no rig move of its own): punchR chambered deeper by the ribs, the lead hand pulled in, held longer
  heavy: {
    hand: 0,
    chamber: [-176, 166, 172, -156],
    strike: [2, 0, 172, -156],
    hold: [1, 8, 172, -156],
    back: GUARD,
    draw: 0.6,
    holdT: 0.09,
    backT: 0.16,
  },
};
/** The rig's eases (fam_rig.js ease). */
const ease = (kind: 'in' | 'out' | 'inout' | 'linear', u: number) => {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (kind === 'inout') return u * u * (3 - 2 * u);
  if (kind === 'out') return 1 - (1 - u) * (1 - u);
  if (kind === 'in') return u * u;
  return u;
};
const turnTo = (from: number, to: number) => {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
};
const lerpPose = (a: readonly number[], b: readonly number[], u: number, out: Pose) => {
  for (let i = 0; i < 4; i++) out[i] = a[i]! + turnTo(a[i]!, b[i]!) * u;
};

// ── the row's Qi sprites, from their pixels (the atlas has glow.png only): light × alpha, base 36, top = forward ──
const FIST_QI = [
  '0000000000000000',
  '0000000000000000',
  '0006njmokpjjl300',
  '000qzzzzzzzzzg00',
  '004pwrturvrtwd00',
  '00bmkjkkjkjklg00',
  '00flkkkkkkkkkj10',
  '00inmmmmmmmmml40',
  '01knnnnnnnnnnn60',
  '02kkkkkkkkkkkm80',
  '03klmmmmmmmmmm80',
  '02kmnnnnnnnnnm80',
  '01jlkkkkkkkkkm60',
  '00emkkkkkkkklj10',
  '004llkkkkkkkn900',
  '0009mmlllllne000',
  '00006fijjjh90000',
  '0000000121000000',
];
const PALM_QI = [
  '0000000000000000000000000000',
  '0000000000000492000000000000',
  '0000000000000hnd000000000000',
  '0000000006ic0ile086000000000',
  '000000000hlf2ikf1jl900000000',
  '000000000hkg3ikf3ild00000000',
  '000000000hkh5ikf5jkd00000000',
  '000000000gki7ikf7kkd00000000',
  '0000006g5fkj9ikg9kkc00000000',
  '000000hm9ekjbijgbkkc02gg5000',
  '000000hlcekjdijhekkb0dlmb000',
  '000000hkffkjgijihjk93kjk6000',
  '000000gkhhjjjjjjjjkbdkji1000',
  '000000gkjjjjjjjjjjjijjkd0000',
  '000000gkjjjjiiiijjjjjjk70000',
  '000000gkjjiiknnliijjjji10000',
  '000000gkjijrwxxxtlijjke00000',
  '000000gkjjtyxwwwxwlijk700000',
  '000000hkipywwwwwwxtiji200000',
  '000000hjitxwwwwwwxwlkd000000',
  '000000hjjuxwwwwwwwwlk7000000',
  '000000hkirywwwwwwxvki1000000',
  '000000ekilwxwwwwxyojd0000000',
  '0000007kjimvyxxywpik60000000',
  '0000001ijjikorrpliji10000000',
  '0000000aljjjiiiiijlc00000000',
  '00000002jkjjjjjjjjk400000000',
  '000000008lklkkkkllc000000000',
  '000000000489aaaa960000000000',
  '0000000000000000000000000000',
];
interface Shape {
  w: number;
  h: number;
  /** Each lit pixel: column, row, light 0..1. */
  px: [number, number, number][];
}
function shapeOf(rows: readonly string[]): Shape {
  const px: [number, number, number][] = [];
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      const v = parseInt(r[x]!, 36);
      if (v > 0) px.push([x, y, v / 35]);
    }
  });
  return { w: rows[0]!.length, h: rows.length, px };
}
const FIST = shapeOf(FIST_QI);
const PALM = shapeOf(PALM_QI);

/** A Qi sprite (setAngle(f − 90): its top along f), w × h u, additive in col: pixel by pixel. */
function drawShape(s: Shape, x: number, y: number, f: number, w: number, h: number, col: Color, a: number) {
  if (a <= 0.003) return;
  if (DETAIL.k < 0.6) {
    // a crowd: the sprite's light as one soft blob
    M.blob(x, y, h, w, f, col, a * 0.7);
    return;
  }
  const ux = fcos(f);
  const uy = fsin(f);
  const rx = -uy;
  const ry = ux;
  const pw = w / s.w;
  const ph = h / s.h;
  const r = col.r / 255;
  const g = col.g / 255;
  const b = col.b / 255;
  GL11.glDisable(GL11.GL_TEXTURE_2D);
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE);
  GL11.glBegin(GL11.GL_QUADS);
  for (const [cx, cy, v] of s.px) {
    GL11.glColor4f(r, g, b, clamp(a * v));
    const across0 = (cx - s.w / 2) * pw;
    const across1 = across0 + pw;
    const fwd0 = (s.h / 2 - cy) * ph;
    const fwd1 = fwd0 - ph;
    GL11.glVertex2f(x + ux * fwd0 + rx * across0, y + uy * fwd0 + ry * across0);
    GL11.glVertex2f(x + ux * fwd0 + rx * across1, y + uy * fwd0 + ry * across1);
    GL11.glVertex2f(x + ux * fwd1 + rx * across1, y + uy * fwd1 + ry * across1);
    GL11.glVertex2f(x + ux * fwd1 + rx * across0, y + uy * fwd1 + ry * across0);
  }
  GL11.glEnd();
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
  GL11.glEnable(GL11.GL_TEXTURE_2D);
}

/** A blow's move in play: drawn back and thrown over the windup (wind), then held and brought back (post). */
interface Move {
  kind: Kind;
  def: MoveDef;
  phase: 'wind' | 'post' | 'back';
  t: number;
  from: Pose;
  aim: number;
  linked: boolean;
}
/** The Qi fist in flight (JlaxFists.burst): from the knuckles (x0, y0) to where the strike ends (x1, y1). */
interface Burst {
  slot: number;
  kind: Kind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Where the strike's body set off, and its heading (degrees). */
  bx: number;
  by: number;
  angle: number;
  /** How far along its way the strike is (the rules' body), 0..1. */
  u: number;
  t: number;
  done: boolean;
  hit: boolean;
  K: number;
}
/** M5m (r2_fist_impact): a shock ring where a blow landed. */
interface Impact {
  x: number;
  y: number;
  f: number;
  r: number;
  t: number;
}
/** The palm's print on the foe, laid along its push. */
interface Print {
  tgt: Target;
  lx: number;
  ly: number;
  la: number;
  t: number;
  life: number;
  K: number;
}

export class IronFistLook extends Look {
  private pose: Pose = [...GUARD];
  private mv: Move | null = null;
  private bursts: Burst[] = [];
  private impacts: Impact[] = [];
  private prints: Print[] = [];
  private clk = 0;
  private shookAt = -1;
  private gatherAcc = 0;

  constructor(w: LookWorld, fi: number) {
    super(w, ID, fi);
  }

  // ── knobs (the Studio's fists had none; these are the family's constants, to tune) ──
  armK() {
    return this.knob('arm', 1, 0.5, 2, { label: 'Arm size', unit: '×', step: 0.05 });
  }
  qiK() {
    return this.knob('qi', 1, 0.3, 3, { label: 'Qi fist size', unit: '×', step: 0.05 });
  }
  burstT() {
    return this.knob('burst', BURST, 0.04, 0.4, {
      label: 'Qi fades over (×1.5 after)',
      unit: 's',
      step: 0.01,
    });
  }
  ringR() {
    return this.knob('ringR', 26, 6, 80, { label: 'Shock ring radius', unit: 'u', step: 1 });
  }
  chipsN() {
    return Math.round(this.knob('chips', 6, 0, 24, { label: 'Chips', unit: '', step: 1 }));
  }
  glowK() {
    return this.knob('glow', 1, 0, 3, { label: 'Knuckle glow', unit: '×', step: 0.05 });
  }

  /** The figure's own scale: the arms are on the body, which doesn't grow with the realm as the Qi does. */
  private fig() {
    return (this.big('size') / Math.max(0.01, this.fighter.reach)) * this.armK();
  }
  /** A point in the figure's frame [forward, left] in the world (u). */
  private toWorld(fwd: number, left: number): Vec {
    const l = this.loc();
    const f = this.facing();
    return { x: l.x + fwd * fcos(f) + left * fsin(f), y: l.y + fwd * fsin(f) - left * fcos(f) };
  }
  /** One arm's joints from the pose: shoulder, elbow, wrist, hand, knuckles and the forearm's world angle. */
  private arm(s: 0 | 1) {
    const k = this.fig();
    const f = this.facing();
    const up = s === 0 ? this.pose[0] : this.pose[2];
    const el = s === 0 ? this.pose[1] : this.pose[3];
    const sh = this.toWorld(0, (s === 0 ? -SHOULDER : SHOULDER) * k);
    const a1 = f - up;
    const e = { x: sh.x + fcos(a1) * UPPER * k, y: sh.y + fsin(a1) * UPPER * k };
    const a2 = f - (up + el);
    const wr = { x: e.x + fcos(a2) * FORE * k, y: e.y + fsin(a2) * FORE * k };
    const hd = { x: wr.x + fcos(a2) * HAND_R * 0.8 * k, y: wr.y + fsin(a2) * HAND_R * 0.8 * k };
    const kn = { x: wr.x + fcos(a2) * HAND_R * 1.6 * k, y: wr.y + fsin(a2) * HAND_R * 1.6 * k };
    return { sh, e, wr, hd, kn, a1, a2, k };
  }
  /** JlaxFists.knuckles: the striking hand's. */
  knuckles(): Vec {
    return this.arm(this.mv ? this.mv.def.hand : 0).kn;
  }
  /** True while the blow lands (rig.inHit): from its throw to the end of its hold. */
  inHit() {
    return !!this.mv && this.mv.phase === 'post' && this.mv.t < this.mv.def.holdT;
  }
  /** The heavy punch's gathering, 0..1 over its windup; −1 when not. */
  charge() {
    const c = this.fighter.cast;
    if (!this.mv || this.mv.kind !== 'heavy' || this.mv.phase !== 'wind') return -1;
    if (!c || c.art !== ID) return -1;
    return clamp(c.t / Math.max(0.01, c.windup));
  }
  private aimOf(x: number, y: number) {
    const f = this.fighter;
    const d = turnTo(this.facing(), toDeg(Math.atan2(y - f.y, x - f.x)));
    return Math.max(-AIM_MAX, Math.min(AIM_MAX, d));
  }
  /** The striking arm turned by the aim the key allows (rig setMovePose). */
  private aimed(aimShare: number) {
    if (!this.mv) return;
    const i = this.mv.def.hand === 0 ? 0 : 2;
    // the rig's aim turns toward the left as it grows; ours is a world turn, the other way round
    this.pose[i] -= this.mv.aim * aimShare;
  }

  onEvent(e: RtEvent) {
    if (e.kind === 'windup' && e.art === ID && e.fighter === this.fi) {
      const c = this.fighter.cast;
      const kind: Kind =
        c?.basic === 0 ? 'L' : c?.basic === 1 ? 'R' : c?.basic === 2 ? 'palm' : 'heavy';
      this.mv = {
        kind,
        def: MOVES[kind],
        phase: 'wind',
        t: 0,
        from: [...this.pose],
        aim: c ? this.aimOf(c.aimX, c.aimY) : 0,
        linked: !!c?.linked,
      };
      this.gatherAcc = 0;
    } else if (e.kind === 'release' && e.art === ID && e.fighter === this.fi) {
      if (!this.mv || this.mv.phase !== 'wind') {
        this.mv = {
          kind: 'R',
          def: MOVES.R,
          phase: 'wind',
          t: 0,
          from: [...this.pose],
          aim: 0,
          linked: false,
        };
      }
      const mv = this.mv;
      mv.aim = Math.max(-AIM_MAX, Math.min(AIM_MAX, turnTo(this.facing(), toDeg(e.angle))));
      mv.phase = 'post';
      mv.t = 0;
      // the blow lands as the arm reaches its key: the arm is out, and the Qi leaves the knuckles
      this.pose = [...mv.def.strike];
      this.aimed(1);
      this.blow(e.body, toDeg(e.angle));
    } else if (e.kind === 'hit' && e.art === ID && e.by === this.fi) {
      // the rules' hit is the strike's middle as it touches; the fist lands on the struck face, along the blow
      const at = { x: e.x * U, y: e.y * U };
      const tl = this.w.target(e.fighter).getLocation();
      const along = (tl.x - at.x) * Math.cos(e.angle) + (tl.y - at.y) * Math.sin(e.angle);
      const go = Math.max(0, along - RT_BODY.radius * U);
      at.x += Math.cos(e.angle) * go;
      at.y += Math.sin(e.angle) * go;
      let best: Burst | null = null;
      let bd = Infinity;
      for (const b of this.bursts) {
        if (b.hit) continue;
        const d = Math.hypot(b.x1 - at.x, b.y1 - at.y) + (b.done ? 1000 : 0);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      const kind = best ? best.kind : 'R';
      if (best) {
        best.hit = true;
        best.done = true;
        best.u = 1;
        best.x1 = at.x;
        best.y1 = at.y;
      }
      const line = toDeg(e.angle);
      this.impact(at, line, kind, !!this.mv?.linked && kind === 'heavy');
      if (kind === 'palm') this.print(this.w.target(e.fighter), at, line);
    } else if ((e.kind === 'cancel' || e.kind === 'break') && e.fighter === this.fi && e.art === ID) {
      if (this.mv) this.goBack();
    }
  }

  private goBack() {
    if (!this.mv) return;
    this.mv.phase = 'back';
    this.mv.t = 0;
    this.mv.from = [...this.pose];
  }

  /** JlaxFists.blow: the Qi fist sets off from the knuckles along the strike, to where it will end. */
  private blow(slot: number, angle: number) {
    const mv = this.mv!;
    const kn = this.knuckles();
    const body = this.w.fight.bodies[slot];
    const bx = body ? body.x * U : kn.x;
    const by = body ? body.y * U : kn.y;
    const reach = body ? Math.hypot(body.vx, body.vy) * body.life * U : 25;
    const K =
      this.qiK() *
      this.big('size') *
      (mv.kind === 'heavy' ? (mv.linked ? 1.4 : 1.25) : mv.kind === 'palm' ? 0.75 : 1);
    this.bursts.push({
      slot,
      kind: mv.kind,
      x0: kn.x,
      y0: kn.y,
      x1: bx + fcos(angle) * reach,
      y1: by + fsin(angle) * reach,
      bx,
      by,
      angle,
      u: 0,
      t: 0,
      done: false,
      hit: false,
      K,
    });
    // the push: a puff of Qi off the knuckles, heavier for the heavy punch
    const L = this.big('launch') * (mv.kind === 'heavy' ? 1.6 : mv.kind === 'palm' ? 1.3 : 1);
    const n = Math.round(3 * L);
    for (let i = 0; i < n; i++) {
      const a = angle + (this.R() - 0.5) * 50;
      const s = (60 + this.R() * 120) * Math.sqrt(this.big('size'));
      this.w.particles.addHitParticle(
        kn,
        { x: fcos(a) * s, y: fsin(a) * s },
        (3 + this.R() * 3) * GROUND * Math.sqrt(L),
        1,
        0.12 + this.R() * 0.1,
        this.R() < 0.5 ? TINT : WHITE,
      );
    }
  }

  /**
   * M5m (r2_fist_impact), JlaxFists.impact: a white flash, an upright shock ring standing across the blow, chips and
   * grit thrown off the struck face, a camera kick (one a moment). The palm's ring is wider, the heavy punch's wider
   * still, a linked finisher's the widest.
   */
  private impact(at: Vec, line: number, kind: Kind, linked: boolean) {
    // the heavy punch as a grade higher (the mod's rings grow 10 u a grade), a linked finisher a little more again
    const grade = kind === 'heavy' ? 1 : 0;
    const K = this.big('hit') * this.big('size') * (linked ? 1.15 : 1);
    const r =
      (this.ringR() + 10 * grade) * (kind === 'palm' ? 1.3 : 1) * IMPACT_GROUND * K;
    this.impacts.push({ x: at.x, y: at.y, f: line, r, t: 0 });
    const P = this.w.particles;
    P.addHitParticle(at, null, r * 2.2, 1, 0.12, TINT);
    P.addHitParticle(at, null, r * 1.2, 1, 0.08, WHITE);
    const chips = this.chipsN() + grade * 2 + (kind === 'palm' ? 2 : 0);
    const k = Math.sqrt(K);
    for (let i = 0; i < chips; i++) {
      // most fly back off the struck face toward the striker, a few on through
      const back = this.R() < 0.75;
      const a = line + (back ? 180 : 0) + (this.R() - 0.5) * (back ? 150 : 60);
      const v = (120 + this.R() * 260) * (1 + grade * 0.12) * IMPACT_GROUND * k;
      const vel = { x: fcos(a) * v, y: fsin(a) * v };
      if (this.R() < 0.65)
        P.addHitParticle(at, vel, (6 + this.R() * 6 + grade) * IMPACT_GROUND * k, 1, 0.35 + this.R() * 0.4, CHIP);
      else
        P.addSmokeParticle(
          at,
          { x: vel.x * 0.25, y: vel.y * 0.25 },
          10 * IMPACT_GROUND * k + this.R() * r * 0.3,
          0.6,
          0.7 + this.R() * 0.5,
          GRIT,
          () => this.R(),
        );
    }
    if (this.clk - this.shookAt > 0.1) {
      this.shookAt = this.clk;
      // the mod's kick by grade (a palm's 1.25 times), a linked finisher's a little harder
      this.shake(
        (2 + 1.6 * grade) * (kind === 'palm' ? 1.25 : 1) * (linked ? 1.2 : 1),
        0.2 + 0.03 * grade,
      );
    }
  }

  /** Echoing Palm's print (JlaxFists.print, renderPrints): the Qi palm laid on the foe along its push, fading. */
  private print(tgt: Target, at: Vec, line: number) {
    if (tgt.air) return;
    const tl = tgt.getLocation();
    const dx = at.x - tl.x;
    const dy = at.y - tl.y;
    const back = (-tgt.getFacing() * Math.PI) / 180;
    this.prints.push({
      tgt,
      lx: dx * Math.cos(back) - dy * Math.sin(back),
      ly: dx * Math.sin(back) + dy * Math.cos(back),
      la: line - tgt.getFacing(),
      t: 0,
      life: 0.7 * this.big('linger'),
      K: this.qiK() * this.big('size') * 0.75,
    });
  }

  step(amount: number) {
    this.clk += amount;
    const mv = this.mv;
    if (mv) {
      mv.t += amount;
      const d = mv.def;
      if (mv.phase === 'wind') {
        const c = this.fighter.cast;
        if (!c || c.art !== ID) this.goBack();
        else {
          // drawn back (ease out), then thrown (ease in) to reach its key as the windup ends
          const q = clamp(c.t / Math.max(0.01, c.windup));
          mv.aim = this.aimOf(c.aimX, c.aimY);
          if (q < d.draw) {
            lerpPose(mv.from, d.chamber, ease('out', q / d.draw), this.pose);
            this.aimed(0);
          } else {
            const u = (q - d.draw) / Math.max(0.01, 1 - d.draw);
            lerpPose(d.chamber, d.strike, ease('in', u), this.pose);
            this.aimed(u);
          }
        }
      } else if (mv.phase === 'post') {
        if (mv.t < d.holdT) {
          lerpPose(d.strike, d.hold, ease('linear', mv.t / d.holdT), this.pose);
          this.aimed(1);
        } else if (mv.t < d.holdT + d.backT) {
          const u = ease('inout', (mv.t - d.holdT) / d.backT);
          lerpPose(d.hold, d.back, u, this.pose);
          this.aimed(1 - u);
        } else this.goBack();
      } else {
        // the ease back to the guard (rig returnTime 0.15)
        const u = ease('inout', mv.t / 0.15);
        lerpPose(mv.from, GUARD, u, this.pose);
        if (mv.t >= 0.15) this.mv = null;
      }
    }
    // the heavy punch: sparks drawn in to the fist as it gathers (the clap's gatherRamp, in the fist)
    const q = this.charge();
    if (q >= 0) {
      const c = Math.pow(q, 2.4);
      const linked = this.mv!.linked;
      this.gatherAcc += amount * (8 + 70 * c) * (linked ? 1.5 : 1) * this.big('gather');
      const hd = this.arm(0).hd;
      while (this.gatherAcc >= 1) {
        this.gatherAcc -= 1;
        const ang = this.R() * 360;
        const dd = (12 + 16 * c + this.R() * 8) * GROUND * Math.sqrt(this.big('size'));
        const life = 0.12 + 0.1 * this.R();
        const from = { x: hd.x + fcos(ang) * dd, y: hd.y + fsin(ang) * dd };
        this.w.particles.addHitParticle(
          from,
          { x: (hd.x - from.x) / life, y: (hd.y - from.y) / life },
          (2 + 3 * c) * GROUND * 1.5,
          0.4 + 0.6 * c,
          life,
          this.R() < 0.5 ? TINT : WHITE,
        );
      }
    }
    // the Qi fists: their heads ride the rules' strikes
    const fight = this.w.fight;
    for (const b of this.bursts) {
      b.t += amount;
      if (b.done) continue;
      const body = fight.bodies[b.slot];
      if (body && body.active && body.art === ID && body.owner === this.fi) {
        const total = (b.x1 - b.x0) * fcos(b.angle) + (b.y1 - b.y0) * fsin(b.angle);
        const now = (body.x * U - b.x0) * fcos(b.angle) + (body.y * U - b.y0) * fsin(b.angle);
        b.u = total > 0.01 ? clamp(now / total) : 1;
      } else {
        // it ran its range (a hit ends it at the hit, above): the Qi spends itself in the air
        b.done = true;
        b.u = 1;
      }
    }
    const bt = this.burstT();
    this.bursts = this.bursts.filter((b) => b.t < bt * 2.5);
    for (const m of this.impacts) m.t += amount;
    this.impacts = this.impacts.filter((m) => m.t < IMPACT_LIFE);
    for (const p of this.prints) p.t += amount;
    this.prints = this.prints.filter((p) => p.t < p.life && p.tgt.isAlive());
  }

  busy() {
    return true; // the guard is drawn whenever a fist art is held
  }

  // ── drawing ──
  /** The fists and arms are out while a fist art is held, and through any blow. */
  private armsShown() {
    const f = this.fighter;
    if (!f.alive || f.fled || f.dash) return false;
    if (this.mv) return true;
    const held = f.stance ? (RT_ARTS as Record<string, RtArt | undefined>)[f.stance] : undefined;
    return !!held?.tags.includes('fist');
  }
  /** One arm (JlaxArmRig.drawArm's drawn sleeve): the upper sleeve darker, the forearm, the trim cuff, the fist. */
  private drawArm(s: 0 | 1, a: number) {
    const j = this.arm(s);
    const side = SIDES[this.fighter.side % 2]!;
    const k = j.k;
    const quad = (p: Vec, q: Vec, w0: number, w1: number, grow: number): Pt[] => {
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L;
      const ny = dx / L;
      const h0 = (w0 / 2) * k + grow;
      const h1 = (w1 / 2) * k + grow;
      return [
        [p.x + nx * h0, p.y + ny * h0],
        [q.x + nx * h1, q.y + ny * h1],
        [q.x - nx * h1, q.y - ny * h1],
        [p.x - nx * h0, p.y - ny * h0],
      ];
    };
    const disc = (c: Vec, r: number): Pt[] => {
      const pts: Pt[] = [];
      for (let i = 0; i < 14; i++) pts.push([c.x + fcos(i * 25.7) * r, c.y + fsin(i * 25.7) * r]);
      return pts;
    };
    const cuff0 = { x: j.wr.x - fcos(j.a2) * 1.2 * k, y: j.wr.y - fsin(j.a2) * 1.2 * k };
    // a dark edge first, so the arm reads against the robe
    const o = 0.6 * k;
    poly(quad(j.sh, j.e, SLEEVE, SLEEVE * 0.9, o), DARK, a * 0.45);
    poly(quad(j.e, j.wr, SLEEVE * 0.9, CUFF, o), DARK, a * 0.45);
    poly(disc(j.hd, HAND_R * k + o), DARK, a * 0.5);
    poly(quad(j.sh, j.e, SLEEVE, SLEEVE * 0.9, 0), shade(side.robe, 0.78), a);
    poly(disc(j.e, SLEEVE * 0.45 * k), shade(side.robe, 0.78), a);
    poly(quad(j.e, cuff0, SLEEVE * 0.9, CUFF, 0), side.robe, a);
    poly(quad(cuff0, j.wr, CUFF + 0.1, CUFF + 0.2, 0), side.trim, a);
    poly(disc(j.hd, HAND_R * k), SKIN, a);
    // the knuckles' ridge, lit toward the blow
    M.blob(j.kn.x, j.kn.y, HAND_R * 1.6 * k, HAND_R * 0.9 * k, j.a2 + 90, WHITE, a * 0.12);
  }
  /** The heavy punch's gathering: light swelling in the fist (renderGather). */
  private drawGather(a: number) {
    const q = this.charge();
    if (q <= 0) return;
    const c = Math.pow(q, 1.4);
    const hd = this.arm(0).hd;
    const flick = 0.75 + 0.25 * this.R();
    const Kg = this.big('gather') * Math.sqrt(this.big('size')) * (this.mv!.linked ? 1.3 : 1);
    const s = (5 + 12 * c) * Kg * 1.3;
    M.blob(hd.x, hd.y, s * 2, s * 2, 0, TINT, a * (0.4 + 0.6 * c) * flick * 0.6);
    M.blob(hd.x, hd.y, s, s, 0, TINT, a * (0.4 + 0.6 * c) * flick);
    M.blob(hd.x, hd.y, s * 0.45, s * 0.45, 0, WHITE, a * c * c * flick);
  }
  /** JlaxFists.render: the knuckles' Qi while the blow lands, each Qi fist (its after-image, its halo). */
  private drawBursts(a: number) {
    if (this.inHit() && this.mv) {
      const kn = this.knuckles();
      const s =
        GLOW_SIZE *
        GLOW_GROUND *
        this.glowK() *
        Math.sqrt(this.big('launch') * this.big('size')) *
        (this.mv.kind === 'heavy' ? 1.2 : this.mv.kind === 'palm' ? 1.1 : 1);
      M.blob(kn.x, kn.y, s, s, 0, TINT, a * 0.8);
      M.blob(kn.x, kn.y, s * 0.35, s * 0.35, 0, WHITE, a * 0.3);
    }
    const BT = this.burstT();
    for (const b of this.bursts) {
      const tu = Math.min(1, b.t / BT);
      const fade = Math.max(0, b.t > BT ? 1 - (b.t - BT) / (BT * 1.5) : 1);
      if (fade <= 0) continue;
      const shape = b.kind === 'palm' ? PALM : FIST;
      const W = shape.w * GROUND * b.K;
      const H = shape.h * GROUND * b.K;
      const grow = 0.7 + 0.6 * b.u + (b.hit && b.u >= 1 && b.t > BT ? (0.3 * (b.t - BT)) / BT : 0);
      const at = (u: number) => ({ x: b.x0 + (b.x1 - b.x0) * u, y: b.y0 + (b.y1 - b.y0) * u });
      const p = at(b.u);
      // the after-image follows the mod's clock (the Qi's 0.12 s), behind the head on the rules' strike
      const gu = Math.max(0, Math.min(b.u, tu) - 0.25);
      const pg = at(gu);
      // the streak of the short way flown, between them
      M.seg(pg.x, pg.y, p.x, p.y, W * 0.35, TINT, a * 0.35 * fade, false);
      drawShape(shape, pg.x, pg.y, b.angle, W * grow * 0.85, H * grow * 0.85, TINT, a * 0.35 * fade);
      drawShape(shape, p.x, p.y, b.angle, W * grow, H * grow, TINT, a * 0.9 * fade);
      // the halo (0.4 with a shadow sprite), at the head and behind it
      const gs = GLOW_SIZE * GLOW_GROUND * b.K * (0.8 + 0.7 * b.u) * (b.hit && b.u >= 1 ? 1.6 : 1);
      M.blob(p.x, p.y, gs, gs, 0, TINT, a * 0.9 * fade * 0.4);
      const ph = at(Math.max(0, Math.min(b.u, tu) - 0.3));
      M.blob(ph.x, ph.y, gs * 0.6, gs * 0.6, 0, TINT, a * 0.4 * fade * 0.4);
    }
  }
  /** M5m (r2_fist_impact), renderImpacts: the shock rings rolling out across the blow, and the flash. */
  private drawImpacts(a: number) {
    for (const m of this.impacts) {
      const u = m.t / IMPACT_LIFE;
      const e = 1 - (1 - u) * (1 - u) * (1 - u);
      const r = m.r * (0.25 + 0.75 * e);
      M.ring(m.x, m.y, m.f, r, IMPACT_ASP, r * 0.35, TINT, a * 0.9 * (1 - u));
      if (u > 0.15) M.ring(m.x, m.y, m.f, r * 0.6, IMPACT_ASP, r * 0.2, TINT, a * 0.5 * (1 - u));
      if (u > 0.35) continue;
      const k = 1 - u / 0.35;
      M.blob(m.x, m.y, m.r * 2.8, m.r * 2.8, 0, TINT, a * k);
      M.blob(m.x, m.y, m.r * 1.3, m.r * 1.3, 0, WHITE, a * k);
    }
  }
  /** renderPrints: the Qi palm laid on the foe, pulsing faster as it fades. */
  private drawPrints(a: number) {
    for (const p of this.prints) {
      const tl = p.tgt.getLocation();
      const fr = (p.tgt.getFacing() * Math.PI) / 180;
      const x = tl.x + p.lx * Math.cos(fr) - p.ly * Math.sin(fr);
      const y = tl.y + p.lx * Math.sin(fr) + p.ly * Math.cos(fr);
      const u = p.t / p.life;
      const pulse = 0.55 + 0.45 * Math.sin(p.t * (6 + 20 * u) * 2);
      const W = PALM.w * GROUND * p.K * 0.8;
      const H = PALM.h * GROUND * p.K * 0.8;
      drawShape(PALM, x, y, p.la + p.tgt.getFacing(), W, H, TINT, a * (0.9 - 0.55 * u) * pulse * (1 - u));
    }
  }
  draw(a: number, below: boolean) {
    if (below) return;
    if (this.armsShown()) {
      // the arm that isn't striking first, the striking one over it
      const first: 0 | 1 = this.mv && this.mv.def.hand === 1 ? 0 : 1;
      this.drawArm(first, a);
      this.drawArm(first === 0 ? 1 : 0, a);
    }
    this.drawPrints(a);
    this.drawGather(a);
    this.drawBursts(a);
    this.drawImpacts(a);
  }
}
