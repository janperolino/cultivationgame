// R5a, the ground's view (plan.md): what the 2D layer needs of the ground the 3D scene draws, and the things on it and
// what breaking it throws up. It reads the ground; it never changes it.
//
// R5.10.16 (Jan, 2026-12-09: "every terrain on the 3D ground, and the 2D gone"): the ground is drawn only in the 3D
// scene (world3d/world.ts, the hybrid ground). Here are the view's heights (the rules' grid softened, for the fire,
// the scars and the debris), and the rock's depth read back from the scene (depth.ts), so the 2D layer's marks hide
// behind rock nearer the eye until R5.11 moves them in. R5.7's painted ground, its baked tiles and the column walk
// are gone.
import { Container, Graphics } from 'pixi.js';
import type { RtGroundKind } from '../../content/realtimeGround.ts';
import {
  fallSeconds,
  fireX,
  fireY,
  leanSeconds,
  type RtGround,
  type RtThing,
} from '../../core/realtime/ground.ts';
import { hashSeed, mulberry32 } from '../../core/rng.ts';
import { SUN } from './view.ts';
import { ROCK_PX, rockDepth } from './depth.ts';
import type { World3d } from './world3d/world.ts';
import type { RtFight } from '../../core/realtime/fight.ts';

/** A ground's colours: its floor and its heights (low to high), for the light a figure takes off it. */
interface Palette {
  low: [number, number, number];
  high: [number, number, number];
}

const PALETTES: Record<Exclude<RtGroundKind, 'none'>, Palette> = {
  field: { low: [52, 62, 36], high: [112, 118, 74] },
  forest: { low: [34, 46, 28], high: [84, 92, 54] },
  pass: { low: [62, 60, 54], high: [164, 158, 142] },
  canyon: { low: [92, 58, 38], high: [212, 152, 98] },
  highlands: { low: [70, 74, 58], high: [176, 170, 150] },
  village: { low: [74, 64, 48], high: [136, 120, 92] },
};

/** R5.6: a ground's colour as one tone (between its floor and its heights), for the light a figure in 3D takes
 *  off it (fig3d/layer.ts). */
export function groundTone(kind: RtGroundKind): number {
  const p = PALETTES[kind as Exclude<RtGroundKind, 'none'>] ?? PALETTES.field;
  const c = (i: 0 | 1 | 2) => Math.round(p.low[i] * 0.4 + p.high[i] * 0.6);
  return (c(0) << 16) | (c(1) << 8) | c(2);
}

/** Texels of the rock's depth picture a side (depth.ts), and of the view's heights. */
const PX = ROCK_PX;
const FN = 1024;
/** Milliseconds a new lean must hold before the rock's depth is read again (the tilt eases in). */
const LEAN_HOLD = 250;
/**
 * 2026-12-11, close-up fights: milliseconds between reads when only the rock changed (a rock broken). Each read draws
 * the whole scene again and reads 8 MB back, and a brawl breaks rock every few steps: at most once a second then, so a
 * look may show over a rock that fell for under a second. A new lean is read as before. `&lod=0` turns it off.
 */
const BROKEN_EVERY = typeof location === 'undefined' || new URLSearchParams(location.search).get('lod') !== '0' ? 1000 : 0;

/** The ground's view: its heights, and the rock's depth from the 3D scene that draws it. */
export class GroundView {
  /**
   * Where the depth picture lies on the map, a texel a unit (depth.ts's syncRock reads its transform). Nothing is
   * drawn in it.
   */
  readonly sprite = new Container();
  /** The heights the view draws: the rules' grid, finer and softened so a rim is a curve. */
  private readonly field = new Float32Array(FN * FN);
  /**
   * R5.2: the y of the ground drawn at each pixel of the depth picture (depth.ts): how near the eye it is, at lean `k`
   * (−1 before the first). `hides` reads this. Below it, how many times the picture has changed.
   */
  private readonly depth = new Float32Array(PX * PX);
  private k = -1;
  version = 0;
  /** How many of the rules' changed chunks the view is up to. */
  private applied = 0;
  private dead = false;
  /** The fight's 3D scene, which draws the ground, and whether it has been shown once. */
  private live: World3d | null = null;
  private built = false;
  private shown = false;
  /** The lean last seen and since when, and whether a depth pass is being read back. */
  private lastK = -1;
  private kSince = 0;
  private depthPending = false;
  /** Whether the rock changed since the depth was last read. */
  private stale = true;
  /** When the depth was last asked for (BROKEN_EVERY). */
  private readAt = -Infinity;
  /** The 3D ground's growth the depth picture was drawn for (World3d.groundRev). */
  private groundRev = 0;

  constructor(private readonly g: RtGround) {
    this.fill(0, FN - 1, 0, FN - 1);
    this.sprite.position.set(-g.half, -g.half);
    this.sprite.scale.set((g.half * 2) / PX);
  }

  /** R5.10: the ground drawn in the fight's 3D scene from now on: built there, its shaders warmed. */
  useLive(world: World3d, fight?: RtFight) {
    this.live = world;
    void (async () => {
      await world.setGround(this.g, fight);
      if (this.dead) return;
      // (from here the fight's frames put the things, the fire and its lights in the scene, so the warming compiles
      // their shaders too, once, with the lights they will be drawn under)
      this.built = true;
      await world.warm();
      if (this.dead) return;
      this.shown = true;
      this.stale = true;
    })();
  }

  /** Whether its ground has been shown once (or it has no 3D scene to wait for): the fight waits for it. */
  get ready(): boolean {
    return !this.live || this.shown;
  }

  /**
   * R5.10: whether the 3D scene has this ground (so the fight's own drawing of what stands on it is hidden, and its
   * things and fire go to the scene): from the moment it is built there, before its shaders are warm.
   */
  get drawnLive() {
    return !!this.live && this.built;
  }

