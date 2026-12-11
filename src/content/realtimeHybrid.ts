// R5.10.13, the hybrid ground (plan.md): a terrain kind's ground as rolling slopes, with the height that reads put
// there by models set into it, by layers of data (core/realtime/hybrid.ts lays them). Jan, 2026-12-08: "abandoning
// the layered heights and just using the hybrid properly, while we use assets for mountains and stuff like that".
// The way Genshin, Breath of the Wild and Diablo IV's open world build theirs: smooth ground, rock models sunk into it
// and overlapping. A new kind's ground, or a new layer, is an entry here; a new model is a glTF in a prop folder and a
// run of tools/prop-footprints.mjs.

import type { RtGroundKind, RtThingKind } from './realtimeGround.ts';

/** A range a roll falls in (metres, or a count), low to high. */
export type RtRange = readonly [number, number];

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
  /**
   * Or a box instead of the band, in shares of the half width (x0, x1, y0, y1; -y is north, the far side the camera
   * looks to): the backdrop past the map's edge.
   */
  area?: readonly [number, number, number, number];
  /** How many: one a this many square metres of its band, on average (a group's worth, when it is grouped). */
  per: number;
  /** Or just how many, whatever the map's size: a handful of landmarks. */
  count?: RtRange;
  /**
   * Grouped, not sprinkled (a pillar forest, a boulder field, a scree of stones), with open ground between groups: how
   * many to a group, how far its members stand from its middle (metres), and the least metres between two groups'
   * middles. The first of a group stands tallest, the rest at most `under` of its height, so a group reads as one
   * landform with a peak.
   */
  cluster?: { size: RtRange; radius: number; apart: number; under?: number };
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
  /** Never breaks (the map's edge, the landmarks). */
  solid?: boolean;
  /** Stands over what was laid before it (the terraces' rows), which it buries; those are left out. */
  over?: boolean;
  /** Drawn only, never rock a body meets: the backdrop past the map's edge, its feet in the sea of cloud. */
  scenery?: boolean;
  /**
   * How much wider and deeper than its own shape each stands, rolled each way (1 its own; under 1 narrower, a pillar):
   * with a mirror half the time, so the same model reads as many (Jan: "its looking repetitive").
   */
  stretch?: RtRange;
  /**
   * On a planned ground (RtPlan), where it stands instead of the band: metres from the floor's edge, low to high
   * (negative on the floor, so [-8, 0] is a wall's foot and [10, 60] the ledges), and only in these wall sections.
   */
  near?: RtRange;
  sections?: readonly string[];
  /** On a planned ground, one at each of the layout's landmark spots (RtLayout.marks), as many as `count` rolls. */
  marks?: boolean;
}

/** A step's character: its own pieces, and now and then a crown rock rising well past the lip as a spire. */
export interface RtStepStyle {
  name: string;
  pieces: readonly string[];
  top: readonly string[];
  spire?: { odds: number; rise: RtRange; wide: RtRange };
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
  /**
   * The south steps go down, not up (RtRake's trial): the floor ends in ledges falling toward the camera, each face a
   * row of rock facing south where the eye sees it. The whole ground stands their heights higher, so the bottom is at
   * zero.
   */
  southDown?: boolean;
  /** Each ledge's depth and each step's height (metres). */
  depth: RtRange;
  step: RtRange;
  /** How each step's line wanders: two swells, each an amplitude and a wavelength (metres). */
  wobble: readonly (readonly [number, number])[];
  /** A ramp up a step every `every` metres along it, `wide` across and `run` long; none, no way up on foot. */
  ramp?: { every: number; wide: number; run: number };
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
  /** The characters a step is given, one each at random (none: every step is the rows' own). */
  styles: readonly RtStepStyle[];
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
    /** How far a rock turns off facing square out of its step (radians either way), and its own stretch each way. */
    turn: number;
    stretch: RtRange;
  };
}

/**
 * The ground rising away from the camera (a trial, 2026-12-09; Jan: "the near side makes it really hard to see
 * depth"): the camera never turns and looks north, so a broad rock hides the ground north of it, about its height ×
 * tan(tilt). Shipped isometric games keep their near side low and put the height at the back and the sides (Diablo
 * IV's fixed camera, "assets in the foreground without blocking the playable space"). After everything is laid, a
 * model that hides more than `hide` metres of the arena's ground behind it is scaled down until it doesn't, and left
 * out if that takes it under `least` of its height. A wall to either side hides nothing (the camera looks straight
 * north), and a drop toward the camera hides nothing.
 */
export interface RtRake {
  /** The fight camera's tilt from straight down (degrees; FightScreen's START.tilt). */
  tilt: number;
  hide: number;
  least: number;
}

/**
 * The terrain study (docs/mockups/terrain-gen-study.md, 2026-12-09): the big shape first, from a few authored layouts
 * (Spelunky's room templates, Dead Cells' concept graphs, Path of Exile's nodes and edges). A layout is the floor the
 * fight is fought on, as a few round open places (nodes) and the channels joining them, in shares of the arena's
 * radius, −y north. The seed picks one, mirrors it east to west and jitters it; the fighters' starts are always joined
 * to it. Nodes past the map's edge (over 1.15) run the floor off it, so the gorge goes on and no layout is a bowl.
 */
export interface RtLayout {
  name: string;
  /** How often the seed picks it against the plan's others. */
  weight: number;
  /** Each node: x, y and its radius. */
  nodes: readonly (readonly [number, number, number])[];
  /** Each channel: the two nodes it joins (their places in `nodes`) and its half width. */
  links: readonly (readonly [number, number, number])[];
  /** Where its landmarks stand (x, y): on the far side and the flanks, where they are seen and hide nothing. */
  marks: readonly (readonly [number, number])[];
}

