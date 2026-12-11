// R5a, the ground that plays (plan.md): a fight map's terrain in the rules. No React, no network.
//
// The world is laid out at its true size, in metres, whatever the fighters' realm (Jan: "higher realms should keep
// the scale of the environment, not the size"): a canyon's wall is 40 m at Qi Condensation and at Core Formation, and
// a higher realm's wider arena is a wider window on the same place (design § The fight map at scale).
//
// The ground is layers of rock kept as a height grid (R5.10.16: every kind the hybrid ground, R5.10.13): the rolling
// ground under everything, one rock that never breaks, and each model set into it a layer and a chunk of its own,
// stamped by its footprint, with its own integrity by its volume and kind (Jan: destruction "in chunks, with exposed
// ones having their own hp"). A chunk that breaks comes down to the rock under it as rubble, and takes what it holds
// up down with it. Things stand on the ground (trees, houses, carts), each with the realm that breaks it (design §
// Scale of destruction).
//
// Laid out by a seed keyed by the ground and the fight, so the fighters' own streams never shift.
import { Rng, hashSeed } from '../rng.ts';
import {
  RT_FUEL,
  RT_GROUND,
  RT_THINGS,
  type RtThingDef,
  type RtGroundKind,
  type RtThingFall,
  type RtThingKind,
} from '../../content/realtimeGround.ts';
import { groundOf, layoutHybrid, propBox, propHeight, propVolume, type RtProp } from './hybrid.ts';
import { isOnVillageRoad, planVillage, type VillagePlan } from './villagePcg.ts';
import {
  RT_MODS,
  RT_TERRAIN,
  type RtArenaLook,
  type RtModId,
  type RtSeason,
  type RtVariant,
  type RtWeather,
} from '../../content/realtimeHybrid.ts';

/** One layer of rock: its height at a point (NaN where it isn't), and the chunk each grid cell of it belongs to. */
export interface RtLayer {
  at: (x: number, y: number) => number;
  /**
   * The cells it can stand on (its first cell's i and j, and how many across and down), and in each a chunk's id, or
   * −1 where the layer isn't. Only its own span: a model's layer the size of the whole grid was 256 KB, a gigabyte
   * at Core Formation's thousands.
   */
  i0: number;
  j0: number;
  w: number;
  chunk: Int32Array;
  /** A ramp: one chunk that never breaks (so a way up stays a way up). */
  solid: boolean;
}

export interface RtChunk {
  id: number;
  layer: number;
  /** Its grid cells (j × n + i). */
  cells: number[];
  /** Its middle, the radius of a circle of its area, and its top (the highest its cells stand). */
  x: number;
  y: number;
  r: number;
  top: number;
  /** Cubic metres of rock over what lies under it. */
  volume: number;
  hp: number;
  hpMax: number;
  broken: boolean;
  solid: boolean;
  /** R5.10.13: the chunks standing on this one (a model stacked on it), which come down when it does. */
  holds?: number[];
}

export type RtThingState =
  /** Standing whole. */
  | 'whole'
  /** Broken and leaning, about to fall the way `dir` points (the warning). */
  | 'lean'
  /** Falling: `t` seconds into its fall. */
  | 'falling'
  /** Lying where it fell, or rubble: low ground now. */
  | 'down';

export interface RtThing {
  id: number;
  kind: RtThingKind;
  x: number;
  y: number;
  /** Radians, a box's turn. */
  ang: number;
  w: number;
  d: number;
  h: number;
  /** The ground's height under it. */
  base: number;
  shape: 'round' | 'box';
  cls: number;
  hp: number;
  hpMax: number;
  falls: RtThingFall;
  stand: boolean;
  crown: number;
  state: RtThingState;
  /** Seconds in its state (lean, falling). */
  t: number;
  /** The way it falls (radians), and who broke it (a fighter's index, −1 none). */
  dir: number;
  by: number;
  /** What it was, for the view, once it lies as rubble or a fallen trunk. */
  was: RtThingKind;
  /** R5: seconds it still burns before it comes down (0: not alight), who lit it, and whether fire took it. */
  fire: number;
  fireBy: number;
  charred: boolean;
  /** R5: dressing, too small for the arena's realm to count: it blocks nothing and anything flattens it. */
  dress: boolean;
}

/** What happened to the ground this step, for the screen (cleared each step). */
export type RtGroundEvent =
  | { kind: 'chip'; thing: number; x: number; y: number }
  | { kind: 'crack'; thing: number }
  | { kind: 'break'; thing: number; x: number; y: number }
  | { kind: 'lean'; thing: number }
  | { kind: 'land'; thing: number; x: number; y: number; length: number }
  /** A chunk of rock struck and holding (at (x, y), the blow going `dir`), or broken (the height it came down). */
  | { kind: 'rock'; chunk: number; x: number; y: number; dir: number }
  | { kind: 'rockfall'; chunk: number; dir: number; drop: number }
  /** A mark left on the ground with nothing broken: a blast's scorch, a hard landing's dent. */
  | { kind: 'scar'; x: number; y: number; r: number }
  /** R5: a piece of dressing flattened (its index in `dress`), a thing catching fire, water thrown on a fire. */
  | { kind: 'flat'; dress: number; x: number; y: number }
  | { kind: 'alight'; x: number; y: number }
  | { kind: 'douse'; x: number; y: number; r: number }
  /** R5: a fighter hurled into terrain, and what the impact dealt them. */
  | { kind: 'slam'; fighter: number; x: number; y: number; damage: number }
  | { kind: 'jump'; fighter: number; qinggong?: boolean }
  | { kind: 'landed'; fighter: number; drop: number; damage: number; qinggong?: boolean };

export interface RtGround {
  kind: RtGroundKind;
  /** The arena's radius it was laid out for, and its strongest fighter's realm index (0 Qi Condensation). */
  radius: number;
  realm: number;
  /** The heights on a grid of n × n cells `cell` metres across, its corner at (−half, −half). */
  n: number;
  cell: number;
  half: number;
  heights: Float32Array;
  /** The chunk whose top each cell shows (−1: the floor). */
  top: Int32Array;
  /** 1 where a chunk has come down: rubble, slow to cross. */
  rubble: Uint8Array;
  layers: RtLayer[];
  /** Each cell's layers that stand there (their indices, in the order laid), or undefined where none does. */
  over: (number[] | undefined)[];
  chunks: RtChunk[];
  /** The highest the ground stands. */
  peak: number;
  /** Integrity a cubic metre of rock has. */
  rock: number;
  /** Every chunk cracked or broken so far, in order, for the view to redraw (a chunk may come twice). */
  changed: number[];
  things: RtThing[];
  /** Counts every change to how a thing looks standing still (cracked, broken, laid down, flattened, dropped). */
  thingRev: number;
  events: RtGroundEvent[];
  /** R5: the dressing (things too small for the arena's realm): drawn, burned, flattened, never in the way. */
  dress: RtThing[];
  /**
   * R5, fire and water, on a coarser grid of fn × fn cells `fcell` metres across over the same square: what burns
   * (grass, litter), standing water, seconds each cell still burns, how near catching each is (0 to 1; −1 marks one
   * put out), the clock time each stays wet until, what is ash, and who lit each. `burning` lists the cells alight;
   * `fireRev` counts every change to ash or water thrown, for the view.
   */
  fn: number;
  fcell: number;
  fuel: Uint8Array;
  water: Uint8Array;
  fire: Float32Array;
  heat: Float32Array;
  wetUntil: Float32Array;
  ash: Uint8Array;
  litBy: Int16Array;
  burning: number[];
  fireRev: number;
  clock: number;
  /** R5, what the fight has done to the place so far (rtScars): things broken by kind, rock down, ground burned. */
  broken: Partial<Record<RtThingKind, number>>;
  rockDown: number;
  burnt: number;
  /** R5.10.13: the hybrid ground's models (hybrid.ts), each stamped into the heights (R5.10.16: every ground's). */
  props: RtProp[];
  /** R5.10.13: the rolling ground under the models, n × n as `heights` (the view draws it as the floor). */
  roll: Float32Array;
  /** R5.10.17: deterministic village PCG layout seed (used by world3d VillageDressing to align road curbs & piers). */
  seed?: number;
  /**
   * R5.10.17: how it looks: the kind's variant it was laid as, the modifiers over it, and the season and weather the
   * view lights it by (the shader session's hooks; unset, the view's own).
   */
  look: { variant: string; mods: readonly RtModId[]; season?: RtSeason; weather?: RtWeather };
}

