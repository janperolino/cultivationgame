// R5.10.12, dressing by rule (plan.md): what each terrain kind scatters over its kit, as layers read off the kit's
// grid (core/realtime/dress.ts places them). The way Horizon Zero Dawn dresses its world, a biome is a stack of
// layers, each with where it may stand and how thick; the way Dota 2's tile editor does its cliffs, clumps gather on
// the edges; and the small stand around the big (Unexplored 2). A new layer, or a new kind's dressing, is an entry
// here. The pieces are glTF names under RT_DRESS_DIR (geometry only: the look paints them), or `block:<n>`, one of
// the view's own jittered blocks (R5.9's "no new art" rock).

import type { RtGroundKind } from './realtimeGround.ts';

/** Where a layer's pieces stand, read off the kit's grid. */
export type RtDressWhere =
  /** Against a wall's face, on its low side's line, standing up out of the wall. */
  | 'face'
  /** At an outer (convex) corner of the high ground, the stair steps of a diagonal included. */
  | 'cornerOut'
  /** In an inner (concave) corner, filling the pocket two walls make. */
  | 'cornerIn'
  /** On a top, just behind its edge, breaking the line the lip draws. */
  | 'lip'
  /** At a wall's foot, in the strip a body never reaches, a little onto the floor for the small stones. */
  | 'foot';

/** A range, picked from evenly. */
export type RtRange = readonly [number, number];

export interface RtDressLayer {
  /** Its own name: its rolls come from a stream keyed by it and the layout (so one layer never shifts another's). */
  id: string;
  where: RtDressWhere;
  /** The pieces it draws from, at random. */
  pieces: readonly string[];
  /** On an edge, pieces a metre of wall; at a corner, the odds that the corner takes one. */
  rate: number;
  /** The least metres between two of this layer's pieces (and between them and any bigger layer's, which goes first). */
  gap: number;
  /** Its height: metres, or with `ofDrop` a share of the drop it stands at (a buttress above 1 rises past the crown). */
  high: RtRange;
  ofDrop?: boolean;
  /** Metres more on top of that: how far it rises past the crown, which is what reads from the fight's camera. */
  rise?: RtRange;
  /** Metres across (along the wall) and deep (into it); a piece is stretched toward them, never far off its own shape. */
  wide: RtRange;
  deep: RtRange;
  /**
   * Where its front stands against the line a body stops at, metres toward the low side (negative is behind it, in the
   * rock). Nothing that blocks the eye may come forward of 0 (R5.4: dressing never reads as a wall), so only pebbles
   * small enough to stand among go past it.
   */
  front: RtRange;
  /** How far it may turn off square to its wall, in radians either way (lip and foot pieces turn freely). */
  turn: number;
  /** Metres it sinks into what it stands on, so no foot floats. */
  sink: number;
  /** Smaller ones heaped round it: how many, how far out (metres), and their size against its own. */
  cluster?: { count: RtRange; spread: number; scale: RtRange };
}

/** Where the dressing's glTF pieces are served, under the site's base. */
export const RT_DRESS_DIR = 'kit/dress/';

/** KayKit's stepped stacks (Rock_1, CC0, art/free/kaykit-forest): layered rock, the tall ones about 4.5 m. */
const STACKS = ['Rock_1_N', 'Rock_1_O', 'Rock_1_P', 'Rock_1_Q'];
const MOUNDS = ['Rock_1_J', 'Rock_1_K', 'Rock_1_L', 'Rock_1_M'];
/** KayKit's chunky blocks (Rock_3): bevelled, the small ones about 1 m. */
const CHUNKS = ['Rock_3_G', 'Rock_3_H', 'Rock_3_I', 'Rock_3_J', 'Rock_3_K', 'Rock_3_L'];
const STONES = ['Rock_3_A', 'Rock_3_B', 'Rock_3_C', 'Rock_3_D', 'Rock_3_E', 'Rock_3_F'];
/** The view's own jittered blocks (world3d/dressBlocks.ts): slabs and buttresses with no square corner. */
const BLOCKS = ['block:0', 'block:1', 'block:2', 'block:3', 'block:4', 'block:5'];

/**
 * The canyon's rock along its cliffs (Jan, 2026-12-08: rock along the cliffs first). Biggest first: the corner stacks
 * break the grid's stairs, the buttresses break the long faces and the crown's line, caps break the lip, and talus
 * heaps at the feet.
 */
export const CANYON_DRESS: readonly RtDressLayer[] = [
  {
    id: 'corner-stacks',
    where: 'cornerOut',
    pieces: [...MOUNDS, ...CHUNKS],
    rate: 0.75,
    gap: 2.5,
    high: [1, 1],
    ofDrop: true,
    rise: [0.8, 2.4],
    wide: [2.6, 3.8],
    deep: [2.6, 3.8],
    front: [-0.25, -0.05],
    turn: 0.5,
    sink: 0.3,
    cluster: { count: [1, 3], spread: 1.6, scale: [0.25, 0.45] },
  },
  {
    id: 'pocket-fill',
    where: 'cornerIn',
    pieces: [...MOUNDS, ...CHUNKS],
    rate: 0.6,
    gap: 2,
    high: [0.85, 1],
    ofDrop: true,
    rise: [0, 1.2],
    wide: [2, 3],
    deep: [2, 3],
    front: [-0.2, -0.05],
    turn: 0.6,
    sink: 0.3,
  },
  {
    id: 'buttresses',
    where: 'face',
    pieces: [...STACKS, ...BLOCKS],
    rate: 0.18,
    gap: 4,
    high: [1, 1],
    ofDrop: true,
    rise: [-0.6, 1.6],
    wide: [1.4, 2.6],
    deep: [1.6, 2.6],
    front: [-0.25, -0.02],
    turn: 0.25,
    sink: 0.3,
  },
  {
    id: 'lip-caps',
    where: 'lip',
    pieces: [...CHUNKS, ...BLOCKS],
    rate: 0.25,
    gap: 2.5,
    high: [0.6, 1.6],
    wide: [1.4, 2.8],
    deep: [1.2, 2.2],
    front: [-0.6, -0.2],
    turn: 3.2,
    sink: 0.25,
    cluster: { count: [0, 2], spread: 1.2, scale: [0.3, 0.5] },
  },
  {
    id: 'talus',
    where: 'foot',
    pieces: [...CHUNKS, ...STONES],
    rate: 0.22,
    gap: 1.8,
    high: [0.5, 1],
    wide: [0.7, 1.3],
    deep: [0.7, 1.3],
    front: [-0.28, -0.05],
    turn: 3.2,
    sink: 0.15,
    cluster: { count: [2, 5], spread: 1.1, scale: [0.2, 0.4] },
  },
];

/** Each terrain kind's dressing; a kind with none here is drawn bare. */
export const RT_DRESS: Partial<Record<Exclude<RtGroundKind, 'none'>, readonly RtDressLayer[]>> = {
  canyon: CANYON_DRESS,
};

/** The most a pebble round a piece may stand forward of the line a body stops at (metres), so it is stood among. */
export const RT_DRESS_PEBBLE = { front: 0.6, high: 0.35 };
