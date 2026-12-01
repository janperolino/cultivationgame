// The real-time fight prototype's numbers (plan.md, R0): the arts, the arena and the movement, as
// data. Our own values, not Starsector's; the rules in src/core/realtime read them and nothing else.
// Every number here is a first guess for the prototype and expects the stats rework Jan has planned.
//
// Since RA1 an art is made of parts (design § Techniques as parts): a technique is its identity, its class, its
// tags and its forms; a form is what one press does, a chain of one to three parts with the form's costs and
// timing; a basic string is a list of light forms. The rules run parts, so a new art of a delivery they already
// run is an entry here and nothing else.
import type { RealmId } from './realms.ts';

/** The prototype's library. The rules take any id: a fight can carry arts that aren't here (RtFight.arts). */
export type RtArtId =
  | 'crescent'
  | 'ice-shard'
  | 'ember-bolt'
  | 'blood-drop-needle'
  | 'kindling-ring'
  | 'water-escape'
  | 'wind-step'
  | 'leap';

/**
 * What a level of mastery buys, as a share at full mastery (0 to 1 on the launcher's slider):
 * cooldown −0.4 is a cooldown 40% shorter at full mastery, linearly between. The shape Jan asked
 * for ("mastery in sword speeds up the cooldown of a sword technique"), kept to these knobs until ST6 moves it to
 * the design's rule (power and Focus only; Jan, RA1).
 */
export interface RtMasteryScaling {
  cooldown: number;
  windup: number;
  power: number;
  /** Focus it costs (Jan: "mastery reduces focus loss"). */
  focus: number;
}

/** Which techniques get a basic string and forms (design § Techniques as parts, the class table). */
export type RtClass =
  /** 式, weapon and fist arts: a basic string, heavy forms, a finisher. */
  | 'series'
  /** A spell with a light basic: quick small shots that cost a little qi, and the full cast. */
  | 'spell-light'
  /** 法术 or 神通: one cast, no string. */
  | 'spell'
  /** Cast once, then it fights by itself while it lasts. */
  | 'summon'
  | 'flying-swords'
  /** Never cast; it feeds the sheet. */
  | 'passive'
  /** A dash, no string. */
  | 'movement';

/**
 * What a part is (design § Techniques as parts, Deliveries). The rules run cut, thrust, bolt, orbit, seeker,
 * blast, burst and dash since RA1; the rest are the vocabulary RA2 and RA3 fill in.
 */
export type RtDelivery =
  | 'cut'
  | 'thrust'
  | 'strike'
  | 'bolt'
  | 'volley'
  | 'seeker'
  | 'orbit'
  | 'wave'
  | 'blast'
  | 'burst'
  | 'beam'
  | 'zone'
  | 'roamer'
  | 'summon'
  | 'mark'
  | 'ward'
  | 'dash';

/** `qi`: plain qi, no element (the mod's "plain qi" arts). */
export type RtElement = 'metal' | 'water' | 'fire' | 'wind' | 'earth' | 'qi';

/** What a part's hit carries (design: the payload), on the part that lands it. */
export interface RtPayload {
  /** Damage in units of the caster's size, before Attack ÷ Defense and protective qi; mastery raises it. */
  power: number;
  /**
   * How heavy it is in a clash (RT_CLASH), times its power: 1 when unset. A rune is heavy for its small hit
   * (R2b, Jan: one well-timed cut wiped a whole Kindling Ring), and a sword's edge is heavy (R2c, Jan: a swing
   * simply strong enough to break what it meets, in place of a deflect): a basic cut (0.45 × 4) breaks a peer's
   * Ice Shard (1.2) or a rune (1 with its ×4), clear of the 25% that counts as even. A cut's or a thrust's counts
   * only on R2c's clash switch.
   */
  clash?: number;
  /** A hit chills: speed lost and for how long. */
  chill?: { slow: number; seconds: number };
  /** A hit burns: the part's power × this share dealt again over these seconds. */
  burn?: { share: number; seconds: number };
}

/**
 * A cut, an arc swept from the body, or a thrust, a narrow line with a lunge: it flies out `range` metres at
 * `speed`, slowing as it finishes, and cuts each foe in its band once. Metres at Qi Condensation (× reach).
 */
