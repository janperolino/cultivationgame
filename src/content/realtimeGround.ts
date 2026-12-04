// R5a, the ground that plays (plan.md): the fight map's terrain as data. The tiers a ground is laid out in, the
// things that stand on it (what the strongest fighter there can break, design § The stats overhaul, The fight map at
// scale, and § Scale of destruction), and the numbers for climbing, leaping and falling. Placeholders for ST4 and ST6,
// like the rest of the dev screen's.

/** The grounds the dev screen's launcher offers. `none` is the flat round arena of R0 to R4 (and every record). */
export type RtGroundKind = 'none' | 'field' | 'pass' | 'canyon' | 'forest' | 'village';

export const RT_GROUNDS: readonly { id: RtGroundKind; name: string; blurb: string }[] = [
  { id: 'none', name: 'Bare arena', blurb: 'flat, nothing on it (R0 to R4)' },
  { id: 'field', name: 'Open field', blurb: 'low rises, rocks and a few trees' },
  { id: 'pass', name: 'Mountain pass', blurb: '30 m walls both sides, a ledge, fallen rock' },
  { id: 'canyon', name: 'Canyon', blurb: 'terraces up to 40 m rims, ramps, mesas' },
  { id: 'forest', name: 'Forest', blurb: 'trees as cover that break and fall' },
  { id: 'village', name: 'Village street', blurb: 'houses, walls, a well and carts' },
];

/** What happens to a thing once broken. */
export type RtThingFall =
  /** It tips over the way it was struck, crushing what is under it, and lies as a log or a fallen pillar. */
  | 'topple'
  /** It comes down on itself (a house): a pile of rubble on its footprint. */
  | 'collapse'
  /** It bursts into rubble where it stood (a boulder, a wall). */
  | 'shatter';

export interface RtThingDef {
  name: string;
  /** Its footprint: a circle (`w` across) or a box (`w` by `d`, turned by the thing's own angle). */
  shape: 'round' | 'box';
  w: number;
  d: number;
  /** Metres tall. */
  h: number;
  /**
   * The realm whose all-out blow breaks it (design § Scale of destruction), as the dev screen's realm index:
   * −1 mortal work (any cultivator), 0 Qi Condensation (a house, a boulder), 1 Foundation (a crag, a hill cracks),
   * 2 Core Formation (a spire, a hill splits), 3 Nascent Soul (a peak falls). Below it a blow only chips it
   * (RT_GROUND.chip); a realm above it shatters it in one.
   */
  cls: number;
  /** How much of its class's stuff it is: its integrity is RT_GROUND.integrity × the class's size × this. */
  mass: number;
  falls: RtThingFall;
  /** Its top is ground you can stand on (a boulder, a roof); a tree's trunk only blocks. */
  stand: boolean;
  /** A tree's crown: drawn over everything, metres across (R5b fades it over you). */
  crown?: number;
}

/** Everything that can stand on a fight map, in true metres (core/realtime/ground.ts places them). */
export const RT_THINGS = {
  tree: { name: 'Pine', shape: 'round', w: 0.9, d: 0.9, h: 11, cls: -1, mass: 1.5, falls: 'topple', stand: false, crown: 4.5 },
  boulder: { name: 'Boulder', shape: 'round', w: 2.4, d: 2.4, h: 1.8, cls: 0, mass: 1, falls: 'shatter', stand: true },
  stone: { name: 'Standing stone', shape: 'round', w: 1.4, d: 1.4, h: 7, cls: 0, mass: 1.2, falls: 'topple', stand: true },
  house: { name: 'House', shape: 'box', w: 7, d: 5.5, h: 5, cls: 0, mass: 2, falls: 'collapse', stand: true },
  wall: { name: 'Wall', shape: 'box', w: 9, d: 0.7, h: 2.4, cls: 0, mass: 0.8, falls: 'shatter', stand: true },
  well: { name: 'Well', shape: 'round', w: 2, d: 2, h: 1, cls: -1, mass: 1, falls: 'shatter', stand: true },
  cart: { name: 'Cart', shape: 'box', w: 3, d: 1.8, h: 1.5, cls: -1, mass: 0.6, falls: 'shatter', stand: true },
  tower: { name: 'Watchtower', shape: 'box', w: 4, d: 4, h: 16, cls: 0, mass: 2.5, falls: 'topple', stand: true },
  rock: { name: 'Great boulder', shape: 'round', w: 5, d: 5, h: 3.6, cls: 1, mass: 1, falls: 'shatter', stand: true },
  crag: { name: 'Crag', shape: 'round', w: 12, d: 12, h: 14, cls: 1, mass: 2, falls: 'shatter', stand: true },
  pagoda: { name: 'Pagoda', shape: 'box', w: 7, d: 7, h: 26, cls: 1, mass: 2, falls: 'topple', stand: true },
  hall: { name: 'Hall', shape: 'box', w: 26, d: 18, h: 14, cls: 1, mass: 3, falls: 'collapse', stand: true },
  ancient: { name: 'Ancient tree', shape: 'round', w: 4, d: 4, h: 45, cls: 1, mass: 2, falls: 'topple', stand: false, crown: 26 },
  outcrop: { name: 'Outcrop', shape: 'round', w: 22, d: 22, h: 24, cls: 2, mass: 1.5, falls: 'shatter', stand: true },
  spire: { name: 'Stone spire', shape: 'round', w: 9, d: 9, h: 70, cls: 2, mass: 2.5, falls: 'topple', stand: true },
  peak: { name: 'Peak', shape: 'round', w: 70, d: 70, h: 320, cls: 3, mass: 3, falls: 'topple', stand: true },
  /** What a toppled thing lies as: made from it (its length its height, its width its own). */
  fallen: { name: 'Fallen', shape: 'box', w: 1, d: 1, h: 1, cls: 0, mass: 0.5, falls: 'shatter', stand: true },
  /** What a broken thing leaves: low, it slows feet and blocks nothing. */
  rubble: { name: 'Rubble', shape: 'round', w: 1, d: 1, h: 0.5, cls: 0, mass: 0, falls: 'shatter', stand: true },
} satisfies Record<string, RtThingDef>;

