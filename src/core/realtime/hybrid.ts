// R5.10.13, the hybrid ground (plan.md): rolling ground, and the height that reads (buttes, stacks, boulders, the
// stones at their feet) put there by models set into it. Lays out where each model stands from its layer's own
// stream (content/realtimeHybrid.ts), and answers how high a placed model's surface stands at a point, from its
// top-down shape (content/realtimeFootprints.ts, made from the model by tools/prop-footprints.mjs), turned and scaled
// as the view draws it. ground.ts stamps that into the rules' heights, so a body stops at the rock as drawn and
// stands on its top. No React, no network.
import { Rng, hashSeed } from '../rng.ts';
import { RT_FOOT, RT_FOOTPRINTS } from '../../content/realtimeFootprints.ts';
import type { RtHybrid, RtRoll } from '../../content/realtimeHybrid.ts';

/** A model placed on the hybrid ground. */
export interface RtProp {
  layer: string;
  name: string;
  /** Its pivot on the map (metres), the height its own zero stands at, its turn (the view's yaw) and scale. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  /** How far it reaches from its pivot (metres), and its top over the map's zero. */
  r: number;
  top: number;
}

/** A footprint unpacked: its bounds and the highest its surface stands in each cell (NaN where nothing does). */
interface Foot {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  top: Float32Array;
}
const feet = new Map<string, Foot | null>();
/** A model's footprint, or null if it has none (run tools/prop-footprints.mjs). */
export function footOf(name: string): Foot | null {
  let f = feet.get(name);
  if (f !== undefined) return f;
  const fp = RT_FOOTPRINTS[name];
  if (!fp) f = null;
  else {
    const bytes = atob(fp.top);
    const top = new Float32Array(RT_FOOT * RT_FOOT);
    for (let k = 0; k < top.length; k++) {
      const q = bytes.charCodeAt(k);
      top[k] = q === 0 ? NaN : fp.y0 + ((q - 1) / 254) * (fp.y1 - fp.y0);
    }
    f = { x0: fp.x0, x1: fp.x1, z0: fp.z0, z1: fp.z1, y0: fp.y0, y1: fp.y1, top };
  }
  feet.set(name, f);
  return f;
}

/** How high a placed model's surface stands at (x, y) on the map, or NaN off it. */
export function propHeight(p: RtProp, x: number, y: number): number {
  const f = footOf(p.name);
  if (!f) return NaN;
  const dx = x - p.x;
  const dy = y - p.y;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  // (the view turns a model's (x, z) to (x c + z s, z c − x s): undone here)
  const lx = (dx * c - dy * s) / p.s;
  const lz = (dx * s + dy * c) / p.s;
  const i = Math.floor(((lx - f.x0) / (f.x1 - f.x0)) * RT_FOOT);
  const j = Math.floor(((lz - f.z0) / (f.z1 - f.z0)) * RT_FOOT);
  if (i < 0 || j < 0 || i >= RT_FOOT || j >= RT_FOOT) return NaN;
  return p.z + f.top[j * RT_FOOT + i]! * p.s;
}

/** The square a placed model covers on the map (x0, y0, x1, y1). */
export const propBox = (p: RtProp): [number, number, number, number] => [p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r];

