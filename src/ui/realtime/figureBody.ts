// The figure's body in the fight: where a fighter's figure stands, which way it faces, its stride, its recoil and
// where its right hand is. It draws nothing: the figures are the 3D ones (fig3d/layer.ts), which read their place and
// facing from here through the scene (scene.ts figureSpot, figurePlace, figureFacing), and the arts take the hand
// (scene.ts handOf). The view only: it reads a fighter and the events; it never changes the fight, and rolls nothing.
//
// What is left of R4's drawn rig (rig.ts, removed 2026-12-08 by Jan's call, with its cloth, hair, outfits and
// painted finish): its facing rules (DIRS, HEADING), its stride and lunge, and the right arm the mod's keys turn at
// shoulder and elbow (rig.json's numbers), kept only to put the hand where the drawn arm put it.
import { Container } from 'pixi.js';
import { REALMS, type RealmId } from '../../content/realms.ts';
import { RT_ARTS, type RtArt } from '../../content/realtime.ts';
import type { RtFighter } from '../../core/realtime/fight.ts';

/**
 * An experiment (Jan: "Try just keeping it to four cardinal directions"): the figure faces only east, south, west or
 * north, whichever its fighter's facing is nearest. The fight is untouched: a fighter still aims anywhere. `past` is
 * how far past a diagonal (radians) the facing goes before the figure turns, so it doesn't flicker on one; `rate`
 * how fast it comes round (a second). ?dirs=4, or N.
 */
export const DIRS = {
  four: new URLSearchParams(globalThis.location?.search ?? '').get('dirs') === '4',
  past: 0.14,
  rate: 22,
};

/**
 * Where the body looks (Jan: "Make aiming/following the cursor separate from movement"): a figure faces the way it
 * moves, and turns to its aim only to strike (a windup, the strike, and `hold` seconds after), as the action RPGs
 * with a free cursor do when they have no strafing or backpedal to play. Standing, it stays as it was. The view
 * only: the fight's facing is still the aim. `least` is the speed (m/s) it counts as moving from, `rate` how fast it
 * comes round (a second). M in a fight puts it back to always facing the aim (?aimface the same).
 */
export const HEADING = {
  on: !new URLSearchParams(globalThis.location?.search ?? '').has('aimface'),
  least: 0.6,
  // (Jan: "the backpedal should recover much slower, like a second or something. Cuz its still twitchy": at 0.45 s
  // it turned to run between two casts and back again for the next)
  hold: 1,
  rate: 26,
  /** Flying it comes round slower, a body swung in the air rather than a step (the brake's turn to face the new way). */
  flyRate: 7,
};

/** The body's knobs (R4's rig's numbers). Lengths in metres, local x forward and y to the right. */
export const FIGURE = {
  /** The figure's size across: below `farPx` of it on screen the scene draws each fighter as its symbol. */
  length: 1.1,
  farPx: 14,
  shoulderW: 0.2,
  /** The arm, upper and fore, as the flat rig laid it out from above. */
  upper: 0.25,
  fore: 0.23,
  /** Behind the shoulders an arm hangs down, so its length there counts this much (from above). */
  hang: 0.4,
  /** An arm hanging straight down reaches this share of its length from above (the idle's hands at the sides). */
  dropped: 0.3,
  /** Where a sword at rest is held: the hand by the right hip (local metres from the shoulder: forward, right). */
  hipX: -0.05,
  hipY: 0.1,
  /** Degrees a second the arm turns toward its pose (eased). */
  armRate: 22,
  /** The lean: metres the top runs ahead of the feet per m/s, its most on foot and flying, and how fast. */
  leanPer: 0.012,
  leanMax: 0.06,
  leanFly: 0.09,
  leanRate: 9,
  /** The gait: metres a step covers at a walk and more per m/s; the free arm's swing and the shoulders' twist. */
  stride: 0.55,
  strideK: 0.12,
  armSwing: 0.15,
  twist: 0.035,
  /** A strike's lunge: seconds of the fighter's, and how far the top drives into it. */
  lunge: 0.24,
  lungeReach: 0.12,
  /** A hit's recoil (m). */
  recoil: 0.09,
  /** The Dharma Avatar behind a far fighter's symbol (scene.ts drawSymbols): from this realm, its size in figures
   *  there, and how much it grows a realm after. */
  avatarFrom: 'nascent-soul' as RealmId,
  avatarSize: 3,
  avatarGrow: 0.5,
};
/** How high the shoulder is (m), and how much longer a hanging arm is than the flat rig laid it out (R5.3). */
const SHOULDER_H = 1.4;
const ARM_LONG = 1.3;

