// R5a, the ground that plays (plan.md): a fight map's terrain in the rules. No React, no network.
//
// The world is laid out at its true size, in metres, whatever the fighters' realm (Jan: "higher realms should keep
// the scale of the environment, not the size"): a canyon's wall is 40 m at Qi Condensation and at Core Formation, and
// a higher realm's wider arena is a wider window on the same place (design § The fight map at scale).
//
// The ground is layers of rock, each at its height (a canyon's floor is zero; a ledge, a terrace, the rim, a mesa),
// kept as a height grid. Every layer is cut into chunks, whole columns of rock whose shapes are ours (a seeded
// Voronoi), each with its own integrity by its volume (Jan: destruction "in chunks, with exposed ones having their
// own hp", so nothing floats and no odd pillar is left). A chunk that breaks comes down to the rock under it as
// rubble, baring the chunks behind it; one left standing alone and thin crumbles too. Things stand on the ground
// (boulders, trees, houses), each with the realm that breaks it (design § Scale of destruction).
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
import { kitCell, kitSize, snapKit, type KitMesa, type RtKit } from './kit.ts';
import { RT_KIT_SETS } from '../../content/realtimeSets.ts';
import { arenaKit, type RtArena } from './arena.ts';
import { groundOf, layoutHybrid, propBox, propHeight, propVolume, type RtProp } from './hybrid.ts';
import { RT_HYBRID } from '../../content/realtimeHybrid.ts';

/** One layer of rock: its height at a point (NaN where it isn't), and the chunk each grid cell of it belongs to. */
export interface RtLayer {
  at: (x: number, y: number) => number;
  /** n × n: a chunk's id, or −1 where the layer isn't. */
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
  /** R5.10.13: a placed model's rock: it comes down by what holds it up, not by standing alone and thin. */
  model?: boolean;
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
  /** R5.10.1: the layout snapped to the kit's grid (kit.ts), where the ground is built from a kit (the canyon). */
  kit?: RtKit;
  /** R5.10.13: the hybrid ground's models (hybrid.ts), each stamped into the heights; set only on a hybrid ground. */
  props?: RtProp[];
  /** R5.10.13: the rolling ground under the models, n × n as `heights` (the view draws it as the floor). */
  roll?: Float32Array;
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
 * the rock it met stands, and that rock's chunk (−1 the floor); null if it met none.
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
  for (let l = 0; l < g.layers.length; l++) {
    if (l === c.layer) continue;
    const o = g.layers[l]!.chunk[k]!;
    if (o < 0 || g.chunks[o]!.broken) continue;
    const lh = g.layers[l]!.at(x, y);
    if (lh < c.top - 1e-6 && lh > h) {
      h = lh;
      id = o;
    }
  }
  return [h, id];
}

/**
 * Breaks a chunk: its rock comes down to what lay under it, as rubble; what stood on it drops with it; and any
 * neighbour left standing alone and thin crumbles after it (no pillars of what is left).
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
    const near = new Set<number>();
    for (const k of b.cells) {
      if (g.top[k] !== b.id) continue;
      const [h, id] = under(g, b, k);
      drop = Math.max(drop, g.heights[k]! - h);
      g.heights[k] = h;
      g.top[k] = id;
      g.rubble[k] = 1;
    }
    for (const k of b.cells)
      for (const q of [k - 1, k + 1, k - g.n, k + g.n]) {
        const o = q >= 0 && q < g.top.length ? g.top[q]! : -1;
        if (o >= 0 && o !== b.id) near.add(o);
      }
    g.changed.push(b.id);
    g.events.push({ kind: 'rockfall', chunk: b.id, dir, drop });
    for (const t of g.things)
      if (Math.hypot(t.x - b.x, t.y - b.y) < b.r * 1.6)
        t.base = Math.min(t.base, tierAt(g, t.x, t.y));
    g.thingRev++;
    for (const id of near) {
      const o = g.chunks[id]!;
      if (!o.broken && !o.solid && !o.model && alone(g, o)) queue.push(o);
    }
    // (R5.10.13: a model stacked on it comes down with it)
    for (const id of b.holds ?? []) queue.push(g.chunks[id]!);
  }
}

/** A chunk nothing stands beside any more, taller over the ground round it than it is wide: it won't stand. */
function alone(g: RtGround, c: RtChunk): boolean {
  let high = 0;
  for (const k of c.cells) {
    if (g.top[k] !== c.id) continue;
    for (const q of [k - 1, k + 1, k - g.n, k + g.n]) {
      if (q < 0 || q >= g.top.length || g.top[q] === c.id) continue;
      const h = g.heights[q]!;
      if (h >= c.top - RT_GROUND.step) return false;
      high = Math.max(high, h);
    }
  }
  return c.top - high > c.r * 2.4;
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

/** What a layer is made from before the grid: its height at a point (NaN where it isn't), and whether it is a ramp. */
interface Plan {
  at: (x: number, y: number) => number;
  solid?: boolean;
  /** The most it stands, for sorting the layers low to high. */
  top: number;
  /** R5.10.1: the square it stands within (x0, y0, x1, y1), if it is local, so a sample asks only the plans near it. */
  box?: readonly [number, number, number, number];
}

/** A wavering line: a sum of two sines of x in metres, by the seed. */
function waver(rng: Rng, a1: number, l1: number, a2: number, l2: number): (x: number) => number {
  const p1 = rng.next() * Math.PI * 2;
  const p2 = rng.next() * Math.PI * 2;
  return (x) => a1 * Math.sin(x / l1 + p1) + a2 * Math.sin(x / l2 + p2);
}

/** A lobed blob round (cx, cy), radii rx and ry, `h` high. */
function blob(
  rng: Rng,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  h: number,
  rough = 0.16,
): Plan {
  const p1 = rng.next() * Math.PI * 2;
  const p2 = rng.next() * Math.PI * 2;
  const reach = Math.sqrt(1.6);
  return {
    top: h,
    box: [cx - rx * reach, cy - ry * reach, cx + rx * reach, cy + ry * reach],
    at: (x, y) => {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1.6) return NaN;
      const a = Math.atan2(dy, dx);
      const k = 1 + rough * (0.6 * Math.sin(3 * a + p1) + 0.4 * Math.sin(5 * a + p2));
      return d2 <= k * k ? h : NaN;
    },
  };
}