export interface RtSweepPart extends RtPayload {
  delivery: 'cut' | 'thrust';
  range: number;
  speed: number;
  /** Its band. */
  radius: number;
  /**
   * Its tilt off the aim, radians, roughened a little (a string's left cut, right cut); a cut without one is seeded
   * wide and bowed hard, so no two are alike. A thrust flies straight.
   */
  tilt?: number;
  /**
   * Metres it steps you forward along the aim as it releases (× reach), on R2c's lunge switch (Jan: the sword "just
   * swings in place"); a thrust is a longer lunge.
   */
  step?: number;
}

/** A bolt: flies straight and hits the first foe it meets. */
export interface RtBoltPart extends RtPayload {
  delivery: 'bolt';
  range: number;
  speed: number;
  /** Its body. */
  radius: number;
}

/**
 * An orbit: `count` bodies flung out to rest on a ring `dist` metres round the caster, each hanging `spread` s plus
 * `stagger` s per body, riding along with them, then loosed into the part that follows. It hunts the foes within
 * `range` × 1.3 of the caster, the nearest the aim first, shared out among its bodies.
 */
export interface RtOrbitPart {
  delivery: 'orbit';
  count: number;
  dist: number;
  spread: number;
  stagger: number;
  range: number;
  /** Each body, for clashes. */
  radius: number;
}

/**
 * A seeker (R1, Jan: homing, as the Studio's Kindling Ring): from where it is loosed it first aims itself at `aim`
 * degrees a second for `aimFor` s, then tracks at `turn` (R2b: slow enough that a sidestep beats it) up to `speed`
 * metres a second; within `commit` metres (× reach) of its foe it stops turning and flies on straight (the moment
 * to sidestep). It ends when its foe is inside its fuse or after `life` s, and hands on there.
 */
export interface RtSeekerPart {
  delivery: 'seeker';
  speed: number;
  turn: number;
  aim: number;
  aimFor: number;
  /** Full mastery turns it this much faster, aiming and tracking (R2b, Jan: "improve homing a little"). */
  masteryTurn: number;
  /** Seconds before it turns to home that it shows it (R2b: a tell, a flare and a line toward its mark). */
  tell: number;
  life: number;
  commit: number;
  /** Its proximity fuse, as a share of the area that follows it (plus the body). */
  fuse: number;
  /** Its body, for clashes. */
  radius: number;
}

/** A blast, where a body ends, or a burst, round the caster: every foe within `radius` is struck and shoved out. */
export interface RtAreaPart extends RtPayload {
  delivery: 'blast' | 'burst';
  radius: number;
}

/**
 * A dash: `range` metres toward the aim in `seconds`, untouchable on the way; `bend`, how far the path bows as a
 * share of its length (seeded 0.3 to 0.45 when unset, toward the way you were moving).
 */
export interface RtDashPart {
  delivery: 'dash';
  range: number;
  seconds: number;
  bend?: number;
  /**
   * R2c's commitment switch: untouchable only between these shares of the move (RT_POISE.safe when unset), so its
   * start and end can be hit; Mountain Leap's window closes early, so it can be hit as it lands.
   */
  safe?: [number, number];
}

/** A part: one delivery and its numbers. The deliveries without a shape here aren't run yet (RA2, RA3). */
export type RtPart =
  | RtSweepPart
  | RtBoltPart
  | RtOrbitPart
  | RtSeekerPart
  | RtAreaPart
  | RtDashPart;

/**
 * A form: what one press does, a chain of one to three parts, and its costs and timing. Each part after the first
 * starts where each body of the one before ends (it lands, strikes or runs out, or is broken in a clash): an
 * orbit's bodies are loosed as seekers, a seeker's end sets off a blast, a dash's end a burst.
 */