/** The aura's radius in metres by major realm (Qi Condensation 1.5 m across, Foundation 3, Core 6, Nascent Soul 15). */
export const AURA_RADIUS = [0.75, 1.5, 3, 7.5, 12, 18, 26, 36, 50];

export const realmIndex = (id: RealmId) =>
  Math.max(
    0,
    REALMS.findIndex((r) => r.id === id),
  );
/** The aura's radius for a fighter, a little wider each stage of its realm. */
export const auraRadius = (f: RtFighter) =>
  (AURA_RADIUS[realmIndex(f.realm)] ?? 50) * (0.9 + 0.02 * f.stage);

const rad = Math.PI / 180;

/** The right arm's pose in the mod's frame: degrees, 0 forward, toward the figure's left positive; elbow against upper. */
interface Arm {
  upper: number;
  elbow: number;
}
const arm = (upper: number, elbow: number): Arm => ({ upper, elbow });
/** rig.json's keys and moves (the mod's numbers), the right arm's. */
const POSES = {
  /** Hands at the sides (Jan: "a 'hands to the sides' casual pose"). */
  idle: arm(-100, 12),
  guard: arm(-150, 140),
  chamberR: arm(-160, 150),
  chamberL: arm(-150, 140),
  punchR: arm(4, 0),
  punchL: arm(-150, 140),
  palmDraw: arm(-150, 150),
  palmPush: arm(4, -2),
  /** The clap's hold: both hands forward, meeting; a spell's charge gathers there. */
  gather: arm(30, 8),
  /** Flying: the arms out for balance, a little back (a skateboard's). */
  ride: arm(-135, -12),
  /** A dash: the arms swept back behind (Jan: "arms further back instead of t posing"). */
  sweep: arm(-168, -4),
  /** Mountain Ram's charge: braced, forearms across the front. */
  brace: arm(-30, 115),
};

/** Ways to lie fallen (picked by the fighter, so a crowd's dead don't all lie alike): the right arm, and where the top
 *  lies from the hips (local metres). */
const FALLEN: { arm: Arm; top: [number, number] }[] = [
  // sprawled forward, arms flung wide
  { arm: arm(-100, 20), top: [0.45, 0] },
  // on its back, one arm thrown over the head, the other at its side
  { arm: arm(10, 30), top: [0.42, 0.06] },
  // on its side, curled, both arms drawn in front
  { arm: arm(20, 110), top: [0.3, -0.18] },
  // face down, arms under it
  { arm: arm(-170, 0), top: [0.5, 0] },
];

const tagged = (art: string | null | undefined, tag: string) =>
  !!art && !!(RT_ARTS as Record<string, RtArt | undefined>)[art]?.tags.includes(tag);

const turnTo = (from: number, to: number) => {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
};

/** One fighter's figure body: its place, facing, stride, recoil and right hand. */
export class FigureBody {
  /** In the world's metres, turned to the facing; the scene places it, and reads the 3D figure's place off it. */
  readonly root = new Container();
  /** Which way it lies once fallen (FALLEN), picked by the fighter. */
  private readonly fallen: (typeof FALLEN)[number];
  /** A dash sweeps the arm back, at full length behind. */
  private sweeping = false;

