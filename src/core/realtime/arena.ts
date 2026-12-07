// R5.10.6, the arena editor (plan.md; docs/mockups/level-editor-survey.md). An arena made by hand: the kit's tier grid
// and its breakable blocks as a file, laid by the ground in place of a seeded layout snapped to the grid (kit.ts), so
// the rules' heights, and so where a body stops, come from the same grid the walls are drawn on.
//
// The editor's brushes are here too (a tier painted on cells, a block set or taken away), so the rules of what may
// stand where are the same in a test as in the editor. No React, no network.
import { RT_KIT, type RtGroundKind } from '../../content/realtimeGround.ts';
import { hashSeed } from '../rng.ts';
import { kitSize, type RtKit } from './kit.ts';

export const RT_ARENA_VERSION = 1;

/** A tier a character, in base 36: 0 to 35 tiers (140 m at 4 m a tier). */
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
export const RT_ARENA_TOP = DIGITS.length - 1;

/** A terrain kind that has a kit to build it from. */
export type RtArenaKind = Exclude<RtGroundKind, 'none'>;

/** An arena as saved (content/arenas/<name>.json). */
export interface RtArena {
  version: number;
  name: string;
  /** The terrain it is built from: the ground kind, and so its kit of pieces and what stands on it. */
  kind: RtArenaKind;
  /** The seed of what stands on it (boulders, trees) and of the kit's rolls (which piece, its jitter). */
  seed: number;
  /** Cells across (RT_KIT.cell metres each), the same down. */
  n: number;
  /** n rows, north to south, a character a cell west to east: its tier, in base 36. */
  rows: string[];
  /** The breakable blocks: their first cell (they run RT_KIT.block cells east and south of it) and levels. */
  blocks: { i: number; j: number; levels: number }[];
}

/** The salt of a kit's rolls for a kind and seed (the seeded canyon's own, so an arena from a seed is dressed alike). */
export const arenaSalt = (kind: RtArenaKind, seed: number) => hashSeed(`realtime/kit/${kind}/${seed >>> 0}`);

/** A kit grid of n cells across, all floor. */
export function emptyKit(n: number, salt = 0): RtKit {
  const per = Math.max(1, Math.round(256 / n));
  return {
    cell: RT_KIT.cell,
    tier: RT_KIT.tier,
    n,
    per,
    half: (n * RT_KIT.cell) / 2,
    tiers: new Int16Array(n * n),
    blockOf: new Int32Array(n * n).fill(-1),
    blocks: [],
    sets: [],
    setOf: new Int32Array(n * n).fill(-1),
    salt,
  };
}

/** The kit grid an arena makes, fresh (its blocks' chunks are the ground's to fill in). */
export function arenaKit(a: RtArena): RtKit {
  const k = emptyKit(a.n, arenaSalt(a.kind, a.seed));
  for (let j = 0; j < a.n; j++) {
    const row = a.rows[j] ?? '';
    for (let i = 0; i < a.n; i++) k.tiers[j * a.n + i] = Math.max(0, DIGITS.indexOf(row[i] ?? '0'));
  }
  for (const b of a.blocks) addBlock(k, b.i, b.j, b.levels);
  return k;
}

/** The arena a kit grid saves as. */
export function kitArena(k: RtKit, name: string, kind: RtArenaKind, seed: number): RtArena {
  const rows: string[] = [];
  for (let j = 0; j < k.n; j++) {
    let row = '';
    for (let i = 0; i < k.n; i++) row += DIGITS[Math.min(RT_ARENA_TOP, Math.max(0, k.tiers[j * k.n + i]!))];
    rows.push(row);
  }
  return {
    version: RT_ARENA_VERSION,
    name,
    kind,
    seed: seed >>> 0,
    n: k.n,
    rows,
    blocks: k.blocks.map((b) => ({ i: b.i, j: b.j, levels: b.levels })),
  };
}

/** A copy of a kit grid's tiers and blocks (the editor's undo keeps these). */
export function cloneKit(k: RtKit): RtKit {
  return { ...k, tiers: k.tiers.slice(), blockOf: k.blockOf.slice(), setOf: k.setOf.slice(), sets: k.sets.map((s) => ({ ...s })), blocks: k.blocks.map((b) => ({ ...b, chunks: [] })) };
}

/** The cells across an arena is for a fight whose arena radius is R (the seeded ground's own size). */
export const arenaCells = (R: number) => kitSize(R * 1.15).n;