export interface RtForm {
  /** Qi spent, as a share of the caster's pool. */
  qi: number;
  /** Focus spent, as a share of the bar (RT_FOCUS): the heavier the form, the more. */
  focus: number;
  /** Seconds before it can be used again, counted from the release. */
  cooldown: number;
  /** Seconds of windup before the release; a form that opens with a dash goes at once. */
  windup: number;
  /** The windup with R2b's faster-windups switch on (about 30% shorter). */
  windupFast?: number;
  /**
   * Seconds after the release before the fighter can cast or dodge again (R2b, Jan: fast but intentional; a
   * whiffed cast costs a beat). A form cast on the move skips it; a string's light forms always keep theirs, as
   * their rhythm.
   */
  recovery?: number;
  /**
   * Cast on the move: it can be begun mid-dodge, and neither a dodge nor a heavy hit breaks off its windup (R2
   * playtest, Jan). A placeholder flag: what decides it (the delivery, the grade, mastery, a movement art's trait)
   * is the combat overhaul's.
   */
  onTheMove?: boolean;
  /**
   * A finisher (R2b, Jan): pressed in time right after its art's basic string ends (within the string's window
   * after its last form), it links: its windup × `windup` and its power × `power`. It still casts on its own.
   */
  finisher?: { windup: number; power: number };
  parts: RtPart[];
}

/**
 * A basic string (R2b, Jan: most techniques have one, some are spells only): pressing the technique's slot makes
 * it your basic; the left button then plays its light forms, one a press, the next if pressed within `window` s
 * of the last, back to the first otherwise. No focus and no cooldown: the windups and recoveries are its rhythm,
 * untouched by mastery and the faster-windups switch; mastery raises their power.
 */
export interface RtString {
  name: string;
  window: number;
  forms: RtForm[];
}

/** A technique: its identity, its class, its tags and its forms (design § Techniques as parts, The shape). */
export interface RtArt {
  id: string;
  name: string;
  class: RtClass;
  element: RtElement;
  /**
   * The tags its author adds (sword, a sect's name); the ones its parts and payload give it (its deliveries, its
   * element, homing, area) are read off the parts (rtTags in src/core/realtime/parts.ts). Nothing reads an art's
   * name or id: everything refers to tags. Line, chapter, colour and realm join the identity with ST6.
   */
  tags: string[];
  mastery: RtMasteryScaling;
  forms: RtForm[];
  basic?: RtString;
}

/** A slot on the bar: one form of one technique. */
export interface RtSlot {
  art: string;
  form: number;
}

/** The bar's slots before R6's hotbar (Jan, RA1: six, on keys 1 to 6). */
export const RT_BAR_SLOTS = 6;