/**
 * A wall's character over a stretch of it (Frozenbyte's rule: vary the rhythm, don't let a pattern run long): the
 * walls are cut into sections some `size` metres across (round seeds, the nearest one's kind), each rolled from these.
 */
export interface RtSection {
  name: string;
  weight: number;
  /** Metres its wall's line stands out into the floor (a buttress); negative, pulled back (a recess). */
  push: number;
  /** A way up: the steps ease over this many metres instead of `climb`, and the rows leave it open. */
  ramp?: number;
  /** The step style its rows take (RtStepStyle.name); else the step's own. */
  style?: string;
}

/**
 * The plan: the floor's layouts, then the ground carved from them, climbing in steps by distance from the floor (a
 * curve over the shape, Minecraft's way, never bands along the map), each step's face a row of stacked rock as the
 * terraces' (RtWalls.rows), in sections.
 */
export interface RtPlan {
  layouts: readonly RtLayout[];
  /** How far each node may move each way, and its radius stretch (shares). */
  jitter: number;
  grow: RtRange;
  /** The floor's edge wobbled by a slow warp: metres, and the swells' size (metres). */
  warp: readonly [number, number];
  /** The steps up from the floor: how many, each ledge's depth and each step's height (metres). */
  steps: { count: number; depth: RtRange; high: RtRange };
  /** How much a step's height swells and sinks along its wall (a share either way), over swells this many metres. */
  swell: readonly [number, number];
  /** Metres a step climbs over behind its line, inside the rock in front of it (RtWalls.climb). */
  climb: number;
  /** The walls' sections: about how many metres across, and their kinds. */
  sections: { size: number; kinds: readonly RtSection[] };
  /** The rows of rock on each step's face, the step styles, and the rock over steep ground nothing covers. */
  rows: RtWalls['rows'];
  styles: readonly RtStepStyle[];
  cover: RtWalls['cover'];
}

export interface RtHybrid {
  roll: RtRoll;
  /** The floor laid out first and the ground carved from it (RtPlan), in place of the terraces' bands. */
  plan?: RtPlan;
  /** The near side kept low (RtRake), if the variant asks. */
  rake?: RtRake;
  /** Terraces of stacked rock, if the kind has them. */
  walls?: RtWalls;
  /** Biggest first: each keeps clear of what stood before it (by `gap` within its own layer, its edge otherwise). */
  layers: readonly RtPropLayer[];
  /**
   * The rules' own things left off this ground (ground.ts placeThings): where the models are the rock, its boulders,
   * stones and spires aren't stood as well, and the ancient trees not where they would stand over its cliffs.
   */
  without: readonly RtThingKind[];
}

// ── Scale-separated & region-distinct rock asset pools ────────────────────────────────────────────────────────────
// 1. CANYON — MEGA TIER (30m - 320m): monumental spires, twin peaks, tiered massifs, wind-eroded sky-arches & hoodoos
//    (make-canyon-monoliths.py + make-canyon-arches.py)
const MEGA_SPIRES = ['B_mono_a', 'B_mono_b', 'B_mono_d', 'B_mono_e'];
const MEGA_MASSIFS = ['B_mono_c', 'B_mono_f', 'B_mono_a', 'B_mono_e'];
const CANYON_ARCHES = ['B_arch_a', 'B_arch_b', 'B_arch_c'];
const CANYON_HOODOO = ['B_overhang_a'];
// 2. CANYON — MEDIUM / CLIFF TIER (8m - 30m): stepped sandstone terraces, buttresses & undercut cliff brows
const CLIFF_SLABS = ['B_slab_a', 'B_slab_b', 'B_slab_c', 'B_slab_e', 'B_slab_g', 'B_overhang_b'];
// Jan's light Tripo terraces & buttes (~1,500 tris) mixed into medium cliffs & distant backdrops; the L terrace as the
// two straight blocks it was cut into at its bend (Jan: "it looks too weird and obvious that they are corners")
const BUTTES = ['T_butte_peak', 'T_butte_step', 'T_terrace_long', 'T_terrace_short'];
// 3. CANYON — SMALL / FLOOR TIER (1.5m - 7.5m): craggy angular outcrops & wind-cut anvil rocks (floor cover only)
const SMALL_OUTCROPS = ['B_slab_d', 'B_slab_f', 'B_slab_h', 'B_overhang_c'];
const BOULDERS = [
  'Rock_2_E',
  'Rock_2_F',
  'Rock_2_G',
  'Rock_2_H',
  'Rock_3_M',
  'Rock_3_N',
  'Rock_3_O',
  'Q_Rock_Medium_1',
  'Q_Rock_Medium_2',
  'Q_Rock_Medium_3',
];
const CHUNKS = [
  'Rock_3_G',
  'Rock_3_H',
  'Rock_3_I',
  'Rock_3_J',
  'Rock_3_K',
  'Rock_3_L',
  'Rock_2_C',
  'Rock_2_D',
];
const STONES = ['Rock_3_A', 'Rock_3_B', 'Rock_3_C', 'Rock_3_D', 'Rock_3_E', 'Rock_3_F'];

// 4. BROKEN HIGHLANDS — FRACTURED TILTED SLATE SLABS (make-slate-slabs.py): parallel dipping metamorphic plates
const SLATE_MEGA = ['B_slate_a', 'B_slate_b'];
const SLATE_CLIFFS = ['B_slate_c', 'B_slate_d'];
const SLATE_BOULDERS = ['B_slate_e', 'B_slate_d', 'B_slate_f'];
const SLATE_SCREE = ['B_slate_f', ...CHUNKS];

