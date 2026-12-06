// The canyon laid out as terrace bands (a study, docs/mockups/r5-10-terraces.md): the way terrain tools get banded
// ledges (Gaea's Terrace and FractalTerraces, World Machine's Terrace, Houdini's HeightField Terrace) is to take one
// smooth, low-frequency height field, warp it (Quilez's domain warping) and cut it into steps. Every ledge is then a
// contour of the same field, so the bands run roughly parallel and wander together, as in the painted arena.
//
// Here the field is the distance north of a wandering floor: the floor is open ground across the arena's width, the
// north side climbs in `bands` steps a tier each (each band's depth rolled, with its own small wobble, so bands pinch
// and now and then merge into a taller wall), and the south side rises as a rolling upland that is a slope, not a
// tier. A handful of breakable stumps stand on the floor. Rolls from its own stream, keyed by the seed. No React, no
// network.
import { Rng, hashSeed } from '../rng.ts';
import type { KitMesa } from './kit.ts';

export interface TerraceShape {
  /** Terrace bands north of the floor, and the metres of the first's ledge to the last's (each band rolls in that). */
  bands: number;
  ledge: readonly [number, number];
  /** Each band's wall, metres (rolled, then rounded to whole tiers, at least one). */
  wall: readonly [number, number];
  /** How much each ledge line wobbles on its own (metres), over what length (metres). */
  wobble: number;
  wobbleLength: number;
  /** The floor's depth, a fraction of the arena's, and how far its middle line wanders (metres). */
  floor: number;
  wander: number;
  /** The domain warp: metres, and the length of its waves. */
  warp: number;
  warpLength: number;
  /** The upland: its height (metres), the run of its rise (metres), how far its foot scallops (metres), its roll. */
  upland: number;
  rise: number;
  scallop: number;
  roll: number;
  /** Stumps on the floor: how many (rolled between), their radius (metres) and tiers. */
  stumps: readonly [number, number];
  stumpRadius: readonly [number, number];
  stumpTiers: readonly [number, number];
}

export interface TerraceLayout {
  /** The rock that never breaks (the bands), metres; 0 where none. */
  solidAt: (x: number, y: number) => number;
  /** The upland's height (metres), a slope; 0 where none. */
  uplandAt: (x: number, y: number) => number;
  /** The stumps, breakable. */
  mesas: KitMesa[];
  /** Where the floor's middle line is at x (for tests and the view). */
  floorAt: (x: number) => number;
}

/** A smooth seeded value noise in 2D, about −1 to 1. */
function noise2(salt: number) {
  const v = (i: number, j: number) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ salt;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
  };
  return (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const tx = x - ix;
    const ty = y - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = v(ix, iy) * (1 - sx) + v(ix + 1, iy) * sx;
    const b = v(ix, iy + 1) * (1 - sx) + v(ix + 1, iy + 1) * sx;
    return a * (1 - sy) + b * sy;
  };
}

/** Three octaves of a noise, about −1 to 1. */
function fbm(n: (x: number, y: number) => number) {
  return (x: number, y: number) => (n(x, y) + 0.5 * n(x * 2.03 + 17, y * 2.03 - 9) + 0.25 * n(x * 4.1 - 5, y * 4.1 + 31)) / 1.75;
}

const smooth = (a: number, b: number, t: number) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/**
 * Lays out a canyon of half width `half` as terrace bands from the seed, the bands `tier` metres a step, keeping clear
 * the fighters' starts.
 */
