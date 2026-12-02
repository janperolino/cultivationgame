// R4, the rig: the cultivator's figure in the fight, drawn from straight above (plan.md R4). Read off the Starsector
// mod's cloth rig and arm rig (jlaxionships `JlaxClothRig`, `JlaxArmRig`, `rig.json`) as ideas, not files, and off how
// a robed figure looks from the top (a hanfu model turned to look down, Where Winds Meet's and Sword and Fairy 7's
// sword fights): the head and shoulders on top, the robe a bell flaring round them, the sleeves hanging off the arms.
// The view only: it reads a fighter and the events and draws; it never changes the fight, and rolls nothing.
//
// Jan's first look at a figure lying flat in the plane (the mod's, which reads as flying in space): "they look like
// they are lying down". So it stands, and the flare is exaggerated past the real cut for depth, as the mod's rest robe
// curls back as two petals:
//   - the robe: a bell under everything, wider behind than in front; its rim is a ring of springs in the world, so it
//     swings out of turns, flares on a spin, streams back when running and whips out behind a dash;
//   - the sleeves: a wide hanfu sleeve off each forearm, its outer edge springs, so a cut or a punch flings it;
//   - on the ground it walks and runs: the feet step out from under the hem, the arms swing against them, the
//     shoulders twist with the stride and the hem swishes; only a little lean (Jan: "like you would when on a
//     skateboard", never lying down);
//   - flying (a dash, a movement art, off the ground) it rides: the feet set fore and aft like a skateboard stance,
//     the arms out for balance, a small lean the way it goes, the robe and sleeves streaming behind;
//   - the hair: a chain of links off the back of the head (the mod's Celeste-style hair);
//   - the arms: turned at shoulder and elbow by the mod's keys (idle, the punches, the palm, the clap's hold); a sword
//     art's arm reaches along Iron Edge's blade, which is drawn from its hand; an arm hanging down is foreshortened.
// From Jan's reference brief (docs/fight-references.md): an ink outline round the figure and its pose carrying the
// action (End of Edge), light from above and a soft drop shadow for volume (the overhead tokens, The Hong Kong
// Massacre), a lunge and a split stance on every strike, and a white smear left behind a dash.
// What it wears is an outfit (outfits.ts: the robe's colours and bell, the sleeves, the hair, the hat, ribbons); the
// side shows in the trim. Several ways to lie fallen, picked by the fighter. A dash sweeps the arms back.
// Drawn in code for now, cut into the parts a painted sheet can drop onto later.
// From Nascent Soul a Dharma Avatar, the same figure large and faint in the aura's light, stands over it. Far out the
// rig gives way to the aura's symbol (scene.ts).
import { Assets, Container, Graphics, Mesh, MeshGeometry, type Texture } from 'pixi.js';
import { REALMS, type RealmId } from '../../content/realms.ts';
import { RT_ARTS, type RtArt } from '../../content/realtime.ts';
import type { RtFighter } from '../../core/realtime/fight.ts';
import { OUTFITS, type Outfit } from './outfits.ts';

/** The rig's knobs. Lengths in metres, local x forward and y to the right. */
export const RIG = {
  /** The figure's size across, for the tiers (scene.ts). */
  length: 1.1,
  headX: 0.03,
  headR: 0.115,
  bunR: 0.055,
  shoulderW: 0.2,
  /** The torso seen from above: half its depth and half its width. */
  torsoD: 0.11,
  torsoW: 0.23,
  /** The robe's bell at rest: its reach in front, behind and to the side (past the real cut, for depth). */
  robeFront: 0.3,
  robeBack: 0.5,
  robeSide: 0.42,
  robeNodes: 16,
  /** The rim's springs: pull to its shape, damping, the wind of moving (s), the most a node strays, flutter. */
  pull: 55,
  damp: 8,
  wind: 0.06,
  maxOut: 0.55,
  flutter: 0.025,
  /** How far a spin flares the rim (m per radian a second). */
  spin: 0.025,
  upper: 0.25,
  fore: 0.23,
  armW: 0.075,
  hand: 0.042,
  /** Behind the shoulders an arm hangs down, so its length there draws this much (from above). */
  hang: 0.4,
  /** An arm hanging straight down draws this share of its length from above (the idle's hands at the sides). */
  dropped: 0.3,
  /** Where a sword at rest is held: the hand by the right hip (local metres from the shoulder: forward, right). */
  hipX: -0.05,
  hipY: 0.1,
  /** The sleeves: how far the open sleeve hangs off the forearm, out and back. */
  sleeveOut: 0.13,
  sleeveBack: 0.2,
  /** Degrees a second the arms turn toward their pose (eased). */
  armRate: 22,
  /** The lean: metres the top runs ahead of the hem per m/s, its most on foot and flying, and how fast. */
  leanPer: 0.012,
  leanMax: 0.06,
  leanFly: 0.09,
  leanRate: 9,
  hairSegs: 6,
  hairLen: 0.34,
  hairW: 0.17,
  hairFollow: 14,
  /**
   * The gait: metres a step covers at a walk and more per m/s, the feet's spread, how far a foot reaches out (at a
   * walk, more per m/s, at most), the arms' swing and the shoulders' twist (m at a full step), the hem's swish.
   */
  stride: 0.55,
  strideK: 0.12,
  feetW: 0.11,
  footReach: 0.26,
  footReachK: 0.035,
  footMax: 0.46,
  armSwing: 0.15,
  twist: 0.035,
  swish: 0.035,
  /** A strike's lunge: seconds of the fighter's, how far the top drives into it, the stance's split (front, back). */
  lunge: 0.24,
  lungeReach: 0.12,
  stanceFront: 0.3,
  stanceBack: 0.2,
  /** A dash's smear: seconds between ghosts, how long one lasts, its strength. */
  smearEvery: 0.035,
  smearLife: 0.14,
  smearAlpha: 0.22,
  /** The drop shadow: its offset in the world (down and to the right) and strength. */
  shadowX: 0.1,
  shadowY: 0.12,
  shadowAlpha: 0.32,
  /** A hit's jolt to the cloth and hair (m/s) and the body's recoil (m). */
  hitKick: 3,
  recoil: 0.09,
  /** The rig's tiers by the figure's size on screen in px: the full rig, the frozen rig, and the symbol below. */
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

export const realmIndex = (id: RealmId) =>
  Math.max(
    0,
    REALMS.findIndex((r) => r.id === id),
  );
/** The aura's radius for a fighter, a little wider each stage of its realm. */
export const auraRadius = (f: RtFighter) =>
  (AURA_RADIUS[realmIndex(f.realm)] ?? 50) * (0.9 + 0.02 * f.stage);

export type RigTier = 'full' | 'frozen' | 'symbol';

export interface RigColours {
  robe: number;
  trim: number;
  aura: number;
}

const HAIR_LIT = 0x3a2c24;
const SKIN = 0xe3c2a0;
const SHOE = 0x1d1916;
/** The ink outline round the figure's parts (End of Edge's), and where the light comes from in the world (R3's sun
 *  casts shadows down and to the right, so the light is up and to the left). */
const INK = 0x0d0b09;
const INK_W = 0.03;
const LIGHT_X = -0.7;
const LIGHT_Y = -0.7;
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
  /** Hands at the sides (Jan: "a 'hands to the sides' casual pose"): the arms hang, so from above little shows. */
  idle: pose(-100, 12, 100, -12),
  guard: pose(-150, 140, 150, -140),
  chamberR: pose(-160, 150, 150, -140),
  chamberL: pose(-150, 140, 160, -150),
  punchR: pose(4, 0, 150, -140),
  punchL: pose(-150, 140, -4, 0),
  palmDraw: pose(-150, 150, 160, -20),
  palmPush: pose(4, -2, 160, -24),
  /** The clap's hold: both hands forward, meeting; a spell's charge gathers there. */
  gather: pose(30, 8, -30, -8),
  /** Flying: the arms out for balance, a little back (a skateboard's). */
  ride: pose(-135, -12, 135, 12),
  /** A dash: the arms swept back behind (Jan: "arms further back instead of t posing"). */
  sweep: pose(-168, -4, 168, 4),
  /** Mountain Ram's charge: braced, forearms across the front. */
  brace: pose(-30, 115, 30, -115),
};

