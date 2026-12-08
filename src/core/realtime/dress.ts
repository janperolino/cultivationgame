// R5.10.12, dressing by rule (plan.md): where a terrain kind's dressing stands, read off the kit's snapped grid
// (kit.ts). Each layer (content/realtimeDress.ts) finds its sites on the grid (the walls' faces, their feet, the tops
// behind their lips, the outer and inner corners, the stair steps of a diagonal among them), rolls how many stand at
// each from its own stream, keyed by the layout and its name, and keeps clear of what stood before it, biggest layer
// first. View only: the rules never read it, so nothing placed here may stand where a body does (only pebbles go
// past the line a body stops at). No React, no network.
import { Rng, hashSeed } from '../rng.ts';
import type { RtKit } from './kit.ts';
import { RT_DRESS_PEBBLE, type RtDressLayer, type RtRange } from '../../content/realtimeDress.ts';

/** A piece of dressing, placed. */
export interface RtDressPut {
  layer: string;
  piece: string;
  /** Its foot's middle on the ground (metres, the rules' x and y), and its foot's height (sunk already). */
  x: number;
  y: number;
  z: number;
  /** Which way its front faces (0 is south, +y; the kit's yaw), and its size: across, up, deep (metres). */
  yaw: number;
  w: number;
  h: number;
  d: number;
}

/** A place a layer may stand: a point on a wall's line, the way the wall faces (to its low side), and its heights. */
interface Site {
  /** The line's point (an edge's middle, or a corner's vertex). */
  x: number;
  y: number;
  /** Toward the low side (a unit vector; a corner's is its diagonal). */
  nx: number;
  ny: number;
  /** Along the wall, and its length (0 at a corner). */
  ax: number;
  ay: number;
  len: number;
  /** The low side's and the high side's heights (metres). */
  lo: number;
  hi: number;
  /** For a corner, which way each axis goes from the vertex into the rock (±1): the piece is set into that quadrant. */
  qx: number;
  qy: number;
}

const STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const roll = (rng: Rng, r: RtRange) => r[0] + (r[1] - r[0]) * rng.next();

/** The sites a layer's `where` finds on the kit, always in the same order. */
function sitesOf(k: RtKit, where: RtDressLayer['where']): Site[] {
  const { n, cell: C, tier: T, half } = k;
  const X0 = -half;
  const inGrid = (i: number, j: number) => i >= 0 && j >= 0 && i < n && j < n;
  // (a plain cell of the kit's rock: not a breakable block's, not a set piece's)
  const plain = (i: number, j: number) => inGrid(i, j) && k.blockOf[j * n + i]! < 0 && k.setOf[j * n + i]! < 0;
  const tier = (i: number, j: number) => k.tiers[j * n + i]!;
  const out: Site[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (!plain(i, j)) continue;
      const h = tier(i, j);
      const cx = X0 + (i + 0.5) * C;
      const cy = X0 + (j + 0.5) * C;
      if (where === 'face' || where === 'lip' || where === 'foot') {
        for (const [di, dj] of STEPS) {
          if (!plain(i + di, j + dj)) continue;
          const o = tier(i + di, j + dj);
          if (o >= h) continue;
          const [ax, ay] = dj !== 0 ? [1, 0] : [0, 1];
          out.push({ x: cx + (di * C) / 2, y: cy + (dj * C) / 2, nx: di, ny: dj, ax, ay, len: C, lo: o * T, hi: h * T, qx: 0, qy: 0 });
        }
        continue;
      }
      // the corners at this cell's four vertices
      for (const di of [-1, 1])
        for (const dj of [-1, 1]) {
          const a = plain(i + di, j) ? tier(i + di, j) : null;
          const b = plain(i, j + dj) ? tier(i, j + dj) : null;
          if (a === null || b === null) continue;
          const vx = cx + (di * C) / 2;
          const vy = cy + (dj * C) / 2;
          const s = Math.SQRT1_2;
          if (where === 'cornerOut' && a < h && b < h) {
            // the high ground ends here on both sides: the piece goes into this cell's corner
            out.push({ x: vx, y: vy, nx: di * s, ny: dj * s, ax: 0, ay: 0, len: 0, lo: Math.min(a, b) * T, hi: h * T, qx: -di, qy: -dj });
          } else if (where === 'cornerIn' && a > h && b > h) {
            // two walls meet round this low cell: the piece goes into the rock beyond the vertex
            out.push({ x: vx, y: vy, nx: -di * s, ny: -dj * s, ax: 0, ay: 0, len: 0, lo: h * T, hi: Math.min(a, b) * T, qx: di, qy: dj });
          }
        }
    }
  return out;
}

