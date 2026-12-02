// R4, the rig: the cultivator's figure in the fight, drawn from above (plan.md R4; read off the Starsector mod's cloth
// rig and arm rig, jlaxionships `JlaxClothRig`, `JlaxArmRig`, `rig.json`, as ideas, not files). The view only: it reads
// a fighter and the events and draws; it never changes the fight, and rolls nothing (its flutter runs on the clock).
//
// The figure lies in the ground's plane as the mod's does, seen from above and behind, head toward where it faces:
//   - the robe: a middle sewn to the body and two side panels whose outer edges are springs in the world, so they
//     trail turns, fan in the wind of running, whip on a dash, jolt on a hit and lift in the air;
//   - the hair: a chain of links from the head, each following the one before (the mod's Celeste-style hair);
//   - standing: at rest the figure below the shoulders draws `stand` of its length (standing, seen from above), and
//     running leans it out to full length; a strafe leans the lower half to the trailing side;
//   - two arms turned at shoulder and elbow, posed by the mod's keys (idle, the punches, the palm, the clap's hold); a
//     sword art's arm reaches along Iron Edge's blade, and the blade is drawn from its hand.
// Drawn in code for now, cut into the parts a painted sheet can drop onto later. Colours by side (a sect's later).
// From Nascent Soul a Dharma Avatar, the same figure large and faint in the aura's light, stands over it. Far out the
// rig gives way to the aura's symbol (scene.ts).
import { Container, Graphics } from 'pixi.js';
import { REALMS, type RealmId } from '../../content/realms.ts';
import { RT_ARTS, type RtArt } from '../../content/realtime.ts';
import type { RtFighter } from '../../core/realtime/fight.ts';

/** The rig's knobs. Lengths in metres (the figure is RIG.length from the top of the head to the hem). */
export const RIG = {
  length: 1.7,
  headX: 0.6,
  headR: 0.13,
  bunX: 0.74,
  bunR: 0.06,
  shoulderX: 0.42,
  shoulderW: 0.19,
  waistX: 0.02,
  waistW: 0.13,
  hemX: -0.86,
  hemW: 0.17,
  /** The length below the shoulders at rest (the mod's `stand`), and how fast it leans out and back. */
  stand: 0.6,
  leanRate: 7,
  /** Degrees the lower half leans to the trailing side on a strafe (the mod's `strafeLean`). */
  strafeLean: 20,
  upper: 0.21,
  fore: 0.19,
  sleeve: 0.08,
  cuff: 0.12,
  hand: 0.04,
  /** Degrees a second the arms turn toward their pose (eased). */
  armRate: 22,
  hairSegs: 6,
  hairLen: 0.58,
  hairW: 0.24,
  hairFollow: 14,
  /** The panels' springs: pull to the painted shape, damping, the wind of moving (s), the most they swing, flutter. */
  pull: 70,
  damp: 9,
  wind: 0.045,
  maxOut: 0.3,
  flutter: 0.02,
  /** A hit's jolt to the cloth and hair (m/s) and the body's recoil (m). */
  hitKick: 3,
  recoil: 0.09,
  /** The rig's tiers by the figure's length on screen in px: the full rig, the frozen rig, and the symbol below. */
  tierFull: 40,
  tierSymbol: 14,
  /** The Dharma Avatar: from this realm, its size in figures there, and how much it grows a realm after. */
  avatarFrom: 'nascent-soul' as RealmId,
  avatarSize: 3,
  avatarGrow: 0.5,
  avatarAlpha: 0.22,
};

/** The aura's radius in metres by major realm (Qi Condensation 1.5 m across, Foundation 3, Core 6, Nascent Soul 15). */
export const AURA_RADIUS = [0.75, 1.5, 3, 7.5, 12, 18, 26, 36, 50];

export const realmIndex = (id: RealmId) => Math.max(0, REALMS.findIndex((r) => r.id === id));
/** The aura's radius for a fighter, a little wider each stage of its realm. */
export const auraRadius = (f: RtFighter) =>
  (AURA_RADIUS[realmIndex(f.realm)] ?? 50) * (0.9 + 0.02 * f.stage);

export type RigTier = 'full' | 'frozen' | 'symbol';

export interface RigColours {
  robe: number;
  trim: number;
  aura: number;
}

