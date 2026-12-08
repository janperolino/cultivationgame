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
  /** Never breaks (the map's edge). */
  solid?: boolean;
}

/**
 * Terraces built of rock (Jan, 2026-12-08: "recreate the canyon kind of terrain by stacking the rocks on top of each
 * other"): an open floor along the map's middle, and on each side the ground stepping up in bands, each step's face a
 * row of rocks overlapping along its line, stacked in rows to the step's height, each row set back on the one under
 * it. Here and there a step is a ramp instead, a way up on foot.
 */
export interface RtWalls {
  /** The floor's half width, as a share of the map's half width (the starts stand on it). */
  floor: number;
  /** How many steps up on the north side (−y) and the south (+y). */
  north: number;
  south: number;
  /** Each ledge's depth and each step's height (metres). */
  depth: RtRange;
  step: RtRange;
  /** How each step's line wanders: two swells, each an amplitude and a wavelength (metres). */
  wobble: readonly (readonly [number, number])[];
  /** A ramp up a step every `every` metres along it, `wide` across and `run` long. */
  ramp: { every: number; wide: number; run: number };
  /**
   * Metres the ground's step climbs over, behind its line: the rock in front covers it (shipped games build cliffs so,
   * the ground's slope inside the rock models, never seen; Survival Kids, and the heightmap-and-rocks threads).
   */
  climb: number;
  /**
   * Rock on any ground too steep to walk that nothing covers yet (a ramp's sides, a step where its row left a gap;
   * Jan: "there are slopes that are unwalkable up. They should have rocks then"): the models, the least metres
   * between two, and metres each stands past the drop it covers.
   */
  cover: { pieces: readonly string[]; gap: number; rise: number };
  /** The rows of rock on a step's face. */
  rows: {
    /** The models, and the tallest a row stands (a step taller takes another row on top). */
    pieces: readonly string[];
    top: readonly string[];
    high: number;
    /** Along the line, the next rock stands this share of this one's width on (under 1: they overlap). */
    spacing: RtRange;
    /** How much of its reach a rock is set into the high side, less `ahead` metres (its face stands that far in front of
     *  the step's line, so the step is inside it), and metres each row is set back on the one under it. */
    back: number;
    ahead: number;
    setback: number;
    /** Metres the top row rises past the ledge above, breaking its lip; the share of a row sunk into what is under it. */
    rise: RtRange;
    sink: number;
    /** How far a rock turns off facing square out of its step (radians either way). */
    turn: number;
  };
}

export interface RtHybrid {
  roll: RtRoll;
  /** Terraces of stacked rock, if the kind has them. */
  walls?: RtWalls;
  /** Biggest first: each keeps clear of what stood before it (by `gap` within its own layer, its edge otherwise). */
  layers: readonly RtPropLayer[];
}

const STACKS = ['Rock_1_J', 'Rock_1_K', 'Rock_1_L', 'Rock_1_M', 'Rock_1_N', 'Rock_1_O', 'Rock_1_P', 'Rock_1_Q'];
// (Jan's Tripo buttes and terraces, as their light copies: tools/blender/decimate-props.py, about 1,500 triangles from
// about 11,700)
const BUTTES = ['T_butte_peak', 'T_butte_step', 'T_terrace_l'];
const BOULDERS = ['Rock_2_E', 'Rock_2_F', 'Rock_2_G', 'Rock_2_H', 'Rock_3_M', 'Rock_3_N', 'Rock_3_O', 'Q_Rock_Medium_1', 'Q_Rock_Medium_2', 'Q_Rock_Medium_3'];
const CHUNKS = ['Rock_3_G', 'Rock_3_H', 'Rock_3_I', 'Rock_3_J', 'Rock_3_K', 'Rock_3_L', 'Rock_2_C', 'Rock_2_D'];
const STONES = ['Rock_3_A', 'Rock_3_B', 'Rock_3_C', 'Rock_3_D', 'Rock_3_E', 'Rock_3_F'];

/**
 * How tough each kind of rock is (a placed model's integrity is its volume × the ground's rock × this; Jan: "Each one
 * will have its own hp based on size and type"): by the start of its name, the first that matches.
 */
export const RT_PROP_TOUGH: readonly (readonly [string, number])[] = [
  // KayKit's layered stacks: bedded sandstone, splits along its layers
  ['Rock_1_', 1],
  // its rounded boulders: hard, whole stone
  ['Rock_2_', 1.6],
  // its blocky chunks
  ['Rock_3_', 1.2],
  // Quaternius' rocks
  ['Q_Rock_', 1.4],
  // Jan's Tripo buttes and terraces (and their light copies, T_): soft, worn rock
  ['T_', 0.8],
  ['butte_', 0.8],
  ['terrace_', 0.8],
];

/**
 * The canyon as the hybrid: an open floor along the middle, terraces of stacked rock stepping up from it on both sides
 * (three steps north, two south), a wall of big masses at the map's edge, a few buttes and stacks standing on the
 * floor and the ledges, and boulders and stones out on it, the small heaped at the big's feet. At the scale of a
 * canyon (Jan: "the scale is still a little small ... The elevation doesnt feel grand enough ... Some trees are taller
 * than the mountains"): steps of 10 to 18 m, so the north rises some 40 m over the floor, and the rim 35 to 70 m.
 */
export const CANYON_HYBRID: RtHybrid = {
  roll: { high: 1.6, size: 30, fine: 0.3, fineSize: 9, flatStarts: 6 },
  walls: {
    floor: 0.18,
    north: 3,
    south: 2,
    depth: [13, 20],
    step: [10, 18],
    wobble: [
      [5, 90],
      [1.8, 28],
    ],
    // (a ramp's slope under RT_GROUND.steep: 18 m over 26)
    ramp: { every: 95, wide: 10, run: 26 },
    climb: 3.5,
    cover: { pieces: ['T_butte_step', 'T_butte_peak', 'T_terrace_l'], gap: 3.5, rise: 1.5 },
    rows: {
      // (the faces from Jan's Tripo terrace and buttes only: they are bedded and stepped, so a row of them reads as a
      // cliff; KayKit's mounds read as a row of beads, and its bevelled blocks, at a cliff's size, as smooth humps)
      pieces: ['T_terrace_l', 'T_terrace_l', 'T_terrace_l', 'T_butte_step', 'T_butte_step', 'T_butte_peak'],
      top: ['T_terrace_l', 'T_butte_step', 'T_butte_step', 'T_butte_peak'],
      high: 10,
      spacing: [0.35, 0.55],
      back: 0.55,
      ahead: 1.2,
      setback: 1.2,
      rise: [0.5, 3.5],
      sink: 0.12,
      turn: 0.5,
    },
  },
  layers: [
    {
      id: 'rim',
      pieces: BUTTES,
      from: 0.86,
      to: 1.2,
      per: 260,
      high: [35, 70],
      gap: -12,
      clear: 12,
      sink: 0.08,
      heap: { count: [2, 4], spread: 4, scale: [0.12, 0.25], pieces: BOULDERS },
      solid: true,
    },
    {
      id: 'buttes',
      pieces: BUTTES,
      from: 0.15,
      to: 0.85,
      per: 3200,
      high: [14, 30],
      gap: 12,
      clear: 12,
      sink: 0.06,
      heap: { count: [3, 6], spread: 3, scale: [0.08, 0.2], pieces: [...BOULDERS, ...CHUNKS] },
    },
    {
      id: 'stacks',
      pieces: STACKS,
      from: 0.1,
      to: 0.9,
      per: 1800,
      high: [8, 18],
      gap: 9,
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
      high: [2, 5],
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
      high: [0.4, 1.2],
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