/** Every piece of a terrain kind's dressing on this kit, its layers in their order (biggest first). */
export function dressKit(k: RtKit, layers: readonly RtDressLayer[]): RtDressPut[] {
  const out: RtDressPut[] = [];
  // what stands so far, by 4 m bucket: its middle and its reach
  const BUCKET = 4;
  const stood = new Map<string, { x: number; y: number; r: number; layer: string }[]>();
  const clear = (x: number, y: number, r: number, layer: string, gap: number) => {
    const bx = Math.floor(x / BUCKET);
    const by = Math.floor(y / BUCKET);
    const reach = Math.ceil(Math.max(gap, r * 2) / BUCKET) + 1;
    for (let b = -reach; b <= reach; b++)
      for (let a = -reach; a <= reach; a++)
        for (const o of stood.get(`${bx + a},${by + b}`) ?? []) {
          const dist = Math.hypot(o.x - x, o.y - y);
          if (o.layer === layer ? dist < gap : dist < 0.75 * (o.r + r)) return false;
        }
    return true;
  };
  const stand = (x: number, y: number, r: number, layer: string) => {
    const key = `${Math.floor(x / BUCKET)},${Math.floor(y / BUCKET)}`;
    let list = stood.get(key);
    if (!list) stood.set(key, (list = []));
    list.push({ x, y, r, layer });
  };

  // the rock's height under a point, and how far a point is from the nearest cell beside it that is higher (dir 1)
  // or lower (dir -1) than `h` (metres; Infinity if none is)
  const { n, cell: C, tier: T, half } = k;
  const cellOf = (v: number) => Math.max(0, Math.min(n - 1, Math.floor((v + half) / C)));
  const heightAt = (x: number, y: number) => k.tiers[cellOf(y) * n + cellOf(x)]! * T;
  const toward = (x: number, y: number, h: number, dir: 1 | -1) => {
    const ci = cellOf(x);
    const cj = cellOf(y);
    let best = Infinity;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const i = ci + a;
        const j = cj + b;
        if ((a === 0 && b === 0) || i < 0 || j < 0 || i >= n || j >= n) continue;
        const o = k.tiers[j * n + i]! * T;
        if (dir > 0 ? o <= h + 1e-3 : o >= h - 1e-3) continue;
        const x0 = -half + i * C;
        const y0 = -half + j * C;
        best = Math.min(best, Math.hypot(Math.max(x0 - x, 0, x - x0 - C), Math.max(y0 - y, 0, y - y0 - C)));
      }
    return best;
  };

  for (const L of layers) {
    if (!L.pieces.length) continue;
    const rng = new Rng(hashSeed(`realtime/dress/${k.salt >>> 0}/${L.id}`));
    const free = L.turn > Math.PI / 2;
    for (const s of sitesOf(k, L.where)) {
      const count = s.len > 0 ? Math.floor(L.rate * s.len + rng.next()) : rng.next() < L.rate ? 1 : 0;
      for (let c = 0; c < count; c++) {
        // its size, the drop's share for those that stand at a wall
        const drop = Math.max(0, s.hi - s.lo);
        const h = roll(rng, L.high) * (L.ofDrop ? drop : 1) + (L.rise ? roll(rng, L.rise) : 0);
        const w = roll(rng, L.wide);
        const d = roll(rng, L.deep);
        const front = roll(rng, L.front);
        const along = s.len > 0 ? (rng.next() - 0.5) * s.len : 0;
        const turn = (rng.next() * 2 - 1) * L.turn;
        const piece = L.pieces[Math.min(L.pieces.length - 1, Math.floor(rng.next() * L.pieces.length))]!;
        if (h <= 0.05) continue;
        // its middle: on an edge, its front at `front` from the line; at a corner, set into its quadrant
        let x: number;
        let y: number;
        if (s.len > 0) {
          x = s.x + s.ax * along + s.nx * (front - d / 2);
          y = s.y + s.ay * along + s.ny * (front - d / 2);
        } else {
          const back = Math.max(w, d) / 2 - front;
          x = s.x + s.qx * back * (L.where === 'cornerIn' ? 0.8 : 1);
          y = s.y + s.qy * back * (L.where === 'cornerIn' ? 0.8 : 1);
        }
        const r = Math.max(w, d) / 2;
        if (!clear(x, y, r, L.id, L.gap)) continue;
        stand(x, y, r, L.id);
        const base = (L.where === 'lip' ? s.hi : s.lo) - L.sink;
        const yaw = (free ? rng.next() * Math.PI * 2 : Math.atan2(s.nx, s.ny)) + turn;
        out.push({ layer: L.id, piece, x, y, z: base, yaw, w, h, d });

        // the small ones round it
        if (!L.cluster) continue;
        const many = Math.round(roll(rng, L.cluster.count));
        for (let m = 0; m < many; m++) {
          const k2 = roll(rng, L.cluster.scale);
          const ang = rng.next() * Math.PI * 2;
          const out2 = r * 0.7 + rng.next() * L.cluster.spread;
          const p2 = L.pieces[Math.min(L.pieces.length - 1, Math.floor(rng.next() * L.pieces.length))]!;
          const yaw2 = rng.next() * Math.PI * 2;
          const px = x + Math.cos(ang) * out2;
          const py = y + Math.sin(ang) * out2;
          let pw = w * k2;
          let ph = h * k2;
          let pd = d * k2;
          const pr = Math.max(pw, pd) / 2;
          // what it lands on decides what it may be (read off the grid, not the site, so a corner's heap is right
          // on either side of the corner)
          const ground = heightAt(px, py);
          let z2: number;
          if (L.where === 'lip') {
            // (on a top: nothing hangs off the edge)
            if (ground < s.hi - 1e-3 || toward(px, py, ground, -1) < pr) continue;
            z2 = s.hi - L.sink * k2;
          } else if (ground > s.lo + 1e-3) {
            // in the rock behind the face: kept only where it shows at the face
            if (toward(px, py, ground, -1) > pr) continue;
            z2 = s.lo - L.sink * k2;
          } else {
            // out on the floor: only a pebble, and only close in to the rock
            const shrink = Math.min(1, RT_DRESS_PEBBLE.high / Math.max(0.01, ph));
            pw *= shrink;
            ph *= shrink;
            pd *= shrink;
            if (toward(px, py, ground, 1) > RT_DRESS_PEBBLE.front) continue;
            z2 = ground - L.sink * k2;
          }
          if (ph <= 0.05) continue;
          out.push({ layer: L.id, piece: p2, x: px, y: py, z: z2, yaw: yaw2, w: pw, h: ph, d: pd });
        }
      }
    }
  }
  return out;
}