  /** The rules' height at a point, between its cells' middles. */
  private rules(x: number, y: number): number {
    const g = this.g;
    const fx = (x + g.half) / g.cell - 0.5;
    const fy = (y + g.half) / g.cell - 0.5;
    const i = Math.max(0, Math.min(g.n - 2, Math.floor(fx)));
    const j = Math.max(0, Math.min(g.n - 2, Math.floor(fy)));
    const u = Math.max(0, Math.min(1, fx - i));
    const v = Math.max(0, Math.min(1, fy - j));
    const h = g.heights;
    const a = h[j * g.n + i]!;
    const b = h[j * g.n + i + 1]!;
    const c = h[(j + 1) * g.n + i]!;
    const d = h[(j + 1) * g.n + i + 1]!;
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  /** Fills the view's field over cells i0..i1, j0..j1 from the rules' grid, each softened over its neighbours. */
  private fill(i0: number, i1: number, j0: number, j1: number) {
    const g = this.g;
    const fc = (g.half * 2) / FN;
    const d = g.cell * 0.6;
    for (let j = j0; j <= j1; j++) {
      const y = -g.half + (j + 0.5) * fc;
      for (let i = i0; i <= i1; i++) {
        const x = -g.half + (i + 0.5) * fc;
        this.field[j * FN + i] =
          (this.rules(x, y) * 2 +
            this.rules(x + d, y) +
            this.rules(x - d, y) +
            this.rules(x, y + d) +
            this.rules(x, y - d)) /
          6;
      }
    }
  }

  /** The view's height under a point. */
  height(x: number, y: number): number {
    const fc = (this.g.half * 2) / FN;
    const fx = (x + this.g.half) / fc - 0.5;
    const fy = (y + this.g.half) / fc - 0.5;
    const i = Math.max(0, Math.min(FN - 2, Math.floor(fx)));
    const j = Math.max(0, Math.min(FN - 2, Math.floor(fy)));
    const u = Math.max(0, Math.min(1, fx - i));
    const v = Math.max(0, Math.min(1, fy - j));
    const f = this.field;
    const a = f[j * FN + i]!;
    const b = f[j * FN + i + 1]!;
    const c = f[(j + 1) * FN + i]!;
    const d = f[(j + 1) * FN + i + 1]!;
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  /**
   * Brings the view up to the chunks broken since the last call (its heights, and the 3D scene's models), and the
   * rock's depth up to the view's lean (k): read again once a new lean has held LEAN_HOLD, or when the rock changed.
   */
  sync(k: number) {
    const g = this.g;
    const fc = (g.half * 2) / FN;
    const toField = (cell: number) => (-g.half + cell * g.cell + g.half) / fc;
    let changed = false;
    while (this.applied < g.changed.length) {
      const c = g.chunks[g.changed[this.applied++]!]!;
      changed = true;
      let i0 = g.n;
      let i1 = 0;
      let j0 = g.n;
      let j1 = 0;
      for (const q of c.cells) {
        const i = q % g.n;
        const j = Math.floor(q / g.n);
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
      }
      this.fill(
        Math.max(0, Math.floor(toField(i0 - 1.5))),
        Math.min(FN - 1, Math.ceil(toField(i1 + 2.5))),
        Math.max(0, Math.floor(toField(j0 - 1.5))),
        Math.min(FN - 1, Math.ceil(toField(j1 + 2.5))),
      );
    }
    const live = this.live;
    if (!live) return;
    if (changed) {
      live.syncGround();
      this.stale = true;
    }
    const now = performance.now();
    // (the 3D ground grew where the view came: world3d/hybrid.ts show. Read again once it has stopped growing for
    // LEAN_HOLD, not after each sector: a zoom out builds them over several frames, and each read draws the whole
    // scene again and reads 8 MB back)
    if (live.groundRev !== this.groundRev) {
      this.groundRev = live.groundRev;
      this.stale = true;
      this.kSince = now;
    }
    if (k !== this.lastK) {
      this.lastK = k;
      this.kSince = now;
    }
    if (!this.shown || this.depthPending || k <= 0.01 || now - this.kSince <= LEAN_HOLD) return;
    if (k === this.k && !this.stale) return;
    if (k === this.k && now - this.readAt < BROKEN_EVERY) return;
    this.readAt = now;
    this.stale = false;
    this.depthPending = true;
    void live.depth(k, PX).then((bytes) => {
      this.depthPending = false;
      if (this.dead) return;
      this.applyDepth(bytes);
      this.k = k;
      this.version++;
    });
  }

  /** The rock's depth read back from the 3D scene, into the 2D layer's picture (depth.ts) and `hides`'s. */
  private applyDepth(raw: Uint8Array) {
    const bytes = rockDepth().data;
    const half = this.g.half;
    // (raw's rows from the south, as the GPU holds them: World3d.depth; the picture's from the north)
    for (let row = 0, q = 0; row < PX; row++)
      for (let col = 0, o = (PX - 1 - row) * PX * 4; col < PX; col++, q++, o += 4) {
        const hi = raw[o]!;
        const lo = raw[o + 1]!;
        bytes[q * 4] = hi;
        bytes[q * 4 + 1] = lo;
        this.depth[q] = (((hi << 8) | lo) / 65535) * 2 * half - half;
      }
    rockDepth().source.update();
  }

  /**
   * R5.2: whether rock nearer the eye hides the point (x, y) drawn `z` metres up (its height as the view draws it):
   * the ground drawn on its pixel lies more than `margin` metres south of it. Off the picture, or before the depth is
   * read, nothing is hidden.
   */
  hides(x: number, y: number, z: number, margin: number): boolean {
    if (this.k <= 0.01) return false;
    const m = (this.g.half * 2) / PX;
    const px = Math.floor((x + this.g.half) / m);
    const row = Math.floor((y - z * this.k + this.g.half) / m);
    if (px < 0 || row < 0 || px >= PX || row >= PX) return false;
    return this.depth[row * PX + px]! > y + margin;
  }

  destroy() {
    this.dead = true;
    this.sprite.destroy();
  }
}

/**
 * R5.2: whether rock nearer the eye hides the point (x, y) drawn z metres up, give or take `margin` metres
 * (GroundView.hides); the things, debris and fire drawn as Graphics skip what it hides, piece by piece.
 */
export type Hidden = (x: number, y: number, z: number, margin: number) => boolean;
const NONE: Hidden = () => false;

// ── Debris ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** A chunk thrown by a break: it flies, lands, skips once and lies there. */
interface Chunk {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  rot: number;
  spin: number;
  colour: number;
  bounced: boolean;
  rest: boolean;
  /** A leaf or a splinter: it drifts down slowly. */
  light: boolean;
}

/** Everything thrown up by breaking the ground and what stands on it: flying chunks, then pebbles where they lie. */
export class Debris {
  /** The pebbles lying where they landed, drawn once each. */
  readonly resting = new Graphics();
  private rested = 0;
  private restK = -1;
  private chunks: Chunk[] = [];
  private readonly rnd: () => number;
  constructor(seed: number) {
    this.rnd = mulberry32(hashSeed(`debris/${seed >>> 0}`));
  }

  /**
   * Throws `count` chunks from (x, y, z): out all round, or back along −dir in a fan when `dir` is given (a shot's
   * bite spits rock back the way it came). `size` is a chunk's radius, `speed` metres a second.
   */
  burst(
    x: number,
    y: number,
    z: number,
    count: number,
    size: number,
    speed: number,
    colours: readonly number[],
    dir: number | null = null,
    light = false,
  ) {
    const r = this.rnd;
    for (let i = 0; i < count; i++) {
      const a = dir === null ? r() * Math.PI * 2 : dir + Math.PI + (r() - 0.5) * 2.2;
      const sp = speed * (0.3 + r() * 0.9);
      this.chunks.push({
        x: x + Math.cos(a) * size * 2 * r(),
        y: y + Math.sin(a) * size * 2 * r(),
        z: z + r() * size * 2,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        vz: speed * (0.5 + r() * 0.9) * (light ? 0.5 : 1),
        r: size * (0.35 + r() * r() * 1.4),
        rot: r() * Math.PI,
        spin: (r() - 0.5) * 14,
        colour: colours[Math.floor(r() * colours.length)]!,
        bounced: false,
        rest: false,
        light,
      });
    }
    // the oldest pebbles go once there are too many
    // (each is drawn again every frame: a few hundred is what a frame has room for)
    if (this.chunks.length > 260) this.chunks.splice(0, this.chunks.length - 260);
  }

  step(dt: number, ground: (x: number, y: number) => number, scale: number) {
    const grav = 30 * scale;
    for (const c of this.chunks) {
      if (c.rest) continue;
      c.vz -= grav * dt * (c.light ? 0.25 : 1);
      if (c.light) {
        c.vx *= 1 - 2.5 * dt;
        c.vy *= 1 - 2.5 * dt;
        c.vz = Math.max(c.vz, -2.5 * scale);
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.rot += c.spin * dt;
      const h = ground(c.x, c.y);
      if (c.z > h) continue;
      c.z = h;
      if (!c.bounced && !c.light && c.vz < -3 * scale) {
        c.bounced = true;
        c.vz *= -0.32;
        c.vx *= 0.45;
        c.vy *= 0.45;
        c.spin *= 0.5;
      } else c.rest = true;
    }
  }

  /**
   * Draws the chunks at their height (k up the screen a metre), each with its shadow on the ground under it. Only
   * what flies is redrawn each frame: a chunk that comes to rest is added once to `resting`, which is kept.
   */
  draw(
    gr: Graphics,
    shadow: Graphics,
    k: number,
    ground: (x: number, y: number) => number,
    hidden: Hidden = NONE,
  ) {
    gr.clear();
    shadow.clear();
    if (k !== this.restK || this.rested > 1600) {
      this.restK = k;
      this.rested = 0;
      this.resting.clear();
    }
    let flying = 0;
    for (const c of this.chunks) {
      const sy = c.y - c.z * k;
      // (R5.2: one behind rock nearer the eye isn't drawn; a pebble that comes to rest there never is)
      const behind = hidden(c.x, c.y, c.z, c.r + 0.1);
      if (c.rest) {
        if (behind) continue;
        const rc = Math.cos(c.rot) * c.r;
        const rs = Math.sin(c.rot) * c.r;
        this.resting
          .poly([
            c.x + rc,
            sy + rs,
            c.x - rs * 0.7,
            sy + rc * 0.7,
            c.x - rc * 0.8,
            sy - rs * 0.8,
            c.x + rs * 0.55,
            sy - rc * 0.55,
          ])
          .fill({ color: c.colour });
        this.rested++;
        continue;
      }
      this.chunks[flying++] = c;
      if (behind) continue;
      {
        const h = ground(c.x, c.y);
        const up = c.z - h;
        shadow
          .ellipse(c.x + SUN.x * up * SUN.k, c.y - h * k + SUN.y * up * SUN.k, c.r, c.r * 0.7)
          .fill({ color: 0x000000, alpha: 0.3 });
      }
      const cs = Math.cos(c.rot) * c.r;
      const sn = Math.sin(c.rot) * c.r;
      // an uneven four-sided chip
      gr.poly([
        c.x + cs,
        sy + sn,
        c.x - sn * 0.7,
        sy + cs * 0.7,
        c.x - cs * 0.8,
        sy - sn * 0.8,
        c.x + sn * 0.55,
        sy - cs * 0.55,
      ]).fill({ color: c.colour });
    }
    this.chunks.length = flying;
  }

  clear() {
    this.chunks = [];
    this.resting.clear();
    this.rested = 0;
  }
}

// ── Things ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** A thing's seeded roughness, so each boulder is its own shape. */
function lobes(t: RtThing, n: number, rough: number): number[] {
  const r = mulberry32(hashSeed(`thing/${t.id}/${t.was}`));
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(1 + (r() - 0.5) * 2 * rough);
  return out;
}

function roughCircle(gr: Graphics, x: number, y: number, rad: number, ks: number[]) {
  const n = ks.length;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(x + Math.cos(a) * rad * ks[i]!, y + Math.sin(a) * rad * ks[i]!);
  }
  gr.poly(pts);
}

/** A box's corners, grown by `grow`, moved by (ox, oy). */
function boxPts(t: RtThing, grow = 0, ox = 0, oy = 0): number[] {
  const c = Math.cos(t.ang);
  const s = Math.sin(t.ang);
  const hw = t.w / 2 + grow;
  const hd = t.d / 2 + grow;
  const pts: number[] = [];
  for (const [a, b] of [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ] as const)
    pts.push(t.x + ox + a * c - b * s, t.y + oy + a * s + b * c);
  return pts;
}

/** A box's walls between its foot (moved by oyB) and its top (by oyT): each side a quad, the near ones drawn last. */
function walls(gr: Graphics, t: RtThing, oyB: number, oyT: number, colour: number, dark: number) {
  if (Math.abs(oyB - oyT) < 0.01) return;
  const b = boxPts(t, 0, 0, oyB);
  const u = boxPts(t, 0, 0, oyT);
  const sides = [0, 1, 2, 3].sort(
    (p, q) =>
      b[p * 2 + 1]! + b[((p + 1) % 4) * 2 + 1]! - (b[q * 2 + 1]! + b[((q + 1) % 4) * 2 + 1]!),
  );
  for (const i of sides) {
    const j = (i + 1) % 4;
    const facesLeft = b[i * 2]! + b[j * 2]! < 2 * t.x;
    gr.poly([
      b[i * 2]!,
      b[i * 2 + 1]!,
      b[j * 2]!,
      b[j * 2 + 1]!,
      u[j * 2]!,
      u[j * 2 + 1]!,
      u[i * 2]!,
      u[i * 2 + 1]!,
    ]).fill({
      color: facesLeft ? colour : dark,
    });
  }
}

export const STONE = 0x6e675a;
export const STONE_LIT = 0x9a917e;
export const STONE_DARK = 0x3e3a32;
export const WOOD = 0x5a4028;
const WOOD_LIT = 0x8a6a44;
const PLASTER = 0x9a8c74;
const PLASTER_DARK = 0x6a5e4c;
const ROOF = 0x3c3a40;
const ROOF_LIT = 0x5c5866;
export const LEAF = 0x2c4a26;
export const LEAF_LIT = 0x4c7038;

/** What a thing breaks into, by what it was. */
export function chunkColours(kind: string): number[] {
  if (kind === 'tree' || kind === 'ancient') return [WOOD, WOOD_LIT, LEAF, LEAF_LIT];
  if (kind === 'cart') return [WOOD, WOOD_LIT];
  if (kind === 'house' || kind === 'hall' || kind === 'tower' || kind === 'pagoda')
    return [WOOD, PLASTER, PLASTER_DARK, ROOF, ROOF_LIT];
  return [STONE, STONE_LIT, STONE_DARK];
}

/** How far a leaning or falling thing has tipped, 0 standing to π/2 down. */
function tip(t: RtThing): number {
  if (t.state === 'lean') return 0.06 + 0.05 * Math.min(1, t.t / leanSeconds(t));
  if (t.state === 'falling') {
    const u = Math.min(1, t.t / fallSeconds(t));
    return 0.11 + (Math.PI / 2 - 0.11) * u * u;
  }
  return 0;
}

/**
 * Draws every thing, far ones first: shadows into `shadow`, bodies into `body`, tree crowns into `crowns` (over the
 * figures, faded where a fighter stands under one), and the landing strip of anything about to fall into `warn`. A
 * thing's foot sits base × k up the screen and its top its height more, so a house shows its near walls. R5.2: one
 * wholly behind rock nearer the eye is skipped, and a crown behind it too (`hidden`, which changes when the rock
 * does: `rockRev`).
 */
export function drawThings(
  g: RtGround,
  shadow: Graphics,
  body: Graphics,
  crowns: Graphics,
  warn: Graphics,
  near: (x: number, y: number, r: number) => boolean,
  now: number,
  k: number,
  hidden: Hidden = NONE,
  rockRev = 0,
  warnOnly = false,
) {
  // Nothing is redrawn while nothing changed (Jan: "it also lags massively"): the things only move while one leans
  // or falls, and a crown only fades as a fighter walks under or out from under it. (`warnOnly`: the things are drawn
  // in 3D, world3d/things.ts, so only the landing strips are drawn here, and no crown's fade matters.)
  let moving = false;
  let under = '';
  for (const t of g.things) {
    if (t.state === 'lean' || t.state === 'falling') moving = true;
    else if (
      !warnOnly &&
      t.crown > 0 &&
      t.state === 'whole' &&
      (near(t.x, t.y - (t.base + t.h) * k, t.crown / 2) || near(t.x, t.y, t.crown / 2))
    )
      under += `${t.id},`;
  }
  for (const t of g.dress)
    if (
      !warnOnly &&
      t.crown > 0 &&
      t.state === 'whole' &&
      (near(t.x, t.y - (t.base + t.h) * k, t.crown / 2) || near(t.x, t.y, t.crown / 2))
    )
      under += `${t.id},`;
  const key = `${g.thingRev}|${k}|${rockRev}|${under}|${warnOnly}`;
  const cache = body as Graphics & { thingsKey?: string; thingsOf?: RtGround };
  if (!moving && cache.thingsKey === key && cache.thingsOf === g) return;
  cache.thingsKey = moving ? '' : key;
  cache.thingsOf = g;
  shadow.clear();
  body.clear();
  crowns.clear();
  warn.clear();
  const sk = SUN.k;
  const order = (g.dress.length ? g.things.concat(g.dress) : g.things.slice()).sort(
    (a, b) => a.y - b.y,
  );
  for (const t of order) {
    const lean = tip(t);
    const oyB = -t.base * k;
    const gy = t.y + oyB;
    {
      // (its foot's near edge, its middle and its top all behind rock: not drawn)
      const r = Math.max(t.w, t.d) / 2;
      const up = t.kind === 'rubble' || t.kind === 'fallen' ? t.d : Math.cos(lean) * t.h;
      const out = Math.sin(lean) * t.h;
      const tx = t.x + Math.cos(t.dir) * out;
      const ty = t.y + Math.sin(t.dir) * out;
      if (
        hidden(t.x, t.y + r, t.base, r * 0.3) &&
        hidden(t.x, t.y, t.base + up * 0.5, r) &&
        hidden(tx, ty, t.base + up, r)
      )
        continue;
    }
    if (t.state === 'lean' || t.state === 'falling') {
      // where it will land: a strip from its foot, its height long, pulsing as it comes down
      const ux = Math.cos(t.dir);
      const uy = Math.sin(t.dir);
      const nx = -uy * (t.w / 2);
      const ny = ux * (t.w / 2);
      const L = t.h;
      const pulse = 0.18 + 0.12 * Math.sin(now * 14);
      warn
        .poly([
          t.x + nx,
          gy + ny,
          t.x + ux * L + nx,
          gy + uy * L + ny,
          t.x + ux * L - nx,
          gy + uy * L - ny,
          t.x - nx,
          gy - ny,
        ])
        .fill({ color: 0x000000, alpha: 0.25 + pulse * (t.state === 'falling' ? 1.5 : 1) });
    }
    if (warnOnly) continue;
    if (t.kind === 'rubble') {
      const r = mulberry32(hashSeed(`rubble/${t.id}`));
      const big = Math.max(t.w, t.d) / 2;
      const count = Math.min(46, 10 + Math.round(big * 4));
      const cols = t.charred ? CHAR : chunkColours(t.was);
      for (let i = 0; i < count; i++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * big;
        const s = (0.12 + r() * 0.32) * Math.max(1, big / 4);
        const x = t.x + Math.cos(a) * d;
        const y = gy + Math.sin(a) * d;
        shadow.circle(x + s * 0.3, y + s * 0.4, s).fill({ color: 0x000000, alpha: 0.25 });
        const rot = r() * Math.PI;
        const cs = Math.cos(rot) * s;
        const sn = Math.sin(rot) * s;
        body
          .poly([
            x + cs,
            y + sn,
            x - sn * 0.7,
            y + cs * 0.7,
            x - cs * 0.8,
            y - sn * 0.8,
            x + sn * 0.6,
            y - cs * 0.6,
          ])
          .fill({ color: cols[Math.floor(r() * cols.length)]! });
      }
      continue;
    }
    if (t.kind === 'fallen') {
      const tree = (t.was === 'tree' || t.was === 'ancient') && !t.charred;
      const oyT = -(t.base + t.h) * k;
      shadow
        .poly(boxPts(t, 0, SUN.x * t.h * sk, oyB + SUN.y * t.h * sk))
        .fill({ color: 0x000000, alpha: 0.3 });
      walls(body, t, oyB, oyT, tree ? 0x4a3420 : STONE_DARK, tree ? 0x3a2818 : 0x2e2a24);
      body.poly(boxPts(t, 0, 0, oyT)).fill({ color: tree ? WOOD : STONE });
      body
        .poly(boxPts(t, -t.d * 0.25, 0, oyT))
        .fill({ color: tree ? 0x6e5034 : STONE_LIT, alpha: 0.6 });
      if (tree) {
        // its crown, lying at the far end
        const far = t.w / 2;
        const cx = t.x + Math.cos(t.ang) * far;
        const cy = t.y + oyT + Math.sin(t.ang) * far;
        body.circle(cx, cy, Math.max(1.5, t.d * 3)).fill({ color: LEAF, alpha: 0.85 });
        body
          .circle(cx - t.d, cy - t.d, Math.max(1, t.d * 1.8))
          .fill({ color: LEAF_LIT, alpha: 0.6 });
      } else {
        // broken where it struck: gaps across it
        const c = Math.cos(t.ang);
        const s = Math.sin(t.ang);
        for (const u of [-0.18, 0.2]) {
          const mx = t.x + c * t.w * u;
          const my = t.y + oyT + s * t.w * u;
          body
            .moveTo(mx - s * t.d * 0.5, my + c * t.d * 0.5)
            .lineTo(mx + s * t.d * 0.5, my - c * t.d * 0.5)
            .stroke({ color: 0x14100c, width: Math.max(0.08, t.d * 0.12) });
        }
      }
      continue;
    }
    // a standing (or tipping) thing: its top moves out along `dir` as it tips, and stands its height up the screen
    const reach = Math.sin(lean) * t.h;
    const tz = Math.cos(lean) * t.h;
    const tx = t.x + Math.cos(t.dir) * reach;
    const tgy = gy + Math.sin(t.dir) * reach;
    const ty = tgy - tz * k;
    const sx = SUN.x * tz * sk;
    const sy = SUN.y * tz * sk;
    switch (t.kind) {
      case 'tree':
      case 'ancient': {
        shadow
          .moveTo(t.x, gy)
          .lineTo(tx + sx, tgy + sy)
          .stroke({ color: 0x000000, width: t.w, alpha: 0.3, cap: 'round' });
        shadow.circle(tx + sx, tgy + sy, t.crown / 2).fill({ color: 0x000000, alpha: 0.28 });
        body.moveTo(t.x, gy).lineTo(tx, ty).stroke({ color: WOOD, width: t.w, cap: 'round' });
        body
          .moveTo(t.x - t.w * 0.2, gy)
          .lineTo(tx - t.w * 0.2, ty)
          .stroke({ color: WOOD_LIT, width: t.w * 0.25, alpha: 0.6 });
        const ks = lobes(t, 14, 0.12);
        const r = t.crown / 2;
        const under = near(tx, ty, r) || near(t.x, t.y, r);
        const a = under ? 0.3 : 0.95;
        if (hidden(tx, tgy, t.base + tz, r)) break;
        roughCircle(crowns, tx, ty, r, ks);
        crowns.fill({ color: LEAF, alpha: a });
        roughCircle(crowns, tx - r * 0.18, ty - r * 0.22, r * 0.62, ks);
        crowns.fill({ color: LEAF_LIT, alpha: a * 0.7 });
        break;
      }
      case 'house':
      case 'hall': {
        const oyT = oyB - t.h * k;
        shadow.poly(boxPts(t, 0, sx, oyB + sy)).fill({ color: 0x000000, alpha: 0.35 });
        walls(body, t, oyB, oyT, PLASTER, PLASTER_DARK);
        // a hipped roof: two slopes either side of the ridge along its length, the lit one up and to the left
        body.poly(boxPts(t, 0.35, 0, oyT)).fill({ color: ROOF });
        const c = Math.cos(t.ang);
        const s = Math.sin(t.ang);
        const hw = t.w / 2 + 0.35;
        const hd = t.d / 2 + 0.35;
        const ridge = hw - hd * 0.8;
        const cy = t.y + oyT;
        const half = [-hw, -hd, hw, -hd, ridge, 0, -ridge, 0];
        const pts: number[] = [];
        for (let i = 0; i < half.length; i += 2)
          pts.push(t.x + half[i]! * c - half[i + 1]! * s, cy + half[i]! * s + half[i + 1]! * c);
        body.poly(pts).fill({ color: ROOF_LIT });
        body
          .moveTo(t.x - ridge * c, cy - ridge * s)
          .lineTo(t.x + ridge * c, cy + ridge * s)
          .stroke({ color: 0x8a7a5a, width: 0.25 });
        // the tiles' rows
        for (let q = -hd + 0.6; q < hd; q += 0.6) {
          const w = hw - Math.abs(q) * 0.8;
          body
            .moveTo(t.x - w * c - q * s, cy - w * s + q * c)
            .lineTo(t.x + w * c - q * s, cy + w * s + q * c);
        }
        body.stroke({ color: 0x24222a, width: 0.06, alpha: 0.7 });
        cracks(body, t, t.x, cy);
        break;
      }
      case 'tower':
      case 'pagoda': {
        shadow
          .moveTo(t.x, gy)
          .lineTo(tx + sx, tgy + sy)
          .stroke({ color: 0x000000, width: t.w, alpha: 0.35, cap: 'butt' });
        const tiers = t.kind === 'pagoda' ? 5 : 3;
        for (let i = 0; i <= tiers; i++) {
          const u = i / tiers;
          const x = t.x + (tx - t.x) * u;
          const y = gy + (ty - gy) * u;
          const w = (t.w / 2) * (1.3 - 0.55 * u);
          body
            .rect(x - w, y - w, w * 2, w * 2)
            .fill({ color: i % 2 ? ROOF_LIT : ROOF })
            .stroke({ color: 0x8a6a3a, width: 0.12 });
        }
        body.circle(tx, ty, t.w * 0.12).fill({ color: 0xc8a050 });
        cracks(body, t, tx, ty);
        break;
      }
      case 'wall':
      case 'cart': {
        const oyT = oyB - t.h * k;
        const cart = t.kind === 'cart';
        shadow.poly(boxPts(t, 0, sx, oyB + sy)).fill({ color: 0x000000, alpha: 0.32 });
        walls(body, t, oyB, oyT, cart ? 0x4a3420 : STONE_DARK, cart ? 0x3a2818 : 0x2e2a24);
        body.poly(boxPts(t, 0, 0, oyT)).fill({ color: cart ? WOOD : STONE });
        body
          .poly(boxPts(t, -0.15, 0, oyT))
          .stroke({ color: cart ? WOOD_LIT : STONE_LIT, width: 0.1 });
        cracks(body, t, t.x, t.y + oyT);
        break;
      }
      case 'well': {
        shadow.circle(t.x + sx, gy + sy, t.w / 2).fill({ color: 0x000000, alpha: 0.3 });
        body.circle(t.x, gy, t.w / 2).fill({ color: STONE_DARK });
        body.circle(t.x, ty, t.w / 2).fill({ color: STONE });
        body.circle(t.x, ty, t.w * 0.3).fill({ color: 0x0c1418 });
        break;
      }
      default: {
        // stone: a boulder, a crag, an outcrop, a standing stone, a spire, a peak
        const tall = t.h > t.w * 1.5;
        const ks = lobes(t, tall ? 9 : 13, tall ? 0.18 : 0.22);
        const r = t.w / 2;
        if (tall)
          shadow
            .moveTo(t.x, gy)
            .lineTo(tx + sx, tgy + sy)
            .stroke({ color: 0x000000, width: t.w * 0.9, alpha: 0.35, cap: 'round' });
        else {
          roughCircle(shadow, t.x + sx, gy + sy, r, ks);
          shadow.fill({ color: 0x000000, alpha: 0.35 });
        }
        // its side, from its foot to its top
        const dx = tx - t.x;
        const dy = ty - gy;
        const len = Math.hypot(dx, dy);
        if (len > 0.02) {
          const nx = (-dy / len) * r * 0.92;
          const ny = (dx / len) * r * 0.92;
          roughCircle(body, t.x, gy, r, ks);
          body.fill({ color: 0x2e2a24 });
          body
            .poly([t.x + nx, gy + ny, tx + nx, ty + ny, tx - nx, ty - ny, t.x - nx, gy - ny])
            .fill({ color: STONE_DARK });
        }
        roughCircle(body, tx, ty, r, ks);
        body.fill({ color: STONE });
        roughCircle(body, tx - r * 0.2, ty - r * 0.25, r * 0.65, ks);
        body.fill({ color: STONE_LIT, alpha: 0.55 });
        roughCircle(body, tx + r * 0.25, ty + r * 0.3, r * 0.55, ks);
        body.fill({ color: STONE_DARK, alpha: 0.35 });
        if (tall) body.circle(tx, ty, r * 0.35).fill({ color: STONE_LIT, alpha: 0.5 });
        cracks(body, t, tx, ty);
      }
    }
  }
}

/**
 * A crack as one stroke of a loaded brush: a filled shape along the points, `wide` across at its fullest and
 * thinning to a point at its end (and a little at its start), in place of a line of one width.
 */
function brush(gr: Graphics, pts: readonly number[], wide: number) {
  const n = pts.length / 2;
  const left: number[] = [];
  const right: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2]!;
    const y = pts[i * 2 + 1]!;
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    const dx = pts[i1 * 2]! - pts[i0 * 2]!;
    const dy = pts[i1 * 2 + 1]! - pts[i0 * 2 + 1]!;
    const l = Math.hypot(dx, dy) || 1;
    const along = i / (n - 1);
    const w = (wide / 2) * Math.min(1, 0.4 + along * 2.4) * (1 - along) ** 0.7;
    left.push(x - (dy / l) * w, y + (dx / l) * w);
    right.unshift(x + (dy / l) * w, y - (dx / l) * w);
  }
  gr.poly([...left, ...right]);
}