// 5. MOUNTAIN PASS — CRAGGY SHEARED ALPINE GORGE WALLS (make-pass-crags.py): jagged fault-cleaved cliff fins
const PASS_MEGA = ['B_pass_d', 'B_pass_c', 'B_pass_a'];
const PASS_WALLS = ['B_pass_a', 'B_pass_b', 'B_pass_c'];
const PASS_FALLEN = ['B_pass_e', 'B_fallen_a', 'B_fallen_b'];
const PASS_BOULDERS = ['B_pass_e', 'B_pass_f'];
const PASS_SCREE = ['B_pass_f', ...CHUNKS];

// 6. FOREST / FIELD / VILLAGE — WEATHERED ROUNDED MOSS & GRANITE DOMES (make-moss-boulders.py): soft Shan-Shui forms
const MOSS_MASSIFS = ['B_moss_a'];
const MOSS_OUTCROPS = ['B_moss_b', 'B_moss_c'];
const MOSS_BOULDERS = [
  'B_moss_d',
  'B_moss_e',
  'B_moss_c',
  'Q_Rock_Medium_1',
  'Q_Rock_Medium_2',
  'Q_Rock_Medium_3',
];
const MOSS_STONES = ['B_moss_f', 'Rock_2_E', 'Rock_2_F', 'Rock_3_A', 'Rock_3_B'];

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
  // mega monoliths, wind-eroded arches/overhangs, stepped canyon slabs, slate, pass crags & weathered granite
  ['B_mono_', 1.25],
  ['B_arch_', 1.15],
  ['B_overhang_', 1.0],
  ['B_slate_', 0.95],
  ['B_pass_', 1.45],
  ['B_moss_', 1.5],
  ['B_pillar_', 1],
  ['B_fallen_', 1],
  ['B_slab_', 1.1],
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
    // (Jan: "Leave more open space in the middle for this terrain": the floor about 66 m across)
    floor: 0.3,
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
    cover: {
      pieces: ['B_slab_a', 'B_slab_b', 'B_slab_c', 'B_slab_g', 'B_overhang_b', 'T_butte_step', 'T_terrace_long', 'T_terrace_short'],
      gap: 4.5,
      rise: 1.5,
    },
    // (Jan: "its looking repetitive ... Refer to mystical terrain ... Or real life terrain but more exaggerted": the
    // steps take the characters of the landforms xianxia draws on, from distinct silhouette families)
    styles: [
      // Danxia: long bedded walls, layer on layer with occasional wind-carved overhanging brows
      {
        name: 'bedded',
        pieces: ['B_slab_a', 'B_slab_b', 'B_slab_c', 'B_slab_g', 'B_overhang_b', 'T_terrace_long', 'T_terrace_short'],
        top: ['B_slab_a', 'B_slab_b', 'B_slab_g', 'B_overhang_b', 'T_terrace_long', 'T_terrace_short'],
      },
      // wind-carved overhanging brows & buttressed alcoves breaking vertical wall flatness
      {
        name: 'buttressed',
        pieces: ['B_slab_e', 'B_slab_b', 'B_slab_c', 'B_slab_g', 'B_overhang_b', 'T_butte_step'],
        top: ['B_slab_e', 'B_slab_g', 'B_overhang_b', 'T_butte_step'],
        spire: { odds: 0.14, rise: [4, 10], wide: [0.7, 1] },
      },
      // Zhangjiajie: a crown of spires & wind-eroded hoodoos rising out of the cliff lip
      {
        name: 'spired',
        pieces: ['B_slab_e', 'B_overhang_b', 'B_slab_g', 'B_slab_c', 'T_butte_step'],
        top: ['B_mono_a', 'B_mono_b', 'B_overhang_a', 'B_slab_e', 'T_butte_peak'],
        spire: { odds: 0.35, rise: [8, 22], wide: [0.55, 0.85] },
      },
    ],
    rows: {
      // Medium-tier stepped sandstone cliff slabs & undercut brows (small outcrops stay on the arena floor)
      pieces: ['B_slab_a', 'B_slab_b', 'B_slab_c', 'B_slab_e', 'B_slab_g', 'B_overhang_b', 'T_terrace_long', 'T_terrace_short', 'T_butte_step'],
      top: ['B_slab_a', 'B_slab_b', 'B_slab_c', 'B_slab_e', 'B_slab_g', 'B_overhang_b', 'T_butte_step'],
      high: 10,
      spacing: [0.45, 0.65],
      back: 0.55,
      ahead: 1.2,
      setback: 1.2,
      rise: [0.5, 3.5],
      sink: 0.12,
      turn: 0.5,
      stretch: [0.8, 1.35],
    },
  },
  layers: [
    {
      // the landmarks (Jan: "Its the sense of scale that really matters"): monumental xianxia monoliths & sky-windows
      id: 'giants',
      pieces: [...MEGA_SPIRES, 'B_arch_b'],
      from: 0.55,
      to: 1.0,
      per: 1,
      count: [3, 4],
      high: [110, 165],
      gap: 45,
      clear: 30,
      sink: 0.08,
      solid: true,
      over: true,
      stretch: [0.65, 0.92],
      heap: {
        count: [4, 7],
        spread: 10,
        scale: [0.06, 0.12],
        pieces: [...CLIFF_SLABS, ...SMALL_OUTCROPS],
      },
    },
    {
      // past the map's far edge, the side the camera looks to: monumental peaks, natural stone bridges & sky-windows
      id: 'backdrop',
      pieces: [...MEGA_SPIRES, ...MEGA_MASSIFS, ...CANYON_ARCHES, ...CANYON_HOODOO],
      from: 0,
      to: 0,
      area: [-2.6, 2.6, -2.7, -1.25],
      per: 14000,
      cluster: { size: [3, 6], radius: 55, apart: 110, under: 0.7 },
      high: [150, 320],
      gap: -15,
      clear: 0,
      sink: 0.3,
      solid: true,
      scenery: true,
      stretch: [0.65, 1.05],
    },
    {
      // and lower down either flank
      id: 'flank-w',
      pieces: [...MEGA_SPIRES, ...MEGA_MASSIFS, ...CANYON_ARCHES],
      from: 0,
      to: 0,
      area: [-2.2, -1.25, -1.25, 0.5],
      per: 7000,
      cluster: { size: [2, 5], radius: 40, apart: 90, under: 0.7 },
      high: [90, 200],
      gap: -10,
      clear: 0,
      sink: 0.3,
      solid: true,
      scenery: true,
      stretch: [0.65, 1.05],
    },
    {
      id: 'flank-e',
      pieces: [...MEGA_SPIRES, ...MEGA_MASSIFS, ...CANYON_ARCHES],
      from: 0,
      to: 0,
      area: [1.25, 2.2, -1.25, 0.5],
      per: 7000,
      cluster: { size: [2, 5], radius: 40, apart: 90, under: 0.7 },
      high: [90, 200],
      gap: -10,
      clear: 0,
      sink: 0.3,
      solid: true,
      scenery: true,
      stretch: [0.65, 1.05],
    },
    {
      id: 'rim',
      pieces: [...MEGA_MASSIFS, 'B_overhang_a', 'B_arch_c', 'B_slab_e', 'B_slab_g'],
      from: 0.95,
      to: 1.24,
      per: 260,
      high: [35, 70],
      gap: -12,
      clear: 12,
      sink: 0.08,
      heap: {
        count: [2, 4],
        spread: 4,
        scale: [0.12, 0.25],
        pieces: [...SMALL_OUTCROPS, ...BOULDERS],
      },
      solid: true,
      stretch: [0.72, 1.12],
    },
    {
      // Mega-scale Zhangjiajie monolith spires, portal crags & wind-carved hoodoos on ledges and edge
      id: 'pillars',
      pieces: [...MEGA_SPIRES, 'B_overhang_a', 'B_arch_c'],
      from: 0.3,
      to: 1.05,
      // (in forests, a tall one and its lesser round it, open ground between forests)
      per: 5000,
      cluster: { size: [3, 6], radius: 20, apart: 55, under: 0.65 },
      high: [30, 75],
      gap: 3,
      clear: 15,
      sink: 0.05,
      stretch: [0.72, 1.05],
      heap: {
        count: [2, 5],
        spread: 4,
        scale: [0.08, 0.16],
        pieces: [...SMALL_OUTCROPS, ...CHUNKS],
      },
    },
    {
      // Medium-tier stepped mesas and cliff buttes (14-30m)
      id: 'buttes',
      pieces: [...CLIFF_SLABS, 'B_mono_c', 'B_mono_f', ...BUTTES],
      from: 0.4,
      to: 0.85,
      per: 3200,
      high: [14, 30],
      gap: 12,
      stretch: [0.75, 1.3],
      clear: 12,
      sink: 0.06,
      heap: {
        count: [3, 6],
        spread: 3,
        scale: [0.08, 0.2],
        pieces: [...SMALL_OUTCROPS, ...CHUNKS],
      },
    },
    {
      // Medium-tier canyon cover stacks & stepped crags (8-18m)
      id: 'stacks',
      pieces: CLIFF_SLABS,
      from: 0.35,
      to: 0.9,
      per: 1800,
      high: [8, 18],
      gap: 9,
      stretch: [0.75, 1.2],
      clear: 9,
      sink: 0.06,
      heap: {
        count: [2, 4],
        spread: 2,
        scale: [0.1, 0.25],
        pieces: [...SMALL_OUTCROPS, ...CHUNKS],
      },
    },
    {
      // pillars that came down: lying in the drums they broke into, low cover across the floor
      id: 'fallen',
      pieces: ['B_fallen_a', 'B_fallen_b', 'B_fallen_c'],
      from: 0.3,
      to: 0.9,
      per: 900,
      high: [4.5, 7.5],
      gap: 8,
      stretch: [0.85, 1.25],
      clear: 12,
      sink: 0.1,
      heap: { count: [2, 4], spread: 3, scale: [0.15, 0.3], pieces: [...BOULDERS, ...CHUNKS] },
    },
    {
      // Small-tier floor boulder massifs & low crag cover (2-6m — strictly small-scale assets)
      id: 'boulders',
      pieces: [...SMALL_OUTCROPS, ...SMALL_OUTCROPS, ...BOULDERS],
      from: 0.2,
      to: 0.9,
      // (in fields, not sprinkled)
      per: 1500,
      cluster: { size: [3, 7], radius: 8, apart: 24, under: 0.7 },
      high: [2, 6],
      gap: 5,
      stretch: [0.7, 1.4],
      clear: 6,
      sink: 0.12,
      heap: { count: [1, 4], spread: 1.4, scale: [0.2, 0.4], pieces: [...CHUNKS, ...STONES] },
    },
    {
      id: 'stones',
      pieces: [...CHUNKS, ...STONES],
      from: 0,
      to: 1,
      // (in screes)
      per: 900,
      cluster: { size: [5, 10], radius: 3.5, apart: 18, under: 0.8 },
      high: [0.4, 1.2],
      gap: 1.5,
      stretch: [0.7, 1.5],
      clear: 3,
      sink: 0.15,
    },
  ],
  without: ['boulder', 'stone', 'rock', 'spire', 'ancient'],
};