export const RT_ARTS: Record<RtArtId, RtArt> = {
  // The crescent (the mod's swings, settled 11-16 to 11-18; no longer held since the R2 playtest, Jan:
  // "lets not do holding"): a press winds up and cuts; every cut is seeded, so no two are alike. Drawn as
  // Iron Edge Sword's steel cut (R1, Jan's pick: its reach and cooldown fit these numbers best).
  crescent: {
    id: 'crescent',
    name: 'Iron Edge Sword',
    class: 'series',
    element: 'metal',
    tags: ['sword'],
    mastery: { cooldown: -0.35, windup: -0.3, power: 0.25, focus: -0.5 },
    forms: [
      {
        // The melee costs no qi (Jan, R2b): only focus.
        qi: 0,
        focus: 0.12,
        cooldown: 0.55,
        windup: 0.18,
        windupFast: 0.12,
        recovery: 0.12,
        finisher: { windup: 0.35, power: 1.3 },
        parts: [{ delivery: 'cut', power: 1.9, range: 3.2, speed: 16, radius: 0.9, clash: 4 }],
      },
    ],
    // Its basic: a sword string, cut, cut and a thrust that reaches further and hits harder (placeholders); each
    // swing steps you in (R2c), the thrust a lunge.
    basic: {
      name: 'Sword string',
      window: 0.45,
      forms: [
        {
          qi: 0,
          focus: 0,
          cooldown: 0,
          windup: 0.07,
          recovery: 0.1,
          parts: [
            { delivery: 'cut', power: 0.45, range: 2.6, speed: 18, radius: 0.8, tilt: -0.3, step: 0.5, clash: 4 },
          ],
        },
        {
          qi: 0,
          focus: 0,
          cooldown: 0,
          windup: 0.07,
          recovery: 0.1,
          parts: [
            { delivery: 'cut', power: 0.45, range: 2.6, speed: 18, radius: 0.8, tilt: 0.3, step: 0.5, clash: 4 },
          ],
        },
        {
          qi: 0,
          focus: 0,
          cooldown: 0,
          windup: 0.12,
          recovery: 0.22,
          parts: [
            { delivery: 'thrust', power: 0.8, range: 3.8, speed: 24, radius: 0.45, step: 1.4, clash: 4 },
          ],
        },
      ],
    },
  },
  // Ice Shard (the new look, settled 11-12): the circle pulls tight, a cold muzzle burst, a shard
  // that breaks on the foe and leaves rime. 0.55 s windup, as Jan drew it out.
  'ice-shard': {
    id: 'ice-shard',
    name: 'Ice Shard',
    class: 'spell-light',
    element: 'water',
    tags: ['spell'],
    mastery: { cooldown: -0.4, windup: -0.35, power: 0.2, focus: -0.5 },
    forms: [
      {
        qi: 0.025,
        focus: 0.15,
        cooldown: 0.9,
        windup: 0.55,
        windupFast: 0.38,
        recovery: 0.15,
        onTheMove: true,
        finisher: { windup: 0.35, power: 1.3 },
        parts: [
          {
            delivery: 'bolt',
            power: 1.2,
            range: 22,
            speed: 30,
            radius: 0.35,
            chill: { slow: 0.25, seconds: 1.5 },
          },
        ],
      },
    ],
    // Its basic: frost needles at range, quick and light (placeholders); the full shard is the one that chills. A
    // ranged basic costs a little qi a needle, as a share of the pool (Jan: most ranged basics do).
    basic: {
      name: 'Frost needles',
      window: 0.5,
      forms: [
        {
          qi: 0.005,
          focus: 0,
          cooldown: 0,
          windup: 0.06,
          recovery: 0.08,
          onTheMove: true,
          parts: [{ delivery: 'bolt', power: 0.2, range: 16, speed: 36, radius: 0.18 }],
        },
        {
          qi: 0.005,
          focus: 0,
          cooldown: 0,
          windup: 0.06,
          recovery: 0.08,
          onTheMove: true,
          parts: [{ delivery: 'bolt', power: 0.2, range: 16, speed: 36, radius: 0.18 }],
        },
        {
          qi: 0.005,
          focus: 0,
          cooldown: 0,
          windup: 0.1,
          recovery: 0.16,
          onTheMove: true,
          parts: [{ delivery: 'bolt', power: 0.3, range: 18, speed: 40, radius: 0.22 }],
        },
      ],
    },
  },
  // Ember Bolt (the mod's starting fire bolt, Qi Condensation white; Jan after RA1: more of the starting arts): Ice
  // Shard's kin in fire, a quicker windup and a longer cooldown, landing a burn in place of a chill; a spell with a light
  // basic, sparks. Data only, numbers scaled from the mod's (cast 0.35, cooldown 1.4, range 600 → 24 m) as Ice Shard's
  // were, power a first guess beside Ice Shard's. No look of its own yet: the scene draws it plain.
  'ember-bolt': {
    id: 'ember-bolt',
    name: 'Ember Bolt',
    class: 'spell-light',
    element: 'fire',
    tags: ['spell'],
    mastery: { cooldown: -0.4, windup: -0.35, power: 0.2, focus: -0.5 },
    forms: [
      {
        qi: 0.025,
        focus: 0.15,
        cooldown: 1.4,
        windup: 0.35,
        windupFast: 0.25,
        recovery: 0.12,
        finisher: { windup: 0.35, power: 1.3 },
        parts: [
          {
            delivery: 'bolt',
            power: 1.3,
            range: 24,
            speed: 32,
            radius: 0.3,
            burn: { share: 0.4, seconds: 2 },
          },
        ],
      },
    ],
    // Its basic: sparks, quick and light, as Ice Shard's needles (the full bolt is the one that burns).
    basic: {
      name: 'Ember sparks',
      window: 0.5,
      forms: [
        {
          qi: 0.005,
          focus: 0,
          cooldown: 0,
          windup: 0.06,
          recovery: 0.08,
          parts: [{ delivery: 'bolt', power: 0.2, range: 16, speed: 38, radius: 0.16 }],
        },
        {
          qi: 0.005,
          focus: 0,
          cooldown: 0,
          windup: 0.06,
          recovery: 0.08,
          parts: [{ delivery: 'bolt', power: 0.2, range: 16, speed: 38, radius: 0.16 }],
        },
        {
          qi: 0.005,
          focus: 0,
          cooldown: 0,
          windup: 0.1,
          recovery: 0.16,
          parts: [{ delivery: 'bolt', power: 0.3, range: 18, speed: 42, radius: 0.2 }],
        },
      ],
    },
  },
  // Blood Drop Needle (the mod's demonic starting needle, Qi Condensation white, plain qi): a long, committed windup
  // (1.5 s, the mod's cast) for one fast needle that hits hard and bleeds, a spell with no string. Its aim locks 60% in
  // (R2c), so it is read and dodged; landing it is the reward. Data only, numbers scaled from the mod's (cooldown 2.15,
  // range 600 → 24 m), power a first guess. No look of its own yet: the scene draws it plain.
  'blood-drop-needle': {
    id: 'blood-drop-needle',
    name: 'Blood Drop Needle',
    class: 'spell',
    element: 'qi',
    tags: ['spell', 'demonic'],
    mastery: { cooldown: -0.3, windup: -0.35, power: 0.25, focus: -0.5 },
    forms: [
      {
        qi: 0.04,
        focus: 0.25,
        cooldown: 2.15,
        windup: 1.5,
        windupFast: 1.05,
        recovery: 0.25,
        parts: [
          {
            delivery: 'bolt',
            power: 2.6,
            range: 24,
            speed: 44,
            radius: 0.2,
            burn: { share: 0.6, seconds: 3 },
          },
        ],
      },
    ],
  },
  // Kindling Ring (the Studio's recipe look with its M9l homing, Jan's tuning of 11-12 and 11-13), an orbit, then
  // seekers, then a blast where each strikes: runes flung out to rest on a ring round the caster, then one after
  // another each turns, homes into a foe and erupts into a pillar of fire on it (R1, Jan: "Change to homing"). The
  // Studio's ring (80 u out, at 22.2 u a metre) and burn-out (2.2 s); its homing (820 u/s, 230°/s) circled a
  // cultivator at duel range without striking (it was tuned on frigates 20 m off), so here it flies at 26 m/s, the
  // R0 shard's share of the Studio's speed. The orbit's range is how near a foe must be for it to be cast; a
  // blast's power is a first guess, as all eight can land on one foe.
  'kindling-ring': {
    id: 'kindling-ring',
    name: 'Kindling Ring',
    class: 'spell',
    element: 'fire',
    tags: ['spell'],
    mastery: { cooldown: -0.3, windup: -0.2, power: 0.25, focus: -0.5 },
    forms: [
      {
        qi: 0.1,
        focus: 0.4,
        cooldown: 4,
        windup: 0.3,
        windupFast: 0.22,
        recovery: 0.3,
        parts: [
          { delivery: 'orbit', count: 8, dist: 3.6, spread: 0.35, stagger: 0.09, range: 18, radius: 0.35 },
          {
            delivery: 'seeker',
            speed: 26,
            turn: 150,
            aim: 540,
            aimFor: 0.35,
            masteryTurn: 0.3,
            tell: 0.2,
            life: 2.2,
            commit: 5,
            fuse: 0.4,
            radius: 0.35,
          },
          { delivery: 'blast', power: 0.25, radius: 1.6, clash: 4, burn: { share: 0.5, seconds: 3 } },
        ],
      },
    ],
  },
  // Water Escape (the movement art, "how smooth the water escape"): a curved flow toward the aim,
  // bending the way you were moving, untouchable all the way.
  'water-escape': {
    id: 'water-escape',
    name: 'Water Escape',
    class: 'movement',
    element: 'water',
    tags: ['movement'],
    mastery: { cooldown: -0.4, windup: 0, power: 0, focus: -0.5 },
    forms: [
      {
        qi: 0.06,
        focus: 0.1,
        cooldown: 2.2,
        windup: 0,
        parts: [{ delivery: 'dash', range: 7, seconds: 0.38 }],
      },
    ],
  },
  // Wind Step (R2 playtest, a second movement art to feel several): a short straight blink toward the aim,
  // all but instant, cheap and quick to come back. Placeholder numbers; no look of its own yet.
  'wind-step': {
    id: 'wind-step',
    name: 'Wind Step',
    class: 'movement',
    element: 'wind',
    tags: ['movement'],
    mastery: { cooldown: -0.4, windup: 0, power: 0, focus: -0.5 },
    forms: [
      {
        qi: 0.02,
        focus: 0.05,
        cooldown: 0.7,
        windup: 0,
        parts: [{ delivery: 'dash', range: 4, seconds: 0.07, bend: 0 }],
      },
    ],
  },
  // Mountain Leap (R2 playtest, the third), a dash, then a burst: a long straight leap onto the aim, untouchable
  // in the air, landing with a blow that strikes and shoves everyone round it. Placeholder numbers; no look yet.
  leap: {
    id: 'leap',
    name: 'Mountain Leap',
    class: 'movement',
    element: 'earth',
    tags: ['movement'],
    mastery: { cooldown: -0.3, windup: 0, power: 0.25, focus: -0.5 },
    forms: [
      {
        qi: 0.05,
        focus: 0.12,
        cooldown: 3.5,
        windup: 0,
        parts: [
          { delivery: 'dash', range: 10, seconds: 0.55, bend: 0, safe: [0.15, 0.75] },
          { delivery: 'burst', power: 0.6, radius: 2.5 },
        ],
      },
    ],
  },
};

