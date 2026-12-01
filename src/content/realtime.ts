// The real-time fight prototype's numbers (plan.md, R0): the arts, the arena and the movement, as
// data. Our own values, not Starsector's; the rules in src/core/realtime read them and nothing else.
// Every number here is a first guess for the prototype and expects the stats rework Jan has planned.
import type { RealmId } from './realms.ts';

export type RtArtId =
  'crescent' | 'ice-shard' | 'kindling-ring' | 'water-escape' | 'wind-step' | 'leap';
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
  /** Focus it costs (Jan: "mastery reduces focus loss"). */
  focus: number;
}

export interface RtArt {
  id: RtArtId;
  name: string;
  kind: RtArtKind;
  element: 'metal' | 'water' | 'fire' | 'wind' | 'earth';
  /** Qi spent, as a share of the caster's pool. */
  qi: number;
  /** Focus spent, as a share of the bar (RT_FOCUS): the heavier the art, the more. */
  focus: number;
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
  /**
   * Cast on the move: it can be begun mid-dodge, and a dodge doesn't break off its windup (R2 playtest,
   * Jan: a dodge cancels a cast, but some arts should be castable while dodging). A placeholder flag: what
   * decides it (the art's kind, its grade, mastery, a movement art's own trait) is the combat overhaul's.
   */
  onTheMove?: boolean;
  /**
   * Ring arts (R1, Jan: homing, as the Studio's Kindling Ring): the runes flung out to rest on a ring `dist`
   * metres round the caster, each hanging `spread` s plus `stagger` s per rune before it turns and homes into
   * a foe at `home` metres a second, turning `turn` degrees a second, erupting where it strikes or after
   * `life` s.
   */
  ring?: {
    runes: number;
    dist: number;
    spread: number;
    stagger: number;
    home: number;
    turn: number;
    life: number;
    /** Metres (× reach) from its foe at which it stops turning and flies straight: the moment to sidestep. */
    commit: number;
    /** Its proximity fuse, as a share of its blast (plus the body). */
    fuse: number;
  };
  /**
   * Movement arts: seconds in the move, untouchable throughout; `bend`, how far the path bows as a share of
   * its length (seeded 0.3 to 0.45 when unset, toward the way you were moving); `land`, a landing that
   * strikes every foe within `radius` (× reach) at `power`.
   */
  dash?: { seconds: number; bend?: number; land?: boolean };
}

export const RT_ARTS: Record<RtArtId, RtArt> = {
  // The crescent (the mod's swings, settled 11-16 to 11-18; no longer held since the R2 playtest, Jan:
  // "lets not do holding"): a press winds up and cuts; every swing is seeded, so no two are alike. Drawn as
  // Iron Edge Sword's steel cut (R1, Jan's pick: its reach and cooldown fit these numbers best).
  crescent: {
    id: 'crescent',
    name: 'Iron Edge Sword',
    kind: 'crescent',
    element: 'metal',
    qi: 0.03,
    focus: 0.12,
    cooldown: 0.55,
    windup: 0.18,
    power: 1.9,
    range: 3.2,
    speed: 16,
    radius: 0.9,
    mastery: { cooldown: -0.35, windup: -0.3, power: 0.25, focus: -0.5 },
  },
  // Ice Shard (the new look, settled 11-12): the circle pulls tight, a cold muzzle burst, a shard
  // that breaks on the foe and leaves rime. 0.55 s windup, as Jan drew it out.
  'ice-shard': {
    id: 'ice-shard',
    name: 'Ice Shard',
    kind: 'bolt',
    element: 'water',
    qi: 0.025,
    focus: 0.15,
    cooldown: 0.9,
    windup: 0.55,
    power: 1.2,
    range: 22,
    speed: 30,
    radius: 0.35,
    mastery: { cooldown: -0.4, windup: -0.35, power: 0.2, focus: -0.5 },
    chill: { slow: 0.25, seconds: 1.5 },
    onTheMove: true,
  },
  // Kindling Ring (the Studio's recipe look with its M9l homing, Jan's tuning of 11-12 and 11-13): runes
  // flung out to rest on a ring round the caster, then one after another each turns, homes into a foe and
  // erupts into a pillar of fire on it (R1, Jan: "Change to homing"). The Studio's ring (80 u out, at
  // 22.2 u a metre) and burn-out (2.2 s); its homing (820 u/s, 230°/s) circled a cultivator at duel range
  // without striking (it was tuned on frigates 20 m off), so here it flies at 26 m/s, the R0 shard's share
  // of the Studio's speed, and turns 360°/s, which strikes at 6 and 12 m (realtime.test.ts). Range is how
  // near a foe must be for it to be cast; a rune's power is a first guess, as all eight can land on one foe.
  'kindling-ring': {
    id: 'kindling-ring',
    name: 'Kindling Ring',
    kind: 'ring',
    element: 'fire',
    qi: 0.1,
    focus: 0.4,
    cooldown: 4,
    windup: 0.3,
    power: 0.25,
    range: 18,
    speed: 0,
    radius: 1.6,
    mastery: { cooldown: -0.3, windup: -0.2, power: 0.25, focus: -0.5 },
    burn: { share: 0.5, seconds: 3 },
    ring: {
      runes: 8,
      dist: 3.6,
      spread: 0.35,
      stagger: 0.09,
      home: 26,
      turn: 360,
      life: 2.2,
      commit: 5,
      fuse: 0.4,
    },
  },
  // Water Escape (the movement art, "how smooth the water escape"): a curved flow toward the aim,
  // bending the way you were moving, untouchable all the way.
  'water-escape': {
    id: 'water-escape',
    name: 'Water Escape',
    kind: 'dash',
    element: 'water',
    qi: 0.06,
    focus: 0.1,
    cooldown: 2.2,
    windup: 0,
    power: 0,
    range: 7,
    speed: 0,
    radius: 0,
    mastery: { cooldown: -0.4, windup: 0, power: 0, focus: -0.5 },
    dash: { seconds: 0.38 },
  },
  // Wind Step (R2 playtest, a second movement art to feel several): a short straight blink toward the aim,
  // all but instant, cheap and quick to come back. Placeholder numbers; no look of its own yet.
  'wind-step': {
    id: 'wind-step',
    name: 'Wind Step',
    kind: 'dash',
    element: 'wind',
    qi: 0.02,
    focus: 0.05,
    cooldown: 0.7,
    windup: 0,
    power: 0,
    range: 4,
    speed: 0,
    radius: 0,
    mastery: { cooldown: -0.4, windup: 0, power: 0, focus: -0.5 },
    dash: { seconds: 0.07, bend: 0 },
  },
  // Mountain Leap (R2 playtest, the third): a long straight leap onto the aim, untouchable in the air,
  // landing with a blow that strikes and shoves everyone round it. Placeholder numbers; no look yet.
  leap: {
    id: 'leap',
    name: 'Mountain Leap',
    kind: 'dash',
    element: 'earth',
    qi: 0.05,
    focus: 0.12,
    cooldown: 3.5,
    windup: 0,
    power: 0.6,
    range: 10,
    speed: 0,
    radius: 2.5,
    mastery: { cooldown: -0.3, windup: 0, power: 0.25, focus: -0.5 },
    dash: { seconds: 0.55, bend: 0, land: true },
  },
};

