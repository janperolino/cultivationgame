// The busy-map spike's simulation (plan.md, RS). Throwaway, built to measure: about 5,000 groups as
// number arrays (struct of arrays) in one SharedArrayBuffer, so a sim worker, helper workers and a
// render worker all read the same memory without copying.
//
// Levels of detail:
// - near (inside the zone round the camera): a full tick every frame, steering, hunters chasing
//   what they see, and meetings found with a uniform grid and resolved by a stub rule;
// - far: scheduled travel. A group is a leg (from, to, leaving, arriving) and costs nothing until
//   it arrives; on arrival it rolls a coarse encounter against the density of groups round it and
//   picks its next leg. Its drawn position is the leg's interpolation;
// - away: the same far rule run leg after leg for every group, in ten-day chunks (catchUp).
//
// Randomness is seeded per group (seed, group, its own counter), so a group's rolls don't depend on
// which worker or which order ran it. Imports only content and core's geometry; React-free, so the
// headless sim runs it in Node.
import {
  ATTACKS,
  G_HUNT,
  G_PATROL,
  G_TRAVEL,
  G_WANDER,
  KINDS,
  K_BANDITS,
  K_BEASTS,
  K_CARAVAN,
  K_SECT,
  MASK_CELL,
  NK,
  buildWorld,
  goalOfKind,
  type SpikeWorld,
} from './world.ts';

/** Hunters see prey this far. */
export const SIGHT = 400; // li
/** The meeting grid's cell, hashed into buckets so clearing it costs the near groups, not the map. */
const CELL = 200; // li
/** Two hostile groups this close meet. */
export const MEET_R = 100; // li
/** Days a real second at ×1 (a day is ten real seconds at Qi Condensation). */
export const DAYS_PER_SECOND = 0.1;
export const SIM_HZ = 60;
/** The coarse density grid far encounters roll against. */
const DENS_CELL = 5000;
const ENC_SCALE = 2;
const MAX_WORKERS = 8;
const PAIR_CAP = 4096;
export const RING = 64;
const RING_W = 6;

// ------------------------------------------------------------------- the shared layout

/** Int32 control block. */
export const C = {
  GEN: 0,
  DONE: 1,
  PHASE: 2,
  NW: 3,
  STOP: 4,
  NEAR: 5,
  TICK: 6,
  RING_HEAD: 7,
  /** The grid's bucket mask this tick (a power of two less one). */
  MASK: 15,
  /** Per worker pair counts start here. */
  PAIRS0: 16,
  SIZE: 16 + MAX_WORKERS,
} as const;

/** Float64 slots: inputs from the screen, then the readout. */
export const F = {
  NOW: 0,
  DT: 1,
  CAM_X: 2,
  CAM_Y: 3,
  /** Half the view's width and height in li. */
  CAM_HX: 4,
  CAM_HY: 5,
  SPEED: 6,
  PAUSED: 7,
  LOD_ON: 8,
  /** The near zone's largest half-width in li. */
  ZONE_CAP: 9,
  // the sim's readout (ms unless said)
  TICK_MEAN: 10,
  TICK_P95: 11,
  FAR_MS: 12,
  LOD_MS: 13,
  MOVE_MS: 14,
  GRID_MS: 15,
  MEET_MS: 16,
  NEAR: 17,
  ALIVE: 18,
  MEETINGS: 19,
  DEATHS: 20,
  FAR_ENCOUNTERS: 21,
  TICKS_PER_S: 22,
  TICK_MAX: 23,
  // the renderer's readout
  DRAW_MEAN: 30,
  DRAW_P95: 31,
  FRAME_MEAN: 32,
  FRAME_P95: 33,
  FRAME_MAX: 34,
  VISIBLE: 35,
  ZONE_X0: 40,
  ZONE_Y0: 41,
  ZONE_X1: 42,
  ZONE_Y1: 43,
  SIZE: 48,
} as const;

export const PH_MOVE = 1;
export const PH_MEET = 2;

export interface Spike {
  n: number;
  seed: number;
  world: SpikeWorld;
  buffer: ArrayBufferLike;
  ctrl: Int32Array;
  f: Float64Array;
  ring: Float32Array;
  x: Float32Array;
  y: Float32Array;
  fx: Float32Array;
  fy: Float32Array;
  tx: Float32Array;
  ty: Float32Array;
  hx: Float32Array;
  hy: Float32Array;
  speed: Float32Array;
  str: Float32Array;
  maxStr: Float32Array;
  t0: Float64Array;
  t1: Float64Array;
  cool: Float64Array;
  respawn: Float64Array;
  seq: Int32Array;
  chase: Int32Array;
  legs: Int32Array;
  near: Int32Array;
  cellStart: Int32Array;
  cellItems: Int32Array;
  pairs: Int32Array;
  kind: Uint8Array;
  goal: Uint8Array;
  lod: Uint8Array;
  alive: Uint8Array;
  buckets: number;
}