  private ready = false;
  private lx = 0;
  private ly = 0;
  /** Where the top (head and shoulders) sits over the feet, local metres. */
  private topX = 0;
  private topY = 0;
  private right: Arm = { ...POSES.idle };
  /** A release played over the windup's pose: which pose, and seconds of the fighter's left. */
  private hold: { pose: Arm; t: number } | null = null;
  private punchLeft = false;
  private recoilX = 0;
  private recoilY = 0;
  /** The gait's phase (radians, a step each pi). */
  private phase = 0;
  /** Steps taken on foot so far (the scene marks each: a ring of dust, a streak), odd ones the left foot's. */
  footfalls = 0;
  /**
   * The stride's push (Jan: "make each step matter instead of making it feel like an escalator"): −1 to 1 over a
   * step, forward as the foot drives off and back as the next one lands, by how much it is striding.
   */
  get surge(): number {
    return Math.cos(this.phase * 2) * this.stepping;
  }
  /** How much it strides (0 standing to 1), how much it flies (0 to 1), and its speed for the gait. */
  private stepping = 0;
  private flying = 0;
  private gaitSpeed = 0;
  /** Whether the arm is free to swing with the stride (nothing else poses it). */
  private swinging = false;
  /** How much the right arm hangs straight down (0 reaching out, 1 hanging), eased. */
  private drop = 1;
  /** Seconds of the fighter's left in a strike's lunge. */
  private lungeT = 0;
  /** The right hand this frame, local metres. */
  private hx = 0;
  private hy = 0;
  /** The blade's angle off the facing (degrees, toward the right) while a sword art is held, else null. */
  blade: number | null = null;
  /**
   * How far the figure leans with the view: tan of the tilt, 0 from straight above. The hand is lifted up the screen
   * by its height times this, as the ground draws a cliff's face.
   */
  lean = 0;
  /** How much of the figure stands (1 alive, easing to 0 as it falls), which the lean goes by. */
  private upright = 1;

  /** DIRS: the quarter the figure faces (0 east, 1 south, 2 west, 3 north; −1 with DIRS off, −2 before its first frame),
   *  and the facing it is shown at, coming round to that quarter. */
  private quarter = -2;
  private shown = 0;

  /** HEADING: seconds left looking along the aim after a strike, and the heading held (null before the first). */
  private aimHold = 0;
  private heading: number | null = null;

  constructor(f: RtFighter) {
    this.fallen = FALLEN[(f.index * 7 + 3) % FALLEN.length]!;
  }

  /** Where the right hand is in the world's metres, for the blade (null before the first step, or drawn far out). */
  handAt(): { x: number; y: number } | null {
    if (!this.ready || !this.root.visible) return null;
    const r = this.root;
    const c = Math.cos(r.rotation);
    const s = Math.sin(r.rotation);
    const k = r.scale.x;
    // (the flat rig's arm is short for the view from above: hanging, it is an arm's real length, the hand by the hip)
    const height = SHOULDER_H - (FIGURE.upper + FIGURE.fore) * (this.drop * ARM_LONG);
    return {
      x: r.position.x + (this.hx * c - this.hy * s) * k,
      y: r.position.y + (this.hx * s + this.hy * c) * k - height * this.lean * this.upright * k,
    };
  }

  /** A hit on this fighter: the body gives along the blow (radians). */
  struck(angle: number) {
    this.recoilX += Math.cos(angle) * FIGURE.recoil;
    this.recoilY += Math.sin(angle) * FIGURE.recoil;
  }

  /** A windup let go: a fist punches, a spell's palm pushes (a sword's arm follows its blade). */
  released(art: string) {
    if (!tagged(art, 'movement')) {
      this.lungeT = FIGURE.lunge;
      this.aimHold = HEADING.hold;
    }
    if (tagged(art, 'fist')) {
      this.hold = { pose: this.punchLeft ? POSES.punchL : POSES.punchR, t: 0.14 };
      this.punchLeft = !this.punchLeft;
    } else if (tagged(art, 'spell')) this.hold = { pose: POSES.palmPush, t: 0.14 };
  }

  /** The recoil's offset in metres, which the scene adds to where it places the root. */
  get recoil() {
    return { x: this.recoilX, y: this.recoilY };
  }

