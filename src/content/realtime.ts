// The real-time fight prototype's numbers (plan.md, R0): the arts, the arena and the movement, as
// data. Our own values, not Starsector's; the rules in src/core/realtime read them and nothing else.
// Every number here is a first guess for the prototype and expects the stats rework Jan has planned.
import type { RealmId } from './realms.ts';

export type RtArtId = 'crescent' | 'ice-shard' | 'kindling-ring' | 'water-escape';
export type RtArtKind = 'crescent' | 'bolt' | 'ring' | 'dash';

/**
 * What a level of mastery buys, as a share at full mastery (0 to 1 on the launcher's slider):
 * cooldown −0.4 is a cooldown 40% shorter at full mastery, linearly between. The shape Jan asked
 * for ("mastery in sword speeds up the cooldown of a sword technique"), kept to these three knobs.
 */
export interface RtMasteryScaling {
  cooldown: number;
  windup: number;
  power: number;
}

export interface RtArt {
  id: RtArtId;
  name: string;
  kind: RtArtKind;
  element: 'metal' | 'water' | 'fire';
  /** Qi spent, as a share of the caster's pool. */
  qi: number;
  /** Seconds before it can be used again, counted from the release. */
  cooldown: number;
  /** Seconds of windup before the release; a held art's least windup. */
  windup: number;
  /** Damage in units of the caster's size, before Attack ÷ Defense and protective qi. */
  power: number;
  /** Metres at Qi Condensation; the caster's reach scale multiplies it. */
  range: number;
  /** Metres a second at Qi Condensation, for what flies. */
  speed: number;
  /** Metres: a bolt's body, a crescent's band, a pillar's blast. */
  radius: number;
  mastery: RtMasteryScaling;
  /** A hit chills: speed lost and for how long. */
  chill?: { slow: number; seconds: number };
  /** A hit burns: the hit's share dealt again over these seconds. */
  burn?: { share: number; seconds: number };
  /** Held arts: the longest hold, in seconds, and how much a full hold adds to power and reach. */
  hold?: { max: number; power: number; reach: number };
  /** Ring arts: the runes thrown, how long they fly and the gap between their pops. */
  ring?: { runes: number; flight: number; stagger: number };
  /** Dashes: seconds in the flow, untouchable throughout. */
  dash?: { seconds: number };
}

export const RT_ARTS: Record<RtArtId, RtArt> = {
  // The held crescent (the mod's held swings, settled 11-16 to 11-18): hold to wind up, release to
  // cut. A longer hold cuts wider and further; every swing is seeded, so no two are alike.
  crescent: {
    id: 'crescent',
    name: 'Moon-cleaving crescent',
    kind: 'crescent',
    element: 'metal',
    qi: 0.03,
    cooldown: 0.55,
    windup: 0.18,
    power: 1.9,
    range: 3.2,
    speed: 16,
    radius: 0.9,
    mastery: { cooldown: -0.35, windup: -0.3, power: 0.25 },
    hold: { max: 0.9, power: 1.2, reach: 0.8 },
  },
  // Ice Shard (the new look, settled 11-12): the circle pulls tight, a cold muzzle burst, a shard
  // that breaks on the foe and leaves rime. 0.55 s windup, as Jan drew it out.
  'ice-shard': {
    id: 'ice-shard',
    name: 'Ice Shard',
    kind: 'bolt',
    element: 'water',
    qi: 0.025,
    cooldown: 0.9,
    windup: 0.55,
    power: 1.2,
    range: 22,
    speed: 30,
    radius: 0.35,
    mastery: { cooldown: -0.4, windup: -0.35, power: 0.2 },
    chill: { slow: 0.25, seconds: 1.5 },
  },
  // Kindling Ring (the recipe look, Jan's tuning of 11-12): runes flung out round the caster, each
  // popping a pillar of fire in turn. A ring that keeps a foe off you, not a shot.
  'kindling-ring': {
    id: 'kindling-ring',
    name: 'Kindling Ring',
    kind: 'ring',
    element: 'fire',
    qi: 0.1,
    cooldown: 4,
    windup: 0.3,
    power: 1.7,
    range: 4.5,
    speed: 0,
    radius: 1.6,
    mastery: { cooldown: -0.3, windup: -0.2, power: 0.25 },
    burn: { share: 0.5, seconds: 3 },
    ring: { runes: 8, flight: 0.79, stagger: 0.065 },
  },
  // Water Escape (the movement art, "how smooth the water escape"): a curved flow toward the aim,
  // bending the way you were moving, untouchable all the way.
  'water-escape': {
    id: 'water-escape',
    name: 'Water Escape',
    kind: 'dash',
    element: 'water',
    qi: 0.06,
    cooldown: 2.2,
    windup: 0,
    power: 0,
    range: 7,
    speed: 0,
    radius: 0,
    mastery: { cooldown: -0.4, windup: 0, power: 0 },
    dash: { seconds: 0.38 },
  },
};

export const RT_ART_IDS = Object.keys(RT_ARTS) as RtArtId[];

/** The fighter's body and feet, at Qi Condensation; the reach scale multiplies speed. */
export const RT_BODY = {
  /** Metres. */
  radius: 0.45,
  /** Metres a second on foot. */
  walk: 6,
  /** Seconds to reach full speed from a stand. */
  accel: 0.12,
  /** Qi back each second, as a share of the pool: qi barely returns mid-fight (design § Combat). */
  qiRegen: 0.012,
};

/**
 * How a realm shows on the ground. Reach (speed, range, arena) grows with the sheet's size to these
 * powers, so a Core Formation cultivator crosses a valley as a Qi Condensation one crosses a yard.
 */
export const RT_SCALE = {
  /** Reach scale = (size ÷ 10) ^ reach. 1 at Qi Condensation, ×1.5 at Foundation, ×2.5 at Core. */
  reach: 0.35,
  /** Arena radius = base × (size ÷ 10) ^ arena, read from the stronger fighter. */
  arenaBase: 20,
  arena: 0.6,
};

/** What an arena is called by the realm that sets it (the stronger fighter's). */
export const RT_ARENA_NAMES: Partial<Record<RealmId, string>> & { default: string } = {
  'qi-condensation': 'Courtyard',
  'foundation-establishment': 'Temple grounds',
  'core-formation': 'Valley',
  'nascent-soul': 'Mountain basin',
  default: 'Wilds',
};

/** The two maps of the prototype (Jan, 2026-11-18): the ground, and the sky for flying fights. */
export type RtMap = 'ground' | 'sky';