/** Leader-only scratch, not shared. */
interface Local {
  cursor: Int32Array;
  dens: Float32Array;
  densW: number;
  densH: number;
  densAt: number;
  cum: Float64Array;
  sectIdx: number[];
}
const locals = new WeakMap<Spike, Local>();

function bucketsFor(n: number): number {
  let b = 1024;
  while (b < n * 2) b *= 2;
  return b;
}

/** Kinds that fall on anyone: only they search the grid. */
const ATTACKER = new Uint8Array(NK);
for (let a = 0; a < NK; a++) for (let b = 0; b < NK; b++) if (ATTACKS[a * NK + b]) ATTACKER[a] = 1;

/** Lays the views out over one buffer; the same call attaches a worker to a buffer it was sent. */
function carve(buffer: ArrayBufferLike | null, n: number, shared: boolean) {
  const world = buildWorld();
  const cells = bucketsFor(n);
  const spec: [string, 'i32' | 'f64' | 'f32' | 'u8', number][] = [
    ['f', 'f64', F.SIZE],
    ['t0', 'f64', n],
    ['t1', 'f64', n],
    ['cool', 'f64', n],
    ['respawn', 'f64', n],
    ['ctrl', 'i32', C.SIZE],
    ['seq', 'i32', n],
    ['chase', 'i32', n],
    ['legs', 'i32', n],
    ['near', 'i32', n],
    ['cellStart', 'i32', cells + 1],
    ['cellItems', 'i32', n],
    ['pairs', 'i32', MAX_WORKERS * PAIR_CAP * 2],
    ['ring', 'f32', RING * RING_W],
    ['x', 'f32', n],
    ['y', 'f32', n],
    ['fx', 'f32', n],
    ['fy', 'f32', n],
    ['tx', 'f32', n],
    ['ty', 'f32', n],
    ['hx', 'f32', n],
    ['hy', 'f32', n],
    ['speed', 'f32', n],
    ['str', 'f32', n],
    ['maxStr', 'f32', n],
    ['kind', 'u8', n],
    ['goal', 'u8', n],
    ['lod', 'u8', n],
    ['alive', 'u8', n],
  ];
  const size = { i32: 4, f64: 8, f32: 4, u8: 1 };
  let bytes = 0;
  for (const [, t, len] of spec) bytes = Math.ceil(bytes / 8) * 8 + len * size[t];
  const buf = buffer ?? (shared ? new SharedArrayBuffer(bytes) : new ArrayBuffer(bytes));
  const views: Record<string, unknown> = {};
  let off = 0;
  for (const [name, t, len] of spec) {
    off = Math.ceil(off / 8) * 8;
    views[name] =
      t === 'i32'
        ? new Int32Array(buf, off, len)
        : t === 'f64'
          ? new Float64Array(buf, off, len)
          : t === 'f32'
            ? new Float32Array(buf, off, len)
            : new Uint8Array(buf, off, len);
    off += len * size[t];
  }
  return { ...(views as object), buffer: buf, world, buckets: cells, n } as Omit<Spike, 'seed'>;
}

/** Makes a world of n groups (shared: in a SharedArrayBuffer). */
export function createSpike(n: number, seed: number, shared = true): Spike {
  const s = { ...carve(null, n, shared), seed } as Spike;
  s.f[F.SPEED] = 8;
  s.f[F.LOD_ON] = 1;
  s.f[F.ZONE_CAP] = 20000;
  s.ctrl[C.NW] = 1;
  const pf = s.world.places.find((p) => p.name.startsWith('Pacified Fort')) ?? s.world.places[0]!;
  s.f[F.CAM_X] = pf.x;
  s.f[F.CAM_Y] = pf.y;
  s.f[F.CAM_HX] = 15000;
  s.f[F.CAM_HY] = 15000 * (1080 / 1920);
  for (let i = 0; i < n; i++) spawn(s, i, 0, true);
  return s;
}

/** A worker's view of a world another thread made. */
export function attachSpike(buffer: ArrayBufferLike, n: number, seed: number): Spike {
  return { ...carve(buffer, n, true), seed } as Spike;
}

