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
  RT_GROUND,
  RT_THINGS,
  type RtGroundKind,
  type RtThingFall,
  type RtThingKind,
} from '../../content/realtimeGround.ts';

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
  | { kind: 'jump'; fighter: number }
  | { kind: 'landed'; fighter: number; drop: number; damage: number };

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
  events: RtGroundEvent[];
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

// ── Breaking rock ────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * A blow of `raw` (power × the hitter's size) lands on a chunk at (x, y), going `dir`. Rock has no realm of its own:
 * a chunk's integrity is its volume, so what a realm breaks is how much rock its blow is worth. Returns what of the
 * blow is left once the chunk broke (a shot flies on with that into the rock behind), or −1 if it held.
 */
export function hitChunk(g: RtGround, c: RtChunk, raw: number, x: number, y: number, dir: number): number {
  if (c.broken || raw <= 0) return raw;
  if (c.solid) return -1;
  if (raw < c.hp) {
    // (a third and two thirds gone, it shows new cracks)
    const before = Math.floor((c.hp / c.hpMax) * 3);
    c.hp -= raw;
    if (Math.floor((c.hp / c.hpMax) * 3) < before) g.changed.push(c.id);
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
      if (Math.hypot(t.x - b.x, t.y - b.y) < b.r * 1.6) t.base = Math.min(t.base, tierAt(g, t.x, t.y));
    for (const id of near) {
      const o = g.chunks[id]!;
      if (!o.broken && !o.solid && alone(g, o)) queue.push(o);
    }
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
export function blastChunks(g: RtGround, x: number, y: number, z: number, radius: number, raw: number): number {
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
}

/** A wavering line: a sum of two sines of x in metres, by the seed. */
function waver(rng: Rng, a1: number, l1: number, a2: number, l2: number): (x: number) => number {
  const p1 = rng.next() * Math.PI * 2;
  const p2 = rng.next() * Math.PI * 2;
  return (x) => a1 * Math.sin(x / l1 + p1) + a2 * Math.sin(x / l2 + p2);
}

/** A lobed blob round (cx, cy), radii rx and ry, `h` high. */
function blob(rng: Rng, cx: number, cy: number, rx: number, ry: number, h: number, rough = 0.16): Plan {
  const p1 = rng.next() * Math.PI * 2;
  const p2 = rng.next() * Math.PI * 2;
  return {
    top: h,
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

/** A ramp `w` wide from (x0, y0) at h0 up to (x1, y1) at h1. */
function ramp(x0: number, y0: number, x1: number, y1: number, w: number, h0: number, h1: number): Plan {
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
 * seed, at the world's true size. `size` gives a thing class's realm size. The fighters start at (±0.35 R, 0)
 * (lineUp), so the ground keeps those spots clear.
 */
export function makeGround(
  kind: RtGroundKind,
  seed: number,
  R: number,
  realm: number,
  size: RtClassSize,
): RtGround | null {
  if (kind === 'none') return null;
  const rng = new Rng(hashSeed(`realtime/ground/${kind}/${seed >>> 0}`));
  const salt = hashSeed(`realtime/chunks/${kind}/${seed >>> 0}`) | 0;
  const half = R * 1.15;
  const g: RtGround = {
    kind,
    radius: R,
    realm,
    n: GRID,
    cell: (half * 2) / GRID,
    half,
    heights: new Float32Array(GRID * GRID),
    top: new Int32Array(GRID * GRID).fill(-1),
    rubble: new Uint8Array(GRID * GRID),
    layers: [],
    chunks: [],
    peak: 0,
    rock: RT_GROUND.rock * size(0),
    changed: [],
    things: [],
    events: [],
  };
  const E = half;
  const starts = [
    [-0.35 * R, 0],
    [0.35 * R, 0],
  ] as const;
  const clearOfStarts = (x: number, y: number, r: number) =>
    starts.every(([sx, sy]) => Math.hypot(x - sx, y - sy) > r + 3);
  const plans: Plan[] = [];
  /** A band of rock from a wavering line outward: north of y = −edge(x) (side −1) or south of y = edge(x). */
  const band = (side: number, edge: (x: number) => number, h: number) =>
    plans.push({ top: h, at: (x, y) => (side * y >= edge(x) ? h : NaN) });
  /** Features set along x every `gap` metres across the whole map, each from its own roll. */
  const along = (gap: number, make: (x: number) => void) => {
    for (let x = -Math.ceil(E / gap) * gap; x <= E; x += gap) make(x + (rng.next() - 0.5) * gap * 0.6);
  };
  const u = () => rng.next();

  switch (kind) {
    case 'field': {
      // rolling ground: a few low rises you walk onto
      for (let i = 0; i < Math.round((E * E) / 1500) + 2; i++) {
        const x = (u() - 0.5) * 2 * E;
        const y = (u() - 0.5) * 2 * E;
        const r = 6 + u() * 10;
        if (clearOfStarts(x, y, r)) plans.push(blob(rng, x, y, r, r * (0.6 + u() * 0.4), 0.4 + u() * 0.1, 0.25));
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
      const wn = waver(rng, 5, 37, 2.5, 13);
      const ws = waver(rng, 5, 41, 2.5, 11);
      const a1 = waver(rng, 2.5, 19, 1.2, 7);
      const a2 = waver(rng, 4, 29, 2, 9);
      const a3 = waver(rng, 4, 33, 2, 12);
      const b1 = waver(rng, 2.5, 23, 1.2, 8);
      const b2 = waver(rng, 4, 27, 2, 10);
      const n0 = (x: number) => 18 + wn(x);
      const s0 = (x: number) => 17 + ws(x);
      band(-1, n0, 4);
      band(-1, (x) => n0(x) + 6 + a1(x), 12);
      band(-1, (x) => n0(x) + 17 + a2(x), 24);
      band(-1, (x) => n0(x) + 31 + a3(x), 40);
      band(1, s0, 3);
      band(1, (x) => s0(x) + 7 + b1(x), 9);
      band(1, (x) => s0(x) + 20 + b2(x), 30);
      // ways up: the floor to the first ledge each side, and the first ledge to the second, here and there
      along(52, (x) => plans.push(ramp(x, -(n0(x) - 5), x + 3, -(n0(x) + 2), 3.5, 0, 4)));
      along(58, (x) => plans.push(ramp(x, s0(x) - 4, x - 3, s0(x) + 2, 3.5, 0, 3)));
      along(90, (x) => plans.push(ramp(x, -(n0(x) + 3), x + 8, -(n0(x) + 9 + a1(x + 8)), 3, 4, 12)));
      // mesas and stacks standing in the floor
      along(30, (x) => {
        const y = (u() - 0.5) * 18;
        const r = 2.5 + u() * 4;
        const h = 2.5 + u() * 5;
        if (!clearOfStarts(x, y, r)) return;
        plans.push(blob(rng, x, y, r, r * (0.7 + u() * 0.3), h, 0.2));
        if (u() < 0.5) plans.push(blob(rng, x + r * 0.9, y + r * 0.7, r * 0.6, r * 0.5, h * 0.4, 0.2));
      });
      // buttes on the plateaus
      along(70, (x) => {
        const r = 8 + u() * 12;
        plans.push(blob(rng, x, -(n0(x) + 60 + u() * 60), r, r * 0.8, 40 + 15 + u() * 30));
        plans.push(blob(rng, x + 20, s0(x) + 50 + u() * 60, r, r * 0.7, 30 + 12 + u() * 25));
      });
      break;
    }
  }

  // The layers low to high, each cut into chunks: a jittered lattice's nearest point is a cell's chunk, so the
  // shapes are the seed's and the same rock is cut the same way whatever breaks first.
  plans.sort((a, b) => a.top - b.top);
  const spacing = Math.max(RT_GROUND.chunk, g.cell * 2.6);
  plans.forEach((plan, li) => {
    const layer: RtLayer = { at: plan.at, chunk: new Int32Array(GRID * GRID).fill(-1), solid: !!plan.solid };
    g.layers.push(layer);
    const ids = new Map<number, number>();
    let rampChunk = -1;
    for (let j = 0; j < GRID; j++) {
      const y = -half + (j + 0.5) * g.cell;
      for (let i = 0; i < GRID; i++) {
        const x = -half + (i + 0.5) * g.cell;
        const h = plan.at(x, y);
        if (!(h > 0)) continue;
        const k = j * GRID + i;
        let id: number;
        if (plan.solid) {
          if (rampChunk < 0) rampChunk = newChunk(g, li, true);
          id = rampChunk;
        } else {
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
          id = got;
        }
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
  });
  // each chunk's middle, width and integrity: its volume over the rock under it
  const area = g.cell * g.cell;
  for (const c of g.chunks) {
    const n = c.cells.length || 1;
    c.x /= n;
    c.y /= n;
    c.r = Math.sqrt((n * area) / Math.PI);
    let vol = 0;
    for (const k of c.cells) {
      const x = -half + ((k % GRID) + 0.5) * g.cell;
      const y = -half + (Math.floor(k / GRID) + 0.5) * g.cell;
      vol += (g.layers[c.layer]!.at(x, y) - under(g, c, k)[0]) * area;
    }
    c.volume = Math.max(vol, 0.5);
    c.hpMax = c.hp = c.solid ? Infinity : g.rock * c.volume;
    g.peak = Math.max(g.peak, c.top);
  }

  placeThings(g, rng, size, starts);
  return g;
}

function newChunk(g: RtGround, layer: number, solid: boolean): number {
  const id = g.chunks.length;
  g.chunks.push({ id, layer, cells: [], x: 0, y: 0, r: 0, top: 0, volume: 0, hp: 0, hpMax: 0, broken: false, solid });
  return id;
}

/**
 * What stands on a ground, at its true size and by how thick it grows there (one a so-many square metres). Only
 * what the arena's realm still counts as an object is placed (a thing more than two realms under it is ground:
 * design § The fight map at scale), and never more than RT_GROUND.things.
 */
const STANDS: Record<Exclude<RtGroundKind, 'none'>, readonly [RtThingKind, number][]> = {
  field: [['boulder', 160], ['tree', 500], ['stone', 1400], ['rock', 2200], ['crag', 12000], ['ancient', 9000]],
  forest: [['tree', 42], ['boulder', 420], ['rock', 2600], ['ancient', 2400]],
  pass: [['boulder', 110], ['stone', 700], ['rock', 1500], ['spire', 30000]],
  canyon: [['boulder', 130], ['stone', 900], ['rock', 1700], ['tree', 1100], ['spire', 40000]],
  village: [['cart', 900], ['boulder', 1500], ['tree', 700], ['tower', 6000], ['pagoda', 14000], ['hall', 16000]],
};

function placeThings(
  g: RtGround,
  rng: Rng,
  size: RtClassSize,
  starts: readonly (readonly [number, number])[],
) {
  const R = g.radius;
  const lowest = g.realm - 2;
  /** Places a thing if it fits: inside the arena, off the starts, on level ground, clear of the others. */
  const place = (k: RtThingKind, x: number, y: number, ang = rng.next() * Math.PI): boolean => {
    const def = RT_THINGS[k];
    if (def.cls < lowest || g.things.length >= RT_GROUND.things) return false;
    const r = Math.max(def.w, def.d) / 2;
    if (Math.hypot(x, y) + r > R * 0.95) return false;
    for (const [sx, sy] of starts) if (Math.hypot(x - sx, y - sy) < r + 3.5) return false;
    const h = tierAt(g, x, y);
    for (const [ox, oy] of [[r, 0], [-r, 0], [0, r], [0, -r]] as const)
      if (Math.abs(tierAt(g, x + ox, y + oy) - h) > RT_GROUND.step) return false;
    for (const o of g.things) {
      const ro = Math.max(o.w, o.d) / 2;
      if (Math.hypot(x - o.x, y - o.y) < r + ro + 0.5) return false;
    }
    const hpMax = RT_GROUND.integrity * size(def.cls) * def.mass;
    g.things.push({
      id: g.things.length,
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
      crown: 'crown' in def ? def.crown : 0,
      state: 'whole',
      t: 0,
      dir: 0,
      by: -1,
      was: k,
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
        if (rng.next() < 0.6) place('house', x + b.w / 2, side * (5 + b.d * 2.4 + rng.next() * 4), 0);
    }
    place('well', (rng.next() - 0.5) * 6, 2.5, 0);
  }
  const areaAll = Math.PI * R * R;
  for (const [k, per] of STANDS[g.kind as Exclude<RtGroundKind, 'none'>]) {
    const want = Math.min(RT_GROUND.things, Math.round(areaAll / per));
    for (let i = 0; i < want; i++)
      for (let tries = 0; tries < 6; tries++) {
        const a = rng.next() * Math.PI * 2;
        const d = Math.sqrt(rng.next()) * R * 0.92;
        if (place(k, Math.cos(a) * d, Math.sin(a) * d)) break;
      }
  }
}