/**
 * Ways to lie fallen, seen from above (picked by the fighter, so a crowd's dead don't all lie alike): the arms, where
 * the top lies from the hips (local metres), where the feet lie, and how far the robe spreads.
 */
const FALLEN: { arms: Pose; top: [number, number]; feet: [number, number][]; spread: number }[] = [
  // sprawled forward, arms flung wide
  {
    arms: pose(-100, 20, 105, -15),
    top: [0.45, 0],
    feet: [
      [-0.5, 0.14],
      [-0.46, -0.16],
    ],
    spread: 0.12,
  },
  // on its back, one arm thrown over the head, the other at its side
  {
    arms: pose(10, 30, 160, -10),
    top: [0.42, 0.06],
    feet: [
      [-0.52, 0.2],
      [-0.42, -0.06],
    ],
    spread: 0.08,
  },
  // on its side, curled, both arms drawn in front
  {
    arms: pose(20, 110, 40, 90),
    top: [0.3, -0.18],
    feet: [
      [-0.25, 0.32],
      [-0.36, 0.22],
    ],
    spread: 0.05,
  },
  // face down, arms under it, the robe spread wide
  {
    arms: pose(-170, 0, 170, 0),
    top: [0.5, 0],
    feet: [
      [-0.55, 0.08],
      [-0.55, -0.08],
    ],
    spread: 0.18,
  },
];

const tagged = (art: string | null | undefined, tag: string) =>
  !!art && !!(RT_ARTS as Record<string, RtArt | undefined>)[art]?.tags.includes(tag);

interface Node {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
const node = (): Node => ({ x: 0, y: 0, vx: 0, vy: 0 });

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
/** The robe's rim at rest, node i of n: an egg wider behind (local metres), shaped by the outfit. */
const rimRest = (o: Outfit, i: number, n: number): [number, number] => {
  const a = (i / n) * Math.PI * 2;
  const c = Math.cos(a);
  const reach = c >= 0 ? RIG.robeFront * o.front : RIG.robeBack * o.back;
  return [c * reach - 0.04, Math.sin(a) * RIG.robeSide * o.side * (c >= 0 ? 0.9 : 1)];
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
  /** What it wears (outfits.ts), and the colours drawn from it. */
  outfit: Outfit = OUTFITS[0]!;
  private skirtCol = 0;
  private foldCol = 0;
  private torsoCol = 0;
  private sleeveCol = 0;
  private innerCol = 0;
  /** Which way it lies once fallen (FALLEN), picked by the fighter. */
  private readonly fallen: (typeof FALLEN)[number];
  /** Two ribbons (a headband's, a hair ribbon's or a shawl's), each a chain like the hair. */
  private readonly ribbons: Node[][] = [[], []];
  /** A dash sweeps the arms back, drawn at full length behind. */
  private sweeping = false;
  /** Fallen (the feet lie where FALLEN puts them). */
  private dead = false;
  /**
   * A painted outfit (Outfit.painted): the painting on a grid of vertices the robe's springs and the lean move, under
   * the figure's drawn arms; and what draws under it (the shadow, the smear, the feet). Null for a drawn outfit.
   */
  private paintMesh: Mesh | null = null;
  private paintRest: Float32Array | null = null;
  private readonly underG = new Graphics();

  // the state
  private ready = false;
  private lx = 0;
  private ly = 0;
  private lastFacing = 0;
  /** Where the top (head and shoulders) sits over the hem, local metres. */
  private topX = 0;
  private topY = 0;
  private readonly rim: Node[] = [];
  /** Each sleeve's outer edge, three nodes from the elbow to the cuff (right, then left). */
  private readonly sleeves: Node[][] = [
    [node(), node(), node()],
    [node(), node(), node()],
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
  /** The gait's phase (radians, a step each pi), how much it shows (0 standing to 1 striding), and flying (0 to 1). */
  private phase = 0;
  private stepping = 0;
  private flying = 0;
  private gaitSpeed = 0;
  /** Whether the arms are free to swing with the stride (nothing else poses them). */
  private swinging = false;
  /** How much each arm hangs straight down (0 reaching out, 1 hanging), eased: right, left. */
  private readonly drop = [1, 1];
  /** Seconds of the fighter's left in a strike's lunge, and the stance's share (eased). */
  private lungeT = 0;
  private stance = 0;
  /** A dash's smear: ghosts of the robe's rim in the world, each with its age; and the time to the next. */
  private ghosts: { pts: number[]; age: number }[] = [];
  private ghostIn = 0;
  /** The arms' joints this frame, local metres (right, then left): shoulder, elbow, hand. */
  private readonly joints = [
    { sx: 0, sy: 0, ex: 0, ey: 0, hx: 0, hy: 0 },
    { sx: 0, sy: 0, ex: 0, ey: 0, hx: 0, hy: 0 },
  ];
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
    outfit: Outfit = OUTFITS[0]!,
  ) {
    this.realm = realmIndex(f.realm);
    this.fallen = FALLEN[(f.index * 7 + 3) % FALLEN.length]!;
    this.root.addChild(this.underG, this.g);
    this.setOutfit(outfit);
    for (let i = 0; i < RIG.robeNodes; i++) this.rim.push(node());
    for (let i = 0; i < RIG.hairSegs; i++) this.hair.push(node());
    for (const r of this.ribbons) for (let i = 0; i < RIG.hairSegs; i++) r.push(node());
    if (this.realm >= realmIndex(RIG.avatarFrom)) {
      this.avatar = new Container();
      this.ag = new Graphics();
      this.ag.blendMode = 'add';
      this.avatar.addChild(this.ag);
      this.avatar.scale.set(this.avatarScale());
      this.avatar.alpha = RIG.avatarAlpha;
    } else {
      this.avatar = null;
      this.ag = null;
    }
  }

  /** Puts it in another outfit (the dev screen's O). */
  setOutfit(o: Outfit) {
    this.outfit = o;
    this.skirtCol = lerpColour(o.robe, 0x000000, 0.22);
    this.foldCol = lerpColour(o.robe, 0x000000, 0.4);
    this.torsoCol = lerpColour(o.robe, 0xffffff, 0.1);
    this.sleeveCol = o.sleeve;
    this.innerCol = lerpColour(lerpColour(o.robe, 0x000000, 0.22), o.inner, 0.6);
    this.ready = false;
    this.dirty = true;
    this.buildPainting();
  }

  /** The grid the painting is drawn on: its rest positions in local metres (x forward, y right), and its UVs. */
  private buildPainting() {
    if (this.paintMesh) {
      this.paintMesh.destroy();
      this.paintMesh = null;
      this.paintRest = null;
    }
    this.underG.clear();
    const p = this.outfit.painted;
    const tex = p ? (Assets.get(p.src) as Texture | undefined) : undefined;
    if (!p || !tex) return;
    const N = PAINT_GRID;
    const h = (p.width * tex.height) / tex.width;
    const pos = new Float32Array(N * N * 2);
    const uvs = new Float32Array(N * N * 2);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        const v = j / (N - 1);
        const k = (j * N + i) * 2;
        uvs[k] = u;
        uvs[k + 1] = v;
        // the painting's top is the figure's front
        pos[k] = (p.cy - v) * h;
        pos[k + 1] = (u - p.cx) * p.width;
      }
    const idx = new Uint32Array((N - 1) * (N - 1) * 6);
    let n = 0;
    for (let j = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i;
        idx.set([a, a + 1, a + N, a + 1, a + N + 1, a + N], n);
        n += 6;
      }
    this.paintRest = pos;
    this.paintMesh = new Mesh({
      geometry: new MeshGeometry({ positions: pos.slice(), uvs, indices: idx }),
      texture: tex,
    });
    // between what lies under the figure and its drawn arms
    this.root.addChildAt(this.paintMesh, 1);
  }