/** The movement arts, in the order the player cycles them (R2 playtest: Space uses the one picked). */
export const RT_MOVES: RtArtId[] = ['water-escape', 'wind-step', 'leap'];

export const RT_ART_IDS = Object.keys(RT_ARTS) as RtArtId[];

/**
 * The bar every fighter starts with unless it is given one (the dev screen's keys 1 to 4 as they were, two keys
 * free): the AI casts from it.
 */
export const RT_BAR: (RtSlot | null)[] = [
  { art: 'crescent', form: 0 },
  { art: 'ice-shard', form: 0 },
  { art: 'kindling-ring', form: 0 },
  { art: 'leap', form: 0 },
  null,
  null,
];

/** The fighter's body and feet, at Qi Condensation; the reach scale multiplies speed. */
export const RT_BODY = {
  /** Metres. */
  radius: 0.45,
  /** Metres a second on foot. */
  walk: 6,
  /** Faster feet (R2b's switch): metres a second on foot, and seconds to full speed. */
  walkFast: 7.5,
  accelFast: 0.08,
  /** Feet grow with reach to this power, so a higher realm can step out of a lower one's arts (R2 playtest). */
  walkReach: 0.5,
  /** Seconds to reach full speed from a stand. */
  accel: 0.12,
  /**
   * Vitality and Shield, each this many times the sheet's size (R0's white kit was ×10). R2b raised them so an
   * even AI duel between peers lasts about 45 s (Jan, 2026-11-30: 30 s to a minute). Placeholders for ST4.
   */
  toughness: 12,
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
  /** R2c's lighter realm gap (Jan, 2026-12-01: "a little lighter", the junior's sliver kept): ×1.75 a realm. */
  perRealmLighter: 1.75,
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
  /**
   * Simultaneous casting (R2b, Jan's "multicast"): an art begun while another winds up pays this much more of
   * the bar on top of its own focus. Two at once for now; how many, from the sheet (design § The stats overhaul).
   */
  simul: 0.15,
  /**
   * R2c's Focus switch (the second opinion: the bar never filled; Jan: no Focus back for landing hits, "it's not a
   * charge-up thing"): the bar doesn't empty for `pause` of the fighter's seconds after any spend, and each hit
   * taken fills it by `hit` (design § The stats overhaul: "a flurry or a crowd fills your Focus"), the whole of it
   * from a hit of `hitFull` of Vitality up and less below, holding it too from half that. By weight, since the sim's
   * flat fill let thirty juniors' slivers lock a Foundation cultivator out of casting.
   */
  pause: 0.4,
  hit: 0.03,
  hitFull: 0.02,
};