/** The movement arts, in the order the player cycles them (R2 playtest: Space uses the one picked). */
export const RT_MOVES: RtArtId[] = ['water-escape', 'wind-step', 'leap'];

export const RT_ART_IDS = Object.keys(RT_ARTS) as RtArtId[];

/** The fighter's body and feet, at Qi Condensation; the reach scale multiplies speed. */
export const RT_BODY = {
  /** Metres. */
  radius: 0.45,
  /** Metres a second on foot. */
  walk: 6,
  /** Feet grow with reach to this power, so a higher realm can step out of a lower one's arts (R2 playtest). */
  walkReach: 0.5,
  /** Seconds to reach full speed from a stand. */
  accel: 0.12,
  /** Qi back each second, as a share of the pool: qi barely returns mid-fight (design § Combat). */
  qiRegen: 0.012,
};

/**
 * How a realm shows on the ground (R2, Jan: the realm gap shows as scale, "dramatic"). Reach (an art's
 * range, size and flight, a dash's length, the arena) grows with the sheet's size to these powers, so a
 * Foundation cut is about twice a Qi Condensation one and a Core Formation cut about five times; bodies stay
 * human-sized, and feet grow only with √reach (RT_BODY.walkReach) on top of the clock (RT_CLOCK).
 */
export const RT_SCALE = {
  /** Reach scale = (size ÷ 10) ^ reach. 1 at Qi Condensation, ×2 at Foundation, ×5 at Core. */
  reach: 0.6,
  /** Arena radius = base × (size ÷ 10) ^ arena, read from the stronger fighter. */
  arenaBase: 20,
  arena: 0.6,
};

/**
 * Each realm's clock (R2, Jan: "time dilation is the biggest way to show the difference in strength"). A
 * fighter lives at its tempo: it moves, winds up, cools down, regains qi and shakes off a chill that much
 * faster, and what it throws flies on its time. Tempo = perRealm ^ (realm index) × (1 + stages × the climb
 * through the realm), so Qi Condensation 1 is ×1, its peak ×1.25, Foundation 1 ×2 and Core 1 ×4. The
 * screen can run on your clock, so you move as ever and a realm below you crawls. Placeholders until the
 * combat overhaul (plan.md).
 */
export const RT_CLOCK = {
  perRealm: 2,
  stages: 0.25,
};

/**
 * Knockback (R2): a hit shoves its target at speed × the art's power × the hitter's reach × (the
 * hitter's size ÷ the target's) ^ ratio metres a second, at most `most`, bleeding off at `drag` a second.
 * Among peers a crescent shoves about a metre; Core Formation hurls Qi Condensation across the valley. A
 * fighter hurled into the arena's edge stops there (it is not a retreat). Terrain to smash into is R5's.
 */
export const RT_KNOCK = {
  speed: 4,
  ratio: 0.5,
  most: 200,
  drag: 8,
};

/**
 * Focus (R2 playtest, Jan): the mind's bar beside qi. Every cast fills it by the art's `focus` (less with
 * mastery); a cast that would overfill it can't be made; it empties at `regen` of the bar a second of the
 * fighter's own time. It doubles as the slow-down: toggled on, the fighter's clock runs `slow` times faster
 * (on your clock, the world slows to 1 ÷ slow) while the bar fills at `slowCost` a second, ending when full.
 * Placeholders: the bar's size, its regen and the slow are for the overhaul's soul, mind and body lines.
 */
export const RT_FOCUS = {
  regen: 0.25,
  slow: 2.5,
  slowCost: 0.3,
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