/** One of the canyon's layers by its id, to take into another kind's (retuned with a spread). */
const canyon = (id: string): RtPropLayer => CANYON_HYBRID.layers.find((l) => l.id === id)!;
/** The rules' rock left off wherever the models are the rock. */
const MODEL_ROCK: readonly RtThingKind[] = ['boulder', 'stone', 'rock', 'spire'];

// R5.10.16 (Jan, 2026-12-09: "every terrain on the 3D ground, and the 2D gone"): the other kinds' first entries, from
// the canyon's layers retuned. Their own terrains are later phases (R5.10.17 on, docs/mockups/r5-10-14-arenas.md).

/** Open country: long low swells, weathered rounded granite tors & mossy boulders, rolling Shan-Shui dome horizons. */
export const FIELD_HYBRID: RtHybrid = {
  roll: { high: 3, size: 48, fine: 0.3, fineSize: 12, flatStarts: 6 },
  layers: [
    { ...canyon('backdrop'), pieces: MOSS_MASSIFS, high: [42, 88], stretch: [0.9, 1.35] },
    { ...canyon('flank-w'), pieces: MOSS_MASSIFS, high: [32, 68], stretch: [0.9, 1.3] },
    { ...canyon('flank-e'), pieces: MOSS_MASSIFS, high: [32, 68], stretch: [0.9, 1.3] },
    {
      ...canyon('stacks'),
      pieces: MOSS_OUTCROPS,
      from: 0.4,
      to: 1,
      per: 1,
      count: [2, 4],
      high: [4, 7.5],
      heap: { count: [2, 4], spread: 2, scale: [0.15, 0.3], pieces: MOSS_STONES },
    },
    {
      ...canyon('boulders'),
      pieces: MOSS_BOULDERS,
      from: 0.15,
      to: 1,
      per: 2400,
      high: [1.6, 4.4],
      heap: { count: [1, 3], spread: 1.4, scale: [0.22, 0.4], pieces: MOSS_STONES },
    },
    { ...canyon('stones'), pieces: MOSS_STONES, per: 1400 },
  ],
  without: MODEL_ROCK,
};