/**
 * R2c's Shield refilling from Qi (design § The stats overhaul, the sheet), on the Focus switch: after `after` of the
 * fighter's seconds unhurt, the Shield refills at `rate` of its size a second, each point paying `qi` points of qi,
 * drawn only from the qi above `keep` of the pool. The sim's lesson: a refill free to drain the pool starved the
 * casting and stalled a peer duel past five minutes; kept above half, the duel is about 50 s.
 */
export const RT_SHIELD = { after: 2, rate: 0.03, qi: 1, keep: 0.5 };

/**
 * Gathering the Shield, an action (R2c, Jan after playing: the passive refill went unnoticed and slowed the pace;
 * "it should be an action to recover shield and to commit"). A press roots the fighter for `seconds` of its own:
 * no walking, the Shield filling by `shield` of its size over the channel, each point paying `qi` points of qi,
 * and `focus` of the bar up front. Any hit that lands breaks it off (what was gathered stays), a heavy one staggers
 * as poise does, and pressing an art or a dodge ends it early. Placeholders for the overhaul's sheet.
 */
export const RT_GATHER = { seconds: 1, shield: 0.2, qi: 0.5, focus: 0.15 };

/**
 * R2c's commitment switch (the second opinion: a windup re-aimed until it released, a dodge cancelled any of it and
 * a hit never interrupted one). Poise: a hit worth more than `poise` of the target's Vitality (after protective qi,
 * so a junior never breaks a senior) breaks off a windup that isn't cast on the move and staggers its fighter
 * `stagger` s of its own (no casting or dodging, feet × `staggerFeet`). A windup's aim locks `lockAt` of the way in;
 * a dodge breaks off only its first `dodgeUntil`. A dash is untouchable only between `safe` of the move.
 */