/** Cracks across a thing's top as it is worn down: one split below half its integrity, three with a fifth left. */
function cracks(gr: Graphics, t: RtThing, cx: number, cy: number) {
  if (t.hpMax <= 0 || t.hp > t.hpMax * 0.5 || t.state !== 'whole') return;
  const n = t.hp <= t.hpMax * 0.2 ? 3 : 1;
  const r = mulberry32(hashSeed(`crack/${t.id}`));
  const size = Math.min(t.w, t.d) / 2;
  const a0 = r() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    // (the first right across the top, the others out from the middle between its arms)
    for (const arm of i === 0 ? [0, Math.PI] : [Math.PI / 2 + (i - 1) * Math.PI]) {
      let a = a0 + arm + (r() - 0.5) * 0.6;
      let x = cx;
      let y = cy;
      const pts = [x, y];
      for (let q = 0; q < 3; q++) {
        a += (r() - 0.5) * 0.9;
        x += Math.cos(a) * size * 0.32;
        y += Math.sin(a) * size * 0.32;
        pts.push(x, y);
      }
      brush(gr, pts, Math.max(0.12, size * 0.16));
    }
  }
  gr.fill({ color: 0x14100c, alpha: 0.8 });
}

/** A scar on the ground (a blast's, a hard landing's): a soft irregular scorch and fine branching cracks. */
export function scarMark(
  gr: Graphics,
  x: number,
  y: number,
  r: number,
  lift: (x: number, y: number) => number,
  seed: number,
) {
  const rnd = mulberry32(hashSeed(`scar/${seed}`));
  const ring = (rad: number, jitter: number, sides: number) => {
    const pts: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const d = rad * (1 + (rnd() - 0.5) * jitter);
      const px = x + Math.cos(a) * d;
      const py = y + Math.sin(a) * d;
      pts.push(px, lift(px, py));
    }
    return pts;
  };
  // Soft feathered scorch with organic edges (no hard concentric bullseye steps)
  for (const [k, a, jit] of [
    [1.02, 0.04, 0.22],
    [0.82, 0.055, 0.18],
    [0.62, 0.07, 0.16],
    [0.42, 0.085, 0.14],
    [0.24, 0.1, 0.12],
  ] as const) {
    gr.poly(ring(r * k, jit, 18)).fill({ color: 0x0c0906, alpha: a });
  }
  // Fine jagged fissures capped sub-linearly so higher-realm scars stay sharp cracks instead of broad wedges
  const wide = Math.min(0.55, Math.max(0.08, Math.sqrt(r) * 0.085));
  const arms = 5 + Math.floor(rnd() * 3);
  const turn = rnd() * Math.PI * 2;
  for (let i = 0; i < arms; i++) {
    let a = turn + (i / arms) * Math.PI * 2 + (rnd() - 0.5) * 0.55;
    let px = x + Math.cos(a) * r * 0.1;
    let py = y + Math.sin(a) * r * 0.1;
    const pts = [px, lift(px, py)];
    const segs = 6;
    const long = r * (0.52 + rnd() * 0.48);
    let forkAt: [number, number, number] | null = null;
    for (let q = 0; q < segs; q++) {
      a += (rnd() - 0.5) * 0.65;
      px += (Math.cos(a) * long) / segs;
      py += (Math.sin(a) * long) / segs;
      pts.push(px, lift(px, py));
      if (q === 2 && rnd() < 0.55) forkAt = [px, py, a + (rnd() < 0.5 ? 1 : -1) * (0.45 + rnd() * 0.4)];
    }
    brush(gr, pts, wide * (0.75 + rnd() * 0.4));
    if (forkAt) {
      let [fx, fy, fa] = forkAt;
      const fpts = [fx, lift(fx, fy)];
      const flong = long * (0.28 + rnd() * 0.22);
      for (let q = 0; q < 3; q++) {
        fa += (rnd() - 0.5) * 0.55;
        fx += (Math.cos(fa) * flong) / 3;
        fy += (Math.sin(fa) * flong) / 3;
        fpts.push(fx, lift(fx, fy));
      }
      brush(gr, fpts, wide * 0.52);
    }
  }
  gr.fill({ color: 0x120e0a, alpha: 0.44 });
}

