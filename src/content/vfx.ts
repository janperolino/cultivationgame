// The VFX library's effects, as data (docs/vfx/library.md; Jan, 2026-12-09: "lets establish a vfx library"). An
// effect is a recipe of layers, and each layer throws pieces of one building block (ui/realtime/vfx/blocks.ts): a
// glow, a puff, a shard, a ring, an arc, a spark, a ground mark, a light, a flame or a beat. Every block is real 3D in the
// scene (a volume, a solid, a band or a swept arc), never a flat card turned to the eye, except the spark, the one
// place a card belongs. A new effect is an entry here, not new code; a restyle is a change to a block, and reaches
// every effect that uses it.
//
// Sizes are metres, times seconds, speeds metres a second. A span [a, b] is rolled per piece. The effects below are
// starters to try the blocks together in the lab (`?rt&f3d&vfx`), not the game's final looks.

/** A range a piece's value is rolled from, or one value. */
export type VfxSpan = number | readonly [number, number];

/** The building blocks (ui/realtime/vfx/blocks.ts). */
export type VfxBlock = 'glow' | 'puff' | 'shard' | 'ring' | 'arc' | 'spark' | 'mark' | 'light' | 'flame' | 'beat';

/** The palettes: each a hot core, a body and an edge (sRGB hex), the colour running core to edge as a piece ages or
 *  away from its heart. Greyscale shapes coloured by a shared palette is how one effect serves many elements (Riot's
 *  Elementalist Lux, docs/vfx/references.md). */
export const VFX_PALETTES = {
  fire: ['#fff2b8', '#ff9a2e', '#a3260c'],
  ember: ['#ffe39a', '#ff6a1a', '#5a1206'],
  ice: ['#f2fbff', '#8fd3ff', '#2f6fb0'],
  water: ['#e8fbff', '#5cc2e8', '#1d5f8a'],
  blood: ['#ff9a9a', '#c0182a', '#3d0208'],
  qi: ['#fffbe0', '#ffd66b', '#b9781c'],
  jade: ['#efffef', '#6fe0a8', '#1f7a5a'],
  moon: ['#ffffff', '#cfe0ff', '#7088c0'],
  steel: ['#ffffff', '#b8c4d0', '#4a5560'],
  earth: ['#d9c3a0', '#8a6a48', '#3e2e20'],
  dust: ['#e8dcc8', '#b8a68c', '#7a6a58'],
  smoke: ['#8c8a88', '#5a5856', '#2e2c2b'],
  scorch: ['#ff8a2a', '#2a1a12', '#100a08'],
  frost: ['#ffffff', '#cfeeff', '#8fb8d8'],
} as const;

export type VfxPalette = keyof typeof VFX_PALETTES;
export const VFX_PALETTE_IDS = Object.keys(VFX_PALETTES) as VfxPalette[];

/** One layer of an effect: a burst of pieces of one block. */
export interface VfxLayer {
  block: VfxBlock;
  palette: VfxPalette;
  /** Seconds after the effect starts that it begins (0), and over how many seconds its pieces come (0: at once). */
  at?: number;
  over?: number;
  /** How many pieces (1). */
  count?: number;
  /** How long a piece lives, and its size at birth (for a ring or an arc its radius; for a light its reach). */
  life: VfxSpan;
  size: VfxSpan;
  /** Its size at its end, as a share of its birth size (1). */
  grow?: number;
  /** Where a piece starts: how far out from the effect's heart across the ground (0), and how high (0). */
  radius?: VfxSpan;
  lift?: VfxSpan;
  /** How it moves: out from the heart, in to it, straight up, forward the way the effect faces (± `spread` radians),
   *  or not at all; how fast, how fast up besides, gravity (m/s²), drag (1/s) and spin (rad/s). */
  dir?: 'out' | 'in' | 'up' | 'forward' | 'none';
  speed?: VfxSpan;
  up?: VfxSpan;
  spread?: number;
  gravity?: number;
  drag?: number;
  spin?: VfxSpan;
  /** How it lies: flat on the ground, standing (leaning back to the eye as the figures do), or turned freely. */
  face?: 'ground' | 'upright' | 'free';
  /** How bright (1); for a light its strength. For a beat its weight (0 to 1): how hard the camera kicks, how many
   *  frames the fight holds (a hit-stop), and how white the figures within its size (metres) flash. */
  strength?: number;
  /** An arc's sweep (radians, π), a ring's height as a share of its radius (0.25), a spark's stretch by speed (0.06). */
  shape?: number;
}

export interface VfxEffect {
  name: string;
  /** What it is for, and what it shows of the blocks. */
  note: string;
  layers: readonly VfxLayer[];
}