// ── Queries ──────────────────────────────────────────────────────────────────────────────────────────────────────

const cellOf = (g: RtGround, x: number, y: number): number => {
  const i = Math.floor((x + g.half) / g.cell);
  const j = Math.floor((y + g.half) / g.cell);
  return i < 0 || j < 0 || i >= g.n || j >= g.n ? -1 : j * g.n + i;
};

/** The rock's height under a point (things not counted). */
export function tierAt(g: RtGround, x: number, y: number): number {
  const k = cellOf(g, x, y);
  return k < 0 ? 0 : g.heights[k]!;
}

/** The chunk whose top is under a point, or null on the floor. */
export function chunkAt(g: RtGround, x: number, y: number): RtChunk | null {
  const k = cellOf(g, x, y);
  const id = k < 0 ? -1 : g.top[k]!;
  return id < 0 ? null : g.chunks[id]!;
}

/** Whether a point lies in a thing's footprint, grown by `pad` metres. */
export function inThing(t: RtThing, x: number, y: number, pad = 0): boolean {
  const dx = x - t.x;
  const dy = y - t.y;
  if (t.shape === 'round') {
    const r = t.w / 2 + pad;
    return dx * dx + dy * dy <= r * r;
  }
  const c = Math.cos(t.ang);
  const s = Math.sin(t.ang);
  const lx = dx * c + dy * s;
  const ly = -dx * s + dy * c;
  return Math.abs(lx) <= t.w / 2 + pad && Math.abs(ly) <= t.d / 2 + pad;
}

/** A thing's top, metres above the map's zero. */
export const thingTop = (t: RtThing) => t.base + t.h;

/** The ground a fighter stands on at a point: the rock, or the top of a thing you can stand on there. */
export function groundAt(g: RtGround, x: number, y: number): number {
  let h = tierAt(g, x, y);
  for (const t of g.things) {
    if (!t.stand || t.state === 'falling') continue;
    const top = thingTop(t);
    if (top > h && inThing(t, x, y)) h = top;
  }
  return h;
}

/**
 * R5.10.1, a body against the walls (the kit study's red line): a body `r` round at (x, y), against the rock standing
 * higher than `top` on the grid's cells, is pushed out of every such cell it overlaps, the deepest first. So it stops
 * with its edge on the cell's edge, which is where a kit's wall is drawn, and slides along it. Where it ends, how high
 * the rock it met stands, and that rock's chunk (−1 the floor); null if it met none. Ground that only rises as fast
 * as a walkable slope (RT_GROUND.steep) from the body's middle isn't a wall.
 */
export function bodyOut(
  g: RtGround,
  x: number,
  y: number,
  top: number,
  r: number,
): { x: number; y: number; high: number; chunk: number } | null {
  let high = 0;
  let chunk = -2;
  for (let pass = 0; pass < 4; pass++) {
    const i0 = Math.max(0, Math.floor((x - r + g.half) / g.cell));
    const i1 = Math.min(g.n - 1, Math.floor((x + r + g.half) / g.cell));
    const j0 = Math.max(0, Math.floor((y - r + g.half) / g.cell));
    const j1 = Math.min(g.n - 1, Math.floor((y + r + g.half) / g.cell));
    let deepest = 0;
    let nx = 0;
    let ny = 0;
    let at = -1;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * g.n + i;
        if (g.heights[k]! <= top) continue;
        const ax = -g.half + i * g.cell;
        const ay = -g.half + j * g.cell;
        const dx = x - Math.max(ax, Math.min(ax + g.cell, x));
        const dy = y - Math.max(ay, Math.min(ay + g.cell, y));
        const d = Math.hypot(dx, dy);
        // (R5.10.16: ground rising no faster than a walkable slope is walked, not a wall to the body's padded edge: a
        // rolling hill's far side, a ramp; the feet's own steep check stops what is steeper)
        if (g.heights[k]! <= top + d * RT_GROUND.steep) continue;
        let depth: number;
        let ux: number;
        let uy: number;
        if (d > 1e-9) {
          if (d >= r) continue;
          depth = r - d;
          ux = dx / d;
          uy = dy / d;
        } else {
          // (its middle inside the cell: out the nearest side)
          const sides: [number, number, number][] = [
            [x - ax, -1, 0],
            [ax + g.cell - x, 1, 0],
            [y - ay, 0, -1],
            [ay + g.cell - y, 0, 1],
          ];
          const [e, sx, sy] = sides.reduce((p, q) => (q[0] < p[0] ? q : p));
          depth = r + e;
          ux = sx;
          uy = sy;
        }
        if (depth > deepest) {
          deepest = depth;
          nx = ux;
          ny = uy;
          at = k;
        }
      }
    if (at < 0) break;
    x += nx * (deepest + 1e-4);
    y += ny * (deepest + 1e-4);
    high = Math.max(high, g.heights[at]!);
    if (chunk === -2) chunk = g.top[at]!;
  }
  return chunk === -2 ? null : { x, y, high, chunk };
}

/** A thing that isn't ground (a tree's trunk) in the way of a body `r` round at (x, y), up to height z. */
export function trunkAt(g: RtGround, x: number, y: number, z: number, r: number): RtThing | null {
  for (const t of g.things) {
    if (t.stand || t.state === 'down' || t.state === 'falling') continue;
    if (z < thingTop(t) && inThing(t, x, y, r)) return t;
  }
  return null;
}

/** The thing a body at (x, y, z), `r` round, strikes: whole (or leaning) and reaching up to it. */
export function thingHit(g: RtGround, x: number, y: number, z: number, r: number): RtThing | null {
  for (const t of g.things) {
    if (t.state === 'falling' || t.kind === 'rubble') continue;
    if (z - r > thingTop(t) || z + r < t.base) continue;
    if (inThing(t, x, y, r)) return t;
  }
  return null;
}

/** Rubble under a point (a broken thing's, or a chunk come down): the feet slow there (RT_GROUND.rubbleSlow). */
export function rubbleAt(g: RtGround, x: number, y: number): boolean {
  const k = cellOf(g, x, y);
  if (k >= 0 && g.rubble[k]) return true;
  for (const t of g.things) if (t.state === 'down' && inThing(t, x, y)) return true;
  return false;
}

/**
 * The strip a leaning or falling thing lands on: from its base along `dir`, its height long and its width across.
 * True if (x, y) is under it.
 */
export function underFall(t: RtThing, x: number, y: number, pad = 0): boolean {
  if (t.state !== 'lean' && t.state !== 'falling') return false;
  const ux = Math.cos(t.dir);
  const uy = Math.sin(t.dir);
  const dx = x - t.x;
  const dy = y - t.y;
  const along = dx * ux + dy * uy;
  const across = Math.abs(-dx * uy + dy * ux);
  return along >= -t.w / 2 - pad && along <= t.h + pad && across <= t.w / 2 + pad;
}

/**
 * How worn a chunk shows (Jan: "the threshold for cracks should be higher, basically less cracks in total"): whole
 * to the eye until half its integrity is gone (0), split from there (1), and breaking up with a fifth left (2).
 */
export function rtWear(c: RtChunk): 0 | 1 | 2 {
  if (c.solid || c.broken || !(c.hpMax > 0)) return 0;
  const left = c.hp / c.hpMax;
  return left <= 0.2 ? 2 : left <= 0.5 ? 1 : 0;
}

// ── Breaking rock ────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * A blow of `raw` (power × the hitter's size) lands on a chunk at (x, y), going `dir`. Rock has no realm of its own:
 * a chunk's integrity is its volume, so what a realm breaks is how much rock its blow is worth. Returns what of the
 * blow is left once the chunk broke (a shot flies on with that into the rock behind), or −1 if it held.
 */