/** A wood: rolling ground, weathered rounded moss boulders, whaleback outcrops & granite tors among its trees. */
export const FOREST_HYBRID: RtHybrid = {
  roll: { high: 3.5, size: 36, fine: 0.35, fineSize: 10, flatStarts: 6 },
  layers: [
    { ...canyon('backdrop'), pieces: MOSS_MASSIFS, high: [48, 105], stretch: [0.9, 1.35] },
    {
      ...canyon('stacks'),
      pieces: MOSS_OUTCROPS,
      from: 0.3,
      to: 1,
      per: 1,
      count: [2, 4],
      high: [3.8, 7.2],
      heap: { count: [2, 4], spread: 2, scale: [0.16, 0.32], pieces: MOSS_STONES },
    },
    {
      ...canyon('boulders'),
      pieces: MOSS_BOULDERS,
      from: 0.15,
      to: 1,
      per: 2000,
      high: [1.6, 4.6],
      heap: { count: [1, 3], spread: 1.4, scale: [0.22, 0.4], pieces: MOSS_STONES },
    },
    { ...canyon('stones'), pieces: MOSS_STONES, per: 1600 },
  ],
  without: MODEL_ROCK,
};

/** A village street: near level (its houses stand on level ground), rolling Shan-Shui backdrop hills & smooth stones. */
export const VILLAGE_HYBRID: RtHybrid = {
  roll: { high: 0.5, size: 60, fine: 0.2, fineSize: 15, flatStarts: 8 },
  layers: [
    { ...canyon('backdrop'), pieces: MOSS_MASSIFS, high: [40, 86], stretch: [0.9, 1.35] },
    { ...canyon('stones'), pieces: MOSS_STONES, from: 0.6, to: 1, per: 2400 },
  ],
  without: MODEL_ROCK,
};

/**
 * A mountain pass: a narrow floor between craggy fault-sheared alpine gorge walls (B_pass_a..f), serrated fang peaks
 * past the edge, and freshly cleaved avalanche rockfall on the floor.
 */
export const PASS_HYBRID: RtHybrid = {
  roll: { high: 1.2, size: 30, fine: 0.3, fineSize: 9, flatStarts: 6 },
  walls: {
    ...CANYON_HYBRID.walls!,
    floor: 0.3,
    north: 2,
    south: 1,
    depth: [6, 10],
    step: [26, 34],
    // (straighter than the canyon's: a pass is a cut, its floor narrow enough already)
    wobble: [
      [2, 90],
      [0.8, 28],
    ],
    // (no ramps: a wall this tall is climbed by a movement art or flown over, and a ramp's run ate the narrow floor)
    ramp: undefined,
    cover: { pieces: PASS_WALLS, gap: 4.5, rise: 1.8 },
    styles: [
      // Steep fault-sheared alpine gorge walls with jagged sawtooth crests
      { name: 'sheared', pieces: PASS_WALLS, top: ['B_pass_a', 'B_pass_c'] },
      // Jutting razor cliff fins and overhanging gorge prows
      {
        name: 'prowed',
        pieces: ['B_pass_b', 'B_pass_c', 'B_pass_a'],
        top: ['B_pass_c', 'B_pass_b', 'B_pass_d'],
        spire: { odds: 0.25, rise: [7, 16], wide: [0.65, 0.95] },
      },
    ],
    rows: {
      ...CANYON_HYBRID.walls!.rows,
      pieces: PASS_WALLS,
      top: ['B_pass_a', 'B_pass_b', 'B_pass_c'],
      high: 13,
      rise: [1.0, 4.5],
      turn: 0.42,
    },
  },
  layers: [
    { ...canyon('backdrop'), pieces: [...PASS_MEGA, 'B_mono_b'] },
    { ...canyon('flank-w'), pieces: PASS_MEGA },
    { ...canyon('flank-e'), pieces: PASS_MEGA },
    {
      ...canyon('rim'),
      pieces: PASS_MEGA,
      heap: { count: [2, 4], spread: 4, scale: [0.12, 0.24], pieces: PASS_BOULDERS },
    },
    {
      ...canyon('fallen'),
      pieces: PASS_FALLEN,
      from: 0.25,
      per: 700,
      heap: { count: [2, 4], spread: 3, scale: [0.15, 0.3], pieces: PASS_SCREE },
    },
    {
      ...canyon('boulders'),
      pieces: PASS_BOULDERS,
      from: 0.15,
      per: 1200,
      heap: { count: [1, 4], spread: 1.5, scale: [0.2, 0.4], pieces: PASS_SCREE },
    },
    { ...canyon('stones'), pieces: PASS_SCREE },
  ],
  without: ['boulder', 'stone', 'rock', 'spire', 'ancient'],
};

