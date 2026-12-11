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
  return (
    (hash01(salt, ix, iy) * (1 - sx) + hash01(salt, ix + 1, iy) * sx) * (1 - sy) +
    (hash01(salt, ix, iy + 1) * (1 - sx) + hash01(salt, ix + 1, iy + 1) * sx) * sy
  );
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

/**
 * One of the floor's shapes, as flat numbers (the metre grid asks them all at 800 thousand points at Core Formation):
 * a round at (ax, ay) `w` in radius, or a channel `w` to each side of the segment from (ax, ay) along (dx, dy),
 * `den` its length squared.
 */
interface Shape {
  seg: boolean;
  ax: number;
  ay: number;
  dx: number;
  dy: number;
  den: number;
  w: number;
}
const round = (cx: number, cy: number, r: number): Shape => ({ seg: false, ax: cx, ay: cy, dx: 0, dy: 0, den: 1, w: r });
const channel = (ax: number, ay: number, bx: number, by: number, w: number): Shape => {
  const dx = bx - ax;
  const dy = by - ay;
  return { seg: true, ax, ay, dx, dy, den: dx * dx + dy * dy || 1, w };
};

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
  /** The same point's metres from the floor's edge alone (`wall`'s d), and its section alone (`wall`'s kind): what
   *  the rock's layout asks a million times, without the rest. */
  d: (x: number, y: number) => number;
  kind: (x: number, y: number) => RtSection;
  /**
   * For ruling a whole stretch of the map in or out of a band of d without asking each point: the floor's edge before
   * its warp and its sections' pushes (cheap, and no more than a metre different a metre away), and how far below
   * and above it d can be at the same point (`sway`). So within r metres of (x, y), d is between
   * edge(x, y) - r + sway[0] and edge(x, y) + r + sway[1].
   */
  edge: (x: number, y: number) => number;
  sway: readonly [number, number];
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
  const shapes: Shape[] = [
    ...nodes.map(([cx, cy, nr]) => round(cx, cy, nr)),
    ...links.map(([a, b, w]) => channel(nodes[a]![0], nodes[a]![1], nodes[b]![0], nodes[b]![1], w)),
  ];
  const raw = (x: number, y: number) => {
    let d = Infinity;
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i]!;
      let v: number;
      if (s.seg) {
        // (how far from the segment)
        const t = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (y - s.ay) * s.dy) / s.den));
        v = Math.hypot(x - s.ax - s.dx * t, y - s.ay - s.dy * t) - s.w;
      } else v = Math.hypot(x - s.ax, y - s.ay) - s.w;
      d = smin(d, v, 10);
    }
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
    shapes.push(round(sx, sy, anchor), channel(sx, sy, q.x, q.y, anchor));
  }
  // (what moves the floor's edge, a buttress or the warp, fades out near a start, so its clearing holds: none within
  // 15 m of one, all of it past 35)
  const fade = (x: number, y: number) => {
    let m = 1;
    for (let i = 0; i < starts.length; i++) {
      const s = starts[i]!;
      const dx = x - s[0];
      const dy = y - s[1];
      // (well past 35 m its share is 1 whatever the root's last digit: most of the map, and no root taken)
      if (dx * dx + dy * dy > 1300) continue;
      m = Math.min(m, Math.max(0, Math.min(1, (Math.hypot(dx, dy) - 15) / 20)));
    }
    return m;
  };
  // the edge wobbled by a slow warp, so no channel's line is a ruler's
  const [amp, size] = plan.warp;
  const wx = hashSeed(`${base}/warp/x`) | 0;
  const wy = hashSeed(`${base}/warp/y`) | 0;
  /** The floor's edge at a point, `f` its fade there. */
  const floor = (x: number, y: number, f: number) => {
    const a = 2 * amp * f;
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
  /** A lattice cell's seed: where it stands, and its kind (an index into `kinds`). */
  const seedX = (i: number, jj: number) => (i + 0.15 + 0.7 * hash01(salt, i, jj)) * S;
  const seedY = (i: number, jj: number) => (jj + 0.15 + 0.7 * hash01(salt ^ 0x3c6ef372, i, jj)) * S;
  const kindOf = (i: number, jj: number) => {
    let v = hash01(salt ^ 0x51ed27, i, jj) * total;
    for (let k = 0; k < kinds.length; k++) if ((v -= kinds[k]!.weight) < 0) return k;
    return kinds.length - 1;
  };
  // (the seeds of every lattice cell the metre grid reaches, worked out once: each point's nine were hashed again at
  // every one of the grid's points)
  const gh = Math.ceil(half * 1.1);
  const li0 = Math.floor(-gh / S) - 1;
  const lw = Math.floor(gh / S) + 1 - li0 + 1;
  const spx = new Float64Array(lw * lw);
  const spy = new Float64Array(lw * lw);
  const sk = new Uint8Array(lw * lw);
  for (let b = 0; b < lw; b++)
    for (let a = 0; a < lw; a++) {
      spx[b * lw + a] = seedX(a + li0, b + li0);
      spy[b * lw + a] = seedY(a + li0, b + li0);
      sk[b * lw + a] = kindOf(a + li0, b + li0);
    }
  const BLEND = 10;
  // (where a point stands, left here, not in an object made for each of the grid's points)
  let oD = 0;
  let oRamp = 0;
  let oRun = 0;
  let oKind = 0;
  const wallInto = (x: number, y: number) => {
    const ci = Math.floor(x / S);
    const cj = Math.floor(y / S);
    let e1 = Infinity;
    let e2 = Infinity;
    let k1 = 0;
    let k2 = 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const i = ci + di;
        const jj = cj + dj;
        const a = i - li0;
        const b = jj - li0;
        const kept = a >= 0 && b >= 0 && a < lw && b < lw;
        const px = kept ? spx[b * lw + a]! : seedX(i, jj);
        const py = kept ? spy[b * lw + a]! : seedY(i, jj);
        const e = Math.hypot(x - px, y - py);
        const k = kept ? sk[b * lw + a]! : kindOf(i, jj);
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
    const f = fade(x, y);
    const K1 = kinds[k1]!;
    const K2 = kinds[k2]!;
    const push = (K1.push * w1 + K2.push * (1 - w1)) * f;
    const ramp = (K1.ramp ? w1 : 0) + (K2.ramp ? 1 - w1 : 0);
    oD = floor(x, y, f) + push;
    oRamp = ramp;
    oRun = ramp > 0 ? plan.climb + ((K1.ramp ?? K2.ramp ?? plan.climb) - plan.climb) * ramp : plan.climb;
    oKind = k1;
  };
  const wallRaw = (x: number, y: number): RtWallAt => {
    wallInto(x, y);
    return { d: oD, kind: kinds[oKind]!, ramp: oRamp, run: oRun };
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
  const riseRaw = (d: number, run: number, x: number, y: number) => {
    let v = 0;
    for (let k = 0; k < faces.length; k++) {
      const t = (d - faces[k]!) / run;
      if (t <= 0) break;
      v += highAt(k, x, y) * Math.min(1, t);
    }
    return v;
  };

  // all of it kept on a metre grid over the map, read between its points (the ground and the rock ask a million
  // times); past it, worked out where asked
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
      wallInto(x, y);
      const k = j * gn + i;
      gd[k] = oD;
      gramp[k] = oRamp;
      grun[k] = oRun;
      grise[k] = riseRaw(oD, oRun, x, y);
      gkind[k] = oKind;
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
    if (k < 0) {
      wallInto(x, y);
      return riseRaw(oD, oRun, x, y);
    }
    return lerp(grise, k, x + gh - (k % gn), y + gh - Math.floor(k / gn));
  };
  const d = (x: number, y: number) => {
    const k = cellOf(x, y);
    if (k >= 0) return lerp(gd, k, x + gh - (k % gn), y + gh - Math.floor(k / gn));
    wallInto(x, y);
    return oD;
  };
  const kind = (x: number, y: number) => {
    const k = cellOf(x, y);
    if (k < 0) {
      wallInto(x, y);
      return kinds[oKind]!;
    }
    const fx = x + gh - (k % gn);
    const fy = y + gh - Math.floor(k / gn);
    return kinds[gkind[k + (fx < 0.5 ? 0 : 1) + (fy < 0.5 ? 0 : gn)]!]!;
  };
  // (how far d can stand from the unwarped edge at the same point: the warp moves the point asked by up to `amp`
  // each way, a section pushes by at most its kinds' pushes, and d is read between grid points a metre apart; the
  // edge's distance changes by no more than a metre a metre, its smooth minimum included)
  const pushes = kinds.map((k) => k.push);
  const sway: [number, number] = [
    -(amp * Math.SQRT2 + 1.6) + Math.min(0, ...pushes),
    amp * Math.SQRT2 + 1.6 + Math.max(0, ...pushes),
  ];
  return { layout: layout.name, mirror, wall, d, kind, edge: raw, sway, faces, highAt, rise, marks };
}