export function hitChunk(
  g: RtGround,
  c: RtChunk,
  raw: number,
  x: number,
  y: number,
  dir: number,
): number {
  if (c.broken || raw <= 0) return raw;
  if (c.solid) return -1;
  if (raw < c.hp) {
    const before = rtWear(c);
    c.hp -= raw;
    if (rtWear(c) > before) g.changed.push(c.id);
    g.events.push({ kind: 'rock', chunk: c.id, x, y, dir });
    return -1;
  }
  const left = raw - c.hp;
  breakChunk(g, c, dir);
  return left;
}

/** The height the rock under a chunk's cell stands at, and the chunk that is (−1: the floor). */
function under(g: RtGround, c: RtChunk, k: number): [number, number] {
  const x = -g.half + ((k % g.n) + 0.5) * g.cell;
  const y = -g.half + (Math.floor(k / g.n) + 0.5) * g.cell;
  let h = 0;
  let id = -1;
  const i = k % g.n;
  const j = Math.floor(k / g.n);
  for (const l of g.over[k] ?? []) {
    if (l === c.layer) continue;
    const L = g.layers[l]!;
    const o = L.chunk[(j - L.j0) * L.w + (i - L.i0)]!;
    if (o < 0 || g.chunks[o]!.broken) continue;
    const lh = L.at(x, y);
    if (lh < c.top - 1e-6 && lh > h) {
      h = lh;
      id = o;
    }
  }
  return [h, id];
}

/**
 * Breaks a chunk: its rock comes down to what lay under it, as rubble; what stood on it drops with it, and a model
 * stacked on it comes down too.
 */
export function breakChunk(g: RtGround, c: RtChunk, dir: number) {
  const queue = [c];
  while (queue.length) {
    const b = queue.pop()!;
    if (b.broken || b.solid) continue;
    b.broken = true;
    b.hp = 0;
    g.rockDown += b.volume;
    flattenDress(g, b.x, b.y, b.r * 1.3, b.top, dir);
    let drop = 0;
    for (const k of b.cells) {
      if (g.top[k] !== b.id) continue;
      const [h, id] = under(g, b, k);
      drop = Math.max(drop, g.heights[k]! - h);
      g.heights[k] = h;
      g.top[k] = id;
      g.rubble[k] = 1;
    }
    g.changed.push(b.id);
    g.events.push({ kind: 'rockfall', chunk: b.id, dir, drop });
    for (const t of g.things)
      if (Math.hypot(t.x - b.x, t.y - b.y) < b.r * 1.6)
        t.base = Math.min(t.base, tierAt(g, t.x, t.y));
    g.thingRev++;
    // (R5.10.13: a model stacked on it comes down with it)
    for (const id of b.holds ?? []) queue.push(g.chunks[id]!);
  }
}

/**
 * A blast of `raw` goes off at (x, y, z), `radius` wide: every chunk whose top it reaches takes half of it, once.
 * Returns how many broke.
 */
export function blastChunks(
  g: RtGround,
  x: number,
  y: number,
  z: number,
  radius: number,
  raw: number,
): number {
  const i0 = Math.max(0, Math.floor((x - radius + g.half) / g.cell));
  const i1 = Math.min(g.n - 1, Math.floor((x + radius + g.half) / g.cell));
  const j0 = Math.max(0, Math.floor((y - radius + g.half) / g.cell));
  const j1 = Math.min(g.n - 1, Math.floor((y + radius + g.half) / g.cell));
  const hit = new Set<number>();
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const id = g.top[j * g.n + i]!;
      if (id < 0 || hit.has(id)) continue;
      const cx = -g.half + (i + 0.5) * g.cell;
      const cy = -g.half + (j + 0.5) * g.cell;
      if (Math.hypot(cx - x, cy - y) > radius) continue;
      const c = g.chunks[id]!;
      // the blast must stand beside or over the rock, not far under its top or far above it
      if (z > c.top + radius || z < c.top - radius - RT_GROUND.tall * 2) continue;
      hit.add(id);
    }
  let broke = 0;
  for (const id of hit) {
    const c = g.chunks[id]!;
    if (c.broken) continue;
    hitChunk(g, c, raw * 0.5, c.x, c.y, Math.atan2(c.y - y, c.x - x));
    if (c.broken) broke++;
  }
  return broke;
}

// ── Breaking things ──────────────────────────────────────────────────────────────────────────────────────────────

/** The size of a thing class's realm at its fifth stage (cls −1, mortal work, is a tenth of Qi Condensation's). */
export type RtClassSize = (cls: number) => number;

/**
 * A blow of `raw` (power × the hitter's size) from a fighter of realm index `realm` lands on a thing. Below its class
 * it chips; at its class it counts in full; a realm above shatters it in one. Returns what of the blow is left once
 * it broke the thing (a shot flies on with that), or −1 if the thing held.
 */
export function hitThing(
  g: RtGround,
  t: RtThing,
  realm: number,
  raw: number,
  dir: number,
  by: number,
): number {
  if (t.state === 'falling' || t.kind === 'rubble' || raw <= 0) return -1;
  if (t.state === 'lean') return raw;
  const mult = realm < t.cls ? RT_GROUND.chip : realm > t.cls ? 1e6 : 1;
  const blow = raw * mult;
  if (blow < t.hp) {
    const before = t.hp / t.hpMax;
    t.hp -= blow;
    if (Math.floor((t.hp / t.hpMax) * 4) !== Math.floor(before * 4)) g.thingRev++;
    if (before > 0.5 && t.hp / t.hpMax <= 0.5) g.events.push({ kind: 'crack', thing: t.id });
    else g.events.push({ kind: 'chip', thing: t.id, x: t.x, y: t.y });
    return -1;
  }
  const left = (blow - t.hp) / mult;
  breakThing(g, t, dir, by);
  return left;
}

/** Breaks a thing: a tall one leans to fall the way it was struck; the rest come down as rubble where they stood. */
export function breakThing(g: RtGround, t: RtThing, dir: number, by: number) {
  t.hp = 0;
  t.by = by;
  t.fire = 0;
  g.thingRev++;
  if (t.kind !== 'fallen' && t.kind !== 'rubble') g.broken[t.kind] = (g.broken[t.kind] ?? 0) + 1;
  // (a well broken open spills: the ground round it is wet)
  if (t.kind === 'well') douseAt(g, t.x, t.y, 6);
  g.events.push({ kind: 'break', thing: t.id, x: t.x, y: t.y });
  if (t.falls === 'topple' && t.state === 'whole') {
    t.state = 'lean';
    t.t = 0;
    t.dir = dir;
    g.events.push({ kind: 'lean', thing: t.id });
    return;
  }
  t.was = t.kind === 'fallen' || t.kind === 'rubble' ? t.was : t.kind;
  t.kind = 'rubble';
  t.state = 'down';
  t.h = Math.min(t.h, RT_GROUND.step * 0.9 * Math.max(1, t.w / 6));
  t.stand = true;
  t.hp = t.hpMax = 0;
}

/** Seconds a tall thing leans, and falls, by its height. */
export const leanSeconds = (t: RtThing) => RT_GROUND.lean * Math.sqrt(Math.max(1, t.h / 10));
export const fallSeconds = (t: RtThing) => RT_GROUND.fall * Math.sqrt(Math.max(1, t.h / 10));

/**
 * Steps the things leaning and falling, on the world's clock. Returns those that land this step, still falling, so
 * the caller can crush what is under them (dealt by whoever broke them) before laying them down (layDown).
 */
export function stepThings(g: RtGround, dt: number): RtThing[] {
  let landed: RtThing[] | null = null;
  for (const t of g.things) {
    if (t.state === 'lean') {
      t.t += dt;
      if (t.t >= leanSeconds(t)) {
        t.state = 'falling';
        t.t = 0;
      }
    } else if (t.state === 'falling') {
      t.t += dt;
      if (t.t >= fallSeconds(t)) (landed ??= []).push(t);
    }
  }
  return landed ?? [];
}

