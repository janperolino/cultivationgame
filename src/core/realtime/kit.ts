// R5.10.1, the canyon kit (plan.md; docs/mockups/r5-10-1-kit-study.md). Shipped isometric ARPGs (Torchlight, Path
// of Exile, Diablo IV) build their cliffs from a small kit of authored pieces set along a layout on the kit's grid,
// and take walkability from the same grid, so a drawn wall and the place a body stops agree by construction.
//
// Here the canyon's layout (ground.ts lays it out as before, from the same rolls) is snapped to a grid of RT_KIT.cell
// metre cells, its heights to tiers of RT_KIT.tier metres: each cell takes the median of the rock under it, a
// majority vote smooths the lines, and a patch too small to stand on merges into its neighbours. Its breakable mesas
// and stacks become blocks of whole cells, a tier high; there are no ramps (Jan: "the ramps dont even work. Just take
// them out"), a tier is leapt. The rules'
// height grid is filled from this (its cells nest exactly in the kit's), and the view sets its pieces from it.
// No React, no network.
import { RT_KIT } from '../../content/realtimeGround.ts';
import type { RtKitSetDef } from '../../content/realtimeSets.ts';

/** A breakable block of a mesa or stack: RT_KIT.block cells square, a tier a level. */
export interface RtKitBlock {
  /** Its first cell (the others run east and south of it). */
  i: number;
  j: number;
  levels: number;
  /** Each level's chunk in the ground (ground.ts fills it in). */
  chunks: number[];
}

/** The snapped layout: the one grid the rules' heights and the view's pieces are both read from. */
export interface RtKit {
  cell: number;
  tier: number;
  /** Cells across, the rules' grid cells across one (they nest), and the half width it covers (from −half). */
  n: number;
  per: number;
  half: number;
  /** n × n: each cell's tier of the rock that never breaks (walls, terraces, buttes). */
  tiers: Int16Array;
  /** n × n: the block a cell is part of (−1 none). */
  blockOf: Int32Array;
  blocks: RtKitBlock[];
  /** A seed for the view's own rolls (which piece, its jitter), keyed by the layout. */
  salt: number;
  /** Authored set pieces stood on the floor (a square of cells from (i, j)), their footprints stamped into `tiers`. */
  sets: RtKitSet[];
  /** n × n: the set piece a cell's rock belongs to (−1 none): the view draws the piece there, not walls and tops. */
  setOf: Int32Array;
}

/** A set piece where the kit stood it: its name (content/realtimeSets.ts), first cell and square's side in cells. */
export interface RtKitSet {
  name: string;
  i: number;
  j: number;
  cells: number;
}

/** A set piece to stand: its footprint and the point (metres) it goes nearest to. */
export interface KitSetWish {
  def: RtKitSetDef;
  near: readonly [number, number];
}

/** A breakable mesa or stack as the layout lays it out. */
export interface KitMesa {
  at: (x: number, y: number) => number;
  top: number;
  /** The square it stands within (x0, y0, x1, y1), if known. */
  box?: readonly [number, number, number, number];
}

/** The kit's grid for a map `half` metres to each side: cells across, the rules' cells in one, and its own half. */
export function kitSize(half: number): { n: number; per: number; half: number } {
  const n = Math.ceil((2 * half) / RT_KIT.cell);
  const per = Math.max(1, Math.round(256 / n));
  return { n, per, half: (n * RT_KIT.cell) / 2 };
}

/** The kit cell under a point (−1 off the grid). */
export function kitCell(k: RtKit, x: number, y: number): number {
  const i = Math.floor((x + k.half) / k.cell);
  const j = Math.floor((y + k.half) / k.cell);
  return i < 0 || j < 0 || i >= k.n || j >= k.n ? -1 : j * k.n + i;
}

const STEPS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Snaps a layout to the kit's grid. `solidAt` is the height of the rock that never breaks at a point (0 where
 * none), `mesas` the breakable ones. Rolls nothing: the same layout snaps the same way.
 */