  /**
   * Moves the painting's grid: the hem follows the robe's rim springs (its swing, flare, wind and swish), fading to
   * nothing at the middle; the top (the head and shoulders) follows the lean and the lunge, fading out toward the hem.
   */
  private warpPainting(rimLocal: number[]) {
    const mesh = this.paintMesh;
    const rest = this.paintRest;
    if (!mesh || !rest) return;
    const buf = mesh.geometry.getBuffer('aPosition');
    const out = buf.data as Float32Array;
    const n = this.rim.length;
    // each rim node's move off its rest, in local metres
    const dx: number[] = [];
    const dy: number[] = [];
    for (let i = 0; i < n; i++) {
      const [rx, ry] = rimRest(this.outfit, i, n);
      dx.push(rimLocal[i * 2]! - rx);
      dy.push(rimLocal[i * 2 + 1]! - ry);
    }
    for (let k = 0; k < rest.length; k += 2) {
      const x = rest[k]!;
      const y = rest[k + 1]!;
      // which way from the bell's middle, and how far out toward its rest rim
      const cx = x + 0.04;
      const a = Math.atan2(y, cx);
      const f = (((a / (Math.PI * 2)) % 1) + 1) % 1;
      const fi = f * n;
      const i0 = Math.floor(fi) % n;
      const i1 = (i0 + 1) % n;
      const t = fi - Math.floor(fi);
      const [r0x, r0y] = rimRest(this.outfit, i0, n);
      const rr = Math.hypot(r0x + 0.04, r0y) || 1;
      const out01 = Math.min(1.3, Math.hypot(cx, y) / rr);
      const wHem = smooth(0.35, 1, out01);
      const wTop = 1 - smooth(0.1, 0.7, out01);
      out[k] = x + (dx[i0]! * (1 - t) + dx[i1]! * t) * wHem + this.topX * wTop;
      out[k + 1] = y + (dy[i0]! * (1 - t) + dy[i1]! * t) * wHem + this.topY * wTop;
    }
    buf.update();
  }

  private avatarScale() {
    return RIG.avatarSize + RIG.avatarGrow * (this.realm - realmIndex(RIG.avatarFrom));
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
    const h = this.joints[0]!;
    return {
      x: r.position.x + (h.hx * c - h.hy * s) * k,
      y: r.position.y + (h.hx * s + h.hy * c) * k,
    };
  }

  /** A hit on this fighter: the cloth and hair jolt and the body gives along the blow (radians). */
  struck(angle: number) {
    const kx = Math.cos(angle) * RIG.hitKick;
    const ky = Math.sin(angle) * RIG.hitKick;
    for (const n of this.rim) {
      n.vx += kx;
      n.vy += ky;
    }
    for (const side of this.sleeves)
      for (const n of side) {
        n.vx += kx;
        n.vy += ky;
      }
    for (const n of [...this.hair, ...this.ribbons[0]!, ...this.ribbons[1]!]) {
      n.vx += kx * 0.6;
      n.vy += ky * 0.6;
    }
    this.recoilX += Math.cos(angle) * RIG.recoil;
    this.recoilY += Math.sin(angle) * RIG.recoil;
    this.dirty = true;
  }