/** A smooth value noise in about 0 to 1, from a salt, at (x, y) in its own units. */
function noise(salt: number, x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const v = (a: number, b: number) => {
    let h = Math.imul((ix + a) ^ salt, 0x27d4eb2d) ^ Math.imul(iy + b, 0x165667b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (v(0, 0) * (1 - sx) + v(1, 0) * sx) * (1 - sy) + (v(0, 1) * (1 - sx) + v(1, 1) * sx) * sy;
}

/** The rolling ground's height at a point (metres, 0 at its lowest), held near level round the starts. */
export function rollOf(roll: RtRoll, seed: number, starts: readonly (readonly [number, number])[]) {
  const salt = hashSeed(`realtime/hybrid/roll/${seed >>> 0}`) | 0;
  const raw = (x: number, y: number) =>
    roll.high * ((1 - roll.fine) * noise(salt, x / roll.size, y / roll.size) + roll.fine * noise(salt ^ 0x5bd1e995, x / roll.fineSize, y / roll.fineSize));
  const at = starts.map(([x, y]) => raw(x, y));
  return (x: number, y: number) => {
    let h = raw(x, y);
    starts.forEach(([sx, sy], i) => {
      const d = Math.hypot(x - sx, y - sy) / roll.flatStarts;
      if (d < 2) {
        const t = d <= 1 ? 1 : 1 - (d - 1) * (d - 1) * (3 - 2 * (d - 1));
        h += (at[i]! - h) * t;
      }
    });
    return h;
  };
}

/** Where every model of a ground's hybrid stands, its layers in their order (biggest first). */
export function layoutHybrid(
  h: RtHybrid,
  seed: number,
  half: number,
  starts: readonly (readonly [number, number])[],
  ground: (x: number, y: number) => number,
): RtProp[] {
  const out: RtProp[] = [];
  const reachOf = (name: string, s: number) => {
    const f = footOf(name);
    // (to its farthest corner: turned, a corner reaches past its sides)
    return f ? s * Math.hypot(Math.max(Math.abs(f.x0), Math.abs(f.x1)), Math.max(Math.abs(f.z0), Math.abs(f.z1))) : 0;
  };
  /** Sets a model of height `high` at (x, y), its foot sunk `sink` of its height, if it has a footprint. */
  const make = (layer: string, name: string, x: number, y: number, high: number, sink: number, yaw: number): RtProp | null => {
    const f = footOf(name);
    if (!f) return null;
    const s = high / Math.max(0.01, f.y1 - f.y0);
    const z = ground(x, y) - sink * high - f.y0 * s;
    return { layer, name, x, y, z, yaw, s, r: reachOf(name, s), top: z + f.y1 * s };
  };
  const clearOfStarts = (x: number, y: number, r: number, clear: number) =>
    starts.every(([sx, sy]) => Math.hypot(x - sx, y - sy) - r > clear);

  for (const L of h.layers) {
    if (!L.pieces.length) continue;
    const rng = new Rng(hashSeed(`realtime/hybrid/${seed >>> 0}/${L.id}`));
    const pick = (list: readonly string[]) => list[Math.min(list.length - 1, Math.floor(rng.next() * list.length))]!;
    // its band: the square ring between `from` and `to` of the half width, as many as its area holds
    const outer = L.to * half;
    const inner = L.from * half;
    const want = Math.round((4 * (outer * outer - inner * inner)) / L.per);
    const own: RtProp[] = [];
    for (let n = 0; n < want; n++) {
      const x = (rng.next() * 2 - 1) * outer;
      const y = (rng.next() * 2 - 1) * outer;
      const high = L.high[0] + (L.high[1] - L.high[0]) * rng.next();
      const yaw = rng.next() * Math.PI * 2;
      const name = pick(L.pieces);
      if (Math.max(Math.abs(x), Math.abs(y)) < inner) continue;
      const p = make(L.id, name, x, y, high, L.sink, yaw);
      if (!p || !clearOfStarts(x, y, p.r, L.clear)) continue;
      if (own.some((o) => Math.hypot(o.x - x, o.y - y) - o.r - p.r < L.gap)) continue;
      if (out.some((o) => o.layer !== L.id && Math.hypot(o.x - x, o.y - y) < o.r + p.r * 0.5)) continue;
      own.push(p);
      out.push(p);
      // the small ones at its foot
      if (!L.heap) continue;
      const many = Math.round(L.heap.count[0] + (L.heap.count[1] - L.heap.count[0]) * rng.next());
      for (let m = 0; m < many; m++) {
        const k = L.heap.scale[0] + (L.heap.scale[1] - L.heap.scale[0]) * rng.next();
        const ang = rng.next() * Math.PI * 2;
        const dist = p.r * 0.75 + rng.next() * L.heap.spread;
        const hx = x + Math.cos(ang) * dist;
        const hy = y + Math.sin(ang) * dist;
        const q = make(L.id, pick(L.heap.pieces ?? L.pieces), hx, hy, high * k, L.sink, rng.next() * Math.PI * 2);
        if (q && clearOfStarts(hx, hy, q.r, L.clear / 2)) out.push(q);
      }
    }
  }
  return out;
}
