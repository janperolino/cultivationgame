// R5a, the ground that plays (plan.md): the fight map's terrain as data. The tiers a ground is laid out in, the
// things that stand on it (what the strongest fighter there can break, design § The stats overhaul, The fight map at
// scale, and § Scale of destruction), and the numbers for climbing, leaping and falling. Placeholders for ST4 and ST6,
// like the rest of the dev screen's.

/** The grounds the dev screen's launcher offers. `none` is the flat round arena of R0 to R4 (and every record). */
export type RtGroundKind =
  'none' | 'field' | 'pass' | 'canyon' | 'forest' | 'village' | 'highlands';

export const RT_GROUNDS: readonly { id: RtGroundKind; name: string; blurb: string }[] = [
  { id: 'none', name: 'Bare arena', blurb: 'flat, nothing on it (R0 to R4)' },
  { id: 'field', name: 'Open field', blurb: 'low rises, rocks and a few trees' },
  { id: 'pass', name: 'Mountain pass', blurb: '30 m walls both sides, a ledge, fallen rock' },
  { id: 'canyon', name: 'Canyon', blurb: 'terraces up to 40 m rims, ramps, mesas' },
  { id: 'forest', name: 'Forest', blurb: 'trees as cover that break and fall' },
  { id: 'village', name: 'Village street', blurb: 'houses, walls, a well and carts' },
  {
    id: 'highlands',
    name: 'Broken highlands',
    blurb: 'stepped hills, sheer mesas, spires, a gorge; tall and uneven',
  },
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
  /** Wood and thatch: seconds it burns once alight before it comes down (R5; stone never burns). */
  burns?: number;
}