function local(s: Spike): Local {
  let l = locals.get(s);
  if (!l) {
    const [x0, y0, x1, y1] = s.world.bbox;
    const densW = Math.ceil((x1 - x0) / DENS_CELL) + 1;
    const densH = Math.ceil((y1 - y0) / DENS_CELL) + 1;
    const cum = new Float64Array(s.world.places.length);
    let acc = 0;
    s.world.places.forEach((p, k) => (cum[k] = acc += p.weight));
    l = {
      cursor: new Int32Array(s.buckets + 1),
      dens: new Float32Array(densW * densH * NK),
      densW,
      densH,
      densAt: -1,
      cum,
      sectIdx: s.world.places.flatMap((p, k) => (p.sect ? [k] : [])),
    };
    locals.set(s, l);
  }
  return l;
}

// ------------------------------------------------------------------- rolls

function fmix(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Group i's next roll in [0, 1): its own stream, whatever thread or order runs it. */
function rnd(s: Spike, i: number): number {
  const k = s.seq[i]!++;
  return (
    fmix(s.seed ^ fmix(i * 0x9e3779b1 + 0x632be5ab) ^ Math.imul(k + 1, 0x27d4eb2d)) / 4294967296
  );
}

function pickPlace(s: Spike, i: number, nearX: number, nearY: number, maxD: number): number {
  const l = local(s);
  const places = s.world.places;
  const total = l.cum[l.cum.length - 1]!;
  let best = 0;
  for (let tries = 0; tries < 10; tries++) {
    const r = rnd(s, i) * total;
    let lo = 0;
    let hi = l.cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (l.cum[mid]! < r) lo = mid + 1;
      else hi = mid;
    }
    best = lo;
    const p = places[lo]!;
    const d = Math.hypot(p.x - nearX, p.y - nearY);
    if (d < maxD && d > 500) break;
  }
  return best;
}

function onLand(s: Spike, x: number, y: number): boolean {
  const w = s.world;
  const i = Math.floor((x - w.bbox[0]) / MASK_CELL);
  const j = Math.floor((y - w.bbox[1]) / MASK_CELL);
  return i >= 0 && j >= 0 && i < w.maskW && j < w.maskH && w.mask[j * w.maskW + i] === 1;
}

/** A point on land within r of (cx, cy), written to out; (cx, cy) itself if none turns up. */
const pt = new Float64Array(2);
function landPoint(s: Spike, i: number, cx: number, cy: number, r: number): Float64Array {
  for (let tries = 0; tries < 8; tries++) {
    const a = rnd(s, i) * Math.PI * 2;
    const d = Math.sqrt(rnd(s, i)) * r;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    if (onLand(s, x, y)) {
      pt[0] = x;
      pt[1] = y;
      return pt;
    }
  }
  pt[0] = cx;
  pt[1] = cy;
  return pt;
}

// ------------------------------------------------------------------- legs and meetings

/** Group i picks its next target by its goal, leaving at time t from where it stands. */
function nextLeg(s: Spike, i: number, t: number) {
  const x = s.x[i]!;
  const y = s.y[i]!;
  const k = s.kind[i]!;
  const g = s.goal[i]!;
  let tx = x;
  let ty = y;
  if (g === G_TRAVEL) {
    const l = local(s);
    let p;
    if (k === K_SECT && l.sectIdx.length > 1) {
      p = s.world.places[l.sectIdx[Math.floor(rnd(s, i) * l.sectIdx.length)]!]!;
    } else {
      p = s.world.places[pickPlace(s, i, x, y, 25000)]!;
    }
    // A town is li across: arrivals spread over it rather than stacking on one point.
    const q = landPoint(s, i, p.x, p.y, 400);
    tx = q[0]!;
    ty = q[1]!;
  } else if (g === G_PATROL) {
    if (s.legs[i]! % 5 === 4) {
      tx = s.hx[i]!;
      ty = s.hy[i]!;
    } else {
      const q = landPoint(s, i, s.hx[i]!, s.hy[i]!, 3000);
      tx = q[0]!;
      ty = q[1]!;
    }
  } else if (g === G_HUNT) {
    const q = landPoint(s, i, s.hx[i]!, s.hy[i]!, 6000);
    tx = q[0]!;
    ty = q[1]!;
  } else if (g === G_WANDER) {
    const q = landPoint(s, i, x, y, 12000);
    tx = q[0]!;
    ty = q[1]!;
  }
  s.fx[i] = x;
  s.fy[i] = y;
  s.tx[i] = tx;
  s.ty[i] = ty;
  s.t0[i] = t;
  s.t1[i] = t + Math.max(0.05, Math.hypot(tx - x, ty - y) / s.speed[i]!);
  s.legs[i]!++;
}