/** A fallen thing lies along where it fell: as long as it stood, as wide as it was, about as tall as wide. */
export function layDown(g: RtGround, t: RtThing, size: RtClassSize) {
  const length = t.h;
  g.thingRev++;
  g.events.push({
    kind: 'land',
    thing: t.id,
    x: t.x + Math.cos(t.dir) * length * 0.5,
    y: t.y + Math.sin(t.dir) * length * 0.5,
    length,
  });
  t.was = t.kind;
  t.kind = 'fallen';
  t.state = 'down';
  t.shape = 'box';
  t.x += Math.cos(t.dir) * (length * 0.5 + t.w * 0.25);
  t.y += Math.sin(t.dir) * (length * 0.5 + t.w * 0.25);
  t.ang = t.dir;
  t.d = t.w;
  t.w = length;
  t.h = Math.max(0.4, t.d * 0.7);
  t.stand = true;
  t.crown = 0;
  t.cls = Math.max(-1, t.cls - 1);
  t.hpMax = t.hp = RT_GROUND.integrity * size(t.cls) * RT_THINGS.fallen.mass * Math.max(1, t.d / 2);
  // it lies on the lowest ground along it, so it rests on the floor it fell to
  t.base = Math.min(
    tierAt(g, t.x, t.y),
    tierAt(g, t.x + Math.cos(t.dir) * length * 0.4, t.y + Math.sin(t.dir) * length * 0.4),
    tierAt(g, t.x - Math.cos(t.dir) * length * 0.4, t.y - Math.sin(t.dir) * length * 0.4),
  );
}

// ── Laying a ground out ──────────────────────────────────────────────────────────────────────────────────────────

/** The grid's cells across. */
const GRID = 256;
/** The fire grid's cells across. */
const FIRE = 128;

/** Two seeded numbers in 0 to 1 for a lattice point (an integer hash: no strings in the grid's loops). */
function jitter(ix: number, iy: number, salt: number): [number, number] {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ salt;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const a = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  const b = ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  return [a, b];
}

/** A wavering line: a sum of two sines of x in metres, by the seed. */
function waver(rng: Rng, a1: number, l1: number, a2: number, l2: number): (x: number) => number {
  const p1 = rng.next() * Math.PI * 2;
  const p2 = rng.next() * Math.PI * 2;
  return (x) => a1 * Math.sin(x / l1 + p1) + a2 * Math.sin(x / l2 + p2);
}

/**
 * Lays out a ground for an arena of radius R whose strongest fighter is of realm index `realm`, from the fight's
 * seed, at the world's true size. `size` gives a thing class's realm size. The ground keeps clear the spots the
 * fighters start on, `starts` (by default (±0.35 R, 0), lineUp's duel on R2's maps).
 *
 * R5.10.16 (Jan, 2026-12-09: "every terrain on the 3D ground, and the 2D gone"): every kind is the hybrid ground
 * (R5.10.13), from its entry in RT_HYBRID: rolling ground laid as one rock that never breaks, and each model the
 * kind's layers place stamped into the heights by its footprint, a chunk of its own (Jan: "Each one will have its own
 * hp based on size and type"), but the map's edge.
 */
export function makeGround(
  kind: RtGroundKind,
  seed: number,
  R: number,
  realm: number,
  size: RtClassSize,
  starts: readonly (readonly [number, number])[] = [
    [-0.35 * R, 0],
    [0.35 * R, 0],
  ],
  cut: { tough: number } = { tough: 1 },
  look: RtArenaLook = {},
): RtGround | null {
  if (kind === 'none') return null;
  const hybrid = pickVariant(kind, seed, look.variant);
  const mods = [...new Set(look.mods ?? [])].filter((m) => m in RT_MODS);
  const rng = new Rng(hashSeed(`realtime/ground/${kind}/${seed >>> 0}`));
  const half = R * 1.15;
  const N = GRID;
  const g: RtGround = {
    kind,
    radius: R,
    realm,
    n: N,
    cell: (half * 2) / N,
    half,
    heights: new Float32Array(N * N),
    top: new Int32Array(N * N).fill(-1),
    rubble: new Uint8Array(N * N),
    layers: [],
    over: new Array<number[] | undefined>(N * N),
    chunks: [],
    peak: 0,
    rock: RT_GROUND.rock * size(0) * cut.tough,
    changed: [],
    things: [],
    thingRev: 0,
    events: [],
    dress: [],
    fn: FIRE,
    fcell: (half * 2) / FIRE,
    fuel: new Uint8Array(FIRE * FIRE),
    water: new Uint8Array(FIRE * FIRE),
    fire: new Float32Array(FIRE * FIRE),
    heat: new Float32Array(FIRE * FIRE),
    wetUntil: new Float32Array(FIRE * FIRE),
    ash: new Uint8Array(FIRE * FIRE),
    litBy: new Int16Array(FIRE * FIRE).fill(-1),
    burning: [],
    fireRev: 0,
    clock: 0,
    broken: {},
    rockDown: 0,
    burnt: 0,
    props: [],
    roll: new Float32Array(0),
    seed,
    look: {
      variant: hybrid.id,
      mods,
      ...(look.season ? { season: look.season } : {}),
      ...(look.weather ? { weather: look.weather } : {}),
    },
  };

  const ground = groundOf(hybrid, seed, g.half, starts);
  const floor = newChunk(g, 0, true);
  lay(
    g,
    (x, y) => Math.max(0.01, ground.at(x, y)),
    true,
    () => floor,
  );
  g.roll = g.heights.slice();
  g.props = layoutHybrid(hybrid, seed, g.half, starts, ground);
  const cellIx = (v: number) => Math.max(0, Math.min(g.n - 1, Math.floor((v + g.half) / g.cell)));
  for (const p of g.props) {
    if (p.scenery) continue;
    const c = newChunk(g, g.layers.length, p.solid);
    p.chunk = c;
    const [x0, y0, x1, y1] = propBox(p);
    const span = [cellIx(x0), cellIx(y0), cellIx(x1), cellIx(y1)] as const;
    // (what it stands on: a model under its foot, rising into it, holds it up, and takes it down with it; one whose
    // top stands past its own middle is beside it, a neighbour in its row, not under it)
    const on = new Set<number>();
    const middle = p.z + 0.6 * (p.top - p.z);
    for (let j = span[1]; j <= span[3]; j++)
      for (let i = span[0]; i <= span[2]; i++) {
        const k = j * g.n + i;
        const o = g.top[k]!;
        if (o === floor || o < 0 || g.heights[k]! < p.z + 0.25 || g.chunks[o]!.top > middle)
          continue;
        if (
          !Number.isNaN(propHeight(p, -g.half + (i + 0.5) * g.cell, -g.half + (j + 0.5) * g.cell))
        )
          on.add(o);
      }
    for (const o of on) (g.chunks[o]!.holds ??= []).push(c);
    lay(g, walkTop(g, p, span), p.solid, () => c, span);
  }
  // each chunk's middle and width; the floor never breaks
  const area = g.cell * g.cell;
  for (const c of g.chunks) {
    const n = c.cells.length || 1;
    c.x /= n;
    c.y /= n;
    c.r = Math.sqrt((n * area) / Math.PI);
    c.volume = Math.max(n * area * c.top, 0.5);
    c.hpMax = c.hp = c.solid ? Infinity : g.rock * c.volume;
  }
  // R5.10.13: a model's rock is its own volume, as tough as its kind
  for (const p of g.props) {
    if (p.chunk === undefined) continue;
    const c = g.chunks[p.chunk]!;
    c.volume = Math.max(0.5, propVolume(p));
    if (!c.solid) c.hpMax = c.hp = g.rock * c.volume * p.tough;
  }
  for (const c of g.chunks) {
    g.peak = Math.max(g.peak, c.top);
  }

  layWaterAndFuel(g, seed);
  for (const m of mods) flood(g, RT_MODS[m].water);
  // (the models are the rock: the rules' own rock isn't stood as well, nor what the kind leaves off, RtHybrid.without)
  placeThings(g, rng, size, starts, hybrid.without);
  for (const m of mods) aftermath(g, seed, m, size);
  return g;
}