/** Everything that can stand on a fight map, in true metres (core/realtime/ground.ts places them). */
export const RT_THINGS = {
  tree: {
    name: 'Pine',
    shape: 'round',
    w: 0.9,
    d: 0.9,
    h: 11,
    cls: -1,
    mass: 1.5,
    falls: 'topple',
    stand: false,
    crown: 4.5,
    burns: 5,
  },
  boulder: {
    name: 'Boulder',
    shape: 'round',
    w: 2.4,
    d: 2.4,
    h: 1.8,
    cls: 0,
    mass: 1,
    falls: 'shatter',
    stand: true,
  },
  stone: {
    name: 'Standing stone',
    shape: 'round',
    w: 1.4,
    d: 1.4,
    h: 7,
    cls: 0,
    mass: 1.2,
    falls: 'topple',
    stand: true,
  },
  house: {
    name: 'House',
    shape: 'box',
    w: 7,
    d: 5.5,
    h: 5,
    cls: 0,
    mass: 2,
    falls: 'collapse',
    stand: true,
    burns: 8,
  },
  wall: {
    name: 'Wall',
    shape: 'box',
    w: 9,
    d: 0.7,
    h: 2.4,
    cls: 0,
    mass: 0.8,
    falls: 'shatter',
    stand: true,
  },
  well: {
    name: 'Well',
    shape: 'round',
    w: 2,
    d: 2,
    h: 1,
    cls: -1,
    mass: 1,
    falls: 'shatter',
    stand: true,
  },
  cart: {
    name: 'Cart',
    shape: 'box',
    w: 3,
    d: 1.8,
    h: 1.5,
    cls: -1,
    mass: 0.6,
    falls: 'shatter',
    stand: true,
    burns: 4,
  },
  tower: {
    name: 'Watchtower',
    shape: 'box',
    w: 4,
    d: 4,
    h: 16,
    cls: 0,
    mass: 2.5,
    falls: 'topple',
    stand: true,
    burns: 9,
  },
  rock: {
    name: 'Great boulder',
    shape: 'round',
    w: 5,
    d: 5,
    h: 3.6,
    cls: 1,
    mass: 1,
    falls: 'shatter',
    stand: true,
  },
  crag: {
    name: 'Crag',
    shape: 'round',
    w: 12,
    d: 12,
    h: 14,
    cls: 1,
    mass: 2,
    falls: 'shatter',
    stand: true,
  },
  pagoda: {
    name: 'Pagoda',
    shape: 'box',
    w: 7,
    d: 7,
    h: 26,
    cls: 1,
    mass: 2,
    falls: 'topple',
    stand: true,
    burns: 12,
  },
  hall: {
    name: 'Hall',
    shape: 'box',
    w: 26,
    d: 18,
    h: 14,
    cls: 1,
    mass: 3,
    falls: 'collapse',
    stand: true,
    burns: 14,
  },
  ancient: {
    name: 'Ancient tree',
    shape: 'round',
    w: 4,
    d: 4,
    h: 45,
    cls: 1,
    mass: 2,
    falls: 'topple',
    stand: false,
    crown: 26,
    burns: 12,
  },
  outcrop: {
    name: 'Outcrop',
    shape: 'round',
    w: 22,
    d: 22,
    h: 24,
    cls: 2,
    mass: 1.5,
    falls: 'shatter',
    stand: true,
  },
  spire: {
    name: 'Stone spire',
    shape: 'round',
    w: 9,
    d: 9,
    h: 70,
    cls: 2,
    mass: 2.5,
    falls: 'topple',
    stand: true,
  },
  peak: {
    name: 'Peak',
    shape: 'round',
    w: 70,
    d: 70,
    h: 320,
    cls: 3,
    mass: 3,
    falls: 'topple',
    stand: true,
  },
  /** What a toppled thing lies as: made from it (its length its height, its width its own). */
  fallen: {
    name: 'Fallen',
    shape: 'box',
    w: 1,
    d: 1,
    h: 1,
    cls: 0,
    mass: 0.5,
    falls: 'shatter',
    stand: true,
  },
  /** What a broken thing leaves: low, it slows feet and blocks nothing. */
  rubble: {
    name: 'Rubble',
    shape: 'round',
    w: 1,
    d: 1,
    h: 0.5,
    cls: 0,
    mass: 0,
    falls: 'shatter',
    stand: true,
  },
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
  /**
   * R5.10.13: metres more than the body's own radius it keeps from the hybrid's rock (Jan: "fix collisions. Player can
   * clip through again. Remember that the player is a leaning more than the camera"): the figure leans up to 0.4 m
   * into its way and holds its sword out, as the kit's 0.3 m set-back allowed for, and a model's footprint is stamped
   * at the rules' cells' middles, up to half a cell inside its drawn edge.
   */
  rockPad: 0.55,
  /**
   * R5.10.13: a placed model's top as feet meet it (ground.ts walkTop): dips narrower than `walkFill` metres filled,
   * spikes narrower than `walkCut` knocked off, never more than `walkSink` under the rock as drawn. Drawn as it was;
   * only the rules' heights are smoothed.
   */
  walkFill: 3,
  walkCut: 1.3,
  walkSink: 0.4,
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
  /**
   * Flight (placeholders for Jan's hands): metres it hovers over the ground (× reach); its cruise as a share of the
   * feet's; metres a second it climbs or sinks at most (× reach), how hard it pulls to its height (a second), and
   * seconds of its course it looks ahead for higher ground.
   *
   * How it glides (Jan: "Give flight momentum and inertia. Make it actually feel like gliding instead of just
   * hovering"; the shape is Asteroids' and Mario's, Game Feel ch. 12, and GMTK's three rates): a flyer has a heading
   * and a speed, and its way follows its heading a little behind, so a turn slides wide.
   * - `flySpeed` is its top speed, and it builds to it (Jan: "Increase the max top speed more cuz the acceleration is
   *   too boring"): quick off the mark and still gaining for seconds after, as `top · tanh(t ÷ flyThrust)` (half its
   *   top in about `flyThrust` ÷ 2 seconds, nine tenths in about 1.5 × `flyThrust`).
   * - `flyCoast`: seconds its speed takes to fall to a third with the keys let go (it glides on).
   * - `flyBrake`: seconds a key held against its way (past `flyBack` radians off it) takes to stop it from top
   *   speed. It brakes in a straight line, facing the new way and leaning back into it (the view), then sets off
   *   from still (Jan: "make sure its not snappy when switching directions suddenly so banks and actual turns are
   *   encouraged": a turn keeps its speed, a reversal loses it all and builds it again).
   * - `flyTurn`: how hard it can turn, metres a second squared (× reach): its turn rate is this over its speed, so
   *   slow it pivots and fast it carves (about 8 m of radius at top speed).
   * - `flySnap`: below this share of top speed its heading swings straight to the keys.
   * - `flyDrift`: seconds its way takes to come round to its heading (the slide in a turn).
   * - `flyFlare`: metres (× reach) it rises braking and sinks thrusting, a glider trading speed for height.
   */
  flyHover: 2.2,
  flySpeed: 2.2,
  flyThrust: 1.6,
  flyCoast: 2,
  flyBrake: 1.1,
  flyBack: 2.1,
  flyTurn: 22,
  flySnap: 0.15,
  flyDrift: 0.18,
  flyFlare: 0.35,
  flyClimb: 14,
  flyEase: 5,
  flyLook: 1.2,
  /**
   * Seeing high ground coming at speed (Jan: "fix the height detection. With the speed its easy to bump into taller
   * places now"): the flyer looks `flyLook` seconds along its way (and never less than `flyLookLeast` metres),
   * at `flySamples` points down three lanes its body's width apart, and climbs as fast as it must to be over each
   * `flyEarly` seconds before it gets there (room for its climb to ease in). Fast, it pulls up harder: its climb
   * grows by `flyPull` metres a second for each metre a second of speed.
   */
  flyLookLeast: 3,
  flySamples: 8,
  flyEarly: 0.15,
  flyPull: 0.7,
  /**
   * A movement art aimed at ground higher or lower (RtFeel.reachHeights; Jan: "They should get extended range when
   * the cursor is on a different height/elevation for going up or down. And it should look cool, like an arc"): it
   * reaches `dashFar` of its range, climbs or drops up to `dashClimb` metres (× reach), and flies an arc that clears
   * what is under it by `dashClear` metres (× reach) at least.
   */
  dashFar: 1.7,
  dashClimb: 16,
  dashClear: 0.9,
  /** A slope steeper than this (rise over run, about 42°) is a wall to feet, judged over `steepRun` metres ahead
   *  (× reach): the ground's picture draws a face from 0.8. */
  steep: 0.9,
  steepRun: 1.1,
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
  /**
   * What a blow is worth in rock, by the hitter's realm (design § Scale of destruction; Jan, at Nascent Soul: "why
   * is an ice shard struggling to destroy some chunks"): the cubic metres a blow of power 1 breaks at the realm's
   * fifth stage. Qi Condensation shatters a boulder, Foundation a crag's block, Core Formation splits a hill over a
   * few blows, a Nascent Soul's fells a peak. The dev screen's sizes climb far slower than this, so rock doesn't
   * read them; within a realm a blow's worth follows the fighter's size.
   */
  blow: [6, 250, 12000, 600000],
  chunk: 3.2,
  things: 170,
  /** A fighter knocked into a thing hits it with this × its knock speed (m/s ÷ reach) × the knocker's size. */
  impact: 0.15,
  /**
   * R5, thrown into terrain (Jan: it hurts "by what held"): the one thrown takes this × the share of the blow the
   * terrain soaked up, dealt as by whoever threw them. A wall that holds soaks all of it; one you break through
   * only what it took to break.
   */
  impactHurt: 2.2,
  /**
   * R5, fire on the ground (Jan: it burns everyone, the caster too). A fire art that lands lights what burns under
   * it; fire creeps through grass and litter at `fireSpread` metres a second, a patch burns `fireBurn` seconds and
   * is ash after. Standing in it hurts `fireHurt` × the size of whoever lit it each second (through Attack against
   * Defense and protective qi, so a junior's grass fire is nothing to a senior). It won't climb a rise of more than
   * `fireClimb` metres. Water arts put it out and leave the ground wet (it won't light) for `wet` seconds; a stream
   * or a pond never burns and puts out a burning fighter.
   */
  fireSpread: 1.5,
  fireBurn: 3.2,
  fireHurt: 0.3,
  fireClimb: 2.5,
  wet: 12,
  /**
   * R5, dressing (Jan: "keep small things as dressing"): what is too small for the arena's realm to count as an
   * object still stands, up to this many, blocks nothing, and is flattened by any blow, blast or body hurled
   * through it.
   */
  dressing: 260,
  /** R5, scars (design § Scale of destruction, Scars stay): the least a fight must break or burn to leave one. */
  scarRock: 400,
  scarBurn: 1500,
};