/** Brings group i to life at its home (at time t); first: the world's start, mid-leg. */
function spawn(s: Spike, i: number, t: number, first: boolean) {
  if (first) {
    const r = fmix(s.seed ^ fmix(i + 1)) / 4294967296;
    let k = 0;
    let acc = 0;
    for (; k < NK - 1; k++) if (r < (acc += KINDS[k]!.share)) break;
    s.kind[i] = k;
    s.goal[i] = goalOfKind(k);
    s.speed[i] = KINDS[k]!.speed * (0.8 + 0.4 * rnd(s, i));
    s.maxStr[i] = KINDS[k]!.str * (0.7 + 0.6 * rnd(s, i));
    s.chase[i] = -1;
    let hx: number;
    let hy: number;
    if (k === K_BEASTS) {
      // Beasts den anywhere in the region's wilds: a random land cell, and a spot inside it.
      const w = s.world;
      const cell = w.landCells[Math.floor(rnd(s, i) * w.landCells.length)]!;
      hx = w.bbox[0] + ((cell % w.maskW) + rnd(s, i)) * MASK_CELL;
      hy = w.bbox[1] + (Math.floor(cell / w.maskW) + rnd(s, i)) * MASK_CELL;
    } else {
      const p = s.world.places[pickPlace(s, i, 0, 0, Infinity)]!;
      const q = landPoint(s, i, p.x, p.y, k === K_BANDITS ? 5000 : 800);
      hx = q[0]!;
      hy = q[1]!;
    }
    s.hx[i] = hx;
    s.hy[i] = hy;
  }
  s.x[i] = s.hx[i]!;
  s.y[i] = s.hy[i]!;
  s.str[i] = s.maxStr[i]!;
  s.alive[i] = 1;
  s.lod[i] = 0;
  s.cool[i] = t;
  nextLeg(s, i, t);
  if (first) {
    // Start everyone partway along a leg, so the map doesn't open with everyone at home.
    const dur = s.t1[i]! - s.t0[i]!;
    const back = rnd(s, i) * dur;
    s.t0[i] = t - back;
    s.t1[i] = s.t0[i]! + dur;
  }
}

function die(s: Spike, i: number, t: number) {
  s.alive[i] = 0;
  s.lod[i] = 0;
  s.chase[i] = -1;
  s.respawn[i] = t + 20 + 40 * rnd(s, i);
  s.f[F.DEATHS]!++;
}

function record(s: Spike, x: number, y: number, t: number, a: number, b: number, dead: number) {
  const h = s.ctrl[C.RING_HEAD]! % RING;
  const o = h * RING_W;
  s.ring[o] = x;
  s.ring[o + 1] = y;
  s.ring[o + 2] = t;
  s.ring[o + 3] = a;
  s.ring[o + 4] = b;
  s.ring[o + 5] = dead;
  s.ctrl[C.RING_HEAD] = h + 1;
}

/**
 * The stub meeting rule: each side rolls its strength by half to one and a half; the loser keeps
 * up to 30% (gone below 1), the winner gives up to 20%; bandits who rob a caravan grow by one.
 * b < 0 is a far encounter's virtual foe of kind -b-1.
 */
function resolve(s: Spike, a: number, b: number, t: number) {
  const virtual = b < 0;
  const kb = virtual ? -b - 1 : s.kind[b]!;
  const ka = s.kind[a]!;
  const sb = virtual ? KINDS[kb]!.str * (0.7 + 0.6 * rnd(s, a)) : s.str[b]!;
  const ra = s.str[a]! * (0.5 + rnd(s, a));
  const rb = sb * (0.5 + (virtual ? rnd(s, a) : rnd(s, b)));
  const aWins = ra >= rb;
  let dead = 0;
  const hurt = (i: number, win: boolean, beat: number) => {
    if (win) {
      s.str[i] = s.str[i]! * (0.8 + 0.2 * rnd(s, i));
      if (s.kind[i] === K_BANDITS && beat === K_CARAVAN) {
        s.str[i] = Math.min(s.maxStr[i]! * 1.5, s.str[i]! + 1);
      }
    } else {
      s.str[i] = s.str[i]! * 0.3 * rnd(s, i);
      if (s.str[i]! < 1) {
        die(s, i, t);
        dead = 1;
      }
    }
    s.cool[i] = t + 0.5;
    s.chase[i] = -1;
  };
  hurt(a, aWins, kb);
  if (!virtual) hurt(b, !aWins, ka);
  s.f[F.MEETINGS]!++;
  if (virtual) s.f[F.FAR_ENCOUNTERS]!++;
  else record(s, s.x[a]!, s.y[a]!, t, ka, kb, dead);
}