export const RT_POISE = {
  poise: 0.08,
  stagger: 0.2,
  staggerFeet: 0.4,
  lockAt: 0.6,
  dodgeUntil: 0.5,
  safe: [0.2, 0.8] as [number, number],
};

/**
 * Aim help (RtFeel.aimSnap, aimBend), placeholders. Snap: at release, an attack with no homing of its own turns onto the
 * foe whose bearing is nearest its aim, if within `snap` degrees and its reach (× `reachSlack`). Bend: a bolt turns at
 * most `bend` degrees a second of its caster's toward a foe within `bendCone` degrees ahead of it, never past it.
 */
export const RT_ASSIST = { snap: 12, reachSlack: 1.15, bend: 15, bendCone: 20 };

/** R2c's lunge: a basic swing's step (RtBasicSwing.step) is covered in this many of the fighter's seconds. */
export const RT_LUNGE_SECONDS = 0.1;

/**
 * Input buffering (R2b): a press that can't act yet (mid-windup, mid-recovery, mid-dodge, cooling) waits this
 * many of the fighter's seconds and fires on the first step it can. One slot: the last press wins.
 */
export const RT_BUFFER = 0.25;

/**
 * What a dodge costs on R2b's "by distance" switch (Jan, 2026-11-30): a base and a share of the bar for each
 * metre of the art's length at Qi Condensation. The art decides the dodge's shape and its length, so its cost;
 * the realm decides how far that length carries you (× reach) and how fast (its clock), for the same share of
 * a bar that is the soul's at that realm. Wind Step 0.17, Water Escape 0.26, Mountain Leap 0.35.
 */
export const RT_DODGE_FOCUS = { base: 0.05, perMetre: 0.03 };

/**
 * R2b's switches (Jan was on the fence: feel them one at a time). Off is R2 as it was.
 */