/** A plan that only asks its blob inside a square round it (a map of many hills lays out fast). */
function boxed(p: Plan, cx: number, cy: number, r: number): Plan {
  return {
    ...p,
    box: [cx - r, cy - r, cx + r, cy + r],
    at: (x, y) => (Math.abs(x - cx) > r || Math.abs(y - cy) > r ? NaN : p.at(x, y)),
  };
}

/** A ramp `w` wide from (x0, y0) at h0 up to (x1, y1) at h1. */
function ramp(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w: number,
  h0: number,
  h1: number,
): Plan {
  const lx = x1 - x0;
  const ly = y1 - y0;
  const len2 = lx * lx + ly * ly;
  const len = Math.sqrt(len2);
  return {
    top: Math.max(h0, h1),
    solid: true,
    at: (x, y) => {
      const u = ((x - x0) * lx + (y - y0) * ly) / len2;
      if (u < 0 || u > 1) return NaN;
      const across = Math.abs((x - x0) * ly - (y - y0) * lx) / len;
      return across <= w / 2 ? h0 + (h1 - h0) * u : NaN;
    },
  };
}

/**
 * Lays out a ground for an arena of radius R whose strongest fighter is of realm index `realm`, from the fight's
 * seed, at the world's true size. `size` gives a thing class's realm size. The ground keeps clear the spots the
 * fighters start on, `starts` (by default (±0.35 R, 0), lineUp's duel on R2's maps).
 */
/**
 * R5.7 (Jan, of the rock built from the layout: "Sure try smoothing it and let me see"): how much a canyon's cliff lines
 * are smoothed into longer, cleaner runs, as the painter of the canyon did, 0 (as laid out) to 1. It only scales and
 * averages the lines, never rolls, so everything else lands where it did. The dev fight's `&smooth=` sets it.
 */