function hostile(ka: number, kb: number): boolean {
  return ATTACKS[ka * NK + kb] === 1 || ATTACKS[kb * NK + ka] === 1;
}

// ------------------------------------------------------------------- far: scheduled legs

function rebuildDensity(s: Spike, t: number) {
  const l = local(s);
  l.dens.fill(0);
  const [x0, y0] = s.world.bbox;
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i]) continue;
    const px = posX(s, i, t);
    const py = posY(s, i, t);
    const ci = Math.min(l.densW - 1, Math.max(0, Math.floor((px - x0) / DENS_CELL)));
    const cj = Math.min(l.densH - 1, Math.max(0, Math.floor((py - y0) / DENS_CELL)));
    l.dens[(cj * l.densW + ci) * NK + s.kind[i]!]!++;
  }
  l.densAt = t;
}

/** A far leg's coarse encounter: a Poisson roll against the hostile groups' density round it. */
function farEncounter(s: Spike, i: number, t: number) {
  const l = local(s);
  const len = Math.hypot(s.tx[i]! - s.fx[i]!, s.ty[i]! - s.fy[i]!);
  if (len < 1) return;
  const mx = (s.tx[i]! + s.fx[i]!) / 2;
  const my = (s.ty[i]! + s.fy[i]!) / 2;
  const [x0, y0] = s.world.bbox;
  const ci = Math.min(l.densW - 1, Math.max(0, Math.floor((mx - x0) / DENS_CELL)));
  const cj = Math.min(l.densH - 1, Math.max(0, Math.floor((my - y0) / DENS_CELL)));
  const o = (cj * l.densW + ci) * NK;
  const ka = s.kind[i]!;
  const swept = (len * 2 * MEET_R * ENC_SCALE) / (DENS_CELL * DENS_CELL);
  let lambda = 0;
  for (let k = 0; k < NK; k++) if (hostile(ka, k)) lambda += l.dens[o + k]! * swept;
  if (lambda <= 0 || rnd(s, i) >= 1 - Math.exp(-lambda)) return;
  let r = rnd(s, i) * lambda;
  for (let k = 0; k < NK; k++) {
    if (!hostile(ka, k)) continue;
    r -= l.dens[o + k]! * swept;
    if (r <= 0) {
      resolve(s, i, -k - 1, t);
      return;
    }
  }
}

/** Runs far group i's legs, arrivals and respawns up to time `until`. Returns legs run. */
function advanceFar(s: Spike, i: number, until: number): number {
  let n = 0;
  for (let guard = 0; guard < 64; guard++) {
    if (!s.alive[i]) {
      if (s.respawn[i]! > until) return n;
      spawn(s, i, s.respawn[i]!, false);
      continue;
    }
    const t1 = s.t1[i]!;
    if (t1 > until) return n;
    const dt = t1 - s.t0[i]!;
    s.x[i] = s.tx[i]!;
    s.y[i] = s.ty[i]!;
    s.str[i] = Math.min(s.maxStr[i]!, s.str[i]! + s.maxStr[i]! * 0.05 * dt);
    farEncounter(s, i, t1);
    if (s.alive[i]) nextLeg(s, i, t1);
    n++;
  }
  return n;
}

export function posX(s: Spike, i: number, t: number): number {
  if (s.lod[i]) return s.x[i]!;
  const t0 = s.t0[i]!;
  const d = s.t1[i]! - t0;
  const u = d <= 0 ? 1 : Math.min(1, Math.max(0, (t - t0) / d));
  return s.fx[i]! + (s.tx[i]! - s.fx[i]!) * u;
}

export function posY(s: Spike, i: number, t: number): number {
  if (s.lod[i]) return s.y[i]!;
  const t0 = s.t0[i]!;
  const d = s.t1[i]! - t0;
  const u = d <= 0 ? 1 : Math.min(1, Math.max(0, (t - t0) / d));
  return s.fy[i]! + (s.ty[i]! - s.fy[i]!) * u;
}

function farPass(s: Spike, now: number) {
  const l = local(s);
  if (l.densAt < 0 || now - l.densAt >= 1) rebuildDensity(s, now);
  const lod = s.lod;
  const alive = s.alive;
  const t1 = s.t1;
  const respawn = s.respawn;
  for (let i = 0; i < s.n; i++) {
    if (lod[i]) continue;
    if (alive[i] ? t1[i]! <= now : respawn[i]! <= now) advanceFar(s, i, now);
  }
}

// ------------------------------------------------------------------- levels of detail