const HAIR = 0x17120f;
const HAIR_LIT = 0x3a2c24;
const SKIN = 0xe3c2a0;
const rad = Math.PI / 180;

/** An arm's pose in the mod's frame: degrees, 0 forward, toward the figure's left positive; elbow against upper. */
interface Arm {
  upper: number;
  elbow: number;
}
interface Pose {
  r: Arm;
  l: Arm;
}
const pose = (ru: number, re: number, lu: number, le: number): Pose => ({
  r: { upper: ru, elbow: re },
  l: { upper: lu, elbow: le },
});
/** rig.json's keys and moves (the mod's numbers). */
const POSES = {
  idle: pose(-174.4, 39.9, 166.8, -23.9),
  guard: pose(-168, 150, 168, -150),
  chamberR: pose(-168, 152, 168, -150),
  chamberL: pose(-168, 150, 168, -152),
  punchR: pose(4, 0, 170, -152),
  punchL: pose(-170, 152, -4, 0),
  palmDraw: pose(-162, 156, 160, -20),
  palmPush: pose(4, -2, 162, -24),
  /** The clap's hold: both hands forward, meeting; a spell's charge gathers there. */
  gather: pose(28, 4, -28, -4),
  /** Running hard or dashing: the arms trail. */
  trail: pose(-165, -6, 165, 6),
  /** Mountain Ram's charge: braced, forearms across the front. */
  brace: pose(-40, 120, 40, -120),
  /** Fallen: flung wide. */
  fallen: pose(-115, 20, 120, -15),
};

const tagged = (art: string | null | undefined, tag: string) =>
  !!art && !!(RT_ARTS as Record<string, RtArt | undefined>)[art]?.tags.includes(tag);

interface Node {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
const node = (): Node => ({ x: 0, y: 0, vx: 0, vy: 0 });

/** The panels' seams (sewn to the body) and outer edges, at rest, for the right side (y toward the right). */
const SEAM: [number, number][] = [
  [0.3, 0.15],
  [0.04, 0.12],
  [-0.42, 0.13],
  [-0.86, 0.15],
];
const OUTER: [number, number][] = [
  [0.29, 0.29],
  [0.02, 0.31],
  [-0.44, 0.34],
  [-0.88, 0.3],
];

const turnTo = (from: number, to: number) => {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
};
const lerpColour = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, t));
  const ch = (s: number) => {
    const x = (a >> s) & 255;
    const y = (b >> s) & 255;
    return Math.round(x + (y - x) * k) << s;
  };
  return ch(16) | ch(8) | ch(0);
};

/** One fighter's figure: its springs, its arms and its Graphics. */
export class Rig {
  /** In the world's metres, turned to the facing; the scene places it. */
  readonly root = new Container();
  private readonly g = new Graphics();
  /** The Dharma Avatar, in its own layer under the figures (null below its realm). */
  readonly avatar: Container | null;
  private readonly ag: Graphics | null;
  private readonly realm: number;
  private readonly panelCol: number;
  private readonly sleeveCol: number;

  // the state
  private ready = false;
  private s = RIG.stand;
  private fold = 0;
  private lx = 0;
  private ly = 0;
  private readonly panels: Node[][] = [
    [node(), node(), node(), node()],
    [node(), node(), node(), node()],
  ];
  private readonly hair: Node[] = [];
  private arms: Pose = clonePose(POSES.idle);
  /** A release played over the windup's pose: which pose, and seconds of the fighter's left. */
  private hold: { pose: Pose; t: number } | null = null;
  private punchLeft = false;
  private recoilX = 0;
  private recoilY = 0;
  private clock = 0;
  private frame = 0;
  /** The local x scale (1 standing nowhere, s the rest) the last draw used, and the right hand in local metres. */
  private hand = { x: 0, y: 0 };
  /** The blade's angle off the facing (degrees, toward the right) while a sword art is held, else null. */
  blade: number | null = null;
  avatarX = 0;
  avatarY = 0;
  private avatarA = 0;
  tint = 0xffffff;
  /** Set when it should redraw on the next frame whatever its tier (a hit). */
  private dirty = true;