export const CANYON_SHAPE = {
  smooth: 0,
  /**
   * R5.10.1 (Jan: "lets do the kit"): the canyon snapped to the kit's grid (kit.ts), its walls on cells' edges and
   * built from the kit's pieces; off, R5.7's layout and computed rock (the dev fight's `&kit=0`).
   */
  kit: true,
  /**
   * R5.10.13 (Jan: "abandoning the layered heights and just using the hybrid properly"): a kind with a hybrid entry
   * (content/realtimeHybrid.ts) is laid as rolling ground with models set into it, in place of the tiers or the old
   * layout. Off here, so the rules' own users keep their ground; the dev fight turns it on (`&kit` turns it off).
   */
  hybrid: false,
  /**
   * Authored set pieces to stand in a kit canyon, by name (content/realtimeSets.ts) and the point they go nearest to
   * (model sheets: Jan's Tripo buttes and terraces); none by default. The dev fight's `&tripo` sets them.
   */
  sets: [] as { name: string; near: readonly [number, number] }[],
};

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
  cut: { chunk: number; tough: number } = { chunk: 1, tough: 1 },
  /**
   * R5.10.6: an arena made by hand (arena.ts): its tier grid and blocks are laid in place of the seeded layout, its
   * kind and seed stand in for the fight's, and its grid is the whole map. Collision comes from the same grid.
   */
  arena?: RtArena,
): RtGround | null {
  if (arena) {
    kind = arena.kind;
    seed = arena.seed;
  }
  if (kind === 'none') return null;
  const rng = new Rng(hashSeed(`realtime/ground/${kind}/${seed >>> 0}`));
  const salt = hashSeed(`realtime/chunks/${kind}/${seed >>> 0}`) | 0;
  const half = R * 1.15;
  // (a kit's grid: the rules' cells nest in the kit's, and the map is a whole number of kit cells)
  const hybrid = !arena && CANYON_SHAPE.hybrid ? RT_HYBRID[kind] : undefined;
  const kitted = !hybrid && (!!arena || (kind === 'canyon' && CANYON_SHAPE.kit));
  const made = arena ? arenaKit(arena) : null;
  const ks = made ? { n: made.n, per: made.per, half: made.half } : kitted ? kitSize(half) : null;
  const N = ks ? ks.n * ks.per : GRID;
  const gh = ks ? ks.half : half;
  const g: RtGround = {
    kind,
    radius: R,
    realm,
    n: N,
    cell: (gh * 2) / N,
    half: gh,
    heights: new Float32Array(N * N),
    top: new Int32Array(N * N).fill(-1),
    rubble: new Uint8Array(N * N),
    layers: [],
    chunks: [],
    peak: 0,
    rock: RT_GROUND.rock * size(0) * cut.tough,
    changed: [],
    things: [],
    thingRev: 0,
    events: [],
    dress: [],
    fn: FIRE,
    fcell: (gh * 2) / FIRE,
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
  };
  const E = half;
  const clearOfStarts = (x: number, y: number, r: number) =>
    starts.every(([sx, sy]) => Math.hypot(x - sx, y - sy) > r + 3);
  const plans: Plan[] = [];
  /** A band of rock from a wavering line outward: north of y = −edge(x) (side −1) or south of y = edge(x). */
  const band = (side: number, edge: (x: number) => number, h: number) =>
    plans.push({ top: h, at: (x, y) => (side * y >= edge(x) ? h : NaN) });
  /** Features set along x every `gap` metres across the whole map, each from its own roll. */
  const along = (gap: number, make: (x: number) => void) => {
    for (let x = -Math.ceil(E / gap) * gap; x <= E; x += gap)
      make(x + (rng.next() - 0.5) * gap * 0.6);
  };
  const u = () => rng.next();

  switch (made || hybrid ? 'none' : kind) {
    case 'field': {
      // rolling ground: a few low rises you walk onto
      for (let i = 0; i < Math.round((E * E) / 1500) + 2; i++) {
        const x = (u() - 0.5) * 2 * E;
        const y = (u() - 0.5) * 2 * E;
        const r = 6 + u() * 10;
        if (clearOfStarts(x, y, r))
          plans.push(blob(rng, x, y, r, r * (0.6 + u() * 0.4), 0.4 + u() * 0.1, 0.25));
      }
      break;
    }
    case 'forest': {
      for (let i = 0; i < Math.round((E * E) / 900) + 3; i++) {
        const x = (u() - 0.5) * 2 * E;
        const y = (u() - 0.5) * 2 * E;
        const r = 5 + u() * 8;
        if (clearOfStarts(x, y, r)) plans.push(blob(rng, x, y, r, r * 0.7, 0.45, 0.3));
      }
      // an outcrop of rock here and there, a few metres high
      for (let i = 0; i < Math.round((E * E) / 2500) + 1; i++) {
        const x = (u() - 0.5) * 2 * E;
        const y = (u() - 0.5) * 2 * E;
        const r = 3 + u() * 4;
        if (clearOfStarts(x, y, r)) plans.push(blob(rng, x, y, r, r * 0.8, 2 + u() * 3, 0.25));
      }
      break;
    }
    case 'village':
      break;
    case 'highlands': {
      // Tall and uneven (Jan: "higher and wayyy more varied elevation"): hills that climb in steps, each step a
      // leap or two, so their tops are reached; sheer mesas and spires that are not; a gorge cut across. A wider
      // arena has the same number of bigger hills, so a high realm's map is mountains where a low one's is crags.
      const s = Math.max(1, E / 45);
      const wide = s ** 0.75;
      const tall = s ** 0.6;
      const near = (px: number, py: number, pad: number) => !clearOfStarts(px, py, pad);
      const hills = Math.min(46, Math.round((E * E) / (700 * wide * wide)) + 8);
      for (let i = 0; i < hills; i++) {
        let x = (u() - 0.5) * 2 * E;
        let y = (u() - 0.5) * 2 * E;
        let r = (7 + u() * 13) * wide;
        if (near(x, y, r)) continue;
        const steps = 2 + Math.floor(u() * 6);
        let h = 0;
        for (let q = 0; q < steps && r > 1.6 * wide; q++) {
          h += (1.6 + u() * 4.4) * tall;
          plans.push(boxed(blob(rng, x, y, r, r * (0.65 + u() * 0.35), h, 0.2), x, y, r * 1.5));
          // the next step stands on this one, off to a side
          const a = u() * Math.PI * 2;
          const shrink = 0.55 + u() * 0.25;
          x += Math.cos(a) * r * (1 - shrink) * 0.8;
          y += Math.sin(a) * r * (1 - shrink) * 0.8;
          r *= shrink;
        }
      }
      // sheer mesas, too high to leap from the floor
      for (let i = 0; i < Math.min(14, Math.round(hills / 3)); i++) {
        const x = (u() - 0.5) * 2 * E;
        const y = (u() - 0.5) * 2 * E;
        const r = (4 + u() * 7) * wide;
        if (!near(x, y, r))
          plans.push(
            boxed(blob(rng, x, y, r, r * 0.8, (14 + u() * 30) * tall, 0.18), x, y, r * 1.5),
          );
      }
      // spires
      for (let i = 0; i < Math.min(18, Math.round(hills / 2)); i++) {
        const x = (u() - 0.5) * 2 * E;
        const y = (u() - 0.5) * 2 * E;
        const r = (1.6 + u() * 2.2) * wide;
        if (!near(x, y, r))
          plans.push(
            boxed(blob(rng, x, y, r, r * 0.85, (18 + u() * 50) * tall, 0.15), x, y, r * 1.5),
          );
      }
      break;
    }
    case 'pass': {
      // a pass between two walls, 30 m and 36 m, a ledge at the north wall's foot and ramps up to it
      const wn = waver(rng, 3, 31, 1.5, 11);
      const ws = waver(rng, 3, 27, 1.5, 9);
      const ln = waver(rng, 2, 17, 1, 7);
      band(-1, (x) => 15 + wn(x), 3.5);
      band(-1, (x) => 20 + wn(x) + ln(x), 30);
      band(1, (x) => 16 + ws(x), 36);
      along(48, (x) => plans.push(ramp(x, -(11 + wn(x)), x + 2, -(17 + wn(x)), 3.5, 0, 3.5)));
      // rocks fallen from the walls: low blocks on the floor
      along(26, (x) => {
        const y = (u() - 0.5) * 20;
        const r = 2 + u() * 2.5;
        if (clearOfStarts(x, y, r)) plans.push(blob(rng, x, y, r, r * 0.8, 1.6 + u() * 2.4, 0.22));
      });
      break;
    }
    case 'canyon': {
      // The floor winds between two walls that step up in terraces: north 4 m, 12 m, 24 m and the rim at 40 m; south
      // 3 m, 9 m and the rim at 30 m. Past the rims the plateau carries buttes. All in true metres.
      // R5.7 (Jan: "Lets do indestructible terrain generally... We can still do marks", "i want rocks to shatter"):
      // the walls, their terraces, the noses off the banks and the buttes never break, so a painting of the canyon
      // stays true; only the mesas and stacks standing in the floor crack and come down.
      // Independent erosion profiles instead of repeated sine-wave ribbons.
      // Broad bends, short angular shoulders, alcoves and benches have different scales.
      const profile = (gap: number, low: number, high: number) => {
        const count = Math.ceil((2 * E) / gap) + 3;
        const points = Array.from({ length: count }, () => low + u() * (high - low));
        return (x: number) => {
          const q = Math.max(0, Math.min(count - 1.001, (x + E) / gap));
          const i = Math.floor(q);
          const t = q - i;
          const ease = t * 0.55 + t * t * (3 - 2 * t) * 0.45;
          return points[i]! * (1 - ease) + points[i + 1]! * ease;
        };
      };
      // (smoothed: a line averaged over `w` metres each side, the teeth gone, the fracture chips smaller)
      const sm = Math.max(0, Math.min(1, CANYON_SHAPE.smooth));
      const soft = (f: (x: number) => number, w: number) =>
        sm > 0
          ? (x: number) =>
              (f(x - w * sm) +
                f(x - w * sm * 0.5) +
                2 * f(x) +
                f(x + w * sm * 0.5) +
                f(x + w * sm)) /
              6
          : f;
      const bend = soft(profile(28, -10, 10), 10);
      const north = soft(profile(15, 9, 24), 9);
      const south = soft(profile(19, 9, 26), 9);
      const teethNRaw = profile(4.5, -1.8, 1.8);
      const teethSRaw = profile(5.5, -2, 2);
      const teethN = (x: number) => teethNRaw(x) * (1 - sm);
      const teethS = (x: number) => teethSRaw(x) * (1 - sm);
      const a1 = soft(profile(13, -5, 11), 8);
      const a2 = soft(profile(21, -8, 15), 10);
      const a3 = soft(profile(27, -9, 18), 12);
      const b1 = soft(profile(17, -6, 12), 8);
      const b2 = soft(profile(23, -9, 16), 10);
      // Unevenly spaced broken shoulders, independent for every lip. A separate
      // stream keeps the larger landforms and props where the previous pass put them.
      const edgeRng = new Rng(hashSeed(`canyon/fractures/${seed >>> 0}`));
      const chippedEdge = (amplitude: number) => {
        const points: { x: number; y: number }[] = [];
        for (let x = -E - 8; x < E + 14; x += 1.8 + edgeRng.next() * 6.5) {
          const fracture = edgeRng.next();
          points.push({ x, y: (fracture - 0.45) * amplitude * (fracture < 0.65 ? 0.22 : 1.15) });
        }
        return (x: number) => {
          let lo = 0,
            hi = points.length - 1;
          while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (points[mid]!.x <= x) lo = mid;
            else hi = mid;
          }
          const a = points[lo]!,
            b = points[hi]!;
          const t = Math.max(0, Math.min(1, ((x - a.x) / (b.x - a.x) - 0.18) / 0.64));
          return a.y + (b.y - a.y) * t;
        };
      };
      const chips = Array.from({ length: 7 }, (_, i) => {
        const c = chippedEdge(i < 2 ? 3.4 : 4.2);
        return (x: number) => c(x) * (1 - 0.8 * sm);
      });
      const n0 = (x: number) => Math.max(6, north(x) - bend(x) + teethN(x) + chips[0]!(x));
      const s0 = (x: number) => Math.max(6, south(x) + bend(x) + teethS(x) + chips[1]!(x));
      const n1 = (x: number) => n0(x) + Math.max(0.8, 4 + a1(x) + chips[2]!(x));
      const n2 = (x: number) => Math.max(n1(x) + 0.8, n0(x) + 14 + a2(x) + chips[3]!(x));
      const n3 = (x: number) => Math.max(n2(x) + 1, n0(x) + 28 + a3(x) + chips[4]!(x));
      const s1 = (x: number) => s0(x) + Math.max(0.8, 5 + b1(x) + chips[5]!(x));
      const s2 = (x: number) => Math.max(s1(x) + 1, s0(x) + 17 + b2(x) + chips[6]!(x));
      // Modest relief belongs to the shelf itself, not a row of extra rocks on top.
      // Broad two-dimensional rises and dips vary the lip elevation and the top plane.
      const relief = (x: number, y: number, base: number) => {
        if (base === 0) return 0;
        const fx = x / 13,
          fy = y / 19;
        const ix = Math.floor(fx),
          iy = Math.floor(fy);
        const tx = fx - ix,
          ty = fy - iy;
        const sx = tx * tx * (3 - 2 * tx),
          sy = ty * ty * (3 - 2 * ty);
        const value = (i: number, j: number) => jitter(i, j, salt + Math.round(base) * 173)[0];
        const a = value(ix, iy) * (1 - sx) + value(ix + 1, iy) * sx;
        const b = value(ix, iy + 1) * (1 - sx) + value(ix + 1, iy + 1) * sx;
        return base + ((a * (1 - sy) + b * sy) * 2 - 1) * Math.min(4, base * 0.3);
      };
      const shelf = (side: number, edge: (x: number) => number, base: number, lower: number) => {
        plans.push({
          top: base + Math.min(4, base * 0.3),
          solid: true,
          at: (x, y) => (side * y >= edge(x) ? relief(x, y, base) : NaN),
        });
        if (base < 9) return;
        // Discontinuous shoulders BELOW the existing lip break a sheer extrusion
        // into overlapping slabs. They never add a crown above the shelf.
        plans.push({
          top: (base + lower) / 2 + 4,
          solid: true,
          at: (x, y) => {
            const [a, b] = jitter(Math.floor(x / 7), Math.round(base), salt + 431);
            if (a < 0.4 + 0.45 * sm || side * y < edge(x) - (0.5 + b * 2.8)) return NaN;
            return (relief(x, y, base) + relief(x, y, lower)) / 2;
          },
        });
      };
      const wayUp = (
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        w: number,
        h0: number,
        h1: number,
      ) => {
        // (the kit has no ramps: a tier is leapt)
        if (!kitted) plans.push(ramp(x0, y0, x1, y1, w, relief(x0, y0, h0), relief(x1, y1, h1)));
      };
      shelf(-1, n0, 4, 0);
      shelf(-1, n1, 12, 4);
      shelf(-1, n2, 24, 12);
      shelf(-1, n3, 40, 24);
      shelf(1, s0, 3, 0);
      shelf(1, s1, 9, 3);
      shelf(1, s2, 30, 9);
      // ways up: the floor to the first ledge each side, and the first ledge to the second, here and there
      along(52, (x) => wayUp(x, -(n0(x) - 5), x + 3, -(n0(x + 3) + 2), 3.5, 0, 4));
      along(58, (x) => wayUp(x, s0(x) - 4, x - 3, s0(x - 3) + 2, 3.5, 0, 3));
      along(90, (x) => wayUp(x, -(n0(x) + 0.5), x + 4, -(n1(x + 4) + 1), 3, 4, 12));
      // Broken noses of rock project from the banks, with open pockets between them.
      along(22, (x) => {
        const side = u() < 0.5 ? -1 : 1;
        const edge = side < 0 ? n0(x) : s0(x);
        const r = 2 + u() * 4;
        const y = side * (edge + r * 0.3);
        if (clearOfStarts(x, y, r))
          plans.push({
            ...blob(rng, x, y, r, r * (0.65 + u() * 0.5), side < 0 ? 4 : 3, 0.35),
            solid: true,
          });
      });
      // mesas and stacks standing in the floor
      along(30, (x) => {
        const y = bend(x) + (u() - 0.5) * 12;
        const r = 2.5 + u() * 4;
        const h = 2.5 + u() * 5;
        if (!clearOfStarts(x, y, r)) return;
        plans.push(blob(rng, x, y, r, r * (0.7 + u() * 0.3), h, 0.38));
        if (u() < 0.5)
          plans.push(blob(rng, x + r * 0.9, y + r * 0.7, r * 0.6, r * 0.5, h * 0.4, 0.2));
      });
      // buttes on the plateaus
      along(70, (x) => {
        const r = 8 + u() * 12;
        plans.push({
          ...blob(rng, x, -(n0(x) + 60 + u() * 60), r, r * 0.8, 40 + 15 + u() * 30),
          solid: true,
        });
        plans.push({
          ...blob(rng, x + 20, s0(x) + 50 + u() * 60, r, r * 0.7, 30 + 12 + u() * 25),
          solid: true,
        });
      });
      break;
    }
  }

  if (made) layKitGrid(g, made);
  else if (hybrid) {
    // R5.10.13: the ground (rolling, stepped by the terraces) as one rock that never breaks, and each model its own
    // chunk, stamped by its footprint: rock that breaks (Jan: "Each one will have its own hp based on size and type"),
    // but the map's edge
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
      g.chunks[c]!.model = true;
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
  } else if (kitted) layKit(g, plans, hashSeed(`realtime/kit/${kind}/${seed >>> 0}`), starts);
  else {
    // The layers low to high, each cut into chunks: a jittered lattice's nearest point is a cell's chunk, so the
    // shapes are the seed's and the same rock is cut the same way whatever breaks first.
    plans.sort((a, b) => a.top - b.top);
    const spacing = Math.max(RT_GROUND.chunk, g.cell * 2.6) * cut.chunk;
    plans.forEach((plan, li) => {
      const ids = new Map<number, number>();
      let rampChunk = -1;
      lay(g, plan.at, !!plan.solid, (x, y) => {
        if (plan.solid) {
          if (rampChunk < 0) rampChunk = newChunk(g, li, true);
          return rampChunk;
        }
        const gx = Math.floor(x / spacing);
        const gy = Math.floor(y / spacing);
        let best = 0;
        let bd = Infinity;
        for (let oy = -1; oy <= 1; oy++)
          for (let ox = -1; ox <= 1; ox++) {
            const [jx, jy] = jitter(gx + ox, gy + oy, salt + li * 7919);
            const px = (gx + ox + 0.04 + jx * 0.92) * spacing;
            const py = (gy + oy + 0.04 + jy * 0.92) * spacing;
            const d = (px - x) ** 2 + (py - y) ** 2;
            if (d < bd) {
              bd = d;
              best = (gx + ox + 4096) * 8192 + (gy + oy + 4096);
            }
          }
        let got = ids.get(best);
        if (got === undefined) {
          got = newChunk(g, li, false);
          ids.set(best, got);
        }
        return got;
      });
    });
  }
  // each chunk's middle, width and integrity: its volume over the rock under it
  const area = g.cell * g.cell;
  for (const c of g.chunks) {
    const n = c.cells.length || 1;
    c.x /= n;
    c.y /= n;
    c.r = Math.sqrt((n * area) / Math.PI);
    let vol = 0;
    // (rock that never breaks needs no integrity: its volume is never asked, so the rock under it isn't walked)
    // (a placed model's volume is its own, from its footprint, set below: its rock isn't walked here)
    if (c.solid || c.model) vol = n * area * c.top;
    else
      for (const k of c.cells) {
        const x = -g.half + ((k % g.n) + 0.5) * g.cell;
        const y = -g.half + (Math.floor(k / g.n) + 0.5) * g.cell;
        vol += (g.layers[c.layer]!.at(x, y) - under(g, c, k)[0]) * area;
      }
    c.volume = Math.max(vol, 0.5);
    c.hpMax = c.hp = c.solid ? Infinity : g.rock * c.volume;
  }
  // R5.10.13: a model's rock is its own volume, as tough as its kind
  for (const p of g.props ?? []) {
    if (p.chunk === undefined) continue;
    const c = g.chunks[p.chunk]!;
    c.volume = Math.max(0.5, propVolume(p));
    if (!c.solid) c.hpMax = c.hp = g.rock * c.volume * p.tough;
  }
  for (const c of g.chunks) {
    g.peak = Math.max(g.peak, c.top);
  }

  layWaterAndFuel(g, seed);
  // (on the hybrid the models are the rock: the rules' own boulders, stones and spires aren't stood as well, nor the
  // ancient trees, which stood taller than its cliffs)
  placeThings(g, rng, size, starts, hybrid ? ['boulder', 'stone', 'rock', 'spire', 'ancient'] : []);
  return g;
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
  const layer: RtLayer = { at, chunk: new Int32Array(g.n * g.n).fill(-1), solid };
  g.layers.push(layer);
  for (let j = Math.max(0, span[1]); j <= Math.min(g.n - 1, span[3]); j++) {
    const y = -g.half + (j + 0.5) * g.cell;
    for (let i = Math.max(0, span[0]); i <= Math.min(g.n - 1, span[2]); i++) {
      const x = -g.half + (i + 0.5) * g.cell;
      const h = at(x, y);
      if (!(h > 0)) continue;
      const k = j * g.n + i;
      const id = chunkOf(x, y);
      layer.chunk[k] = id;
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

/**
 * R5.10.1: the layout snapped to the kit's grid (kit.ts) and laid as the rules' rock: the rock that never breaks as
 * one layer of whole tiers, and the breakable blocks a layer a level, a block's level
 * one chunk.
 */
function layKit(
  g: RtGround,
  plans: readonly Plan[],
  salt: number,
  starts: readonly (readonly [number, number])[],
) {
  // the rock that never breaks, the local plans in buckets so a sample asks only those near it
  const BUCKET = 16;
  const wide: Plan[] = [];
  const near = new Map<number, Plan[]>();
  const bucket = (bx: number, by: number) => (bx + 4096) * 8192 + by + 4096;
  for (const p of plans) {
    if (!p.solid) continue;
    if (!p.box) {
      wide.push(p);
      continue;
    }
    const [x0, y0, x1, y1] = p.box;
    for (let by = Math.floor(y0 / BUCKET); by <= Math.floor(y1 / BUCKET); by++)
      for (let bx = Math.floor(x0 / BUCKET); bx <= Math.floor(x1 / BUCKET); bx++) {
        const k = bucket(bx, by);
        const list = near.get(k);
        if (list) list.push(p);
        else near.set(k, [p]);
      }
  }
  // (each list highest first: a plan that stands no higher than what is found already isn't asked)
  wide.sort((a, b) => b.top - a.top);
  for (const list of near.values()) list.sort((a, b) => b.top - a.top);
  const mesas: KitMesa[] = plans.filter((p) => !p.solid);
  const kit = snapKit(
    g.half,
    salt,
    (x, y) => {
      let h = 0;
      for (const p of near.get(bucket(Math.floor(x / BUCKET), Math.floor(y / BUCKET))) ?? []) {
        if (p.top <= h) break;
        const v = p.at(x, y);
        if (v > h) h = v;
      }
      for (const p of wide) {
        if (p.top <= h) break;
        const v = p.at(x, y);
        if (v > h) h = v;
      }
      return h;
    },
    mesas,
    CANYON_SHAPE.sets.flatMap((w) => {
      const def = RT_KIT_SETS.find((d) => d.name === w.name);
      return def ? [{ def, near: w.near }] : [];
    }),
    starts,
  );
  layKitGrid(g, kit);
}

/** Lays a kit grid as the rules' rock (a seeded layout snapped to it, or an arena made by hand). */
function layKitGrid(g: RtGround, kit: RtKit) {
  g.kit = kit;
  const rock = newChunk(g, 0, true);
  lay(
    g,
    (x, y) => {
      const c = kitCell(kit, x, y);
      return c < 0 || !kit.tiers[c] ? NaN : kit.tiers[c]! * kit.tier;
    },
    true,
    () => rock,
  );
  for (let level = 1; level <= RT_KIT_LEVELS(kit); level++) {
    const li = g.layers.length;
    lay(
      g,
      (x, y) => {
        const c = kitCell(kit, x, y);
        const b = c < 0 ? -1 : kit.blockOf[c]!;
        return b >= 0 && kit.blocks[b]!.levels >= level ? level * kit.tier : NaN;
      },
      false,
      (x, y) => {
        const b = kit.blocks[kit.blockOf[kitCell(kit, x, y)]!]!;
        return (b.chunks[level - 1] ??= newChunk(g, li, false));
      },
    );
  }
}

/** The most levels any block of the kit stands. */
const RT_KIT_LEVELS = (kit: RtKit) => kit.blocks.reduce((m, b) => Math.max(m, b.levels), 0);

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
  /** Places a thing if it fits: inside the arena, off the starts, on level ground, clear of the others. */
  const place = (k: RtThingKind, x: number, y: number, ang = rng.next() * Math.PI): boolean => {
    const def: RtThingDef = RT_THINGS[k];
    // (what the arena's realm no longer counts as an object stays as dressing: design § The fight map at scale)
    const dress = def.cls < lowest;
    if (dress ? g.dress.length >= RT_GROUND.dressing : g.things.length >= RT_GROUND.things)
      return false;
    const r = Math.max(def.w, def.d) / 2;
    if (waterAt(g, x, y)) return false;
    if (Math.hypot(x, y) + r > R * 0.95) return false;
    for (const [sx, sy] of starts) if (Math.hypot(x - sx, y - sy) < r + 3.5) return false;
    const h = tierAt(g, x, y);
    for (const [ox, oy] of [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ] as const)
      if (Math.abs(tierAt(g, x + ox, y + oy) - h) > RT_GROUND.step) return false;
    for (const o of g.things) {
      const ro = Math.max(o.w, o.d) / 2;
      if (Math.hypot(x - o.x, y - o.y) < r + ro + 0.5) return false;
    }
    const hpMax = RT_GROUND.integrity * size(def.cls) * def.mass;
    (dress ? g.dress : g.things).push({
      id: dress ? DRESS_ID + g.dress.length : g.things.length,
      kind: k,
      x,
      y,
      ang: def.shape === 'box' ? ang : 0,
      w: def.w,
      d: def.d,
      h: def.h,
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
  if (g.kind === 'village') {
    // a street through the starts: houses in two rows, walls behind them, a well by the middle
    const b = RT_THINGS.house;
    for (const side of [-1, 1]) {
      const y = side * (5 + b.d / 2);
      for (let x = -R; x < R; x += b.w + 2 + rng.next() * 3)
        if (rng.next() < 0.85) place('house', x + b.w / 2, y + (rng.next() - 0.5), 0);
      for (let x = -R; x < R; x += RT_THINGS.wall.w + 4)
        if (rng.next() < 0.5) place('wall', x, side * (5 + b.d + 5), 0);
      // a second row behind, looser
      for (let x = -R; x < R; x += b.w + 5 + rng.next() * 6)
        if (rng.next() < 0.6)
          place('house', x + b.w / 2, side * (5 + b.d * 2.4 + rng.next() * 4), 0);
    }
    place('well', (rng.next() - 0.5) * 6, 2.5, 0);
  }
  const areaAll = Math.PI * R * R;
  for (const [k, per] of STANDS[g.kind as Exclude<RtGroundKind, 'none'>]) {
    if (without.includes(k)) continue;
    const want = Math.min(RT_GROUND.things, Math.round(areaAll / per));
    for (let i = 0; i < want; i++)
      for (let tries = 0; tries < 6; tries++) {
        const a = rng.next() * Math.PI * 2;
        const d = Math.sqrt(rng.next()) * R * 0.92;
        if (place(k, Math.cos(a) * d, Math.sin(a) * d)) break;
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
    const h = tierAt(g, x, y);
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