/** Promotes far groups inside the zone round the camera to full ticks, demotes the rest. */
export function lodPass(s: Spike, now: number) {
  const f = s.f;
  const all = f[F.LOD_ON] === 0;
  const cap = f[F.ZONE_CAP]!;
  const hx = Math.min(f[F.CAM_HX]! * 1.15, cap);
  const hy = Math.min(f[F.CAM_HY]! * 1.15, cap);
  const zx0 = all ? -Infinity : f[F.CAM_X]! - hx;
  const zx1 = all ? Infinity : f[F.CAM_X]! + hx;
  const zy0 = all ? -Infinity : f[F.CAM_Y]! - hy;
  const zy1 = all ? Infinity : f[F.CAM_Y]! + hy;
  f[F.ZONE_X0] = zx0;
  f[F.ZONE_Y0] = zy0;
  f[F.ZONE_X1] = zx1;
  f[F.ZONE_Y1] = zy1;
  let n = 0;
  let alive = 0;
  for (let i = 0; i < s.n; i++) {
    if (!s.alive[i]) continue;
    alive++;
    const px = posX(s, i, now);
    const py = posY(s, i, now);
    const inside = px >= zx0 && px <= zx1 && py >= zy0 && py <= zy1;
    if (s.lod[i]) {
      if (!inside) {
        // Demote: the leg from here to the same target, arriving at its own speed.
        s.fx[i] = px;
        s.fy[i] = py;
        s.t0[i] = now;
        s.t1[i] = now + Math.max(0.05, Math.hypot(s.tx[i]! - px, s.ty[i]! - py) / s.speed[i]!);
        s.chase[i] = -1;
        s.lod[i] = 0;
        continue;
      }
    } else {
      if (!inside) continue;
      s.x[i] = px;
      s.y[i] = py;
      s.lod[i] = 1;
    }
    s.near[n++] = i;
  }
  s.ctrl[C.NEAR] = n;
  f[F.NEAR] = n;
  f[F.ALIVE] = alive;
}

// ------------------------------------------------------------------- near: full ticks

function bucket(ci: number, cj: number, mask: number): number {
  return (Math.imul(ci, 73856093) ^ Math.imul(cj, 19349663)) & mask;
}

function cellOf(x: number, y: number, mask: number): number {
  return bucket(Math.floor(x / CELL), Math.floor(y / CELL), mask);
}

/** Moves near groups [a, b) of the near list one tick of dt days. */
function moveRange(s: Spike, a: number, b: number, now: number, dt: number) {
  const { x, y, tx, ty, chase, alive, lod, speed, near } = s;
  for (let k = a; k < b; k++) {
    const i = near[k]!;
    if (!alive[i] || !lod[i]) continue;
    let gx = tx[i]!;
    let gy = ty[i]!;
    const c = chase[i]!;
    let pace = 1;
    if (c >= 0) {
      if (alive[c] && lod[c]) {
        gx = x[c]!;
        gy = y[c]!;
        pace = 1.3;
      } else chase[i] = -1;
    }
    const dx = gx - x[i]!;
    const dy = gy - y[i]!;
    const d = Math.sqrt(dx * dx + dy * dy);
    const step = speed[i]! * dt * pace;
    if (d <= step) {
      x[i] = gx;
      y[i] = gy;
      if (chase[i]! < 0) {
        s.str[i] = Math.min(s.maxStr[i]!, s.str[i]! + s.maxStr[i]! * 0.05 * (now - s.t0[i]!));
        nextLeg(s, i, now);
      }
    } else {
      x[i] = x[i]! + (dx / d) * step;
      y[i] = y[i]! + (dy / d) * step;
    }
  }
}

/** Rebuilds the grid over the near groups: a counting sort by cell, nothing allocated. */
function buildGrid(s: Spike) {
  const l = local(s);
  const n = s.ctrl[C.NEAR]!;
  const nb = Math.min(s.buckets, bucketsFor(n));
  const mask = nb - 1;
  s.ctrl[C.MASK] = mask;
  const start = s.cellStart.subarray(0, nb + 1);
  start.fill(0);
  for (let k = 0; k < n; k++) {
    const i = s.near[k]!;
    if (s.alive[i]) start[cellOf(s.x[i]!, s.y[i]!, mask) + 1]!++;
  }
  for (let c = 1; c <= nb; c++) start[c] = start[c]! + start[c - 1]!;
  l.cursor.set(start);
  for (let k = 0; k < n; k++) {
    const i = s.near[k]!;
    if (s.alive[i]) s.cellItems[l.cursor[cellOf(s.x[i]!, s.y[i]!, mask)]!++] = i;
  }
}