/** The starter effects: one per kind of moment a technique has, built only from the blocks. */
export const VFX_EFFECTS = {
  impact: {
    name: 'Impact',
    note: 'A hit: a flash, a shockwave ring on the ground, sparks and shards thrown out, dust, a scorch, a light.',
    layers: [
      { block: 'glow', palette: 'qi', life: 0.22, size: 1.4, grow: 1.8, lift: 1 },
      { block: 'light', palette: 'qi', life: 0.4, size: 9, strength: 15, lift: 1.2 },
      { block: 'ring', palette: 'qi', life: 0.45, size: 0.4, grow: 7, face: 'ground', shape: 0.18 },
      { block: 'spark', palette: 'qi', count: 26, life: [0.25, 0.6], size: 0.06, lift: 1, dir: 'out', speed: [6, 13], up: [0, 5], gravity: 14, drag: 2 },
      { block: 'shard', palette: 'earth', count: 9, life: [0.6, 1.1], size: [0.12, 0.26], grow: 0.2, lift: 0.4, dir: 'out', speed: [3, 7], up: [3, 7], gravity: 18, spin: [6, 14], face: 'free' },
      { block: 'puff', palette: 'dust', count: 10, at: 0.03, life: [0.8, 1.4], size: [0.4, 0.7], grow: 2.4, radius: 0.3, lift: 0.2, dir: 'out', speed: [1.5, 3], up: [0.3, 0.9], drag: 2.5 },
      { block: 'mark', palette: 'scorch', life: 4, size: 1.3, grow: 1.1, face: 'ground' },
      { block: 'beat', palette: 'qi', life: 0.2, size: 2.5, strength: 0.6 },
    ],
  },
  'cast-circle': {
    name: 'Casting circle',
    note: 'A windup: a ring standing in front of the caster, a second turning on the ground, motes drawn in, a growing glow.',
    layers: [
      { block: 'ring', palette: 'jade', life: 1.2, size: 0.9, grow: 0.85, lift: 1.1, face: 'upright', spin: 1.5, shape: 0.12 },
      { block: 'ring', palette: 'jade', life: 1.2, size: 1.6, grow: 1.1, face: 'ground', spin: -0.8, shape: 0.08 },
      { block: 'spark', palette: 'jade', count: 40, over: 0.9, life: 0.5, size: 0.05, radius: [1.4, 2.2], lift: [0.3, 1.8], dir: 'in', speed: [2.5, 4] },
      { block: 'glow', palette: 'jade', life: 1.2, size: 0.25, grow: 3.2, lift: 1.1 },
      { block: 'light', palette: 'jade', life: 1.2, size: 6, strength: 7, lift: 1.1 },
    ],
  },
  slash: {
    name: 'Sword slash',
    note: 'A cut: a swept arc of steel light, its head bright and its tail eating it, sparks off its edge, a light.',
    layers: [
      { block: 'arc', palette: 'moon', life: 0.32, size: 1.8, grow: 1.08, lift: 1.1, face: 'ground', shape: 2.6, strength: 1.4 },
      { block: 'arc', palette: 'steel', at: 0.03, life: 0.3, size: 1.55, lift: 1.05, face: 'ground', shape: 2.2, strength: 0.7 },
      { block: 'spark', palette: 'moon', count: 14, at: 0.08, life: [0.2, 0.4], size: 0.04, radius: 1.6, lift: 1.1, dir: 'forward', spread: 1.2, speed: [5, 9], gravity: 6 },
      { block: 'light', palette: 'moon', life: 0.3, size: 7, strength: 8, lift: 1.1 },
    ],
  },
  explosion: {
    name: 'Qi explosion',
    note: 'A big release: a swelling core, a fireball of puffs rolling up, two rings, a burst of sparks, a long light.',
    layers: [
      { block: 'glow', palette: 'fire', life: 0.35, size: 1.2, grow: 3, lift: 0.8 },
      { block: 'puff', palette: 'fire', count: 14, life: [0.5, 0.9], size: [0.5, 0.9], grow: 2, lift: 0.5, dir: 'out', speed: [2, 4], up: [1.5, 3], drag: 3, strength: 1.3 },
      { block: 'puff', palette: 'smoke', count: 12, at: 0.25, over: 0.2, life: [1.4, 2.2], size: [0.5, 0.85], grow: 2, radius: [0.4, 1.2], lift: [0.8, 1.8], dir: 'out', speed: [1, 2.2], up: [1, 2], drag: 1.5, strength: 0.85 },
      { block: 'ring', palette: 'fire', life: 0.5, size: 0.5, grow: 9, face: 'ground', shape: 0.3 },
      { block: 'ring', palette: 'ember', at: 0.06, life: 0.6, size: 0.4, grow: 6, lift: 0.8, face: 'upright', shape: 0.1 },
      { block: 'spark', palette: 'ember', count: 40, life: [0.4, 0.9], size: 0.06, lift: 0.8, dir: 'out', speed: [5, 12], up: [2, 8], gravity: 10, drag: 1 },
      { block: 'light', palette: 'fire', life: 0.9, size: 12, strength: 20, lift: 1.2 },
      { block: 'mark', palette: 'scorch', life: 6, size: 2.2, face: 'ground' },
    ],
  },
  'ice-burst': {
    name: 'Ice burst',
    note: 'Ice breaking: crystal shards springing out and tumbling, a frost mark, a cold ring and mist.',
    layers: [
      { block: 'shard', palette: 'ice', count: 14, life: [0.8, 1.3], size: [0.2, 0.45], grow: 0.3, lift: 0.8, dir: 'out', speed: [3, 6], up: [2, 5], gravity: 14, spin: [4, 10], face: 'free', strength: 1.2 },
      { block: 'glow', palette: 'ice', life: 0.25, size: 1.1, grow: 1.6, lift: 0.8 },
      { block: 'ring', palette: 'ice', life: 0.5, size: 0.4, grow: 5, face: 'ground', shape: 0.2 },
      { block: 'puff', palette: 'frost', count: 8, life: [1, 1.6], size: [0.4, 0.7], grow: 2, radius: 0.5, lift: 0.3, dir: 'out', speed: [0.6, 1.4], up: [0.2, 0.5], drag: 2, strength: 0.6 },
      { block: 'mark', palette: 'frost', life: 5, size: 1.6, face: 'ground' },
      { block: 'light', palette: 'ice', life: 0.4, size: 7, strength: 9, lift: 1 },
    ],
  },
  landing: {
    name: 'Hard landing',
    note: 'A body coming down hard: a dust ring rolling out low, a skirt of puffs, pebbles, no light.',
    layers: [
      { block: 'ring', palette: 'dust', life: 0.5, size: 0.4, grow: 5, face: 'ground', shape: 0.15, strength: 0.6 },
      { block: 'puff', palette: 'dust', count: 16, life: [0.7, 1.2], size: [0.3, 0.55], grow: 2.2, radius: 0.4, lift: 0.1, dir: 'out', speed: [2.5, 4.5], up: [0.1, 0.5], drag: 3 },
      { block: 'shard', palette: 'earth', count: 6, life: [0.5, 0.8], size: [0.06, 0.12], lift: 0.1, dir: 'out', speed: [2, 4], up: [2, 4], gravity: 18, spin: 10, face: 'free' },
      { block: 'beat', palette: 'dust', life: 0.2, size: 0, strength: 0.3 },
    ],
  },
  'fire-light': {
    name: 'Fire\'s light',
    note: 'A burst of fire\'s real light on the ground, rock and figures round it, flickering out: Kindling Ring\'s release and its runes\' columns (world3d/arts.ts), at their size (VfxAt.scale).',
    layers: [{ block: 'light', palette: 'fire', life: 0.8, size: 10, strength: 15, lift: 1.2 }],
  },
  'rock-dust': {
    name: 'Rock breaking',
    note: 'A rock model crumbling (world3d/hybrid.ts): a cloud of dust rolling out and up from where it stood, grit, a dust ring. Played at the rock\'s size (VfxAt.scale), in every fight.',
    layers: [
      { block: 'puff', palette: 'dust', count: 12, life: [1.2, 2], size: [0.5, 0.9], grow: 2.6, radius: 0.5, lift: [0.3, 1.2], dir: 'out', speed: [1.2, 2.6], up: [0.4, 1.2], drag: 1.8, strength: 0.85 },
      { block: 'puff', palette: 'earth', count: 5, at: 0.1, life: [1.6, 2.4], size: [0.6, 1], grow: 2.2, radius: 0.3, lift: 0.2, dir: 'out', speed: [0.4, 1], up: [0.6, 1.1], drag: 1.5, strength: 0.6 },
      { block: 'ring', palette: 'dust', life: 0.6, size: 0.6, grow: 4, face: 'ground', shape: 0.15, strength: 0.5 },
      { block: 'shard', palette: 'earth', count: 10, life: [0.5, 0.9], size: [0.05, 0.12], lift: 0.6, dir: 'out', speed: [2, 5], up: [2, 5], gravity: 16, spin: 12, face: 'free' },
    ],
  },
  campfire: {
    name: 'Campfire',
    note: 'The fight\'s own fire pieces (the flame tongues), with embers, smoke puffs and a real light, for one second.',
    layers: [
      { block: 'flame', palette: 'fire', count: 30, over: 1, life: [0.55, 0.95], size: [0.3, 0.45], grow: 0.4, radius: 0.25, dir: 'up', speed: [0.3, 0.6] },
      { block: 'spark', palette: 'ember', count: 8, over: 1, life: [1, 2], size: 0.05, radius: 0.3, lift: 0.4, dir: 'up', speed: [1.5, 2.8], spread: 0.4 },
      { block: 'puff', palette: 'smoke', count: 3, over: 1, life: [2, 3], size: [0.35, 0.5], grow: 2, radius: 0.2, lift: 1.2, dir: 'up', speed: [0.8, 1.2], strength: 0.7 },
      { block: 'light', palette: 'fire', life: 1.2, size: 8, strength: 9, lift: 0.8 },
    ],
  },
} as const satisfies Record<string, VfxEffect>;