  /** A windup let go: a fist punches, a spell's palm pushes (a sword's arm follows its blade). */
  released(art: string) {
    if (!tagged(art, 'movement')) this.lungeT = RIG.lunge;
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
   * (its arms, which keep time with its windups). `x`, `y` are where the root is drawn; `air` its height over the
   * ground in metres.
   */
  step(f: RtFighter, dt: number, own: number, x: number, y: number, air: number) {
    this.clock += dt;
    const facing = f.facing;
    const c = Math.cos(facing);
    const sn = Math.sin(facing);
    const vx = dt > 0 && this.ready ? (x - this.lx) / dt : 0;
    const vy = dt > 0 && this.ready ? (y - this.ly) / dt : 0;
    const jump = this.ready && Math.hypot(x - this.lx, y - this.ly) > 3;
    this.lx = x;
    this.ly = y;
    let spin = 0;
    if (dt > 0 && this.ready) {
      let d = facing - this.lastFacing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      spin = d / dt;
    }
    this.lastFacing = facing;
    const speed = Math.hypot(vx, vy);
    const share = Math.min(1, speed / 6);
    // the velocity in the figure's frame
    const lvx = vx * c + vy * sn;
    const lvy = -vx * sn + vy * c;

    // flying: a dash or a movement art, or off the ground; else on foot
    const ease = 1 - Math.exp(-RIG.leanRate * dt);
    const flyingNow = f.alive && (f.dash !== null || air > 0.3);
    this.flying += ((flyingNow ? 1 : 0) - this.flying) * ease;
    // the lean: only a little, the way it goes (a skateboard's, not lying down); a fallen figure lies along its facing
    const max = RIG.leanMax + (RIG.leanFly - RIG.leanMax) * this.flying;
    const k = Math.min(max, speed * RIG.leanPer) / Math.max(0.01, speed);
    // a strike drives the top into it, out and back over the lunge
    this.lungeT = Math.max(0, this.lungeT - own);
    const lu = this.lungeT > 0 ? Math.sin((1 - this.lungeT / RIG.lunge) * Math.PI) : 0;
    this.stance += ((this.lungeT > 0 ? 1 : 0) - this.stance) * (1 - Math.exp(-14 * dt));
    const tx = f.alive ? lvx * k + RIG.lungeReach * lu : this.fallen.top[0];
    const ty = f.alive ? lvy * k : this.fallen.top[1];
    this.topX += (tx - this.topX) * ease;
    this.topY += (ty - this.topY) * ease;
    this.recoilX *= Math.exp(-10 * dt);
    this.recoilY *= Math.exp(-10 * dt);

    // the gait: a step each pi of phase, longer steps the faster it goes
    const onFoot = f.alive && !flyingNow && speed > 0.4;
    this.gaitSpeed = Math.min(speed, 9);
    if (onFoot) this.phase += (speed / (RIG.stride + RIG.strideK * speed)) * Math.PI * dt;
    this.stepping += ((onFoot ? Math.min(1, speed / 2) : 0) - this.stepping) * ease;

    // the robe's rim: springs in the world toward the bell, blown back by the wind of moving, flared by a spin
    const windX = Math.max(-2, Math.min(2, -vx * RIG.wind));
    const windY = Math.max(-2, Math.min(2, -vy * RIG.wind));
    const flare =
      Math.min(0.25, Math.abs(spin) * RIG.spin) +
      Math.min(0.15, air * 0.1) +
      (f.alive ? 0 : this.fallen.spread);
    const n = this.rim.length;
    for (let i = 0; i < n; i++) {
      const nd = this.rim[i]!;
      const [rx, ry] = rimRest(this.outfit, i, n);
      const d = Math.hypot(rx, ry) || 1;
      const wob = RIG.flutter * (0.5 + share) * Math.sin(this.clock * 6 + i * 1.3 + f.index);
      const out = flare + wob;
      // the hem swishes side to side with the stride, more at the back
      const swish = RIG.swish * this.stepping * Math.sin(this.phase) * (rx < 0 ? 1 : 0.4);
      const t = this.toWorld(rx + (rx / d) * out, ry + (ry / d) * out + swish, x, y, c, sn);
      // the back of the bell takes the wind more than the front
      const back = 0.5 + 0.5 * Math.max(0, -rx / (RIG.robeBack * this.outfit.back));
      const gx = t.x + windX * back;
      const gy = t.y + windY * back;
      this.spring(nd, gx, gy, t.x, t.y, vx, vy, dt, jump, RIG.maxOut * (0.4 + 0.6 * back));
    }

    // the arms: toward this moment's pose, on the fighter's own clock; then their joints, and the sleeves off them
    this.armsStep(f, own);
    this.placeArms();
    for (let s = 0; s < 2; s++) {
      const j = this.joints[s]!;
      const side = s === 0 ? 1 : -1;
      for (let i = 0; i < 3; i++) {
        const u = 0.3 + 0.35 * i;
        const ix = j.ex + (j.hx - j.ex) * u;
        const iy = j.ey + (j.hy - j.ey) * u;
        // hanging off the forearm: out to its side and back, wider toward the cuff
        const w = (0.6 + 0.4 * i) * Math.max(0.15, this.outfit.sleeves);
        const t = this.toWorld(ix - RIG.sleeveBack * w, iy + side * RIG.sleeveOut * w, x, y, c, sn);
        this.spring(
          this.sleeves[s]![i]!,
          t.x + windX * 0.8,
          t.y + windY * 0.8,
          t.x,
          t.y,
          vx,
          vy,
          dt,
          jump,
          0.35,
        );
      }
    }

    // the hair: each link follows the one before, toward its rest down the back, held within its length
    const o = this.outfit;
    const crown = o.hair === 'ponytail' ? 0.0 : -0.06;
    const hairRoot = this.toWorld(this.topX + RIG.headX + crown, this.topY, x, y, c, sn);
    this.chain(
      this.hair,
      hairRoot.x,
      hairRoot.y,
      facing + Math.PI,
      o.hairLen,
      RIG.hairFollow,
      0.14,
      f,
      dt,
      jump,
      share,
    );
    // the ribbons: lighter, so they trail further and wave more
    if (o.ribbons) {
      for (let r = 0; r < 2; r++) {
        const side = r === 0 ? 1 : -1;
        const j = this.joints[r]!;
        const at =
          o.ribbons.from === 'head'
            ? this.toWorld(this.topX + RIG.headX - 0.08, this.topY + side * 0.05, x, y, c, sn)
            : this.toWorld(j.sx - 0.02, j.sy + side * 0.04, x, y, c, sn);
        const out = facing + Math.PI - side * (o.ribbons.from === 'head' ? 0.25 : 0.45);
        this.chain(this.ribbons[r]!, at.x, at.y, out, o.ribbons.len, 7, 0.3, f, dt, jump, share);
      }
    }
    // a dash leaves a smear of the robe behind it, fading
    for (const gh of this.ghosts) gh.age += dt;
    this.ghosts = this.ghosts.filter((gh) => gh.age < RIG.smearLife);
    this.ghostIn -= dt;
    if (f.dash && f.alive && this.ready && this.ghostIn <= 0) {
      this.ghostIn = RIG.smearEvery;
      const pts: number[] = [];
      for (const nd of this.rim) pts.push(nd.x, nd.y);
      this.ghosts.push({ pts, age: 0 });
    }
    this.ready = true;
  }

  /**
   * A chain of links from (px, py), each following the one before toward its rest along `dir`, held within its
   * length (the mod's Celeste-style hair): the hair and the ribbons.
   */
  private chain(
    nodes: Node[],
    px: number,
    py: number,
    dir: number,
    len: number,
    followK: number,
    waveK: number,
    f: RtFighter,
    dt: number,
    jump: boolean,
    share: number,
  ) {
    const seg = Math.max(0.001, len / nodes.length);
    const follow = 1 - Math.exp(-followK * dt);
    for (let i = 0; i < nodes.length; i++) {
      const h = nodes[i]!;
      const wave = Math.sin(this.clock * 2.3 - i * 0.7 + f.index) * waveK * (0.3 + share) * (i / 5);
      const a = dir + wave;
      const hx = px + Math.cos(a) * seg;
      const hy = py + Math.sin(a) * seg;
      if (!this.ready || jump) {
        h.x = hx;
        h.y = hy;
        h.vx = h.vy = 0;
      } else {
        h.vx *= Math.exp(-6 * dt);
        h.vy *= Math.exp(-6 * dt);
        h.x += (hx - h.x) * follow + h.vx * dt;
        h.y += (hy - h.y) * follow + h.vy * dt;
        const dx = h.x - px;
        const dy = h.y - py;
        const d = Math.hypot(dx, dy) || 1;
        const lim = Math.max(seg * 0.4, Math.min(seg, d));
        h.x = px + (dx / d) * lim;
        h.y = py + (dy / d) * lim;
      }
      px = h.x;
      py = h.y;
    }
  }

  /** A node on a spring toward (gx, gy), damped against the body's motion, kept within `max` of (ax, ay). */
  private spring(
    n: Node,
    gx: number,
    gy: number,
    ax: number,
    ay: number,
    vx: number,
    vy: number,
    dt: number,
    jump: boolean,
    max: number,
  ) {
    if (!this.ready || jump) {
      n.x = gx;
      n.y = gy;
      n.vx = vx;
      n.vy = vy;
      return;
    }
    n.vx += (RIG.pull * (gx - n.x) - RIG.damp * (n.vx - vx)) * dt;
    n.vy += (RIG.pull * (gy - n.y) - RIG.damp * (n.vy - vy)) * dt;
    n.x += n.vx * dt;
    n.y += n.vy * dt;
    const dx = n.x - ax;
    const dy = n.y - ay;
    const d = Math.hypot(dx, dy);
    if (d > max) {
      n.x = ax + (dx / d) * max;
      n.y = ay + (dy / d) * max;
    }
  }

  private armsStep(f: RtFighter, own: number) {
    let want: Pose = POSES.idle;
    const cast = f.cast ?? f.cast2;
    const swordHeld = tagged(f.stance, 'sword');
    this.sweeping = f.alive && !!f.dash && f.dash.art !== 'mountain-ram';
    this.dead = !f.alive;
    if (!f.alive) want = this.fallen.arms;
    else if (f.dash) want = f.dash.art === 'mountain-ram' ? POSES.brace : POSES.sweep;
    else if (this.hold) want = this.hold.pose;
    else if (cast && tagged(cast.art, 'fist'))
      want = this.punchLeft ? POSES.chamberL : POSES.chamberR;
    else if (cast && tagged(cast.art, 'spell')) {
      // a basic: the palm draws back and pushes as the windup runs; a full cast: both hands gather in front
      if (cast.basic !== undefined) {
        const u = Math.min(1, cast.t / Math.max(0.03, cast.windup));
        want = mixPose(POSES.palmDraw, POSES.palmPush, u * u);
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
    let right = want.r;
    let dropR = want === POSES.idle ? 1 : 0;
    const dropL = want === POSES.idle ? 1 : 0;
    if (swordHeld && f.alive && !f.dash && this.blade !== null && !this.hold) {
      const b = this.blade * rad;
      const back = Math.max(0, Math.min(1, (Math.abs(this.blade) - 60) / 70));
      const tx = Math.cos(b) * 0.4 * (1 - back) + RIG.hipX * back;
      const ty = Math.sin(b) * 0.4 * (1 - back) + RIG.hipY * back;
      right = ik(tx, ty);
      dropR = back * 0.6;
    }
    const k = 1 - Math.exp(-RIG.armRate * own);
    approach(this.arms.r, right, k);
    approach(this.arms.l, want.l, k);
    this.drop[0]! += (dropR - this.drop[0]!) * k;
    this.drop[1]! += (dropL - this.drop[1]!) * k;
  }

  /** The arms' joints in local metres; behind the shoulders an arm hangs down, so it draws shorter from above. */
  private placeArms() {
    const fore = (x: number, sx: number) =>
      x >= sx ? x : sx + (x - sx) * (this.hold || this.sweeping ? 1 : RIG.hang);
    // the shoulders twist against the stride (the right one forward as the left foot steps), the free arms swing
    const st = Math.sin(this.phase) * this.stepping;
    for (let s = 0; s < 2; s++) {
      const arm = s === 0 ? this.arms.r : this.arms.l;
      const side = s === 0 ? 1 : -1;
      const sx = this.topX + side * RIG.twist * st;
      const sy = this.topY + side * RIG.shoulderW;
      const u = arm.upper * rad;
      const fa = (arm.upper + arm.elbow) * rad;
      // an arm hanging down is mostly hidden from above: its drawn length shrinks with how far it hangs
      const len = 1 - (1 - RIG.dropped) * this.drop[s]!;
      const ex = sx + Math.cos(u) * RIG.upper * len;
      const ey = sy - Math.sin(u) * RIG.upper * len;
      const hx = ex + Math.cos(fa) * RIG.fore * len;
      const hy = ey - Math.sin(fa) * RIG.fore * len;
      const j = this.joints[s]!;
      j.sx = sx;
      j.sy = sy;
      j.ex = fore(ex, sx);
      j.ey = ey;
      j.hx = fore(hx, sx);
      j.hy = hy;
      if (this.swinging) {
        const sw = side * RIG.armSwing * st * Math.min(1, 0.5 + this.gaitSpeed / 6);
        j.ex += sw * 0.45;
        j.hx += sw;
      }
    }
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
    if (this.paintMesh) this.paintMesh.tint = this.tint;
    if (!redraw) return;
    this.dirty = false;
    this.paint(this.g, null);
    if (this.ag) this.paint(this.ag, this.col.aura);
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
    this.avatarA +=
      turnTo((this.avatarA * 180) / Math.PI, (facing * 180) / Math.PI) *
      rad *
      (1 - Math.exp(-6 * dt));
    this.avatar.position.set(this.avatarX, this.avatarY);
    this.avatar.rotation = this.avatarA + Math.sin(this.clock * 0.9) * 0.025;
    this.avatar.scale.set(this.avatarScale() * (1 + 0.015 * Math.sin(this.clock * 1.3)));
  }

  // ── drawing ──

  /**
   * A painted outfit's frame: under it the shadow, the dash's smear and the feet; the painting warped by the springs;
   * over it only arms that reach out of the painting's own (a strike, a cast, a held sword, a dash's sweep).
   */
  private paintPainted() {
    const g = this.g;
    const u = this.underG;
    u.clear();
    const r = this.root;
    const fc = Math.cos(r.rotation);
    const fs = Math.sin(r.rotation);
    const k = r.scale.x || 1;
    const toLocal = (wx: number, wy: number): [number, number] => {
      const dx = (wx - r.position.x) / k;
      const dy = (wy - r.position.y) / k;
      return [dx * fc + dy * fs, -dx * fs + dy * fc];
    };
    const rim: number[] = [];
    for (const nd of this.rim) rim.push(...toLocal(nd.x, nd.y));
    for (const gh of this.ghosts) {
      const pts: number[] = [];
      for (let i = 0; i < gh.pts.length; i += 2) pts.push(...toLocal(gh.pts[i]!, gh.pts[i + 1]!));
      u.poly(pts).fill({ color: 0xffffff, alpha: RIG.smearAlpha * (1 - gh.age / RIG.smearLife) });
    }
    const ox = (RIG.shadowX * fc + RIG.shadowY * fs) / k;
    const oy = (-RIG.shadowX * fs + RIG.shadowY * fc) / k;
    const sh: number[] = [];
    for (let i = 0; i < rim.length; i += 2) sh.push(rim[i]! * 0.92 + ox, rim[i + 1]! * 0.92 + oy);
    u.poly(sh).fill({ color: 0x000000, alpha: RIG.shadowAlpha });
    const reach = Math.min(RIG.footMax, RIG.footReach + RIG.footReachK * this.gaitSpeed);
    for (const side of [1, -1]) {
      let fx: number;
      let fy: number;
      if (this.dead) [fx, fy] = this.fallen.feet[side > 0 ? 0 : 1]!;
      else {
        const a = -Math.sin(this.phase) * side;
        const walkX = 0.04 + a * reach * this.stepping;
        const stanceX = side < 0 ? RIG.stanceFront : -RIG.stanceBack;
        const groundX = walkX + (stanceX - walkX) * this.stance;
        fx = groundX + (side * 0.17 - groundX) * this.flying;
        fy = side * RIG.feetW * (1 - 0.5 * this.flying);
      }
      u.ellipse(fx, fy, 0.09, 0.045)
        .fill({ color: SHOE })
        .stroke({ color: INK, width: INK_W * 0.6 });
    }
    this.warpPainting(rim);
    // arms reaching out of the painting's own: a wide sleeve, shaded like the painting's, inked, its cuff trimmed
    const shade = lerpColour(this.sleeveCol, 0x000000, 0.18);
    for (let s = 0; s < 2; s++) {
      if (this.drop[s]! > 0.5 && !this.sweeping && !this.hold) continue;
      const j = this.joints[s]!;
      const up = sleevePoly(j.sx, j.sy, j.ex, j.ey, RIG.armW * 1.7, RIG.armW * 1.6);
      const fore = sleevePoly(j.ex, j.ey, j.hx, j.hy, RIG.armW * 1.6, RIG.armW * 2.4);
      g.poly(up)
        .fill({ color: shade })
        .stroke({ color: INK, width: INK_W * 0.7 });
      g.poly(fore)
        .fill({ color: this.sleeveCol })
        .stroke({ color: INK, width: INK_W * 0.7 });
      // a fold down the sleeve, lit along its edge
      g.moveTo(j.ex, j.ey).lineTo(j.hx, j.hy).stroke({ color: 0xffffff, width: 0.012, alpha: 0.5 });
      g.circle(j.hx, j.hy, RIG.hand)
        .fill({ color: SKIN })
        .stroke({ color: INK, width: INK_W * 0.6 });
    }
  }

  /** Draws the figure into g in local metres, bottom to top; `mono` draws it in one colour (the avatar). */
  private paint(g: Graphics, mono: number | null) {
    g.clear();
    if (mono === null && this.paintMesh) {
      this.paintPainted();
      return;
    }
    const r = this.root;
    const fc = Math.cos(r.rotation);
    const fs = Math.sin(r.rotation);
    const k = r.scale.x || 1;
    // a world point back into local metres (the cloth and hair live in the world)
    const toLocal = (wx: number, wy: number): [number, number] => {
      const dx = (wx - r.position.x) / k;
      const dy = (wy - r.position.y) / k;
      return [dx * fc + dy * fs, -dx * fs + dy * fc];
    };
    const trim = mono ?? this.col.trim;
    const tX = this.topX;
    const tY = this.topY;
    const rim: number[] = [];
    for (const nd of this.rim) rim.push(...toLocal(nd.x, nd.y));
    // where the light comes from, in the figure's frame
    const lx = LIGHT_X * fc + LIGHT_Y * fs;
    const ly = -LIGHT_X * fs + LIGHT_Y * fc;

    if (mono === null) {
      // the dash's smear: ghosts of the robe left behind, white and fading
      for (const gh of this.ghosts) {
        const pts: number[] = [];
        for (let i = 0; i < gh.pts.length; i += 2) pts.push(...toLocal(gh.pts[i]!, gh.pts[i + 1]!));
        g.poly(pts).fill({ color: 0xffffff, alpha: RIG.smearAlpha * (1 - gh.age / RIG.smearLife) });
      }
      // the drop shadow, cast down and to the right
      const ox = (RIG.shadowX * fc + RIG.shadowY * fs) / k;
      const oy = (-RIG.shadowX * fs + RIG.shadowY * fc) / k;
      const sh: number[] = [];
      for (let i = 0; i < rim.length; i += 2) sh.push(rim[i]! * 0.92 + ox, rim[i + 1]! * 0.92 + oy);
      g.poly(sh).fill({ color: 0x000000, alpha: RIG.shadowAlpha });
    }

    const o = this.outfit;

    // the feet (drawn first, so the robe covers them but at the far end of a step): striding on the ground, set fore
    // and aft like a skateboard stance in flight, lying out past the hem once fallen
    if (mono === null) {
      const reach = Math.min(RIG.footMax, RIG.footReach + RIG.footReachK * this.gaitSpeed);
      for (const side of [1, -1]) {
        let fx: number;
        let fy: number;
        if (this.dead) {
          [fx, fy] = this.fallen.feet[side > 0 ? 0 : 1]!;
        } else {
          const a = -Math.sin(this.phase) * side;
          const walkX = 0.04 + a * reach * this.stepping;
          const rideX = side * 0.17;
          // a strike splits the feet into a stance: the leading foot out front, the other back
          const stanceX = side < 0 ? RIG.stanceFront : -RIG.stanceBack;
          const groundX = walkX + (stanceX - walkX) * this.stance;
          fx = groundX + (rideX - groundX) * this.flying;
          fy = side * RIG.feetW * (1 - 0.5 * this.flying);
        }
        g.ellipse(fx, fy, 0.09, 0.045)
          .fill({ color: SHOE })
          .stroke({ color: INK, width: INK_W * 0.6 });
      }
    }

    // the robe's bell: its rim from the springs, inked, darker toward the hem, its folds from the waist out
    g.poly(rim).fill({ color: mono ?? this.skirtCol });
    if (mono === null) {
      g.poly(rim).stroke({ color: INK, width: INK_W * 2, alignment: 1 });
      g.poly(rim).stroke({ color: trim, width: 0.035, alpha: 0.95 });
      // a lighter inner bell under the torso (the cloth falling from the waist), and the folds
      const inner: number[] = [];
      for (let i = 0; i < rim.length; i += 2)
        inner.push(tX * 0.5 + rim[i]! * 0.62, tY * 0.5 + rim[i + 1]! * 0.62);
      g.poly(inner).fill({ color: this.innerCol });
      for (let i = 0; i < rim.length; i += 4) {
        g.moveTo(tX * 0.6 + rim[i]! * 0.3, tY * 0.6 + rim[i + 1]! * 0.3).lineTo(
          rim[i]! * 0.95,
          rim[i + 1]! * 0.95,
        );
      }
      g.stroke({ color: this.foldCol, width: 0.022, alpha: 0.55 });
      // an open outer coat: over the back and sides from the shoulders, open at the front
      if (o.coat !== undefined) {
        const coat: number[] = [tX + 0.02, tY - RIG.torsoW];
        const n = rim.length / 2;
        for (let i = 0; i < n; i++) {
          // from the left side round the back to the right side (the rim runs from the front through the right)
          const idx = (Math.round(n * 0.3) + i) % n;
          const a = (idx / n) * Math.PI * 2;
          if (Math.cos(a) > 0.35) continue;
          coat.push(tX * 0.3 + rim[idx * 2]! * 0.93, tY * 0.3 + rim[idx * 2 + 1]! * 0.93);
        }
        coat.push(tX + 0.02, tY + RIG.torsoW);
        g.poly(coat)
          .fill({ color: o.coat })
          .stroke({ color: INK, width: INK_W * 0.8 });
      }
    }

    // the sleeves: the open sleeve hanging off each forearm, its outer edge from the springs
    if (o.sleeves > 0.05)
      for (let s = 0; s < 2; s++) {
        const j = this.joints[s]!;
        const pts: number[] = [j.ex, j.ey, j.hx, j.hy];
        for (let i = 2; i >= 0; i--)
          pts.push(...toLocal(this.sleeves[s]![i]!.x, this.sleeves[s]![i]!.y));
        g.poly(pts).fill({ color: mono ?? this.sleeveCol });
        if (mono === null) {
          g.poly(pts).stroke({ color: INK, width: INK_W });
          const [cx, cy] = toLocal(this.sleeves[s]![2]!.x, this.sleeves[s]![2]!.y);
          g.moveTo(j.hx, j.hy).lineTo(cx, cy).stroke({ color: trim, width: 0.03 });
        }
      }

    // the torso from above: the shoulders, the collar crossing at the front
    const tw = (this.joints[0]!.sx - this.joints[1]!.sx) / (2 * RIG.shoulderW);
    const tc = Math.cos(tw);
    const ts = Math.sin(tw);
    const torso: number[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const ex = Math.cos(a) * RIG.torsoD;
      const ey = Math.sin(a) * RIG.torsoW;
      torso.push(tX + ex * tc - ey * ts, tY + ex * ts + ey * tc);
    }
    g.poly(torso).fill({ color: mono ?? o.coat ?? this.torsoCol });
    if (mono === null) {
      // lit from above: the shoulders brighter toward the light
      g.ellipse(tX + lx * 0.035, tY + ly * 0.06, RIG.torsoD * 0.7, RIG.torsoW * 0.72).fill({
        color: 0xffffff,
        alpha: 0.12,
      });
      g.moveTo(tX + RIG.torsoD * 0.9, tY - 0.09)
        .lineTo(tX + 0.02, tY + 0.04)
        .moveTo(tX + RIG.torsoD * 0.9, tY + 0.09)
        .lineTo(tX + 0.04, tY - 0.02)
        .stroke({ color: trim, width: 0.028 });
      // a monk's sash, from the right shoulder across the chest
      if (o.sash !== undefined)
        g.moveTo(tX + 0.06, tY + RIG.torsoW * 0.95)
          .lineTo(tX - 0.07, tY - RIG.torsoW * 0.7)
          .stroke({ color: o.sash, width: 0.07 });
    }

    // the arms: upper arm and forearm in the sleeve's colour (or bare), then the hand
    for (let s = 0; s < 2; s++) {
      const j = this.joints[s]!;
      const col = mono ?? (o.bareArms ? SKIN : this.torsoCol);
      const w = o.bareArms ? 0.85 : 1;
      quad(g, j.sx, j.sy, j.ex, j.ey, RIG.armW * 1.3 * w, RIG.armW * 1.1 * w, col);
      quad(g, j.ex, j.ey, j.hx, j.hy, RIG.armW * 1.1 * w, RIG.armW * 1.3 * w, col);
      if (mono === null) {
        if (o.bareArms)
          // wrist wraps
          g.moveTo(j.hx + (j.ex - j.hx) * 0.2, j.hy + (j.ey - j.hy) * 0.2)
            .lineTo(j.hx + (j.ex - j.hx) * 0.35, j.hy + (j.ey - j.hy) * 0.35)
            .stroke({ color: 0xe8e0d0, width: RIG.armW * 1.25 });
        g.circle(j.hx, j.hy, RIG.hand)
          .fill({ color: SKIN })
          .stroke({ color: INK, width: INK_W * 0.6 });
      }
    }

    // the ribbons, under the hair: a headband's tails, a hair ribbon, or a shawl off the shoulders
    if (o.ribbons)
      for (let r = 0; r < 2; r++) {
        const nodes = this.ribbons[r]!;
        const side = r === 0 ? 1 : -1;
        const j = this.joints[r]!;
        const from: [number, number] =
          o.ribbons.from === 'head'
            ? [tX + RIG.headX - 0.08, tY + side * 0.05]
            : [j.sx - 0.02, j.sy + side * 0.04];
        strip(
          g,
          from,
          nodes.map((n) => toLocal(n.x, n.y)),
          0.055,
          0.035,
          mono ?? o.ribbons.col,
          mono === null,
        );
      }

    // the hair down the back, then the head: the crown, and what sits on it
    const hairCol = mono ?? o.hairCol;
    const hx0 = tX + RIG.headX;
    if (o.hair !== 'bald' && o.hairLen > 0) {
      const crown = o.hair === 'ponytail' ? 0 : -0.06;
      const w = o.hairW;
      strip(
        g,
        [hx0 + crown, tY],
        this.hair.map((n) => toLocal(n.x, n.y)),
        w,
        w * 0.25,
        hairCol,
        mono === null,
      );
    }
    const headCol =
      mono ?? (o.hair === 'bald' ? SKIN : o.hat === 'hood' ? (o.hatCol ?? o.robe) : o.hairCol);
    const headR = o.hat === 'hood' ? RIG.headR * 1.35 : RIG.headR;
    g.circle(hx0, tY, headR).fill({ color: headCol });
    if (mono !== null) return;
    g.circle(hx0, tY, headR).stroke({ color: INK, width: INK_W });
    // the crown's sheen toward the light
    g.circle(hx0 + lx * 0.04, tY + ly * 0.04, headR * 0.55).fill({
      color: o.hair === 'bald' ? 0xfff0e0 : HAIR_LIT,
      alpha: o.hair === 'bald' ? 0.45 : 0.7,
    });
    if (o.hair === 'bald')
      // a monk's ordination marks
      for (const [dx, dy] of [
        [0.03, -0.03],
        [0.03, 0.03],
        [-0.02, 0],
      ] as const)
        g.circle(hx0 + dx, tY + dy, 0.009).fill({ color: 0x8a5a3a });
    if (o.hair === 'topknot' || o.hair === 'ponytail')
      g.circle(hx0 - 0.01, tY, RIG.bunR)
        .fill({ color: HAIR_LIT })
        .stroke({ color: INK, width: INK_W * 0.6 });
    const hatCol = o.hatCol ?? trim;
    switch (o.hat) {
      case 'guan': {
        // a small crown over the topknot, its pin through it
        g.roundRect(hx0 - 0.045, tY - 0.035, 0.09, 0.07, 0.015)
          .fill({ color: hatCol })
          .stroke({ color: INK, width: INK_W * 0.6 });
        g.moveTo(hx0 - 0.01, tY - 0.1)
          .lineTo(hx0 - 0.01, tY + 0.1)
          .stroke({ color: hatCol, width: 0.02 });
        break;
      }
      case 'lotus': {
        // a lotus crown: petals round the topknot
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          g.ellipse(hx0 + Math.cos(a) * 0.045, tY + Math.sin(a) * 0.045, 0.035, 0.035).fill({
            color: hatCol,
          });
        }
        g.circle(hx0, tY, 0.04)
          .fill({ color: lerpColour(hatCol, 0xffffff, 0.35) })
          .stroke({ color: INK, width: INK_W * 0.6 });
        break;
      }
      case 'douli': {
        // a broad straw hat: it hides the head and most of the shoulders; woven rings and its peak
        g.circle(hx0, tY, 0.3).fill({ color: hatCol }).stroke({ color: INK, width: INK_W });
        for (const rr of [0.22, 0.14])
          g.circle(hx0, tY, rr).stroke({ color: lerpColour(hatCol, 0x000000, 0.25), width: 0.012 });
        g.circle(hx0 + lx * 0.08, tY + ly * 0.08, 0.16).fill({ color: 0xffffff, alpha: 0.12 });
        g.circle(hx0, tY, 0.035).fill({ color: lerpColour(hatCol, 0x000000, 0.3) });
        break;
      }
      case 'headband':
        g.circle(hx0, tY, RIG.headR * 0.92).stroke({ color: hatCol, width: 0.03 });
        break;
      case 'hood':
        // the hood's peak, falling back
        g.poly([
          hx0 - headR * 0.7,
          tY - headR * 0.5,
          hx0 - headR * 1.5,
          tY,
          hx0 - headR * 0.7,
          tY + headR * 0.5,
        ]).fill({ color: lerpColour(headCol, 0x000000, 0.2) });
        break;
      default:
        if (o.hair === 'loose' && o.hatCol !== undefined)
          // a hairpin's ornament
          g.circle(hx0 - 0.03, tY + 0.06, 0.022).fill({ color: o.hatCol });
    }
  }
}

/** How finely the painting's grid is cut (vertices a side). */
const PAINT_GRID = 12;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A tapering strip along a chain (the hair, a ribbon): from its root through the links, `wa` wide at the root to `wb`
 * at the tip, inked when `ink`.
 */
function strip(
  g: Graphics,
  root: [number, number],
  pts: [number, number][],
  wa: number,
  wb: number,
  color: number,
  ink: boolean,
) {
  const left: number[] = [];
  const right: number[] = [];
  let [px, py] = root;
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i]!;
    const dx = x - px;
    const dy = y - py;
    const d = Math.hypot(dx, dy) || 1;
    const w = (wa + (wb - wa) * (i / pts.length)) * 0.5;
    left.push(px - (dy / d) * w, py + (dx / d) * w);
    right.push(px + (dy / d) * w, py - (dx / d) * w);
    px = x;
    py = y;
  }
  const poly = [...left, px, py];
  for (let i = right.length - 2; i >= 0; i -= 2) poly.push(right[i]!, right[i + 1]!);
  g.poly(poly).fill({ color });
  if (ink) g.poly(poly).stroke({ color: INK, width: INK_W * 0.6 });
}

/** The corners of a tapered strip from a to b, widths wa to wb. */
function sleevePoly(ax: number, ay: number, bx: number, by: number, wa: number, wb: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d;
  const ny = dx / d;
  return [
    ax + (nx * wa) / 2,
    ay + (ny * wa) / 2,
    bx + (nx * wb) / 2,
    by + (ny * wb) / 2,
    bx - (nx * wb) / 2,
    by - (ny * wb) / 2,
    ax - (nx * wa) / 2,
    ay - (ny * wa) / 2,
  ];
}

/** A tapered strip from a to b, widths wa to wb. */
function quad(
  g: Graphics,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  wa: number,
  wb: number,
  color: number,
) {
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