// ── R5: fire, ash and water ──────────────────────────────────────────────────────────────────────────────────────

const ASH = 0x16120e;
const WATER = 0x2c5a78;
const WATER_LIT = 0x6aa6c4;
const FLAME = 0xff7a1c;
const FLAME_HOT = 0xffd76a;
/** What fire leaves of wood. */
export const CHAR = [0x1c1814, 0x2a231c, 0x120f0c];

/**
 * R5: what the fire grid shows. `stain` holds what stays (water, ash, wet ground), redrawn a few times a second while
 * it changes; `flames` is redrawn every frame while anything burns, a couple of soft marks a burning cell, thinned
 * when a whole field is alight. Nothing here blurs or loops when nothing burns (Jan: paint cost).
 */
export class FireView {
  readonly stain = new Graphics();
  readonly flames = new Graphics();
  private rev = -1;
  private k = -1;
  private rock = -1;
  private wait = 0;
  private lit = false;
  /** R5.2: whether rock nearer the eye hides a fire cell (its middle, on the ground). */
  private hid: (cell: number) => boolean = () => false;

  constructor(private readonly g: RtGround) {}

  /** Runs of cells along each row that pass `on`, as rectangles lifted by the ground's height. */
  private rows(
    on: (k: number) => boolean,
    lift: (x: number, y: number) => number,
    grow: number,
    fill: () => void,
  ) {
    const g = this.g;
    const n = g.fn;
    for (let j = 0; j < n; j++) {
      let from = -1;
      for (let i = 0; i <= n; i++) {
        const hit = i < n && on(j * n + i) && !this.hid(j * n + i);
        if (hit && from < 0) from = i;
        else if (!hit && from >= 0) {
          const x0 = -g.half + from * g.fcell - grow;
          const x1 = -g.half + i * g.fcell + grow;
          const y = -g.half + j * g.fcell;
          // (rows never overlap, or their alphas would stripe)
          const top = lift((x0 + x1) / 2, y + g.fcell / 2) - g.fcell / 2;
          if (x1 > x0) this.stain.rect(x0, top, x1 - x0, g.fcell);
          from = -1;
        }
      }
    }
    fill();
  }