/**
 * R5.10.13, qinggong (Jan: "make space the qigong button? You jump to your cursor when you press it. Then you can chain
 * it, the longer the chain, the more focus it costs in general"; fight.ts qinggongTarget, startQinggong). Space jumps
 * to the cursor: where the whole body fits there (moved up to `fit` metres to fit, on the same top), no further than
 * `range` metres and no higher than `up` (× reach), and no nearer than `least`; a cursor past it, or where no arc gets
 * over the rock, lands at the furthest place back along the line that does. Its arc falls at the ground's gravity, its
 * top over the higher end by `lift` and `arc` a metre across, raised in quarter metres up to `liftMost` to clear the
 * rock, so it lands exactly there, with no hurt. It crouches `crouch` seconds first. Each jump costs `focus` × `grow` to
 * the power of the jumps before it in its chain; a press during a jump leaves again as it lands, and a chain ends after
 * `rest` seconds on the ground. Not a dodge: nothing about it is untouchable, and a blow knocks it out of the air.
 */
export const RT_QINGGONG = {
  range: 9,
  up: 6,
  least: 1,
  fit: 0.8,
  lift: 0.5,
  arc: 0.12,
  liftMost: 5,
  crouch: 0.06,
  focus: 0.04,
  grow: 1.45,
  rest: 0.5,
};