export type RtThingKind = keyof typeof RT_THINGS;

/**
 * Leaping and falling (R5a, Jan's calls: one leap to a point, no wall run; a fall hurts by its height against the
 * body). Lengths are metres at Qi Condensation, × the fighter's reach, so a
 * leap takes the same time at every realm and the tiers, laid out by the arena's size, climb alike.
 */
export const RT_GROUND = {
  /** A rise a fighter steps up without leaping (× reach). */
  step: 0.55,
  /** Metres a leap carries you up (× reach): Qi Condensation 3, Foundation about 7, Core about 15. */
  leap: 3,
  /** A leap along the feet (the AI's hop) carries this share of its height across. */
  leapAcross: 1.6,
  /** A leap to a point reaches this far (metres × reach) and climbs this many leaps' height at most. */
  leapRange: 9,
  leapRise: 3,
  /** Focus a leap costs, and more for each leap's height it climbs. */
  leapFocus: 0.08,
  leapClimb: 0.06,
  /** Metres a second squared a fighter falls at (× reach), on its own clock. */
  gravity: 34,
  /** Steering in the air: a share of the feet's top speed you can add to a fall's drift (a leap flies as sent). */
  airSteer: 0.25,
  /** A drop of more than this many leaps' height hurts; each leap's height past it costs this share of Vitality. */
  fallSafe: 2,
  fallHurt: 0.12,
  /** The most of Vitality one fall can take, and how much more a leap down lands soft (× fallSafe). */
  fallMost: 0.6,
  /** The body: metres tall, and where a shot leaves the hand (bodies stay human-sized at every realm). */
  tall: 1.8,
  chest: 1.2,
  /** A thing's integrity: this × the size of its class's realm (at its fifth stage) × its mass. */
  integrity: 6,
  /** A blow from below a thing's class does this share to it (chips). */
  chip: 0.03,
  /** Feet in rubble (and over a fallen trunk you can step) move at this share. */
  rubbleSlow: 0.6,
  /** Seconds a broken tall thing leans before it falls (the warning), and seconds a fall takes, both × √(h ÷ 10). */
  lean: 0.7,
  fall: 0.55,
  /** A toppling thing's crush: raw damage this × its class's size × its mass, dealt as by whoever broke it. */
  crush: 2.5,
  /**
   * Rock in chunks (Jan: destruction "in chunks, with exposed ones having their own hp"): a cubic metre of rock has
   * this integrity × Qi Condensation's size, so a boulder's worth (about 8 m³) takes a Qi Condensation fighter's
   * all-out blows, and what a higher realm breaks is how much more rock its blow is worth. A chunk is about `chunk`
   * metres across. No more than `things` things stand on a map.
   */
  rock: 0.75,
  chunk: 3.2,
  things: 170,
  /** A fighter knocked into a thing hits it with this × its knock speed (m/s ÷ reach) × the knocker's size. */
  impact: 0.15,
};