  /**
   * The facing the figure is shown at this frame: its fighter's aim while it strikes, else the way it moves
   * (HEADING), and under DIRS the nearest quarter to that.
   */
  face(f: RtFighter, dt: number, free = HEADING.on): number {
    let a = f.facing;
    if (free) {
      if (f.cast || f.recover > 0) this.aimHold = HEADING.hold;
      else this.aimHold = Math.max(0, this.aimHold - dt);
      const speed = Math.hypot(f.vx, f.vy);
      if (this.heading === null || this.aimHold > 0 || !f.alive)
        a = f.alive ? f.facing : (this.heading ?? f.facing);
      // braking in flight against its way, it faces where it will go, leaning back into it as it slows
      else if (f.braking !== null) a = f.braking;
      else if (speed > HEADING.least && f.stagger <= 0) a = Math.atan2(f.vy, f.vx);
      else a = this.heading;
      this.heading = a;
    } else this.heading = null;
    const H = Math.PI / 2;
    const first = this.quarter === -2;
    if (DIRS.four) {
      const off = Math.atan2(Math.sin(a - this.quarter * H), Math.cos(a - this.quarter * H));
      if (this.quarter < 0 || Math.abs(off) > H / 2 + DIRS.past)
        this.quarter = ((Math.round(a / H) % 4) + 4) % 4;
      a = this.quarter * H;
    } else this.quarter = -1;
    if (first || (!DIRS.four && !free)) return (this.shown = a);
    const d = Math.atan2(Math.sin(a - this.shown), Math.cos(a - this.shown));
    const rate = DIRS.four ? DIRS.rate : f.flying ? HEADING.flyRate : HEADING.rate;
    return (this.shown += d * (1 - Math.exp(-rate * dt)));
  }

  /** The facing last shown (face()). */
  get facing(): number {
    return this.shown;
  }

  /**
   * Steps the body; face() comes first each frame. dt in world seconds, own in the fighter's (its arm keeps time with
   * its windups). `x`, `y` are where the root is placed; `air` its height over the ground in metres.
   */
  step(f: RtFighter, dt: number, own: number, x: number, y: number, air: number) {
    const facing = this.shown;
    const c = Math.cos(facing);
    const sn = Math.sin(facing);
    const vx = dt > 0 && this.ready ? (x - this.lx) / dt : 0;
    const vy = dt > 0 && this.ready ? (y - this.ly) / dt : 0;
    this.lx = x;
    this.ly = y;
    const speed = Math.hypot(vx, vy);
    // the velocity in the figure's frame
    const lvx = vx * c + vy * sn;
    const lvy = -vx * sn + vy * c;

    // flying: a dash or a movement art, or off the ground; else on foot
    const ease = 1 - Math.exp(-FIGURE.leanRate * dt);
    const flyingNow = f.alive && (f.dash !== null || air > 0.3);
    this.flying += ((flyingNow ? 1 : 0) - this.flying) * ease;
    this.upright += ((f.alive ? 1 : 0) - this.upright) * (1 - Math.exp(-6 * dt));
    // the lean: only a little, the way it goes (a skateboard's, not lying down); a fallen figure lies along its facing
    const max = FIGURE.leanMax + (FIGURE.leanFly - FIGURE.leanMax) * this.flying;
    const k = Math.min(max, speed * FIGURE.leanPer) / Math.max(0.01, speed);
    // a strike drives the top into it, out and back over the lunge
    this.lungeT = Math.max(0, this.lungeT - own);
    const lu = this.lungeT > 0 ? Math.sin((1 - this.lungeT / FIGURE.lunge) * Math.PI) : 0;
    const tx = f.alive ? lvx * k + FIGURE.lungeReach * lu : this.fallen.top[0];
    const ty = f.alive ? lvy * k : this.fallen.top[1];
    this.topX += (tx - this.topX) * ease;
    this.topY += (ty - this.topY) * ease;
    this.recoilX *= Math.exp(-10 * dt);
    this.recoilY *= Math.exp(-10 * dt);

    // the gait: a step each pi of phase, longer steps the faster it goes
    const onFoot = f.alive && !flyingNow && speed > 0.4;
    this.gaitSpeed = Math.min(speed, 9);
    if (onFoot) {
      const was = Math.floor(this.phase / Math.PI);
      this.phase += (speed / (FIGURE.stride + FIGURE.strideK * speed)) * Math.PI * dt;
      if (Math.floor(this.phase / Math.PI) !== was) this.footfalls++;
    }
    this.stepping += ((onFoot ? Math.min(1, speed / 2) : 0) - this.stepping) * ease;

    // the arm: toward this moment's pose, on the fighter's own clock; then the hand
    this.armStep(f, own);
    this.placeHand();
    this.ready = true;
  }