/** Broken highlands: sweeping swells and fractured tilted tectonic slate slabs, dipping escarpments & upthrust spires. */
export const HIGHLANDS_HYBRID: RtHybrid = {
  roll: { high: 9, size: 55, fine: 0.3, fineSize: 14, flatStarts: 7 },
  walls: {
    ...CANYON_HYBRID.walls!,
    floor: 0.5,
    north: 1,
    south: 0,
    step: [8, 14],
    cover: { pieces: SLATE_CLIFFS, gap: 4.5, rise: 1.5 },
    styles: [
      { name: 'dipping', pieces: SLATE_CLIFFS, top: ['B_slate_c', 'B_slate_d'] },
      {
        name: 'upthrust',
        pieces: ['B_slate_d', 'B_slate_c'],
        top: ['B_slate_b', 'B_slate_a', 'B_slate_d'],
        spire: { odds: 0.28, rise: [6, 16], wide: [0.7, 1.0] },
      },
    ],
    rows: {
      ...CANYON_HYBRID.walls!.rows,
      pieces: SLATE_CLIFFS,
      top: ['B_slate_c', 'B_slate_d'],
      high: 9,
      turn: 0.38,
    },
  },
  layers: [
    {
      ...canyon('giants'),
      pieces: SLATE_MEGA,
      count: [1, 2],
      high: [70, 115],
      heap: { count: [4, 7], spread: 10, scale: [0.06, 0.14], pieces: [...SLATE_CLIFFS, 'B_slate_e'] },
    },
    { ...canyon('backdrop'), pieces: [...SLATE_MEGA, 'B_pass_d'] },
    { ...canyon('flank-w'), pieces: SLATE_MEGA },
    { ...canyon('flank-e'), pieces: SLATE_MEGA },
    {
      ...canyon('rim'),
      pieces: [...SLATE_MEGA, 'B_slate_c'],
      heap: { count: [2, 4], spread: 4, scale: [0.12, 0.25], pieces: SLATE_BOULDERS },
    },
    {
      ...canyon('pillars'),
      pieces: ['B_slate_b', 'B_slate_a', 'B_slate_d'],
      from: 0.25,
      per: 3800,
      heap: { count: [2, 5], spread: 4, scale: [0.08, 0.16], pieces: SLATE_BOULDERS },
    },
    {
      ...canyon('buttes'),
      pieces: [...SLATE_CLIFFS, 'B_slate_a'],
      from: 0.3,
      to: 0.95,
      per: 2400,
      heap: { count: [3, 6], spread: 3, scale: [0.1, 0.22], pieces: SLATE_BOULDERS },
    },
    {
      ...canyon('stacks'),
      pieces: ['B_slate_d', 'B_slate_c', 'B_slate_e'],
      from: 0.25,
      to: 1,
      heap: { count: [2, 4], spread: 2, scale: [0.12, 0.26], pieces: SLATE_SCREE },
    },
    {
      ...canyon('boulders'),
      pieces: SLATE_BOULDERS,
      heap: { count: [1, 4], spread: 1.4, scale: [0.2, 0.4], pieces: SLATE_SCREE },
    },
    { ...canyon('stones'), pieces: SLATE_SCREE },
  ],
  without: ['boulder', 'stone', 'rock', 'spire', 'ancient'],
};

/**
 * R5.10.17: the canyon's second look, the pillar basin (Zhangjiajie's Wulingyuan, exaggerated): no terraces, a wide
 * floor of long swells ringed by forests of pillars, pierced sky-windows, natural stone arches & cantilevered hoodoos.
 */
export const CANYON_BASIN: RtHybrid = {
  roll: { high: 2.6, size: 42, fine: 0.3, fineSize: 11, flatStarts: 6 },
  layers: [
    {
      ...canyon('giants'),
      pieces: ['B_arch_b', 'B_mono_a', 'B_mono_b', 'B_mono_e', 'B_overhang_a'],
      from: 0.5,
      to: 1.05,
      count: [4, 6],
      high: [120, 180],
    },
    canyon('backdrop'),
    canyon('flank-w'),
    canyon('flank-e'),
    {
      // the ring: mega-scale spires, sky-windows, stone arches & wind-eroded hoodoos ringing the basin wall
      id: 'ring',
      pieces: [...CANYON_ARCHES, ...CANYON_HOODOO, ...MEGA_SPIRES],
      // (on the arena's edge, R about 0.87 of the half width, and past it: the wall the floor is ringed by)
      from: 0.8,
      to: 1.15,
      per: 700,
      cluster: { size: [3, 6], radius: 16, apart: 30, under: 0.7 },
      high: [45, 95],
      gap: -4,
      clear: 12,
      sink: 0.05,
      solid: true,
      stretch: [0.75, 1.15],
      heap: {
        count: [2, 4],
        spread: 5,
        scale: [0.06, 0.12],
        pieces: [...CLIFF_SLABS, ...SMALL_OUTCROPS],
      },
    },
    {
      ...canyon('pillars'),
      pieces: ['B_overhang_a', 'B_arch_c', ...MEGA_SPIRES],
      from: 0.3,
      to: 0.78,
      per: 3600,
      high: [26, 60],
    },
    {
      ...canyon('stacks'),
      pieces: ['B_overhang_b', 'B_overhang_c', ...CLIFF_SLABS],
      from: 0.3,
      to: 0.85,
      per: 2600,
    },
    { ...canyon('fallen'), from: 0.25, per: 700 },
    { ...canyon('boulders'), from: 0.15 },
    canyon('stones'),
  ],
  without: ['boulder', 'stone', 'rock', 'spire', 'ancient'],
};

