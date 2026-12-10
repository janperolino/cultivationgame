// The terrain study's plan (docs/mockups/terrain-gen-study.md, 2026-12-09): the big shape first, from a layout of
// data (content/realtimeHybrid.ts RtPlan), the ground carved from it after, and the rock laid by where it is against
// it (hybrid.ts). Lays out a planned ground's floor (one layout, picked, mirrored and jittered by the seed, the
// fighters' starts joined to it), answers how far a point stands from the floor's edge, which wall section it is in,
// and how high each step stands there. Each roll from its own stream. No React, no network.
import { Rng, hashSeed } from '../rng.ts';
import type { RtPlan, RtRange, RtSection } from '../../content/realtimeHybrid.ts';

/** A smooth value noise in about 0 to 1, from a salt, at (x, y) in its own units. */
export function noise(salt: number, x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const v = (a: number, b: number) => hash01(salt, ix + a, iy + b);
  return (v(0, 0) * (1 - sx) + v(1, 0) * sx) * (1 - sy) + (v(0, 1) * (1 - sx) + v(1, 1) * sx) * sy;
}

/** A hash of a lattice point to [0, 1), from a salt. */
function hash01(salt: number, i: number, j: number): number {
  let h = Math.imul(i ^ salt, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const roll = (rng: Rng, r: RtRange) => r[0] + (r[1] - r[0]) * rng.next();

/** A smooth minimum: two shapes' distances joined with a fillet `k` metres across, not a crease. */
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};

/** How far p is from the segment a→b. */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

/** The nearest point on the segment a→b to p, and how far. */
function onSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  const x = ax + dx * t;
  const y = ay + dy * t;
  return { x, y, d: Math.hypot(px - x, py - y) };
}

/** Where a point stands against the plan: metres from the floor's edge (its section's push in), and its section. */
export interface RtWallAt {
  /** Metres from the floor's edge, pushed by its section (negative on the floor). */
  d: number;
  /** Its section, and how much of a ramp it is (0 none, 1 wholly; blended over a section's edge). */
  kind: RtSection;
  ramp: number;
  /** The metres the steps climb over here (the plan's climb, or a ramp's run). */
  run: number;
}

export interface RtFloorPlan {
  /** The layout picked, and whether it was mirrored east to west. */
  layout: string;
  mirror: boolean;
  /** Where a point stands against the floor and its wall's section. */
  wall: (x: number, y: number) => RtWallAt;
  /** Metres from the floor's edge each step's face stands at (the first at 0). */
  faces: number[];
  /** A step's height at a point: its own, swelling and sinking along its wall. */
  highAt: (k: number, x: number, y: number) => number;
  /** The ground's rise over the rolling ground at a point: every step it is past, each over its climb. */
  rise: (x: number, y: number) => number;
  /** The landmarks' spots (metres), as laid. */
  marks: [number, number][];
}