/**
 * R5.10.17: a terrain kind's variant, by its id when what calls the fight names one (an id the kind hasn't is
 * ignored), or else by the seed, from a stream of its own so no other roll shifts.
 */
export function pickVariant(kind: Exclude<RtGroundKind, 'none'>, seed: number, id?: string): RtVariant {
  const all = RT_TERRAIN[kind].variants;
  const named = id ? all.find((v) => v.id === id) : undefined;
  if (named) return named;
  const sum = all.reduce((a, v) => a + v.weight, 0);
  let r = new Rng(hashSeed(`realtime/variant/${kind}/${seed >>> 0}`)).next() * sum;
  for (const v of all) if ((r -= v.weight) < 0) return v;
  return all[all.length - 1]!;
}

/**
 * The tide's water line (RtMod.water): standing water over the rolling ground wherever it lies under the line, that
 * share of the way from its lowest to its highest inside the arena; never on a model's rock.
 */
function flood(g: RtGround, share: number | undefined) {
  if (share === undefined) return;
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < g.n * g.n; k++) {
    const x = -g.half + ((k % g.n) + 0.5) * g.cell;
    const y = -g.half + (Math.floor(k / g.n) + 0.5) * g.cell;
    if (Math.hypot(x, y) > g.radius) continue;
    lo = Math.min(lo, g.roll[k]!);
    hi = Math.max(hi, g.roll[k]!);
  }
  const line = lo + (hi - lo) * share;
  for (let k = 0; k < g.fn * g.fn; k++) {
    const c = cellOf(g, fireX(g, k), fireY(g, k));
    if (c < 0 || g.roll[c]! > line || g.heights[c]! - g.roll[c]! > 0.05) continue;
    g.water[k] = 1;
    g.fuel[k] = 0;
  }
}

/**
 * An aftermath over a laid ground (RtMod.ash, char, broken): ash in patches, what burns burnt out, the rock broken.
 * What it does is the place's past, not the fight's: it leaves no events and counts toward no scar.
 */
function aftermath(g: RtGround, seed: number, id: RtModId, size: RtClassSize) {
  const m = RT_MODS[id];
  const rng = new Rng(hashSeed(`realtime/mod/${id}/${g.kind}/${seed >>> 0}`));
  if (m.broken)
    for (const c of g.chunks)
      if (!c.solid && !c.broken && rng.next() < m.broken) breakChunk(g, c, rng.next() * Math.PI * 2);
  if (m.ash) {
    const salt = hashSeed(`realtime/mod/${id}/ash/${seed >>> 0}`) | 0;
    for (let k = 0; k < g.fn * g.fn; k++) {
      if (g.water[k]) continue;
      const x = fireX(g, k);
      const y = fireY(g, k);
      const c = cellOf(g, x, y);
      if (c < 0 || g.heights[c]! - g.roll[c]! > 1.2) continue;
      if (patch(x, y, m.ash.size, salt) * 0.75 + patch(x, y, m.ash.size / 3, salt + 9) * 0.25 > m.ash.share)
        continue;
      g.ash[k] = 1;
      g.fuel[k] = 0;
    }
  }
  if (m.char)
    for (const t of [...g.things, ...g.dress]) {
      if (t.state !== 'whole' || !burnsFor(t) || rng.next() >= m.char) continue;
      t.charred = true;
      // (a tree stands burnt out, or lies where it fell; what doesn't topple is a charred heap)
      if (t.falls === 'topple' && rng.next() < 0.5) {
        t.dir = rng.next() * Math.PI * 2;
        layDown(g, t, size);
      } else if (t.falls !== 'topple') {
        t.was = t.kind;
        t.kind = 'rubble';
        t.state = 'down';
        t.h = Math.min(t.h, RT_GROUND.step * 0.9 * Math.max(1, t.w / 6));
        t.stand = true;
        t.hp = t.hpMax = 0;
      }
    }
  g.events = [];
  g.changed = [];
  g.rockDown = 0;
  g.broken = {};
  g.fireRev++;
  g.thingRev++;
}

/**
 * A placed model's top as feet meet it (Jan: "its difficult for characters to stand on them ... Is there a fix without
 * making all the tops of different places level?"): shipped games walk a simpler shape than they draw. Its surface on
 * the rules' cells, its dips narrower than about `RT_GROUND.walkFill` metres filled and its spikes narrower than
 * `walkCut` knocked off (a closing, then an opening, over its own cells only) and never more than `walkSink` under the
 * drawn rock, so a top that reads flat to the eye is flat underfoot; its outline and its big forms (ledges, crowns,
 * steps) are left as drawn.
 */
function walkTop(
  g: RtGround,
  p: RtProp,
  span: readonly [number, number, number, number],
): (x: number, y: number) => number {
  const [i0, j0, i1, j1] = span;
  const w = i1 - i0 + 1;
  const h = j1 - j0 + 1;
  let top = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      top[j * w + i] = propHeight(
        p,
        -g.half + (i0 + i + 0.5) * g.cell,
        -g.half + (j0 + j + 0.5) * g.cell,
      );
  /** Each of its cells the most (or least) of its own cells within `r`. */
  const spread = (src: Float32Array, r: number, most: boolean) => {
    const out = new Float32Array(src.length);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const v = src[j * w + i]!;
        if (Number.isNaN(v)) {
          out[j * w + i] = NaN;
          continue;
        }
        let best = v;
        for (let b = Math.max(0, j - r); b <= Math.min(h - 1, j + r); b++)
          for (let a = Math.max(0, i - r); a <= Math.min(w - 1, i + r); a++) {
            const o = src[b * w + a]!;
            if (Number.isNaN(o)) continue;
            if (most ? o > best : o < best) best = o;
          }
        out[j * w + i] = best;
      }
    return out;
  };
  const fill = Math.round(RT_GROUND.walkFill / 2 / g.cell);
  const cut = Math.round(RT_GROUND.walkCut / 2 / g.cell);
  const drawn = top;
  if (fill > 0) top = spread(spread(top, fill, true), fill, false);
  if (cut > 0) top = spread(spread(top, cut, false), cut, true);
  // (never sunk more than `walkSink` under the rock as drawn: feet stand on it, not in it)
  for (let k = 0; k < top.length; k++) top[k] = Math.max(top[k]!, drawn[k]! - RT_GROUND.walkSink);
  return (x, y) => {
    const i = Math.floor((x + g.half) / g.cell) - i0;
    const j = Math.floor((y + g.half) / g.cell) - j0;
    return i < 0 || j < 0 || i >= w || j >= h ? NaN : top[j * w + i]!;
  };
}

/** Lays a layer of rock on the grid: its height at each cell's middle, and the chunk each cell of it is cut into. */
function lay(
  g: RtGround,
  at: (x: number, y: number) => number,
  solid: boolean,
  chunkOf: (x: number, y: number) => number,
  /** The cells it can stand on, if fewer than all: i0, j0, i1, j1 (inclusive). */
  span: readonly [number, number, number, number] = [0, 0, g.n - 1, g.n - 1],
) {
  const i0 = Math.max(0, span[0]);
  const j0 = Math.max(0, span[1]);
  const i1 = Math.min(g.n - 1, span[2]);
  const j1 = Math.min(g.n - 1, span[3]);
  const w = Math.max(0, i1 - i0 + 1);
  const layer: RtLayer = { at, i0, j0, w, chunk: new Int32Array(w * Math.max(0, j1 - j0 + 1)).fill(-1), solid };
  const l = g.layers.length;
  g.layers.push(layer);
  for (let j = j0; j <= j1; j++) {
    const y = -g.half + (j + 0.5) * g.cell;
    for (let i = i0; i <= i1; i++) {
      const x = -g.half + (i + 0.5) * g.cell;
      const h = at(x, y);
      if (!(h > 0)) continue;
      const k = j * g.n + i;
      const id = chunkOf(x, y);
      layer.chunk[(j - j0) * w + (i - i0)] = id;
      (g.over[k] ??= []).push(l);
      const c = g.chunks[id]!;
      c.cells.push(k);
      c.x += x;
      c.y += y;
      c.top = Math.max(c.top, h);
      if (h > g.heights[k]!) {
        g.heights[k] = h;
        g.top[k] = id;
      }
    }
  }
}