  constructor(
    f: RtFighter,
    readonly col: RigColours,
  ) {
    this.realm = realmIndex(f.realm);
    this.panelCol = lerpColour(col.robe, 0x000000, 0.18);
    this.sleeveCol = lerpColour(col.robe, 0xffffff, 0.08);
    this.root.addChild(this.g);
    for (let i = 0; i < RIG.hairSegs; i++) this.hair.push(node());
    if (this.realm >= realmIndex(RIG.avatarFrom)) {
      this.avatar = new Container();
      this.ag = new Graphics();
      this.ag.blendMode = 'add';
      this.avatar.addChild(this.ag);
      const size = RIG.avatarSize + RIG.avatarGrow * (this.realm - realmIndex(RIG.avatarFrom));
      this.avatar.scale.set(size);
      this.avatar.alpha = RIG.avatarAlpha;
    } else {
      this.avatar = null;
      this.ag = null;
    }
  }

  // ── the frame: local (x forward, y to the right) to the world ──

  /** The figure's own map: below the shoulders drawn `s` of its length, below the waist leaning by the fold. */
  private map(x: number, y: number): [number, number] {
    const S = RIG.shoulderX;
    if (x >= S) return [x, y];
    let mx = S + (x - S) * this.s;
    let my = y;
    const W = S + (RIG.waistX - S) * this.s;
    if (mx < W && this.fold !== 0) {
      const c = Math.cos(this.fold);
      const sn = Math.sin(this.fold);
      const dx = mx - W;
      mx = W + dx * c - my * sn;
      my = dx * sn + my * c;
    }
    return [mx, my];
  }
  private toWorld(x: number, y: number, fx: number, fy: number, c: number, s: number) {
    return { x: fx + x * c - y * s, y: fy + x * s + y * c };
  }

  /** Where the right hand is in the world's metres, for the blade (null before the first draw). */
  handAt(): { x: number; y: number } | null {
    if (!this.ready || !this.root.visible) return null;
    const r = this.root;
    const c = Math.cos(r.rotation);
    const s = Math.sin(r.rotation);
    const k = r.scale.x;
    return {
      x: r.position.x + (this.hand.x * c - this.hand.y * s) * k,
      y: r.position.y + (this.hand.x * s + this.hand.y * c) * k,
    };
  }

  /** A hit on this fighter: the cloth and hair jolt and the body gives along the blow (radians). */
  struck(angle: number) {
    const kx = Math.cos(angle) * RIG.hitKick;
    const ky = Math.sin(angle) * RIG.hitKick;
    for (const side of this.panels)
      for (const n of side) {
        n.vx += kx;
        n.vy += ky;
      }
    for (const n of this.hair) {
      n.vx += kx * 0.6;
      n.vy += ky * 0.6;
    }
    this.recoilX += Math.cos(angle) * RIG.recoil;
    this.recoilY += Math.sin(angle) * RIG.recoil;
    this.dirty = true;
  }