/**
 * For near groups [a, b), only those that fall on someone search: every eighth tick (staggered)
 * a free one looks across its sight for the nearest prey to chase, and every tick it writes each
 * prey closer than MEET_R to worker w's pair list (a pair that fall on each other, once, from the
 * lower index). Hashed buckets can repeat a candidate; resolvePairs' cooldown check drops repeats.
 */
function meetRange(s: Spike, w: number, a: number, b: number, now: number, tick: number) {
  const { x, y, kind, alive, cool, near, cellStart, cellItems, chase } = s;
  const mask = s.ctrl[C.MASK]!;
  const base = w * PAIR_CAP * 2;
  let np = 0;
  const m2 = MEET_R * MEET_R;
  const reachCells = Math.ceil(SIGHT / CELL);
  for (let k = a; k < b; k++) {
    const i = near[k]!;
    const ki = kind[i]!;
    if (!alive[i] || !ATTACKER[ki]) continue;
    const xi = x[i]!;
    const yi = y[i]!;
    const ci = Math.floor(xi / CELL);
    const cj = Math.floor(yi / CELL);
    const free = cool[i]! <= now;
    const look = free && (tick + i) % 8 === 0 && chase[i]! < 0;
    const r = look ? reachCells : 1;
    let best = -1;
    let bestD = SIGHT * SIGHT;
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        const cell = bucket(ci + di, cj + dj, mask);
        for (let q = cellStart[cell]!; q < cellStart[cell + 1]!; q++) {
          const j = cellItems[q]!;
          const kj = kind[j]!;
          if (ATTACKS[ki * NK + kj] !== 1 || j === i) continue;
          const dx = x[j]! - xi;
          const dy = y[j]! - yi;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD && look && cool[j]! <= now) {
            best = j;
            bestD = d2;
          }
          if (d2 < m2 && free && cool[j]! <= now && np < PAIR_CAP) {
            if (ATTACKS[kj * NK + ki] === 1 && j < i) continue;
            s.pairs[base + np * 2] = i;
            s.pairs[base + np * 2 + 1] = j;
            np++;
          }
        }
      }
    }
    if (best >= 0) chase[i] = best;
  }
  s.ctrl[C.PAIRS0 + w] = np;
}

function resolvePairs(s: Spike, now: number, nw: number) {
  for (let w = 0; w < nw; w++) {
    const np = s.ctrl[C.PAIRS0 + w]!;
    const base = w * PAIR_CAP * 2;
    for (let p = 0; p < np; p++) {
      const a = s.pairs[base + p * 2]!;
      const b = s.pairs[base + p * 2 + 1]!;
      if (!s.alive[a] || !s.alive[b] || s.cool[a]! > now || s.cool[b]! > now) continue;
      // The attacker leads, so its kind's loot rule reads right.
      if (ATTACKS[s.kind[a]! * NK + s.kind[b]!]) resolve(s, a, b, now);
      else resolve(s, b, a, now);
    }
  }
}

/** One worker's share of a phase (worker 0 is the leader). */
export function runShare(s: Spike, w: number, phase: number) {
  const nw = s.ctrl[C.NW]!;
  const n = s.ctrl[C.NEAR]!;
  const a = Math.floor((n * w) / nw);
  const b = Math.floor((n * (w + 1)) / nw);
  const now = s.f[F.NOW]!;
  if (phase === PH_MOVE) moveRange(s, a, b, now, s.f[F.DT]!);
  else if (phase === PH_MEET) meetRange(s, w, a, b, now, s.ctrl[C.TICK]!);
}

/** A helper worker's loop (startGen: GEN when the leader made it): wait for a phase, run its share, report, until told to stop. */
export function helperLoop(s: Spike, w: number, startGen: number) {
  const ctrl = s.ctrl;
  let gen = startGen;
  for (;;) {
    Atomics.wait(ctrl, C.GEN, gen);
    gen = Atomics.load(ctrl, C.GEN);
    if (Atomics.load(ctrl, C.STOP)) return;
    runShare(s, w, Atomics.load(ctrl, C.PHASE));
    Atomics.add(ctrl, C.DONE, 1);
    Atomics.notify(ctrl, C.DONE);
  }
}

function runPhase(s: Spike, phase: number) {
  const ctrl = s.ctrl;
  const nw = ctrl[C.NW]!;
  if (nw > 1) {
    Atomics.store(ctrl, C.DONE, 0);
    Atomics.store(ctrl, C.PHASE, phase);
    Atomics.add(ctrl, C.GEN, 1);
    Atomics.notify(ctrl, C.GEN);
  }
  runShare(s, 0, phase);
  if (nw > 1) {
    let d;
    while ((d = Atomics.load(ctrl, C.DONE)) < nw - 1) Atomics.wait(ctrl, C.DONE, d);
  }
}