  /**
   * `lift` gives a ground point's y on the screen; `k` the view's lean; `now` seconds, for the flicker. R5.2: `hidden`
   * says what rock nearer the eye hides, and changes when the rock does (`rockRev`).
   */
  sync(
    dt: number,
    now: number,
    k: number,
    lift: (x: number, y: number) => number,
    hidden: Hidden = NONE,
    ground: (x: number, y: number) => number = () => 0,
    rockRev = 0,
  ) {
    const g = this.g;
    const m = g.fcell * 0.75;
    this.hid = (cell) => {
      const x = fireX(g, cell);
      const y = fireY(g, cell);
      return hidden(x, y, ground(x, y), m);
    };
    this.wait -= dt;
    // (R5.10.8: a change in the rock waits its turn as the fire's does: in a brawl rock breaks nearly every frame, and
    // with water on the ground the five passes below took up to 8 ms of every frame)
    if (((g.fireRev !== this.rev || rockRev !== this.rock) && this.wait <= 0) || k !== this.k) {
      this.rev = g.fireRev;
      this.k = k;
      this.rock = rockRev;
      this.wait = 0.2;
      const st = this.stain;
      st.clear();
      const c = g.fcell;
      this.rows(
        (q) => g.water[q] === 1,
        lift,
        c * 0.35,
        () => st.fill({ color: WATER, alpha: 0.85 }),
      );
      this.rows(
        (q) => g.water[q] === 1,
        lift,
        -c * 0.3,
        () => st.fill({ color: WATER_LIT, alpha: 0.22 }),
      );
      this.rows(
        (q) => g.ash[q] === 1,
        lift,
        c * 0.3,
        () => st.fill({ color: ASH, alpha: 0.3 }),
      );
      this.rows(
        (q) => g.ash[q] === 1,
        lift,
        -c * 0.1,
        () => st.fill({ color: ASH, alpha: 0.25 }),
      );
      this.rows(
        (q) => g.wetUntil[q]! > g.clock && g.water[q] === 0,
        lift,
        0,
        () => st.fill({ color: 0x0c1a26, alpha: 0.22 }),
      );
    }
    const fl = this.flames;
    const burning = g.burning.length;
    const things =
      burning || this.lit
        ? g.things.some((t) => t.fire > 0) || g.dress.some((t) => t.fire > 0)
        : false;
    if (!burning && !things) {
      if (this.lit) fl.clear();
      this.lit = false;
      return;
    }
    this.lit = true;
    fl.clear();
    const stride = Math.max(1, Math.ceil(burning / 150));
    const r = g.fcell * 0.75 * Math.sqrt(stride);
    const shown: number[] = [];
    for (let q = 0; q < burning; q += stride)
      if (!this.hid(g.burning[q]!)) shown.push(g.burning[q]!);
    for (const cell of shown) {
      const x = fireX(g, cell);
      const y = fireY(g, cell);
      const f = Math.sin(now * 9 + cell * 1.7);
      const sy = lift(x, y);
      fl.circle(x + f * r * 0.15, sy, r * (0.9 + 0.15 * f));
    }
    fl.fill({ color: FLAME, alpha: 0.5 });
    for (const cell of shown) {
      const x = fireX(g, cell);
      const y = fireY(g, cell);
      const f = Math.sin(now * 13 + cell * 2.3);
      fl.circle(x - f * r * 0.2, lift(x, y) - r * (0.35 + 0.2 * f), r * 0.45);
    }
    fl.fill({ color: FLAME_HOT, alpha: 0.7 });
    if (!things) return;
    // what stands and burns: fire up its height
    for (const list of [g.things, g.dress])
      for (const t of list) {
        if (t.fire <= 0) continue;
        const wide = Math.max(Math.min(t.w, t.d) * 0.6, t.crown * 0.4, 0.6);
        const n = Math.max(2, Math.min(7, Math.round(t.h / 2.5)));
        for (let i = 0; i <= n; i++) {
          const u = i / n;
          const f = Math.sin(now * 10 + t.id * 3.1 + i * 1.9);
          if (hidden(t.x, t.y, t.base + t.h * u, wide)) continue;
          const y = t.y - (t.base + t.h * u) * k;
          fl.circle(t.x + f * wide * 0.2, y, wide * (0.75 + 0.25 * u + 0.1 * f)).fill({
            color: FLAME,
            alpha: 0.42,
          });
          fl.circle(t.x - f * wide * 0.15, y - wide * 0.3, wide * 0.4).fill({
            color: FLAME_HOT,
            alpha: 0.6,
          });
        }
      }
  }

  /** A burning cell picked by `u` (0 to 1) for a wisp of smoke, or null when nothing burns. */
  smokeAt(u: number): { x: number; y: number } | null {
    const g = this.g;
    if (!g.burning.length) return null;
    const cell = g.burning[Math.min(g.burning.length - 1, Math.floor(u * g.burning.length))]!;
    return { x: fireX(g, cell), y: fireY(g, cell) };
  }
}