  /** A windup let go: a fist punches, a spell's palm pushes (a sword's arm follows its blade). */
  released(art: string) {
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
   * Steps the figure: dt in world seconds (the cloth and hair, which live in the world), own in the fighter's
   * (its arms, which keep time with its windups). `x`, `y` and `facing` are where the root is drawn; `air` its height
   * over the ground in metres.
   */
  step(f: RtFighter, dt: number, own: number, x: number, y: number, air: number) {
    this.clock += dt;
    const facing = f.facing;
    const c = Math.cos(facing);
    const sn = Math.sin(facing);
    // the body's velocity this frame (where it is drawn, so a knock or a dash counts)
    const vx = dt > 0 && this.ready ? (x - this.lx) / dt : 0;
    const vy = dt > 0 && this.ready ? (y - this.ly) / dt : 0;
    const jump = this.ready && Math.hypot(x - this.lx, y - this.ly) > 3;
    this.lx = x;
    this.ly = y;
    // the lean: forward running leans out to full length, a strafe leans the lower half to the trailing side, a dash
    // or the dead lie at full length
    const speed = Math.hypot(vx, vy);
    const fwd = speed > 0.01 ? (vx * c + vy * sn) / speed : 0;
    const side = speed > 0.01 ? (-vx * sn + vy * c) / speed : 0;
    const share = Math.min(1, speed / 6);
    let want = RIG.stand;
    let foldWant = 0;
    if (!f.alive) want = 1;
    else if (f.dash) want = 1;
    else if (share > 0.08) {
      if (fwd > 0.3) want = RIG.stand + (1 - RIG.stand) * Math.min(1, 0.3 + share * fwd);
      else if (fwd < -0.3) want = RIG.stand * 0.8;
      foldWant = -side * share * RIG.strafeLean * rad;
    }
    const ease = 1 - Math.exp(-RIG.leanRate * dt);
    this.s += (want - this.s) * ease;
    this.fold += (foldWant - this.fold) * ease;
    this.recoilX *= Math.exp(-10 * dt);
    this.recoilY *= Math.exp(-10 * dt);

    // the robe's panels: springs in the world toward the painted shape, blown back by the wind of moving
    const windX = Math.max(-1.6, Math.min(1.6, -vx * RIG.wind));
    const windY = Math.max(-1.6, Math.min(1.6, -vy * RIG.wind));
    const lift = Math.min(1, air / 1.5);
    const spread = !f.alive ? 0.12 : lift * 0.1;
    for (let p = 0; p < 2; p++) {
      const sgn = p === 0 ? 1 : -1;
      const nodes = this.panels[p]!;
      for (let i = 0; i < 4; i++) {
        const n = nodes[i]!;
        const [ox, oy] = OUTER[i]!;
        const flutter =
          RIG.flutter *
          (0.4 + share) *
          Math.sin(this.clock * (7 + i) + i * 1.7 + p * 2.1 + f.index) *
          (i / 3);
        const [mx, my] = this.map(ox, sgn * (Math.abs(oy) + spread * (i / 3) + flutter));
        const t = this.toWorld(mx, my, x, y, c, sn);
        // the wind takes the lower edge more than the shoulder
        const tx = t.x + windX * (i / 3);
        const ty = t.y + windY * (i / 3);
        if (!this.ready || jump) {
          n.x = tx;
          n.y = ty;
          n.vx = vx;
          n.vy = vy;
          continue;
        }
        const pull = i === 0 ? RIG.pull * 3 : RIG.pull;
        n.vx += (pull * (tx - n.x) - RIG.damp * (n.vx - vx)) * dt;
        n.vy += (pull * (ty - n.y) - RIG.damp * (n.vy - vy)) * dt;
        n.x += n.vx * dt;
        n.y += n.vy * dt;
        // never further than maxOut from its place
        const dx = n.x - t.x;
        const dy = n.y - t.y;
        const d = Math.hypot(dx, dy);
        const max = RIG.maxOut * (i / 3 + 0.2);
        if (d > max) {
          n.x = t.x + (dx / d) * max;
          n.y = t.y + (dy / d) * max;
        }
      }
    }

    // the hair: each link follows the one before, toward its rest along the back, held within its length
    const seg = (RIG.hairLen / RIG.hairSegs) * (0.75 + 0.25 * this.s);
    const root = this.toWorld(RIG.headX - 0.02, 0, x, y, c, sn);
    const follow = 1 - Math.exp(-RIG.hairFollow * dt);
    let px = root.x;
    let py = root.y;
    for (let i = 0; i < this.hair.length; i++) {
      const n = this.hair[i]!;
      const wave = Math.sin(this.clock * 2.3 - i * 0.7 + f.index) * 0.12 * (0.3 + share) * (i / 5);
      const a = facing + Math.PI + wave;
      const tx = px + Math.cos(a) * seg;
      const ty = py + Math.sin(a) * seg;
      if (!this.ready || jump) {
        n.x = tx;
        n.y = ty;
        n.vx = n.vy = 0;
      } else {
        n.vx *= Math.exp(-6 * dt);
        n.vy *= Math.exp(-6 * dt);
        n.x += (tx - n.x) * follow + n.vx * dt;
        n.y += (ty - n.y) * follow + n.vy * dt;
        const dx = n.x - px;
        const dy = n.y - py;
        const d = Math.hypot(dx, dy) || 1;
        const lim = Math.max(seg * 0.4, Math.min(seg, d));
        n.x = px + (dx / d) * lim;
        n.y = py + (dy / d) * lim;
      }
      px = n.x;
      py = n.y;
    }

    // the arms: toward this moment's pose, on the fighter's own clock
    this.armsStep(f, own);
    this.ready = true;
  }

  private armsStep(f: RtFighter, own: number) {
    let want: Pose = POSES.idle;
    const cast = f.cast ?? f.cast2;
    const swordHeld = tagged(f.stance, 'sword');
    if (!f.alive) want = POSES.fallen;
    else if (f.dash) want = f.dash.art === 'mountain-ram' ? POSES.brace : POSES.trail;
    else if (this.hold) want = this.hold.pose;
    else if (cast && tagged(cast.art, 'fist')) want = this.punchLeft ? POSES.chamberL : POSES.chamberR;
    else if (cast && tagged(cast.art, 'spell')) {
      // a basic: the palm draws back and pushes as the windup runs; a full cast: both hands gather in front
      if (cast.basic !== undefined) {
        const u = Math.min(1, cast.t / Math.max(0.03, cast.windup));
        want = mixPose(POSES.palmDraw, POSES.palmPush, u * u);
      } else want = POSES.gather;
    } else if (tagged(f.stance, 'fist')) want = POSES.guard;
    if (this.hold) {
      this.hold.t -= own;
      if (this.hold.t <= 0) this.hold = null;
    }
    // a held sword: the right arm reaches along the blade (Iron Edge's), the left stays at its side
    let right = want.r;
    if (swordHeld && f.alive && !f.dash && this.blade !== null) {
      const b = (this.blade * 0.75 + 8) * rad;
      right = ik(Math.cos(b) * 0.34, Math.sin(b) * 0.34 + 0.02);
    }
    const k = 1 - Math.exp(-RIG.armRate * own);
    approach(this.arms.r, right, k);
    approach(this.arms.l, want.l, k);
  }

  /** Which tier draws, and whether this frame redraws (the frozen tier every third frame, staggered). */
  draw(tier: RigTier, index: number) {
    this.frame++;
    if (tier === 'symbol') {
      this.root.visible = false;
      if (this.avatar) this.avatar.visible = false;
      return;
    }
    this.root.visible = true;
    if (this.avatar) this.avatar.visible = true;
    const redraw = tier === 'full' || this.dirty || (this.frame + index) % 3 === 0;
    this.g.tint = this.tint;
    if (!redraw) return;
    this.dirty = false;
    this.paint(this.g, null);
    if (this.ag) {
      this.ag.clear();
      this.paint(this.ag, this.col.aura);
    }
  }

  /** The Dharma Avatar follows the figure lazily (it lags turns and trails a dash) and breathes. */
  stepAvatar(dt: number, x: number, y: number, facing: number) {
    if (!this.avatar) return;
    if (this.avatarA === 0 && this.avatarX === 0 && this.avatarY === 0) {
      this.avatarX = x;
      this.avatarY = y;
      this.avatarA = facing;
    }
    const k = 1 - Math.exp(-9 * dt);
    this.avatarX += (x - this.avatarX) * k;
    this.avatarY += (y - this.avatarY) * k;
    this.avatarA += turnTo((this.avatarA * 180) / Math.PI, (facing * 180) / Math.PI) * rad * (1 - Math.exp(-6 * dt));
    this.avatar.position.set(this.avatarX, this.avatarY);
    this.avatar.rotation = this.avatarA + Math.sin(this.clock * 0.9) * 0.025;
    const base = RIG.avatarSize + RIG.avatarGrow * (this.realm - realmIndex(RIG.avatarFrom));
    this.avatar.scale.set(base * (1 + 0.015 * Math.sin(this.clock * 1.3)));
  }

  // ── drawing ──

  /** Draws the figure into g in local metres; `mono` draws it in one colour (the avatar). */
  private paint(g: Graphics, mono: number | null) {
    g.clear();
    const r = this.root;
    const fc = Math.cos(r.rotation);
    const fs = Math.sin(r.rotation);
    const k = r.scale.x || 1;
    // a world point back into local metres (the panels and hair live in the world)
    const toLocal = (wx: number, wy: number): [number, number] => {
      const dx = (wx - r.position.x) / k;
      const dy = (wy - r.position.y) / k;
      return [dx * fc + dy * fs, -dx * fs + dy * fc];
    };
    const robe = mono ?? this.col.robe;
    const trim = mono ?? this.col.trim;

    // the side panels, outer edge from the springs, lighter where lifted off its place
    for (let p = 0; p < 2; p++) {
      const sgn = p === 0 ? 1 : -1;
      const pts: number[] = [];
      for (const [sx, sy] of SEAM) pts.push(...this.map(sx, sgn * sy));
      let out = 0;
      for (let i = 3; i >= 0; i--) {
        const n = this.panels[p]![i]!;
        const [lx, ly] = toLocal(n.x, n.y);
        const [rx, ry] = this.map(OUTER[i]![0], sgn * OUTER[i]![1]);
        out += Math.hypot(lx - rx, ly - ry);
        pts.push(lx, ly);
      }
      const lifted = mono ?? lerpColour(this.panelCol, 0xffffff, (out / (RIG.maxOut * 2)) * 0.35);
      g.poly(pts).fill({ color: lifted });
      // the hem's trim along the lower edge
      const n3 = this.panels[p]![3]!;
      const [hx, hy] = toLocal(n3.x, n3.y);
      const [sx, sy] = this.map(SEAM[3]![0], sgn * SEAM[3]![1]);
      g.moveTo(sx, sy).lineTo(hx, hy).stroke({ color: trim, width: 0.035, alpha: 0.9 });
    }

    // the middle of the robe, the cross collar and the sash
    const S = RIG.shoulderX;
    const mid = [
      [S + 0.03, RIG.shoulderW * 0.75],
      [S, RIG.shoulderW],
      [RIG.waistX, RIG.waistW],
      [RIG.hemX, RIG.hemW],
      [RIG.hemX - 0.02, 0],
      [RIG.hemX, -RIG.hemW],
      [RIG.waistX, -RIG.waistW],
      [S, -RIG.shoulderW],
      [S + 0.03, -RIG.shoulderW * 0.75],
    ].flatMap(([x, y]) => this.map(x!, y!));
    g.poly(mid).fill({ color: robe });
    if (mono === null) {
      // the inner robe down the back's middle, and the sash at the waist
      g.poly(
        [
          [S, 0.05],
          [RIG.waistX, 0.035],
          [RIG.hemX + 0.04, 0.05],
          [RIG.hemX + 0.04, -0.05],
          [RIG.waistX, -0.035],
          [S, -0.05],
        ].flatMap(([x, y]) => this.map(x!, y!)),
      ).fill({ color: lerpColour(robe, 0xffffff, 0.25) });
      g.poly(
        [
          [RIG.waistX + 0.06, RIG.waistW + 0.01],
          [RIG.waistX - 0.03, RIG.waistW + 0.01],
          [RIG.waistX - 0.03, -RIG.waistW - 0.01],
          [RIG.waistX + 0.06, -RIG.waistW - 0.01],
        ].flatMap(([x, y]) => this.map(x!, y!)),
      ).fill({ color: trim });
    }

    // the head, seen from behind (under the arms, so a hand reaching forward shows)
    const hairCol = mono ?? HAIR;
    g.circle(RIG.headX, 0, RIG.headR).fill({ color: hairCol });

    // the arms: sleeve widening to the cuff, then the hand
    for (const sgn of [1, -1]) {
      const arm = sgn === 1 ? this.arms.r : this.arms.l;
      const sh: [number, number] = [S, sgn * RIG.shoulderW];
      const u = arm.upper * rad;
      const fa = (arm.upper + arm.elbow) * rad;
      const ex = sh[0] + Math.cos(u) * RIG.upper;
      const ey = sh[1] - Math.sin(u) * RIG.upper;
      const hx = ex + Math.cos(fa) * RIG.fore;
      const hy = ey - Math.sin(fa) * RIG.fore;
      const [mex, mey] = this.armMap(ex, ey);
      const [mhx, mhy] = this.armMap(hx, hy);
      if (sgn === 1) this.hand = { x: mhx, y: mhy };
      const sleeve = mono ?? this.sleeveCol;
      quad(g, sh[0], sh[1], mex, mey, RIG.sleeve, RIG.sleeve * 1.1, sleeve);
      quad(g, mex, mey, mhx, mhy, RIG.sleeve * 1.05, RIG.cuff, sleeve);
      if (mono === null) {
        g.circle(mhx, mhy, RIG.hand).fill({ color: SKIN });
        // the cuff's trim
        const dx = mhx - mex;
        const dy = mhy - mey;
        const d = Math.hypot(dx, dy) || 1;
        const cx = mhx - (dx / d) * 0.04;
        const cy = mhy - (dy / d) * 0.04;
        g.moveTo(cx - (dy / d) * RIG.cuff * 0.5, cy + (dx / d) * RIG.cuff * 0.5)
          .lineTo(cx + (dy / d) * RIG.cuff * 0.5, cy - (dx / d) * RIG.cuff * 0.5)
          .stroke({ color: trim, width: 0.03 });
      }
    }

    // the hair's chain down the back; the bun and its pin
    const left: number[] = [];
    const right: number[] = [];
    let px = RIG.headX - 0.02;
    let py = 0;
    for (let i = 0; i < this.hair.length; i++) {
      const n = this.hair[i]!;
      const [lx, ly] = toLocal(n.x, n.y);
      const dx = lx - px;
      const dy = ly - py;
      const d = Math.hypot(dx, dy) || 1;
      const w = RIG.hairW * (1 - (i / this.hair.length) * 0.75) * 0.5;
      left.push(px - (dy / d) * w, py + (dx / d) * w);
      right.push(px + (dy / d) * w, py - (dx / d) * w);
      px = lx;
      py = ly;
    }
    const strand = [...left, px, py];
    for (let i = right.length - 2; i >= 0; i -= 2) strand.push(right[i]!, right[i + 1]!);
    g.poly(strand).fill({ color: hairCol });
    if (mono === null) {
      g.circle(RIG.headX + 0.02, -0.03, RIG.headR * 0.55).fill({ color: HAIR_LIT, alpha: 0.5 });
    }
    g.circle(RIG.bunX, 0, RIG.bunR).fill({ color: hairCol });
    if (mono === null)
      g.moveTo(RIG.bunX, -0.11).lineTo(RIG.bunX, 0.11).stroke({ color: trim, width: 0.025 });
  }

  /** The arms foreshorten with the body below the shoulders, less while they strike (eased to full length). */
  private armMap(x: number, y: number): [number, number] {
    const S = RIG.shoulderX;
    if (x >= S) return [x, y];
    const s = this.hold ? 1 : this.s;
    return [S + (x - S) * s, y];
  }
}

/** A tapered strip from a to b, widths wa to wb. */
function quad(g: Graphics, ax: number, ay: number, bx: number, by: number, wa: number, wb: number, color: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d;
  const ny = dx / d;
  g.poly([
    ax + (nx * wa) / 2,
    ay + (ny * wa) / 2,
    bx + (nx * wb) / 2,
    by + (ny * wb) / 2,
    bx - (nx * wb) / 2,
    by - (ny * wb) / 2,
    ax - (nx * wa) / 2,
    ay - (ny * wa) / 2,
  ]).fill({ color });
}

function clonePose(p: Pose): Pose {
  return { r: { ...p.r }, l: { ...p.l } };
}
function mixPose(a: Pose, b: Pose, u: number): Pose {
  const m = (x: Arm, y: Arm): Arm => ({
    upper: x.upper + turnTo(x.upper, y.upper) * u,
    elbow: x.elbow + (y.elbow - x.elbow) * u,
  });
  return { r: m(a.r, b.r), l: m(a.l, b.l) };
}
function approach(a: Arm, to: Arm, k: number) {
  a.upper += turnTo(a.upper, to.upper) * k;
  a.elbow += (to.elbow - a.elbow) * k;
}
/**
 * The right arm reaching for a point (local metres from the shoulder: forward, right), the elbow out to the right;
 * as the mod's angles.
 */
function ik(tx: number, ty: number): Arm {
  const U = RIG.upper;
  const F = RIG.fore;
  const d = Math.max(0.08, Math.min(U + F - 0.001, Math.hypot(tx, ty)));
  const phi = Math.atan2(-ty, tx); // the mod's frame: left positive
  const a = Math.acos(Math.max(-1, Math.min(1, (U * U + d * d - F * F) / (2 * U * d))));
  const upper = phi - a; // the elbow to the right
  const ex = Math.cos(upper) * U;
  const ey = -Math.sin(upper) * U;
  const fore = Math.atan2(-(ty - ey), tx - ex);
  return { upper: upper / rad, elbow: turnTo(upper / rad, fore / rad) };
}