function newChunk(g: RtGround, layer: number, solid: boolean): number {
  const id = g.chunks.length;
  g.chunks.push({
    id,
    layer,
    cells: [],
    x: 0,
    y: 0,
    r: 0,
    top: 0,
    volume: 0,
    hp: 0,
    hpMax: 0,
    broken: false,
    solid,
  });
  return id;
}

/**
 * What stands on a ground, at its true size and by how thick it grows there (one a so-many square metres). Only
 * what the arena's realm still counts as an object is placed (a thing more than two realms under it is ground:
 * design § The fight map at scale), and never more than RT_GROUND.things.
 */
const STANDS: Record<Exclude<RtGroundKind, 'none'>, readonly [RtThingKind, number][]> = {
  field: [
    ['boulder', 160],
    ['tree', 500],
    ['stone', 1400],
    ['rock', 2200],
    ['crag', 12000],
    ['ancient', 9000],
  ],
  forest: [
    ['tree', 42],
    ['boulder', 420],
    ['rock', 2600],
    ['ancient', 2400],
  ],
  pass: [
    ['boulder', 110],
    ['stone', 700],
    ['rock', 1500],
    ['spire', 30000],
  ],
  canyon: [
    ['boulder', 130],
    ['stone', 900],
    ['rock', 1700],
    ['tree', 1100],
    ['spire', 40000],
  ],
  village: [
    ['cart', 900],
    ['boulder', 1500],
    ['tree', 700],
    ['tower', 6000],
    ['pagoda', 14000],
    ['hall', 16000],
  ],
  highlands: [
    ['boulder', 150],
    ['tree', 600],
    ['stone', 800],
    ['rock', 1800],
    ['ancient', 12000],
    ['spire', 36000],
  ],
};

function placeThings(
  g: RtGround,
  rng: Rng,
  size: RtClassSize,
  starts: readonly (readonly [number, number])[],
  without: readonly RtThingKind[] = [],
) {
  const R = g.radius;
  const lowest = g.realm - 2;
  /** Oriented-box / circle overlap check for tight courtyard placement (walls flush against houses). */
  const overlapsTight = (
    ax: number,
    ay: number,
    aw: number,
    ad: number,
    aang: number,
    ashape: 'round' | 'box',
    o: RtThing,
    pad: number,
  ): boolean => {
    const ra = Math.hypot(aw, ad) * 0.5;
    const ro = Math.hypot(o.w, o.d) * 0.5;
    const dx = ax - o.x;
    const dy = ay - o.y;
    if (dx * dx + dy * dy > (ra + ro + pad) ** 2) return false;
    if (ashape === 'round' || o.shape === 'round') {
      const r1 = (ashape === 'round' ? aw : Math.max(aw, ad)) * 0.5;
      const r2 = (o.shape === 'round' ? o.w : Math.max(o.w, o.d)) * 0.5;
      return dx * dx + dy * dy < (r1 + r2 + pad) ** 2;
    }
    // Separating Axis Theorem on 2D oriented boxes (exact tight abutment for courtyard walls & wings)
    const ca = Math.cos(aang),
      sa = Math.sin(aang);
    const cb = Math.cos(o.ang),
      sb = Math.sin(o.ang);
    const axes: [number, number][] = [
      [ca, sa],
      [-sa, ca],
      [cb, sb],
      [-sb, cb],
    ];
    for (const [ux, uy] of axes) {
      const dist = Math.abs(dx * ux + dy * uy);
      const projA =
        (aw * 0.5 + pad * 0.5) * Math.abs(ca * ux + sa * uy) +
        (ad * 0.5 + pad * 0.5) * Math.abs(-sa * ux + ca * uy);
      const projB =
        (o.w * 0.5 + pad * 0.5) * Math.abs(cb * ux + sb * uy) +
        (o.d * 0.5 + pad * 0.5) * Math.abs(-sb * ux + cb * uy);
      if (dist >= projA + projB) return false;
    }
    return true;
  };
  /** Places a thing if it fits: inside the arena, off the starts, on level ground, clear of the others. */
  const place = (
    k: RtThingKind,
    x: number,
    y: number,
    ang = rng.next() * Math.PI,
    tight = false,
    customW?: number,
    customD?: number,
    customH?: number,
  ): boolean => {
    const def: RtThingDef = RT_THINGS[k];
    const w = customW ?? def.w;
    const d = customD ?? def.d;
    const th = customH ?? def.h;
    // (what the arena's realm no longer counts as an object stays as dressing: design § The fight map at scale)
    const dress = def.cls < lowest;
    if (dress ? g.dress.length >= RT_GROUND.dressing : g.things.length >= RT_GROUND.things)
      return false;
    const r = Math.max(w, d) / 2;
    const boxAng = def.shape === 'box' ? ang : 0;
    if (waterAt(g, x, y)) return false;
    if (Math.hypot(x, y) + r > R * 0.95) return false;
    for (const [sx, sy] of starts) {
      if (tight && def.shape === 'box') {
        const dx = sx - x;
        const dy = sy - y;
        const c = Math.cos(boxAng);
        const s = Math.sin(boxAng);
        const lx = Math.abs(dx * c + dy * s);
        const ly = Math.abs(-dx * s + dy * c);
        if (lx < w / 2 + 3.0 && ly < d / 2 + 3.0) return false;
      } else if (Math.hypot(x - sx, y - sy) < r + 3.5) {
        return false;
      }
    }
    const h = tierAt(g, x, y);
    for (const [ox, oy] of [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ] as const)
      if (Math.abs(tierAt(g, x + ox, y + oy) - h) > RT_GROUND.step) return false;
    for (const o of g.things) {
      if (tight) {
        // Sealed courtyard walls butt cleanly against adjacent buildings & corner joints
        const pad = k === 'wall' || o.kind === 'wall' ? -0.18 : 0.08;
        if (overlapsTight(x, y, w, d, boxAng, def.shape, o, pad)) return false;
      } else {
        const ro = Math.max(o.w, o.d) / 2;
        if (Math.hypot(x - o.x, y - o.y) < r + ro + 0.5) return false;
      }
    }
    const hpMax = RT_GROUND.integrity * size(def.cls) * def.mass;
    (dress ? g.dress : g.things).push({
      id: dress ? DRESS_ID + g.dress.length : g.things.length,
      kind: k,
      x,
      y,
      ang: boxAng,
      w,
      d,
      h: th,
      base: h,
      shape: def.shape,
      cls: def.cls,
      hp: hpMax,
      hpMax,
      falls: def.falls,
      stand: def.stand,
      crown: def.crown ?? 0,
      state: 'whole',
      t: 0,
      dir: 0,
      by: -1,
      was: k,
      fire: 0,
      fireBy: -1,
      charred: false,
      dress,
    });
    return true;
  };
  let villagePlan: VillagePlan | null = null;
  if (g.kind === 'village') {
    // Road-First Multi-Variant Village PCG + Packed Rooftop Ward / Siheyuan Grammar (villagePcg.ts)
    villagePlan = planVillage(g.seed ?? 0, R, g.look.variant);
    for (const item of villagePlan.things) {
      place(item.kind, item.x, item.y, item.ang, true, item.w, item.d, item.h);
    }
  }
  const areaAll = Math.PI * R * R;
  for (const [k, per] of STANDS[g.kind as Exclude<RtGroundKind, 'none'>]) {
    if (without.includes(k)) continue;
    // Village blocks already place coherent landmarks & street props; only sprinkle rural perimeter trees/boulders
    if (g.kind === 'village' && k !== 'tree' && k !== 'boulder') continue;
    const want = Math.min(RT_GROUND.things, Math.round(areaAll / per));
    const minFrac =
      g.kind !== 'village'
        ? 0
        : villagePlan?.variant === 'hamlet'
          ? 0.42
          : villagePlan?.variant === 'town' || villagePlan?.variant === 'city'
            ? 0.78
            : 0.58;
    for (let i = 0; i < want; i++)
      for (let tries = 0; tries < 6; tries++) {
        const a = rng.next() * Math.PI * 2;
        const d = (minFrac + Math.sqrt(rng.next()) * (0.92 - minFrac)) * R;
        const px = Math.cos(a) * d;
        const py = Math.sin(a) * d;
        if (villagePlan && isOnVillageRoad(villagePlan, px, py, 2.2)) continue;
        if (place(k, px, py)) break;
      }
  }
}