/** A planned ground's floor, steps and sections (RtPlan), for an arena whose map's half width is `half`. */
export function planOf(
  plan: RtPlan,
  seed: number,
  half: number,
  starts: readonly (readonly [number, number])[],
): RtFloorPlan {
  const R = half / 1.15;
  const base = `realtime/hybrid/${seed >>> 0}/plan`;
  const rng = new Rng(hashSeed(base));
  // the layout: one of the plan's, by weight
  const sum = plan.layouts.reduce((a, l) => a + l.weight, 0);
  let r = rng.next() * sum;
  let layout = plan.layouts[plan.layouts.length - 1]!;
  for (const l of plan.layouts)
    if ((r -= l.weight) < 0) {
      layout = l;
      break;
    }
  const mirror = rng.next() < 0.5;
  const mx = mirror ? -1 : 1;
  const j = () => (rng.next() * 2 - 1) * plan.jitter * R;
  const nodes = layout.nodes.map(
    ([x, y, nr]) => [mx * x * R + j(), y * R + j(), nr * R * roll(rng, plan.grow)] as const,
  );
  const links = layout.links.map(([a, b, w]) => [a, b, w * R * roll(rng, plan.grow)] as const);
  const marks = layout.marks.map(([x, y]) => [mx * x * R + j(), y * R + j()] as [number, number]);
  const shapes: ((x: number, y: number) => number)[] = [
    ...nodes.map(
      ([cx, cy, nr]) =>
        (x: number, y: number) =>
          Math.hypot(x - cx, y - cy) - nr,
    ),
    ...links.map(([a, b, w]) => {
      const [ax, ay] = nodes[a]!;
      const [bx, by] = nodes[b]!;
      return (x: number, y: number) => segDist(x, y, ax, ay, bx, by) - w;
    }),
  ];
  const raw = (x: number, y: number) => {
    let d = Infinity;
    for (const s of shapes) d = smin(d, s(x, y), 10);
    return d;
  };
  // the starts always on the floor (Path of Exile's fix: the anchors are always there): a start not well inside it is
  // joined to its nearest point by a channel of its own
  const anchor = 0.25 * R;
  for (const [sx, sy] of starts) {
    if (raw(sx, sy) < -anchor) continue;
    let best = { x: sx, y: sy, d: Infinity };
    for (const [a, b] of links) {
      const q = onSegment(sx, sy, nodes[a]![0], nodes[a]![1], nodes[b]![0], nodes[b]![1]);
      if (q.d < best.d) best = q;
    }
    const q = best;
    shapes.push(
      (x, y) => Math.hypot(x - sx, y - sy) - anchor,
      (x, y) => segDist(x, y, sx, sy, q.x, q.y) - anchor,
    );
  }
  // (what moves the floor's edge, a buttress or the warp, fades out near a start, so its clearing holds: none within
  // 15 m of one, all of it past 35)
  const fade = (x: number, y: number) =>
    starts.reduce(
      (m, [sx, sy]) =>
        Math.min(m, Math.max(0, Math.min(1, (Math.hypot(x - sx, y - sy) - 15) / 20))),
      1,
    );
  // the edge wobbled by a slow warp, so no channel's line is a ruler's
  const [amp, size] = plan.warp;
  const wx = hashSeed(`${base}/warp/x`) | 0;
  const wy = hashSeed(`${base}/warp/y`) | 0;
  const floor = (x: number, y: number) => {
    const a = 2 * amp * fade(x, y);
    return raw(
      x + (noise(wx, x / size, y / size) - 0.5) * a,
      y + (noise(wy, x / size, y / size) - 0.5) * a,
    );
  };

  // the walls' sections: round seeds about `size` apart (one a lattice cell, jittered), each its kind, the nearest
  // seed's kind a point's, its push and ramp blended over 10 m where two kinds meet
  const S = plan.sections.size;
  const kinds = plan.sections.kinds;
  const total = kinds.reduce((a, k) => a + k.weight, 0);
  const salt = hashSeed(`${base}/sections`) | 0;
  const kindOf = (i: number, jj: number) => {
    let v = hash01(salt ^ 0x51ed27, i, jj) * total;
    for (const k of kinds) if ((v -= k.weight) < 0) return k;
    return kinds[kinds.length - 1]!;
  };
  const BLEND = 10;
  const wallRaw = (x: number, y: number): RtWallAt => {
    const ci = Math.floor(x / S);
    const cj = Math.floor(y / S);
    let e1 = Infinity;
    let e2 = Infinity;
    let k1 = kinds[0]!;
    let k2 = kinds[0]!;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const i = ci + di;
        const jj = cj + dj;
        const px = (i + 0.15 + 0.7 * hash01(salt, i, jj)) * S;
        const py = (jj + 0.15 + 0.7 * hash01(salt ^ 0x3c6ef372, i, jj)) * S;
        const e = Math.hypot(x - px, y - py);
        const k = kindOf(i, jj);
        if (e < e1) {
          if (k !== k1) {
            e2 = e1;
            k2 = k1;
          }
          e1 = e;
          k1 = k;
        } else if (e < e2 && k !== k1) {
          e2 = e;
          k2 = k;
        }
      }
    // (the nearest kind's share: a half where two kinds meet, all of it 10 m in)
    const t = Math.min(1, (e2 - e1) / BLEND);
    const w1 = 0.5 + 0.5 * t * t * (3 - 2 * t);
    const push = (k1.push * w1 + k2.push * (1 - w1)) * fade(x, y);
    const ramp = (k1.ramp ? w1 : 0) + (k2.ramp ? 1 - w1 : 0);
    const run =
      ramp > 0 ? plan.climb + ((k1.ramp ?? k2.ramp ?? plan.climb) - plan.climb) * ramp : plan.climb;
    return { d: floor(x, y) + push, kind: k1, ramp, run };
  };

  // the steps: each face that far past the last, each its own height, swelling along its wall
  const srng = new Rng(hashSeed(`${base}/steps`));
  const faces: number[] = [];
  const highs: number[] = [];
  for (let k = 0; k < plan.steps.count; k++) {
    faces.push(k === 0 ? 0 : faces[k - 1]! + roll(srng, plan.steps.depth));
    highs.push(roll(srng, plan.steps.high));
  }
  const [swell, len] = plan.swell;
  const swells = highs.map((_, k) => hashSeed(`${base}/swell/${k}`) | 0);
  const highAt = (k: number, x: number, y: number) =>
    highs[k]! * (1 + swell * (noise(swells[k]!, x / len, y / len) - 0.5) * 2);
  const riseRaw = (w: RtWallAt, x: number, y: number) => {
    let v = 0;
    for (let k = 0; k < faces.length; k++) {
      const t = (w.d - faces[k]!) / w.run;
      if (t <= 0) break;
      v += highAt(k, x, y) * Math.min(1, t);
    }
    return v;
  };

  // all of it kept on a metre grid over the map, read between its points (the ground and the rock ask a million
  // times); past it, worked out where asked
  const gh = Math.ceil(half * 1.1);
  const gn = 2 * gh + 1;
  const gd = new Float32Array(gn * gn);
  const gramp = new Float32Array(gn * gn);
  const grun = new Float32Array(gn * gn);
  const grise = new Float32Array(gn * gn);
  const gkind = new Uint8Array(gn * gn);
  for (let j = 0; j < gn; j++)
    for (let i = 0; i < gn; i++) {
      const x = i - gh;
      const y = j - gh;
      const w = wallRaw(x, y);
      const k = j * gn + i;
      gd[k] = w.d;
      gramp[k] = w.ramp;
      grun[k] = w.run;
      grise[k] = riseRaw(w, x, y);
      gkind[k] = kinds.indexOf(w.kind);
    }
  const lerp = (g: Float32Array, k: number, fx: number, fy: number) =>
    (g[k]! * (1 - fx) + g[k + 1]! * fx) * (1 - fy) +
    (g[k + gn]! * (1 - fx) + g[k + gn + 1]! * fx) * fy;
  const cellOf = (x: number, y: number) => {
    const u = x + gh;
    const v = y + gh;
    if (!(u >= 0 && v >= 0 && u < gn - 1 && v < gn - 1)) return -1;
    return Math.floor(v) * gn + Math.floor(u);
  };
  const wall = (x: number, y: number): RtWallAt => {
    const k = cellOf(x, y);
    if (k < 0) return wallRaw(x, y);
    const fx = x + gh - (k % gn);
    const fy = y + gh - Math.floor(k / gn);
    const near = k + (fx < 0.5 ? 0 : 1) + (fy < 0.5 ? 0 : gn);
    return {
      d: lerp(gd, k, fx, fy),
      kind: kinds[gkind[near]!]!,
      ramp: lerp(gramp, k, fx, fy),
      run: lerp(grun, k, fx, fy),
    };
  };
  const rise = (x: number, y: number) => {
    const k = cellOf(x, y);
    if (k < 0) return riseRaw(wallRaw(x, y), x, y);
    return lerp(grise, k, x + gh - (k % gn), y + gh - Math.floor(k / gn));
  };
  return { layout: layout.name, mirror, wall, faces, highAt, rise, marks };
}