export function stopHelpers(s: Spike) {
  Atomics.store(s.ctrl, C.STOP, 1);
  Atomics.add(s.ctrl, C.GEN, 1);
  Atomics.notify(s.ctrl, C.GEN);
}

export interface TickTimes {
  far: number;
  lod: number;
  move: number;
  grid: number;
  meet: number;
  total: number;
}

const lastCam = new WeakMap<Spike, string>();

/** One tick of dt days, on the leader. `clock` is the caller's ms clock. */
export function tick(s: Spike, dt: number, clock: () => number, out: TickTimes) {
  const f = s.f;
  const ta = clock();
  const now = f[F.NOW]! + dt;
  f[F.NOW] = now;
  f[F.DT] = dt;
  const t = s.ctrl[C.TICK]!;
  s.ctrl[C.TICK] = t + 1;
  farPass(s, now);
  const tb = clock();
  const cam = `${f[F.CAM_X]},${f[F.CAM_Y]},${f[F.CAM_HX]},${f[F.LOD_ON]},${f[F.ZONE_CAP]}`;
  if (t % 30 === 0 || lastCam.get(s) !== cam) {
    lastCam.set(s, cam);
    lodPass(s, now);
  }
  const tc = clock();
  runPhase(s, PH_MOVE);
  const td = clock();
  buildGrid(s);
  const te = clock();
  runPhase(s, PH_MEET);
  resolvePairs(s, now, s.ctrl[C.NW]!);
  const tf = clock();
  out.far = tb - ta;
  out.lod = tc - tb;
  out.move = td - tc;
  out.grid = te - td;
  out.meet = tf - te;
  out.total = tf - ta;
}

export interface CatchUp {
  ms: number;
  legs: number;
  encounters: number;
  deaths: number;
}

/** Time away: every group runs as far legs, in ten-day chunks, for `days` days. */
export function catchUp(s: Spike, days: number, clock: () => number): CatchUp {
  const start = clock();
  const f = s.f;
  const now0 = f[F.NOW]!;
  // Everyone drops to scheduled travel; the next lodPass promotes the zone again.
  for (let i = 0; i < s.n; i++) {
    if (!s.lod[i]) continue;
    const px = s.x[i]!;
    const py = s.y[i]!;
    s.fx[i] = px;
    s.fy[i] = py;
    s.t0[i] = now0;
    s.t1[i] = now0 + Math.max(0.05, Math.hypot(s.tx[i]! - px, s.ty[i]! - py) / s.speed[i]!);
    s.chase[i] = -1;
    s.lod[i] = 0;
  }
  const enc0 = f[F.FAR_ENCOUNTERS]!;
  const dead0 = f[F.DEATHS]!;
  let legs = 0;
  const end = now0 + days;
  for (let t = now0; t < end;) {
    const until = Math.min(end, t + 10);
    rebuildDensity(s, t);
    for (let i = 0; i < s.n; i++) legs += advanceFar(s, i, until);
    t = until;
  }
  f[F.NOW] = end;
  lodPass(s, end);
  return {
    ms: clock() - start,
    legs,
    encounters: f[F.FAR_ENCOUNTERS]! - enc0,
    deaths: f[F.DEATHS]! - dead0,
  };
}

/** A rolling window of samples: mean, 95th percentile and worst. */
export class Samples {
  private readonly buf: Float64Array;
  private readonly sorted: Float64Array;
  private n = 0;
  private i = 0;
  constructor(size = 240) {
    this.buf = new Float64Array(size);
    this.sorted = new Float64Array(size);
  }
  push(v: number) {
    this.buf[this.i] = v;
    this.i = (this.i + 1) % this.buf.length;
    this.n = Math.min(this.n + 1, this.buf.length);
  }
  stats(): { mean: number; p95: number; max: number } {
    if (this.n === 0) return { mean: 0, p95: 0, max: 0 };
    let sum = 0;
    for (let k = 0; k < this.n; k++) {
      this.sorted[k] = this.buf[k]!;
      sum += this.buf[k]!;
    }
    const view = this.sorted.subarray(0, this.n).sort();
    return {
      mean: sum / this.n,
      p95: view[Math.floor(this.n * 0.95)] ?? 0,
      max: view[this.n - 1] ?? 0,
    };
  }
}

export { RING_W };