// ── R5: dressing, fire and water, scars ──────────────────────────────────────────────────────────────────────────

/** A piece of dressing's id is its index past this (the view seeds its rubble by id). */
export const DRESS_ID = 100000;

/**
 * Flattens the dressing within `r` of (x, y) that reaches height z: it lies as splinters where it stood. Returns how
 * many went down.
 */
export function flattenDress(
  g: RtGround,
  x: number,
  y: number,
  r: number,
  z: number,
  dir: number,
  charred = false,
): number {
  let n = 0;
  for (let i = 0; i < g.dress.length; i++) {
    const t = g.dress[i]!;
    if (t.state !== 'whole') continue;
    const rr = r + Math.max(t.w, t.d) / 2;
    const dx = t.x - x;
    const dy = t.y - y;
    if (dx * dx + dy * dy > rr * rr || z > thingTop(t) + r || z < t.base - r) continue;
    flatten(g, t, i, dir, charred);
    n++;
  }
  return n;
}

function flatten(g: RtGround, t: RtThing, i: number, dir: number, charred: boolean) {
  g.broken[t.kind] = (g.broken[t.kind] ?? 0) + 1;
  g.thingRev++;
  t.was = t.kind;
  t.kind = 'rubble';
  t.state = 'down';
  t.dir = dir;
  t.fire = 0;
  t.charred = charred;
  t.h = 0.3;
  t.crown = 0;
  g.events.push({ kind: 'flat', dress: i, x: t.x, y: t.y });
}

const fcellOf = (g: RtGround, x: number, y: number): number => {
  const i = Math.floor((x + g.half) / g.fcell);
  const j = Math.floor((y + g.half) / g.fcell);
  return i < 0 || j < 0 || i >= g.fn || j >= g.fn ? -1 : j * g.fn + i;
};
/** A fire cell's middle. */
export const fireX = (g: RtGround, k: number) => -g.half + ((k % g.fn) + 0.5) * g.fcell;
export const fireY = (g: RtGround, k: number) => -g.half + (Math.floor(k / g.fn) + 0.5) * g.fcell;

/** Standing water under a point (a stream, a pond): it never burns, and puts a burning fighter out. */
export function waterAt(g: RtGround, x: number, y: number): boolean {
  const k = fcellOf(g, x, y);
  return k >= 0 && g.water[k] === 1;
}

/** Who lit the fire burning under a point (−1: no fire there). */
export function fireAt(g: RtGround, x: number, y: number): number {
  const k = fcellOf(g, x, y);
  return k >= 0 && g.fire[k]! > 0 ? g.litBy[k]! : -1;
}

/** Smooth seeded noise, 0 to 1, over a lattice `gap` metres apart. */
function patch(x: number, y: number, gap: number, salt: number): number {
  const u = x / gap;
  const v = y / gap;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = u - i;
  const b = v - j;
  const sa = a * a * (3 - 2 * a);
  const sb = b * b * (3 - 2 * b);
  const n = (ii: number, jj: number) => jitter(ii, jj, salt)[0];
  const top = n(i, j) + (n(i + 1, j) - n(i, j)) * sa;
  const bot = n(i, j + 1) + (n(i + 1, j + 1) - n(i, j + 1)) * sa;
  return top + (bot - top) * sb;
}

/**
 * R5: where water stands and what burns, from seeds of their own (so the rock's rolls never shift). A field has a
 * stream across it, a forest a pond; grass and litter cover a ground's floor and its low rises by RT_FUEL, in
 * patches. Bare rock (anything over a low rise) never burns.
 */
function layWaterAndFuel(g: RtGround, seed: number) {
  const rng = new Rng(hashSeed(`realtime/water/${g.kind}/${seed >>> 0}`));
  const salt = hashSeed(`realtime/fuel/${g.kind}/${seed >>> 0}`) | 0;
  const R = g.radius;
  let wet: (x: number, y: number) => boolean = () => false;
  if (g.kind === 'field') {
    // a stream from edge to edge, off the fighters' line
    const w = waver(rng, 4, 43, 2, 17);
    const y0 = (rng.next() < 0.5 ? -1 : 1) * R * (0.3 + rng.next() * 0.25);
    const half = 1.4 + rng.next() * 0.8;
    wet = (x, y) => Math.abs(y - y0 - w(x)) < half;
  } else if (g.kind === 'forest') {
    const cx = (rng.next() - 0.5) * R * 0.8;
    const cy = (rng.next() < 0.5 ? -1 : 1) * R * (0.4 + rng.next() * 0.2);
    const r = Math.min(R * 0.3, 5 + rng.next() * 4);
    const p1 = rng.next() * 6;
    const p2 = rng.next() * 6;
    wet = (x, y) => {
      const a = Math.atan2(y - cy, x - cx);
      return (
        Math.hypot(x - cx, y - cy) <
        r * (1 + 0.18 * Math.sin(a * 3 + p1) + 0.1 * Math.sin(a * 5 + p2))
      );
    };
  }
  const share = RT_FUEL[g.kind];
  for (let k = 0; k < g.fn * g.fn; k++) {
    const x = fireX(g, k);
    const y = fireY(g, k);
    // (how far over the rolling ground: on it, water and grass; on a model's rock, neither)
    const c = cellOf(g, x, y);
    const h = tierAt(g, x, y) - (c < 0 ? 0 : g.roll[c]!);
    if (h < 0.05 && wet(x, y)) {
      g.water[k] = 1;
      continue;
    }
    // (nothing burns past the arena's edge: a fire stops where the fight's window does)
    if (h > 1.2 || share <= 0 || Math.hypot(x, y) > R) continue;
    if (
      share >= 1 ||
      patch(x, y, 7, salt) * 0.8 + patch(x, y, 2.3, salt + 17) * 0.2 < 0.25 + share * 0.5
    )
      g.fuel[k] = 1;
  }
}

/** A cell that would catch: it has something to burn, and isn't burning, ash, water or wet. */
const catches = (g: RtGround, k: number) =>
  g.fuel[k] === 1 &&
  g.fire[k]! <= 0 &&
  g.ash[k] === 0 &&
  g.water[k] === 0 &&
  g.wetUntil[k]! <= g.clock;

function light(g: RtGround, k: number, by: number, seconds = 0) {
  const least = (1.6 * g.fcell) / RT_GROUND.fireSpread;
  const own = RT_GROUND.fireBurn * (0.7 + 0.6 * jitter(k % g.fn, Math.floor(k / g.fn), 911)[1]);
  if (g.fire[k]! <= 0) g.burning.push(k);
  g.fire[k] = Math.max(g.fire[k]!, seconds, own, least);
  g.heat[k] = 0;
  g.litBy[k] = by;
}

/** What a thing is made of burns (wood, thatch): its kind's, or what it was before it fell. */
const burnsFor = (t: RtThing): number =>
  t.kind === 'rubble'
    ? 0
    : ((RT_THINGS[t.kind === 'fallen' ? t.was : t.kind] as RtThingDef).burns ?? 0);

/** Sets a thing alight (if it burns): the ground under it burns as long as it does. */
function lightThing(g: RtGround, t: RtThing, by: number) {
  const burns = burnsFor(t);
  if (!burns || t.fire > 0 || (t.state !== 'whole' && t.state !== 'down')) return;
  if (waterAt(g, t.x, t.y)) return;
  t.fire = burns;
  t.fireBy = by;
  g.events.push({ kind: 'alight', x: t.x, y: t.y });
  const pad = t.crown / 5 + g.fcell * 0.5;
  const n = Math.ceil((Math.max(t.w, t.d) / 2 + pad) / g.fcell);
  const c = fcellOf(g, t.x, t.y);
  if (c < 0) return;
  const ci = c % g.fn;
  const cj = Math.floor(c / g.fn);
  for (let j = Math.max(0, cj - n); j <= Math.min(g.fn - 1, cj + n); j++)
    for (let i = Math.max(0, ci - n); i <= Math.min(g.fn - 1, ci + n); i++) {
      const k = j * g.fn + i;
      if (g.water[k] || !inThing(t, fireX(g, k), fireY(g, k), pad)) continue;
      light(g, k, by, burns);
    }
}