/** The arena radius a saved arena gives the fight: its grid is the whole map, as a seeded one's is. */
export const arenaRadius = (a: Pick<RtArena, 'n'>) => (a.n * RT_KIT.cell) / 2 / 1.15;

/**
 * Reads an arena file, bringing an older version up to this one. Throws on what isn't an arena, so a broken file is
 * named rather than laid as a flat floor.
 */
export function readArena(raw: unknown): RtArena {
  const a = raw as Partial<RtArena> | null;
  if (!a || typeof a !== 'object') throw new Error('not an arena');
  // (version 1 is the first: a later one adds its migration here, oldest first)
  if (a.version !== RT_ARENA_VERSION) throw new Error(`arena version ${String(a.version)} is not known`);
  const n = Number(a.n);
  if (!Number.isInteger(n) || n < 4 || n > 512) throw new Error('arena size out of range');
  if (!Array.isArray(a.rows) || a.rows.length !== n || a.rows.some((r) => typeof r !== 'string' || r.length !== n))
    throw new Error('arena rows do not match its size');
  if (a.rows.some((r) => [...r].some((ch) => !DIGITS.includes(ch)))) throw new Error('arena rows hold a bad tier');
  return {
    version: RT_ARENA_VERSION,
    name: String(a.name ?? 'arena'),
    kind: (a.kind ?? 'canyon') as RtArenaKind,
    seed: Number(a.seed) >>> 0,
    n,
    rows: a.rows.slice(),
    blocks: (Array.isArray(a.blocks) ? a.blocks : []).map((b) => ({
      i: Number(b.i) | 0,
      j: Number(b.j) | 0,
      levels: Math.max(1, Math.min(RT_KIT.blockLevels, Number(b.levels) | 0)),
    })),
  };
}

// ── the brushes ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The cells of a square brush `size` cells wide whose corner nearest (0, 0) is at (i, j), inside the grid. */
export function brushCells(k: RtKit, i: number, j: number, size: number): number[] {
  const out: number[] = [];
  const s = Math.max(1, Math.round(size));
  const i0 = i - Math.floor((s - 1) / 2);
  const j0 = j - Math.floor((s - 1) / 2);
  for (let b = j0; b < j0 + s; b++)
    for (let a = i0; a < i0 + s; a++) if (a >= 0 && b >= 0 && a < k.n && b < k.n) out.push(b * k.n + a);
  return out;
}

/**
 * Sets cells to a tier (clamped to 0 to RT_ARENA_TOP). A block stands on the floor, so one whose cells are raised is
 * taken away. Returns whether anything changed.
 */
export function setTiers(k: RtKit, cells: readonly number[], tier: number): boolean {
  const t = Math.max(0, Math.min(RT_ARENA_TOP, Math.round(tier)));
  let changed = false;
  for (const c of cells) {
    if (c < 0 || c >= k.n * k.n || k.tiers[c] === t) continue;
    k.tiers[c] = t;
    changed = true;
    if (t > 0 && k.blockOf[c]! >= 0) removeBlockAt(k, c);
  }
  return changed;
}

/** Whether a block may stand with its first cell at (i, j): on the grid, all floor, clear of other blocks. */
export function canBlock(k: RtKit, i: number, j: number): boolean {
  const B = RT_KIT.block;
  if (i < 0 || j < 0 || i + B > k.n || j + B > k.n) return false;
  for (let b = 0; b < B; b++)
    for (let a = 0; a < B; a++) {
      const c = (j + b) * k.n + i + a;
      if (k.tiers[c] !== 0 || k.blockOf[c]! >= 0) return false;
    }
  return true;
}

/** Sets a block with its first cell at (i, j), `levels` tiers high, if it may stand there. */
export function addBlock(k: RtKit, i: number, j: number, levels: number): boolean {
  if (!canBlock(k, i, j)) return false;
  const B = RT_KIT.block;
  const index = k.blocks.length;
  k.blocks.push({ i, j, levels: Math.max(1, Math.min(RT_KIT.blockLevels, Math.round(levels))), chunks: [] });
  for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) k.blockOf[(j + b) * k.n + i + a] = index;
  return true;
}

/** Takes away the block on a cell, if there is one. */
export function removeBlockAt(k: RtKit, cell: number): boolean {
  const index = k.blockOf[cell] ?? -1;
  if (index < 0) return false;
  k.blocks.splice(index, 1);
  k.blockOf.fill(-1);
  const B = RT_KIT.block;
  k.blocks.forEach((b, bi) => {
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) k.blockOf[(b.j + y) * k.n + b.i + x] = bi;
  });
  return true;
}