/**
 * The canyon rebuilt on the terrain study (docs/mockups/terrain-gen-study.md, Jan's pick, 2026-12-09: "plan, carve,
 * dress"): a gorge laid out first from one of four layouts (it bends, forks, narrows or opens into a bay), running off
 * the map both ways; the ground climbing in four steps by distance from its floor, so the terraces follow the gorge's
 * line, the walls in sections (bedded runs, buttresses pushed out, recesses, ramps of fallen rock); the rock placed by
 * where it is against the floor, not in rings; its landmarks where the layout puts them. The near side climbs as the
 * far (Jan: "Same as north for now cuz im testing out camera fixes").
 */
export const CANYON_GORGE: RtHybrid = {
  roll: { high: 1.6, size: 30, fine: 0.3, fineSize: 9, flatStarts: 6 },
  plan: {
    layouts: [
      {
        // the gorge swings north round a spur of the south wall
        name: 'bend',
        weight: 1,
        nodes: [
          [-2.4, 0.2, 0.3],
          [-0.45, 0.12, 0.32],
          [0.1, -0.42, 0.38],
          [0.62, -0.05, 0.32],
          [2.4, 0.3, 0.3],
        ],
        links: [
          [0, 1, 0.29],
          [1, 2, 0.3],
          [2, 3, 0.31],
          [3, 4, 0.29],
        ],
        marks: [
          [0.15, -0.98],
          [-1.0, -0.72],
        ],
      },
      {
        // a side gorge branches off north, a landmark on the tongue between them
        name: 'fork',
        weight: 1,
        nodes: [
          [-2.4, 0.1, 0.3],
          [-0.42, 0.02, 0.33],
          [0.12, -0.05, 0.4],
          [0.58, 0.06, 0.33],
          [2.4, 0.18, 0.3],
          [0.55, -2.4, 0.27],
        ],
        links: [
          [0, 1, 0.29],
          [1, 2, 0.31],
          [2, 3, 0.31],
          [3, 4, 0.29],
          [2, 5, 0.27],
        ],
        marks: [
          [-0.3, -0.72],
          [1.05, -0.75],
        ],
      },
      {
        // two buttresses pinch the middle, the floor opening wide either side
        name: 'narrows',
        weight: 1,
        nodes: [
          [-2.4, 0.02, 0.36],
          [-0.55, 0, 0.47],
          [0, 0.03, 0.19],
          [0.55, -0.02, 0.47],
          [2.4, 0.06, 0.36],
        ],
        links: [
          [0, 1, 0.35],
          [1, 2, 0.19],
          [2, 3, 0.19],
          [3, 4, 0.35],
        ],
        marks: [
          [0.02, -0.82],
          [-1.05, -0.8],
        ],
      },
      {
        // the north wall pulled back into a wide bay
        name: 'bay',
        weight: 1,
        nodes: [
          [-2.4, 0.12, 0.29],
          [-0.48, 0.06, 0.33],
          [0.18, -0.36, 0.55],
          [0.72, 0.06, 0.31],
          [2.4, 0.14, 0.29],
        ],
        links: [
          [0, 1, 0.28],
          [1, 2, 0.3],
          [2, 3, 0.3],
          [3, 4, 0.28],
        ],
        marks: [
          [0.25, -1.08],
          [-0.95, -0.62],
        ],
      },
    ],
    jitter: 0.06,
    grow: [0.9, 1.1],
    warp: [7, 45],
    steps: { count: 4, depth: [16, 26], high: [10, 18] },
    swell: [0.3, 70],
    climb: 3.5,
    sections: {
      size: 38,
      kinds: [
        { name: 'run', weight: 3, push: 0, style: 'bedded' },
        { name: 'buttress', weight: 1.5, push: 7, style: 'spired' },
        { name: 'recess', weight: 1, push: -6, style: 'buttressed' },
        { name: 'ramp', weight: 1, push: 0, ramp: 30 },
      ],
    },
    rows: CANYON_HYBRID.walls!.rows,
    styles: CANYON_HYBRID.walls!.styles,
    cover: CANYON_HYBRID.walls!.cover,
  },
  layers: [
    // (the landmarks where the layout puts them, on the far side and the flanks)
    { ...canyon('giants'), marks: true, count: [1, 2] },
    // (the peaks past the edge off the gorge's line, so it reads as going on between them)
    { ...canyon('backdrop'), near: [20, 1e4] },
    { ...canyon('flank-w'), near: [15, 1e4] },
    { ...canyon('flank-e'), near: [15, 1e4] },
    {
      // a buttress's own tower, out at its point, burying the rows it stands over
      id: 'buttress',
      pieces: BUTTES,
      from: 0,
      to: 0,
      near: [-8, 2],
      sections: ['buttress'],
      per: 1400,
      high: [18, 30],
      gap: 14,
      clear: 14,
      sink: 0.06,
      over: true,
      stretch: [0.8, 1.2],
      heap: { count: [3, 6], spread: 4, scale: [0.08, 0.18], pieces: [...BOULDERS, ...CHUNKS] },
    },
    // (pillar forests up the terraces, never on the floor; buttes set into the walls, a big mass breaking a long run;
    // stacks at the walls' feet: each over the rows it meets, standing from the lowest ground under it)
    { ...canyon('pillars'), near: [18, 1e4], over: true },
    { ...canyon('buttes'), near: [2, 60], per: 3000, over: true },
    { ...canyon('stacks'), near: [-12, -3], per: 2200, over: true },
    // (fallen pillars on the floor along the walls, its middle left open)
    { ...canyon('fallen'), near: [-16, -4], per: 700 },
    {
      // a ramp's fallen rock, up its slope and spilling onto the floor
      id: 'talus',
      pieces: [...BOULDERS, ...CHUNKS],
      from: 0,
      to: 0,
      near: [-6, 45],
      sections: ['ramp'],
      per: 500,
      cluster: { size: [3, 6], radius: 6, apart: 14, under: 0.7 },
      high: [1.5, 4.5],
      gap: 1,
      clear: 6,
      sink: 0.15,
      stretch: [0.7, 1.4],
    },
    // (boulder fields at the walls' feet)
    { ...canyon('boulders'), near: [-10, 3], per: 900 },
    canyon('stones'),
  ],
  without: ['boulder', 'stone', 'rock', 'spire', 'ancient'],
};