export interface RtFeel {
  /** A short recovery after a cast, unless the art casts on the move. */
  recovery: boolean;
  /** Windups about 30% shorter and faster feet. */
  fast: boolean;
  /** Dodges cost Focus by their length (RT_DODGE_FOCUS) rather than R2's light flat costs. */
  dodgeByDistance: boolean;
  /** How fast feet grow with realm: walking × reach ^ this (R2's 0.5; Jan: "maybe make it grow a little faster"). */
  walkReach: number;
  // R2c's switches (the feel pass's second round), all on by default (Jan's call):
  /** Commitment (RT_POISE): poise and the stagger, the aim lock, a dodge breaking only a windup's first half, a
   * dash untouchable only in its middle. */
  commit: boolean;
  /** R2b's fair homing: a dodge breaks the lock of runes homing on the dodger. R2c turns it off (Jan: too good). */
  dodgeBreaksLock: boolean;
  /** Clashes (RT_CLASH): a melee art's clash weight; near-equal hits both break, and two cuts stagger both. */
  clashes: boolean;
  /** Basic swings step you forward, the thrust a lunge (RtBasicSwing.step). */
  lunge: boolean;
  /** The Focus loop: the bar holds a moment after a spend, and hits taken fill it. */
  focusLoop: boolean;
  /** The Shield refills by itself from the qi above half the pool after 2 s unhurt (RT_SHIELD). Off since Jan's
   * play: unnoticed, and its drain on qi slowed the casting. */
  shieldRefill: boolean;
  /** Gathering the Shield as an action (RT_GATHER): a rooted channel any hit breaks. */
  gather: boolean;
  /** Hit areas grow with the full reach, as the looks do (R2c, Jan: the scaled-up Ice Shard's was √reach). */
  trueAreas: boolean;
  /** The lighter realm gap: a hit counts the hitter's size once (the overhaul's rule) and the clock is ×1.75 a realm. */
  lighterGap: boolean;
  // Aim help (after RA1, Jan: "very very slight homing" on attacks that don't home), for a fighter that has it
  // (RtFighterSpec.assist: the player in a duel; the AI aims for itself). RT_ASSIST has the numbers.
  /** At release, a cut, thrust or bolt turns onto the foe nearest its aim within a narrow cone (Hades' kind of help). */
  aimSnap: boolean;
  /** A bolt bends very slightly in flight toward a foe just ahead of it (Halo's and Destiny's bullet magnetism). */
  aimBend: boolean;
}

export const RT_FEEL_R2: RtFeel = {
  recovery: false,
  fast: false,
  dodgeByDistance: false,
  walkReach: RT_BODY.walkReach,
  commit: false,
  dodgeBreaksLock: true,
  clashes: false,
  lunge: false,
  focusLoop: false,
  shieldRefill: false,
  gather: false,
  trueAreas: false,
  lighterGap: false,
  aimSnap: false,
  aimBend: false,
};

/** R2b's feel as Jan kept it: the recovery, the faster pace and dodges by length on. */
export const RT_FEEL_R2B: RtFeel = {
  ...RT_FEEL_R2,
  recovery: true,
  fast: true,
  dodgeByDistance: true,
};

/** The dev screen's default since R2c (Jan's call: on from the start, each can be turned off to compare). */
export const RT_FEEL_R2C: RtFeel = {
  ...RT_FEEL_R2B,
  commit: true,
  dodgeBreaksLock: false,
  clashes: true,
  lunge: true,
  focusLoop: true,
  gather: true,
  trueAreas: true,
  lighterGap: true,
  aimSnap: true,
  aimBend: true,
};

/**
 * Projectiles collide (R2b, Jan: "what's missing"). Two from opposing sides that meet clash: the heavier (its
 * power × its caster's size) flies on, weakened by the lighter's weight, and the lighter is gone; equal, both
 * go. So a cut slices through shards and runes, two shards shatter each other, and a higher realm's shot
 * ploughs through a lower one's. A body meets with its part's radius (an orbit's or a seeker's body is its own,
 * far smaller than the blast it carries) and weighs the payload it lands; a body broken in a clash ends there and
 * hands on (a rune that is cut erupts where it is). Orbits and seekers pass through each other.
 */
export const RT_CLASH = {
  /**
   * R2c's clash switch (Jan: slashes clashing in the same general range should stagger): two hits within `even` of
   * each other's weight both break, and when both are cuts (or thrusts) both swingers stagger `stagger` s (a parry exchange).
   */
  even: 0.25,
  stagger: 0.2,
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