export type VfxEffectId = keyof typeof VFX_EFFECTS;
export const VFX_EFFECT_IDS = Object.keys(VFX_EFFECTS) as VfxEffectId[];

/** One block alone, as the lab shows it: a few of its pieces with nothing else. */
export const VFX_BLOCK_DEMOS: Record<VfxBlock, VfxEffect> = {
  glow: { name: 'Glow', note: 'A soft light with depth: a sphere bright at its heart, fading to its rim.', layers: [{ block: 'glow', palette: 'qi', life: 1.2, size: 0.6, grow: 2, lift: 1 }] },
  puff: { name: 'Puff', note: 'Smoke, dust and steam: a lumpy sphere lit by the sun, eaten away by noise as it ages.', layers: [{ block: 'puff', palette: 'smoke', count: 6, over: 0.6, life: 2, size: 0.5, grow: 2.2, lift: 0.5, dir: 'up', speed: 1 }] },
  shard: { name: 'Shard', note: 'A small solid that tumbles: ice, steel, rock, debris.', layers: [{ block: 'shard', palette: 'ice', count: 8, life: 1.4, size: 0.3, grow: 0.3, lift: 0.5, dir: 'out', speed: 3, up: 5, gravity: 12, spin: 6, face: 'free' }] },
  ring: { name: 'Ring', note: 'A band of light standing round a point: shockwaves on the ground, casting circles upright.', layers: [{ block: 'ring', palette: 'jade', life: 1, size: 0.5, grow: 5, face: 'ground', shape: 0.25 }, { block: 'ring', palette: 'qi', at: 0.5, life: 1, size: 0.8, lift: 1, face: 'upright', spin: 2, shape: 0.12 }] },
  arc: { name: 'Arc', note: 'A swept crescent: slashes, sword qi, moon edges. Its head bright, its tail eating it.', layers: [{ block: 'arc', palette: 'moon', life: 0.5, size: 1.6, lift: 1, face: 'ground', shape: 2.6, strength: 1.3 }, { block: 'arc', palette: 'jade', at: 0.6, life: 0.5, size: 1.4, lift: 1, face: 'upright', shape: 2.4 }] },
  spark: { name: 'Spark', note: 'Tiny bright points stretched by their speed: the one block that is a card.', layers: [{ block: 'spark', palette: 'ember', count: 40, life: [0.4, 0.9], size: 0.06, lift: 1, dir: 'out', speed: [4, 10], up: [2, 6], gravity: 10 }] },
  mark: { name: 'Mark', note: 'What is left on the ground: a scorch with a hot heart cooling, a frost, a stain.', layers: [{ block: 'mark', palette: 'scorch', life: 3, size: 1.5, face: 'ground' }] },
  light: { name: 'Light', note: 'A real flickering light on what is near: the ground, the rock and the figures.', layers: [{ block: 'light', palette: 'fire', life: 1.5, size: 9, strength: 15, lift: 1 }, { block: 'glow', palette: 'fire', life: 1.5, size: 0.15, lift: 1 }] },
  flame: { name: 'Flame', note: 'The fight\'s fire pieces (flames.ts), thrown as a layer.', layers: [{ block: 'flame', palette: 'fire', count: 30, over: 1, life: [0.55, 0.95], size: [0.3, 0.45], grow: 0.4, radius: 0.25, dir: 'up', speed: [0.3, 0.6] }] },
  beat: { name: 'Beat', note: 'The fight\'s answer to a hit: the camera kicks, the fight holds a few frames, the figures near it flash white.', layers: [{ block: 'beat', palette: 'qi', life: 0.2, size: 5, strength: 1 }, { block: 'glow', palette: 'qi', life: 0.2, size: 0.5, grow: 2, lift: 1 }] },
};