// ── R5.10.17: variants and modifiers ─────────────────────────────────────────────────────────────────────────────

/** One look a terrain kind takes (docs/mockups/r5-10-14-arenas.md): its own ground, layers and backdrop. */
export interface RtVariant extends RtHybrid {
  id: string;
  /** How often a fight's seed picks it against the kind's others. */
  weight: number;
}

/** A terrain kind's looks, the first its plainest. */
export interface RtTerrain {
  variants: readonly RtVariant[];
}

/** What lies over any variant (the coast's tide, an aftermath): RT_MODS. */
export type RtModId = 'flooded' | 'burnt' | 'after-tide';
/** The shader session's hooks: the season and the weather a fight is fought in (the hour is the record's `day`). */
export type RtSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type RtWeather = 'clear' | 'mist' | 'rain' | 'snow';

/**
 * How a fight's ground looks, as what calls it asks (the dev screen's `&variant=basin&mods=burnt`): a variant by its
 * id (the seed picks one when unset), the modifiers over it, and the season and weather the view lights it by.
 */
export interface RtArenaLook {
  variant?: string;
  mods?: readonly RtModId[];
  season?: RtSeason;
  weather?: RtWeather;
}

export interface RtMod {
  /**
   * Standing water over the low ground, the tide's line (a shallow wade: it never burns and puts a burning fighter
   * out): up to this share of the way from the rolling ground's lowest to its highest inside the arena.
   */
  water?: number;
  /** Ash over this share of the ground that isn't rock, in patches `size` metres across; nothing there burns again. */
  ash?: { share: number; size: number };
  /** This share of what burns (trees, houses) stands burnt out, or lies charred where it fell. */
  char?: number;
  /** This share of the rock that can break lies broken already, as rubble (with what stood on it). */
  broken?: number;
}

/**
 * The modifiers (design.md § Arenas): the tide's water line, a burnt place, and the ground a beast tide went over
 * (scorched in patches, the rock broken, the trees half down; its bones are models still to come).
 */
export const RT_MODS: Record<RtModId, RtMod> = {
  flooded: { water: 0.32 },
  burnt: { ash: { share: 0.85, size: 9 }, char: 1 },
  'after-tide': { ash: { share: 0.3, size: 5 }, char: 0.35, broken: 0.35 },
};

/** Each terrain kind's looks (R5.10.17: a kind holds variants; R5.10.16: every kind on the hybrid). */
export const RT_TERRAIN: Record<Exclude<RtGroundKind, 'none'>, RtTerrain> = {
  field: { variants: [{ id: 'open', weight: 1, ...FIELD_HYBRID }] },
  pass: { variants: [{ id: 'cut', weight: 1, ...PASS_HYBRID }] },
  canyon: {
    variants: [
      { id: 'terraces', weight: 1, ...CANYON_HYBRID },
      { id: 'basin', weight: 1, ...CANYON_BASIN },
      // (a trial, by id only: `&variant=raked`; the terraces climbing north, the floor ending south in two ledges
      // falling toward the camera, and nothing hiding more than 5 m of ground behind it)
      {
        id: 'raked',
        weight: 0,
        ...CANYON_HYBRID,
        walls: { ...CANYON_HYBRID.walls!, south: 2, southDown: true },
        rake: { tilt: 45, hide: 5, least: 0.2 },
      },
      // (the terrain study's rebuild, by id only till Jan has walked it: `&variant=gorge`)
      { id: 'gorge', weight: 0, ...CANYON_GORGE },
    ],
  },
  forest: { variants: [{ id: 'wood', weight: 1, ...FOREST_HYBRID }] },
  village: {
    variants: [
      { id: 'street', weight: 1, ...VILLAGE_HYBRID },
      { id: 'hamlet', weight: 0.75, ...VILLAGE_HYBRID },
      {
        id: 'town',
        weight: 1,
        ...VILLAGE_HYBRID,
        roll: { high: 0.35, size: 65, fine: 0.14, fineSize: 16, flatStarts: 8 },
      },
      {
        id: 'city',
        weight: 0.9,
        ...VILLAGE_HYBRID,
        roll: { high: 0.3, size: 70, fine: 0.12, fineSize: 18, flatStarts: 8 },
      },
    ],
  },
  highlands: { variants: [{ id: 'broken', weight: 1, ...HIGHLANDS_HYBRID }] },
};