  private armStep(f: RtFighter, own: number) {
    let want: Arm = POSES.idle;
    const cast = f.cast ?? f.cast2;
    const swordHeld = tagged(f.stance, 'sword');
    this.sweeping = f.alive && !!f.dash && f.dash.art !== 'mountain-ram';
    if (!f.alive) want = this.fallen.arm;
    else if (f.dash) want = f.dash.art === 'mountain-ram' ? POSES.brace : POSES.sweep;
    else if (this.hold) want = this.hold.pose;
    else if (cast && tagged(cast.art, 'fist'))
      want = this.punchLeft ? POSES.chamberL : POSES.chamberR;
    else if (cast && tagged(cast.art, 'spell')) {
      // a basic: the palm draws back and pushes as the windup runs; a full cast: both hands gather in front
      if (cast.basic !== undefined) {
        const u = Math.min(1, cast.t / Math.max(0.03, cast.windup));
        want = mixArm(POSES.palmDraw, POSES.palmPush, u * u);
      } else want = POSES.gather;
    } else if (tagged(f.stance, 'fist')) want = POSES.guard;
    else if (this.flying > 0.5) want = POSES.ride;
    this.swinging = want === POSES.idle && !(swordHeld && f.alive && this.blade !== null);
    if (this.hold) {
      this.hold.t -= own;
      if (this.hold.t <= 0) this.hold = null;
    }
    // a held sword: kept close (Jan: not pointed at the foe), the hand by the hip while the blade rests back along
    // the side, reaching out along it as a cut swings it forward
    let to = want;
    let drop = want === POSES.idle ? 1 : 0;
    if (swordHeld && f.alive && !f.dash && this.blade !== null && !this.hold) {
      const b = this.blade * rad;
      const back = Math.max(0, Math.min(1, (Math.abs(this.blade) - 60) / 70));
      const tx = Math.cos(b) * 0.4 * (1 - back) + FIGURE.hipX * back;
      const ty = Math.sin(b) * 0.4 * (1 - back) + FIGURE.hipY * back;
      to = ik(tx, ty);
      drop = back * 0.6;
    }
    const k = 1 - Math.exp(-FIGURE.armRate * own);
    this.right.upper += turnTo(this.right.upper, to.upper) * k;
    this.right.elbow += (to.elbow - this.right.elbow) * k;
    this.drop += (drop - this.drop) * k;
  }

  /** The right hand in local metres: behind the shoulder an arm hangs down, so it reaches less far from above. */
  private placeHand() {
    // the shoulders twist against the stride (the right one forward as the left foot steps), the free arm swings
    const st = Math.sin(this.phase) * this.stepping;
    const sx = this.topX + FIGURE.twist * st;
    const sy = this.topY + FIGURE.shoulderW;
    const u = this.right.upper * rad;
    const fa = (this.right.upper + this.right.elbow) * rad;
    // an arm hanging down is mostly hidden from above: its length shrinks with how far it hangs
    const len = 1 - (1 - FIGURE.dropped) * this.drop;
    const ex = sx + Math.cos(u) * FIGURE.upper * len;
    const ey = sy - Math.sin(u) * FIGURE.upper * len;
    const hx = ex + Math.cos(fa) * FIGURE.fore * len;
    this.hx = hx >= sx ? hx : sx + (hx - sx) * (this.hold || this.sweeping ? 1 : FIGURE.hang);
    this.hy = ey - Math.sin(fa) * FIGURE.fore * len;
    if (this.swinging) this.hx += FIGURE.armSwing * st * Math.min(1, 0.5 + this.gaitSpeed / 6);
  }
}

function mixArm(a: Arm, b: Arm, u: number): Arm {
  return {
    upper: a.upper + turnTo(a.upper, b.upper) * u,
    elbow: a.elbow + (b.elbow - a.elbow) * u,
  };
}
/**
 * The right arm reaching for a point (local metres from the shoulder: forward, right), the elbow out to the right;
 * as the mod's angles.
 */
function ik(tx: number, ty: number): Arm {
  const U = FIGURE.upper;
  const F = FIGURE.fore;
  const d = Math.max(0.08, Math.min(U + F - 0.001, Math.hypot(tx, ty)));
  const phi = Math.atan2(-ty, tx); // the mod's frame: left positive
  const a = Math.acos(Math.max(-1, Math.min(1, (U * U + d * d - F * F) / (2 * U * d))));
  const upper = phi - a; // the elbow to the right
  const ex = Math.cos(upper) * U;
  const ey = -Math.sin(upper) * U;
  const fore = Math.atan2(-(ty - ey), tx - ex);
  return { upper: upper / rad, elbow: turnTo(upper / rad, fore / rad) };
}