export function snapKit(
  half: number,
  salt: number,
  solidAt: (x: number, y: number) => number,
  mesas: readonly KitMesa[],
  sets: readonly KitSetWish[] = [],
  avoid: readonly (readonly [number, number])[] = [],
): RtKit {
  const { n, per, half: h } = kitSize(half);
  const C = RT_KIT.cell;
  const T = RT_KIT.tier;
  const x0 = -h;
  let tiers = new Int16Array(n * n);
  // the cell's tier: the median of nine samples on it (its middle, corners and sides' middles, a lattice of half
  // cells its neighbours share), so a cell astride a cliff takes the side it mostly is
  const L = 2 * n + 1;
  const lattice = new Float32Array(L * L);
  for (let b = 0; b < L; b++)
    for (let a = 0; a < L; a++) {
      const v = solidAt(x0 + (a * C) / 2, x0 + (b * C) / 2);
      lattice[b * L + a] = v > 0 ? v : 0;
    }
  const s: number[] = new Array(9);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) s[b * 3 + a] = lattice[(2 * j + b) * L + 2 * i + a]!;
      s.sort((p, q) => p - q);
      tiers[j * n + i] = Math.max(0, Math.round(s[4]! / T));
    }
  // a majority vote, twice: a cell takes the tier five of the nine round it share
  for (let pass = 0; pass < 2; pass++) {
    const next = tiers.slice();
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const votes = new Map<number, number>();
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const t = tiers[(j + b) * n + i + a]!;
            votes.set(t, (votes.get(t) ?? 0) + 1);
          }
        let best = tiers[j * n + i]!;
        let most = votes.get(best)!;
        for (const [t, c] of votes) if (c > most || (c === most && t > best)) [best, most] = [t, c];
        if (most >= 5) next[j * n + i] = best;
      }
    tiers = next;
  }
  // a patch too small to stand on goes to the tier it borders most
  for (let pass = 0; pass < 3; pass++) {
    const seen = new Uint8Array(n * n);
    for (let start = 0; start < n * n; start++) {
      if (seen[start]) continue;
      const t = tiers[start]!;
      const patch = [start];
      const edge = new Map<number, number>();
      seen[start] = 1;
      for (let q = 0; q < patch.length; q++) {
        const c = patch[q]!;
        const i = c % n;
        const j = (c - i) / n;
        for (const [a, b] of STEPS) {
          if (i + a < 0 || i + a >= n || j + b < 0 || j + b >= n) continue;
          const k = (j + b) * n + i + a;
          if (tiers[k] !== t) edge.set(tiers[k]!, (edge.get(tiers[k]!) ?? 0) + 1);
          else if (!seen[k]) {
            seen[k] = 1;
            patch.push(k);
          }
        }
      }
      if (patch.length >= RT_KIT.patch || !edge.size) continue;
      let to = t;
      let most = -1;
      for (const [e, c] of edge) if (c > most || (c === most && e < to)) [to, most] = [e, c];
      for (const c of patch) tiers[c] = to;
    }
  }

  const kit: RtKit = {
    cell: C,
    tier: T,
    n,
    per,
    half: h,
    tiers,
    blockOf: new Int32Array(n * n).fill(-1),
    blocks: [],
    salt,
    sets: [],
    setOf: new Int32Array(n * n).fill(-1),
  };
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i);

  // the breakable mesas and stacks as blocks on the floor: a block takes a mesa that covers half of it
  const B = RT_KIT.block;
  for (let j = 0; j + B <= n; j += B)
    for (let i = 0; i + B <= n; i += B) {
      let clear = true;
      for (let b = 0; b < B && clear; b++)
        for (let a = 0; a < B && clear; a++) {
          const c = at(i + a, j + b);
          if (tiers[c] !== 0) clear = false;
        }
      if (!clear) continue;
      let levels = 0;
      const sx = x0 + i * C;
      const sy = x0 + j * C;
      const size = B * C;
      for (const m of mesas) {
        if (m.box && (m.box[0] > sx + size || m.box[2] < sx || m.box[1] > sy + size || m.box[3] < sy)) continue;
        let hits = 0;
        for (let b = 0; b < 4; b++)
          for (let a = 0; a < 4; a++) if (m.at(sx + ((a + 0.5) / 4) * size, sy + ((b + 0.5) / 4) * size) > 0) hits++;
        if (hits >= 8) levels = Math.max(levels, Math.max(1, Math.min(RT_KIT.blockLevels, Math.round(m.top / T))));
      }
      if (!levels) continue;
      const index = kit.blocks.length;
      kit.blocks.push({ i, j, levels, chunks: [] });
      for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) kit.blockOf[at(i + a, j + b)] = index;
    }
  standSets(kit, sets, avoid);
  return kit;
}

/**
 * Stands authored set pieces on the floor: each on the nearest square of floor cells to its point (a cell of open
 * floor round it, clear of blocks, other pieces and the fighters' starts), its footprint stamped into the tiers, so
 * the rules' rock is the piece as drawn (Jan's Tripo buttes and terraces, docs/mockups/model-sheets.md). Rolls
 * nothing: the same wishes on the same layout stand the same way.
 */
function standSets(kit: RtKit, sets: readonly KitSetWish[], avoid: readonly (readonly [number, number])[]) {
  const { n, cell: C, half } = kit;
  const used = new Uint8Array(n * n);
  const clear = (i0: number, j0: number, s: number) => {
    for (let j = j0 - 1; j < j0 + s + 1; j++)
      for (let i = i0 - 1; i < i0 + s + 1; i++) {
        if (i < 0 || j < 0 || i >= n || j >= n) return false;
        const c = j * n + i;
        if (kit.tiers[c] !== 0 || kit.blockOf[c]! >= 0 || used[c]) return false;
      }
    for (const [x, y] of avoid) {
      const dx = Math.max(-half + i0 * C - x, 0, x - (-half + (i0 + s) * C));
      const dy = Math.max(-half + j0 * C - y, 0, y - (-half + (j0 + s) * C));
      if (Math.hypot(dx, dy) < 6) return false;
    }
    return true;
  };
  for (const { def, near } of sets) {
    const s = def.cells;
    const ci = Math.floor((near[0] + half) / C) - (s >> 1);
    const cj = Math.floor((near[1] + half) / C) - (s >> 1);
    let at: [number, number] | null = null;
    for (let r = 0; r < n && !at; r++)
      for (let dj = -r; dj <= r && !at; dj++)
        for (let di = -r; di <= r && !at; di++)
          if (Math.max(Math.abs(di), Math.abs(dj)) === r && clear(ci + di, cj + dj, s)) at = [ci + di, cj + dj];
    if (!at) continue;
    const index = kit.sets.length;
    kit.sets.push({ name: def.name, i: at[0], j: at[1], cells: s });
    for (let b = 0; b < s; b++)
      for (let a = 0; a < s; a++) {
        const c = (at[1] + b) * n + at[0] + a;
        used[c] = 1;
        const t = def.tiers[b * s + a] ?? 0;
        if (t > 0) {
          kit.tiers[c] = t;
          kit.setOf[c] = index;
        }
      }
  }
}