/** How much of a ground's floor burns: grass and litter's share of it (0 none, 1 all), in seeded patches. */
export const RT_FUEL: Record<RtGroundKind, number> = {
  none: 0,
  field: 0.7,
  forest: 0.85,
  pass: 0.12,
  canyon: 0.22,
  village: 0.4,
  highlands: 0.3,
};

/**
 * R5.10.1, the canyon kit (plan.md; docs/mockups/r5-10-1-kit-study.md; Jan's calls at its talk, 2026-12-05): the
 * canyon's layout snapped to a grid of `cell`-metre cells with heights in tiers of `tier` metres, so the rules and
 * the kit's pieces read one grid and a wall stands on a cell's edge. A patch of fewer than `patch` cells merges into
 * its neighbours (no lone pillars or pits). No ramps (Jan: "the ramps dont even work. Just take them out"): a tier is
 * leapt. The breakable
 * mesas and stacks are blocks `block` cells square and a tier high, at most `blockLevels` stacked.
 */
export const RT_KIT = {
  cell: 2,
  tier: 4,
  patch: 8,
  block: 2,
  blockLevels: 2,
};

/**
 * The canyon as terrace bands (a study, docs/mockups/r5-10-terraces.md; Jan: "just stay with the bands then. and yeah
 * slopes"): the shape of core/realtime/terraces.ts's layout, read against the painted arena (three to five thin
 * bands stacked roughly parallel north of a broad floor, a handful of stumps on it, a rolling upland south of it).
 */
export const RT_TERRACES = {
  bands: 5,
  ledge: [4, 10] as const,
  wall: [5, 10] as const,
  wobble: 4,
  wobbleLength: 13,
  floor: 0.3,
  wander: 9,
  warp: 12,
  warpLength: 50,
  upland: 8,
  rise: 16,
  scallop: 8,
  roll: 0.45,
  stumps: [4, 6] as const,
  stumpRadius: [2, 3.5] as const,
  stumpTiers: [1, 2] as const,
};