/** The fire cells a circle covers: i0, i1, j0, j1. */
function span(g: RtGround, x: number, y: number, r: number): [number, number, number, number] {
  return [
    Math.max(0, Math.floor((x - r + g.half) / g.fcell)),
    Math.min(g.fn - 1, Math.floor((x + r + g.half) / g.fcell)),
    Math.max(0, Math.floor((y - r + g.half) / g.fcell)),
    Math.min(g.fn - 1, Math.floor((y + r + g.half) / g.fcell)),
  ];
}

/**
 * Fire lands at (x, y), `radius` wide, from fighter `by`: grass and litter there catch, and whatever of wood stands
 * in it. Returns how many cells caught.
 */
export function igniteAt(g: RtGround, x: number, y: number, radius: number, by: number): number {
  const r = Math.max(radius, g.fcell * 0.75);
  const [i0, i1, j0, j1] = span(g, x, y, r);
  let n = 0;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * g.fn + i;
      if (!catches(g, k) || Math.hypot(fireX(g, k) - x, fireY(g, k) - y) > r) continue;
      light(g, k, by);
      n++;
    }
  for (const list of [g.things, g.dress])
    for (const t of list)
      if (Math.hypot(t.x - x, t.y - y) < r + Math.max(t.w, t.d) / 2 + t.crown / 5)
        lightThing(g, t, by);
  return n;
}

/**
 * Water lands at (x, y), `radius` wide: fire there goes out, burning things too, and the ground stays wet a while
 * (RT_GROUND.wet). Returns how many cells it put out.
 */
export function douseAt(g: RtGround, x: number, y: number, radius: number): number {
  const r = Math.max(radius, g.fcell * 0.75);
  const [i0, i1, j0, j1] = span(g, x, y, r);
  let n = 0;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * g.fn + i;
      if (Math.hypot(fireX(g, k) - x, fireY(g, k) - y) > r) continue;
      if (g.fire[k]! > 0) {
        // (put out, not burned out: stepFire drops it from the list with no ash)
        g.fire[k] = 0;
        g.heat[k] = -1;
        n++;
      } else if (g.heat[k]! > 0) g.heat[k] = 0;
      g.wetUntil[k] = g.clock + RT_GROUND.wet;
    }
  let things = 0;
  for (const list of [g.things, g.dress])
    for (const t of list)
      if (t.fire > 0 && Math.hypot(t.x - x, t.y - y) < r + Math.max(t.w, t.d) / 2) {
        t.fire = 0;
        things++;
      }
  g.fireRev++;
  if (n || things) g.events.push({ kind: 'douse', x, y, r });
  return n;
}

/**
 * Steps the fire, on the world's clock: each burning cell warms its four neighbours (those with something to burn,
 * not wet, not over a rise) until they catch, then burns out to ash; a burning thing comes down when its time is up,
 * as broken by whoever lit it, and wood standing in fire catches.
 */
export function stepFire(g: RtGround, dt: number) {
  g.clock += dt;
  const n = g.fn;
  const warm = (dt * RT_GROUND.fireSpread) / g.fcell;
  const b = g.burning;
  for (let q = b.length - 1; q >= 0; q--) {
    const k = b[q]!;
    if (g.fire[k]! > 0) {
      g.fire[k] = g.fire[k]! - dt;
      const i = k % n;
      const h = tierAt(g, fireX(g, k), fireY(g, k));
      for (const o of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n]) {
        if (o < 0 || o >= n * n || !catches(g, o)) continue;
        if (Math.abs(tierAt(g, fireX(g, o), fireY(g, o)) - h) > RT_GROUND.fireClimb) continue;
        g.heat[o] = g.heat[o]! + warm * (0.7 + 0.6 * jitter(o % n, Math.floor(o / n), 313)[0]);
        if (g.heat[o]! >= 1) light(g, o, g.litBy[k]!);
      }
      if (g.fire[k]! > 0) continue;
    }
    // out: burned to ash, or put out by water
    if (g.heat[k] === -1) g.heat[k] = 0;
    else {
      if (!g.ash[k]) g.burnt += g.fcell * g.fcell;
      g.ash[k] = 1;
      g.fuel[k] = 0;
    }
    g.fire[k] = 0;
    g.fireRev++;
    // (a cell lit this step sits at the list's end: the swap may step it once early, no more)
    b[q] = b[b.length - 1]!;
    b.pop();
  }
  for (const t of g.things) {
    if (t.fire > 0) {
      t.fire -= dt;
      if (t.fire <= 0) {
        t.charred = true;
        breakThing(g, t, jitter(t.id, 7, 5)[0] * Math.PI * 2, t.fireBy);
      }
    } else if (b.length && burnsFor(t)) {
      const by = fireBeside(g, t);
      if (by !== -1) lightThing(g, t, by);
    }
  }
  for (let i = 0; i < g.dress.length; i++) {
    const t = g.dress[i]!;
    if (t.state !== 'whole') continue;
    if (t.fire > 0) {
      t.fire -= dt;
      if (t.fire <= 0) flatten(g, t, i, jitter(i, 3, 5)[0] * Math.PI * 2, true);
    } else if (b.length && burnsFor(t)) {
      const by = fireAt(g, t.x, t.y);
      if (by !== -1) lightThing(g, t, by);
    }
  }
}

/** Who lit the fire a thing stands in or beside (a house catches from any of its sides), or −1. */
function fireBeside(g: RtGround, t: RtThing): number {
  const at = fireAt(g, t.x, t.y);
  const r = Math.max(t.w, t.d) / 2;
  if (at !== -1 || r < g.fcell) return at;
  for (let a = 0; a < 8; a++) {
    const x = t.x + Math.cos((a * Math.PI) / 4) * (r + g.fcell * 0.5);
    const y = t.y + Math.sin((a * Math.PI) / 4) * (r + g.fcell * 0.5);
    if (!inThing(t, x, y, g.fcell)) continue;
    const by = fireAt(g, x, y);
    if (by !== -1) return by;
  }
  return -1;
}

/**
 * What a fight leaves on a place (design § Scale of destruction, Scars stay): from Core Formation up, the things of
 * note it broke, the rock it brought down and the ground it burned. R6 writes these onto the place; below Core
 * Formation a fight leaves none.
 */
export type RtScar =
  | { kind: 'thing'; thing: RtThingKind; count: number }
  | { kind: 'rock'; volume: number }
  | { kind: 'burn'; area: number };

export function rtScars(g: RtGround | null): RtScar[] {
  if (!g || g.realm < 2) return [];
  const out: RtScar[] = [];
  for (const [k, count] of Object.entries(g.broken) as [RtThingKind, number][])
    if (RT_THINGS[k].cls >= g.realm - 1) out.push({ kind: 'thing', thing: k, count });
  if (g.rockDown >= RT_GROUND.scarRock) out.push({ kind: 'rock', volume: Math.round(g.rockDown) });
  if (g.burnt >= RT_GROUND.scarBurn) out.push({ kind: 'burn', area: Math.round(g.burnt) });
  return out;
}

/** A scar in words, for the end summary. */
export function scarText(s: RtScar): string {
  if (s.kind === 'rock') return `${s.volume.toLocaleString('en-US')} m³ of rock brought down`;
  if (s.kind === 'burn') return `${s.area.toLocaleString('en-US')} m² of ground burned`;
  const def = RT_THINGS[s.thing];
  const how =
    def.falls === 'topple' ? 'toppled' : def.falls === 'collapse' ? 'brought down' : 'shattered';
  return `${s.count} × ${def.name.toLowerCase()} ${how}`;
}
