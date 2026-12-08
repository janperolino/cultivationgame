// R5.10.13, the hybrid ground (plan.md): a terrain kind's ground as rolling slopes, with the height that reads put
// there by models set into it, by layers of data (core/realtime/hybrid.ts lays them). Jan, 2026-12-08: "abandoning
// the layered heights and just using the hybrid properly, while we use assets for mountains and stuff like that".
// The way Genshin, Breath of the Wild and Diablo IV's open world build theirs: smooth ground, rock models sunk into it
// and overlapping. A new kind's ground, or a new layer, is an entry here; a new model is a glTF in a prop folder and a
// run of tools/prop-footprints.mjs.

import type { RtGroundKind } from './realtimeGround.ts';
import type { RtRange } from './realtimeDress.ts';

/** The rolling ground under everything: smooth noise, metres. */
export interface RtRoll {
  /** How high it rolls over its lowest (metres), and the size of its swells (metres across). */
  high: number;
  size: number;
  /** A second, smaller swell over the first: its share of `high`, and its size. */
  fine: number;
  fineSize: number;
  /** Metres round each fighter's start held near the start's own height, so a duel opens on even ground. */
  flatStarts: number;
}

/** A layer of models: which, where, how many and how big. */
export interface RtPropLayer {
  /** Its own name: its rolls come from a stream keyed by it and the seed. */
  id: string;
  /** The models it draws from (names in content/realtimeFootprints.ts). */
  pieces: readonly string[];
  /** Where on the map: a band of distance from its middle, as a share of the map's half width (1 is its edge). */
  from: number;
  to: number;
  /** How many: one a this many square metres of its band, on average. */
  per: number;
  /** Its height (metres); it is scaled evenly to it, so it keeps its own shape. */
  high: RtRange;
  /** The least metres between its edge and another's of this layer (negative: they overlap that much). */
  gap: number;
  /** Metres it keeps from the fighters' starts (to its edge). */
  clear: number;
  /** The share of its height sunk into the ground, so no foot floats on a slope. */
  sink: number;
  /** Smaller ones heaped round its foot: how many, how far out (metres), and their size against its own. */
  heap?: { count: RtRange; spread: number; scale: RtRange; pieces?: readonly string[] };
}

export interface RtHybrid {
  roll: RtRoll;
  /** Biggest first: each keeps clear of what stood before it (by `gap` within its own layer, its edge otherwise). */
  layers: readonly RtPropLayer[];
}

const STACKS = ['Rock_1_J', 'Rock_1_K', 'Rock_1_L', 'Rock_1_M', 'Rock_1_N', 'Rock_1_O', 'Rock_1_P', 'Rock_1_Q'];
const BUTTES = ['butte_peak', 'butte_step', 'terrace_l'];
const BOULDERS = ['Rock_2_E', 'Rock_2_F', 'Rock_2_G', 'Rock_2_H', 'Rock_3_M', 'Rock_3_N', 'Rock_3_O', 'Q_Rock_Medium_1', 'Q_Rock_Medium_2', 'Q_Rock_Medium_3'];
const CHUNKS = ['Rock_3_G', 'Rock_3_H', 'Rock_3_I', 'Rock_3_J', 'Rock_3_K', 'Rock_3_L', 'Rock_2_C', 'Rock_2_D'];
const STONES = ['Rock_3_A', 'Rock_3_B', 'Rock_3_C', 'Rock_3_D', 'Rock_3_E', 'Rock_3_F'];

/**
 * The canyon as the hybrid: a wall of big masses at the map's edge, buttes and stacks standing over the floor with
 * open ground between them and round the starts, and boulders and stones out on it, the small heaped at the big's feet.
 */
export const CANYON_HYBRID: RtHybrid = {
  roll: { high: 3, size: 34, fine: 0.3, fineSize: 9, flatStarts: 6 },
  layers: [
    {
      id: 'rim',
      pieces: [...BUTTES, 'Rock_1_J', 'Rock_1_K', 'Rock_1_L', 'Rock_1_M'],
      from: 0.82,
      to: 1.15,
      per: 120,
      high: [14, 30],
      gap: -6,
      clear: 12,
      sink: 0.08,
      heap: { count: [2, 4], spread: 4, scale: [0.12, 0.25], pieces: BOULDERS },
    },
    {
      id: 'buttes',
      pieces: BUTTES,
      from: 0.15,
      to: 0.85,
      per: 900,
      high: [7, 16],
      gap: 10,
      clear: 12,
      sink: 0.06,
      heap: { count: [3, 6], spread: 3, scale: [0.08, 0.2], pieces: [...BOULDERS, ...CHUNKS] },
    },
    {
      id: 'stacks',
      pieces: STACKS,
      from: 0.1,
      to: 0.9,
      per: 700,
      high: [4, 9],
      gap: 7,
      clear: 9,
      sink: 0.06,
      heap: { count: [2, 4], spread: 2, scale: [0.1, 0.25], pieces: [...BOULDERS, ...CHUNKS] },
    },
    {
      id: 'boulders',
      pieces: BOULDERS,
      from: 0,
      to: 0.9,
      per: 260,
      high: [1.4, 3.5],
      gap: 5,
      clear: 6,
      sink: 0.12,
      heap: { count: [1, 4], spread: 1.4, scale: [0.2, 0.4], pieces: [...CHUNKS, ...STONES] },
    },
    {
      id: 'stones',
      pieces: [...CHUNKS, ...STONES],
      from: 0,
      to: 1,
      per: 90,
      high: [0.3, 0.9],
      gap: 1.5,
      clear: 3,
      sink: 0.15,
    },
  ],
};

/** Each terrain kind laid as the hybrid; a kind with none here keeps its old ground. */
export const RT_HYBRID: Partial<Record<Exclude<RtGroundKind, 'none'>, RtHybrid>> = {
  canyon: CANYON_HYBRID,
};