export function terraceLayout(
  seed: number,
  half: number,
  tier: number,
  s: TerraceShape,
  starts: readonly (readonly [number, number])[] = [],
): TerraceLayout {
  const salt = hashSeed(`realtime/terraces/${seed >>> 0}`) | 0;
  const rng = new Rng(salt);
  const warpX = fbm(noise2(salt ^ 0x1111));
  const warpY = fbm(noise2(salt ^ 0x2222));
  const wanderN = fbm(noise2(salt ^ 0x3333));
  const scallopN = noise2(salt ^ 0x4444);
  const rollN = fbm(noise2(salt ^ 0x5555));
  const F = s.floor * 2 * half;
  // each band's depth, and its own wobble
  const depth = Array.from({ length: s.bands }, (_, k) => {
    const t = s.bands > 1 ? k / (s.bands - 1) : 0;
    return s.ledge[0] + (s.ledge[1] - s.ledge[0]) * t * (0.6 + 0.8 * rng.next());
  });
  const walls = Array.from({ length: s.bands }, () =>
    Math.max(1, Math.round((s.wall[0] + rng.next() * (s.wall[1] - s.wall[0])) / tier)),
  );
  const heightOf = (k: number) => walls.slice(0, k).reduce((a, b) => a + b, 0) * tier;
  // (a long wobble and a short one, the short giving the notches and noses a ledge has every few metres)
  const wob = Array.from({ length: s.bands + 1 }, (_, k) => {
    const n = noise2(salt ^ (0x6000 + k * 97));
    return (x: number) => s.wobble * (n(x / s.wobbleLength, k * 3.7) + 0.45 * n(x / (s.wobbleLength * 0.3) + 40, k * 3.7 + 11));
  });

  const floorAt = (x: number) => s.wander * wanderN(x / 90, 0.5);
  /** The warped distance south of the floor's middle line. */
  const v = (x: number, y: number) => {
    const wx = x + s.warp * warpX(x / s.warpLength, y / s.warpLength);
    const wy = y + s.warp * warpY(x / s.warpLength + 7.1, y / s.warpLength - 3.3);
    return wy - floorAt(wx);
  };
  const solidAt = (x: number, y: number) => {
    // metres north of the floor's north edge
    const d = -F / 2 - v(x, y);
    // the floor's north edge wobbles too, so it isn't a clean curve; each ledge after it is its band's depth plus
    // its own wobble, never less than nothing (two lines meeting are one taller wall)
    let edge = wob[0]!(x);
    if (d < edge) return 0;
    for (let k = 1; k < s.bands; k++) {
      edge += Math.max(0, depth[k - 1]! + wob[k]!(x));
      if (d < edge) return heightOf(k);
    }
    return heightOf(s.bands);
  };
  const uplandAt = (x: number, y: number) => {
    // (its foot runs out in spurs toward the floor, as the painting's does)
    const u = v(x, y) - F / 2 + s.scallop * (1 - 2 * Math.abs(scallopN(x / 26, 0.3)));
    if (u <= 0) return 0;
    const h = s.upland * smooth(0, s.rise, u) * (1 + s.roll * rollN(x / 30, y / 30));
    return Math.max(0, h);
  };

  // the stumps: a handful on the floor, spaced apart and clear of the starts
  const mesas: KitMesa[] = [];
  const want = s.stumps[0] + Math.floor(rng.next() * (s.stumps[1] - s.stumps[0] + 1));
  const placed: [number, number][] = [];
  for (let tries = 0; tries < 200 && placed.length < want; tries++) {
    const x = (rng.next() * 2 - 1) * (half - 12);
    const y = floorAt(x) + (rng.next() * 2 - 1) * (F / 2 - 8);
    const r = s.stumpRadius[0] + rng.next() * (s.stumpRadius[1] - s.stumpRadius[0]);
    const tiers = s.stumpTiers[0] + Math.floor(rng.next() * (s.stumpTiers[1] - s.stumpTiers[0] + 1));
    if (solidAt(x, y) > 0 || uplandAt(x, y) > 0) continue;
    if (starts.some(([sx, sy]) => Math.hypot(x - sx, y - sy) < r + 8)) continue;
    if (placed.some(([px, py]) => Math.hypot(x - px, y - py) < 20)) continue;
    placed.push([x, y]);
    const h = tiers * tier;
    mesas.push({
      top: h,
      box: [x - r - 1, y - r - 1, x + r + 1, y + r + 1],
      at: (px, py) => (Math.hypot(px - x, py - y) <= r ? h : NaN),
    });
  }
  return { solidAt, uplandAt, mesas, floorAt };
}
