// The real-time fight's rules (plan.md, R0): fighters on a round arena, moved and cast by controls,
// stepped at a fixed 60 Hz. No React, no rendering, no network: the screen, the tests and
// `npm run sim -- realtime` all run this. Randomness rolls from a seed keyed by the fight and the
// fighter, so a seed and the same controls replay the same fight.
//
// The fight reads a white-kit sheet from the realm (design § Combat, Realms are sizes): HP and the
// qi shield ten times the size, the qi pool six times it, Attack and Defense the size. Aiming and
// dodging stand in for Accuracy and Evasion: what lands, lands. Protective qi holds as in the
// turn-based fights, so a realm gap is as hard here as there.
//
// Since RA1 the rules run parts, not arts (design § Techniques as parts): a press casts a form from a slot on the
// fighter's bar, a form's parts are run by their delivery, and everything in flight is one kind of body that
// carries its chain. Nothing here names a technique: the arts are data (src/content/realtime.ts, or a fight's own).
// RA2 adds the melee kinds (a strike, a wave thrown on from a cut, a dash that hits along its path) and folds the
// seeker into a bolt with homing and the burst into a blast placed on yourself.
import { Rng, hashSeed } from '../rng.ts';
import {
  RT_ARTS,
  RT_ASSIST,
  RT_BAR,
  RT_BODY,
  RT_CLOCK,
  RT_KNOCK,
  RT_FOCUS,
  RT_MOVES,
  RT_SCALE,
  RT_BUFFER,
  RT_CLASH,
  RT_FEEL_R2,
  RT_POISE,
  RT_SHIELD,
  RT_GATHER,
  RT_LUNGE_SECONDS,
  type RtFeel,
  type RtArt,
  type RtAreaPart,
  type RtBoltPart,
  type RtCharge,
  type RtForm,
  type RtMap,
  type RtOrbitPart,
  type RtPart,
  type RtPayload,
  type RtSlot,
} from '../../content/realtime.ts';
import {
  REALMS,
  realm,
  realmIndex,
  realmSize,
  realmSpread,
  type RealmId,
} from '../../content/realms.ts';
import {
  rtDodges,
  rtFlies,
  rtFormFor,
  rtInHand,
  rtLands,
  rtMoves,
  rtPasses,
  rtPower,
  rtSweeps,
} from './parts.ts';
import { arenaRadius, type RtArena } from './arena.ts';
import { RT_GROUND, RT_QINGGONG, type RtGroundKind } from '../../content/realtimeGround.ts';
import {
  blastChunks,
  douseAt,
  fireAt,
  flattenDress,
  igniteAt,
  stepFire,
  waterAt,
  chunkAt,
  bodyOut,
  groundAt,
  hitChunk,
  hitThing,
  layDown,
  makeGround,
  rubbleAt,
  stepThings,
  thingHit,
  tierAt,
  trunkAt,
  underFall,
  type RtChunk,
  type RtGround,
} from './ground.ts';

export const RT_DT = 1 / 60;

export interface RtFighterSpec {
  id: string;
  name: string;
  side: number;
  realm: RealmId;
  stage: number;
  /** 0 to 1: how far mastery of each art moves its numbers (RtArt.mastery). */
  mastery: number;
  x: number;
  y: number;
  /** Run by the AI when true; otherwise it waits for controls. */
  ai: boolean;
  /** The AI's skill, 0 to 1 (R2b's difficulty slider); 0.5 is R2's AI. */
  skill?: number;
  /** Its bar (RT_BAR_SLOTS slots); RT_BAR when unset. */
  bar?: readonly (RtSlot | null)[];
  /** Aim help on its attacks (RtFeel.aimSnap, aimBend): the player's in a duel. */
  assist?: boolean;
}

/** One fighter's hands for a step: what the keys and mouse say, or what the AI decided. */
export interface RtControls {
  /** −1 to 1 each; normalised if longer than 1. */
  moveX: number;
  moveY: number;
  /** A point in the arena, in metres. */
  aimX: number;
  aimY: number;
  /** The bar's slots pressed this step, in the order pressed (R2 playtest, Jan: no holding; every art is a press). */
  press: number[];
  /** Pressed this step: Space, the movement art `move`. */
  dash: boolean;
  /** Pressed this step: the left button, the basic of the technique you hold (R2b). */
  basic: boolean;
  /** Pressed this step: the slow-down on or off (RT_FOCUS). */
  slow: boolean;
  /** Pressed this step: gather the Shield (R2c, RT_GATHER), a rooted channel. */
  gather: boolean;
  /** Pressed this step: leap (R5a), up onto a ledge within reach or over what is in the way. */
  leap: boolean;
  /** Pressed this step: a qinggong jump to the aim (R5.10.13, RT_QINGGONG), or to (`jumpX`, `jumpY`) if given. */
  qinggong: boolean;
  jumpX?: number;
  jumpY?: number;
  /** Pressed this step: take off, or come down (flight; one button that rises or lands by where you are). */
  fly: boolean;
  /**
   * The leap goes the way the feet go, a leap's length (the AI's hop up a rise); off, it lands on the aim, as far and
   * as high as a leap reaches (the player's: C leaps to the cursor).
   */
  leapAlong: boolean;
  /** The movement art `dash` uses (the player cycles them, RT_MOVES). */
  move: string;
  /**
   * The dash goes the way the fighter is moving, its full length, rather than to the aim (R2 playtest, Jan:
   * Space dodges along your feet so you keep aiming; a movement art cast from the bar goes to the cursor).
   * Standing still, it goes to the aim.
   */
  dashAlong: boolean;
}

export const noControls = (): RtControls => ({
  moveX: 0,
  moveY: 0,
  aimX: 0,
  aimY: 0,
  press: [],
  dash: false,
  basic: false,
  slow: false,
  gather: false,
  leap: false,
  qinggong: false,
  leapAlong: true,
  fly: false,
  move: RT_MOVES[0]!,
  dashAlong: false,
});

export interface RtCast {
  art: string;
  /** Which of the art's forms; with `basic` set, a light form of its string. */
  form: number;
  /** Seconds since the windup began. */
  t: number;
  /** The windup's length. */
  windup: number;
  aimX: number;
  aimY: number;
  /** A basic swing (R2b): which light form of the art's string. */
  basic?: number;
  /** Linked as a finisher off the string's last swing (R2b): stronger. */
  linked?: boolean;
  /** Its aim has locked (R2c's commitment, RT_POISE.lockAt): it lands where the tell shows. */
  locked?: boolean;
}

export interface RtDash {
  /** Which art and form it is: the form's first part is the dash, and the part after it goes off where it ends. */
  art: string;
  form: number;
  t: number;
  seconds: number;
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  /** A charge's foes already struck (RtCharge), by index. */
  struck: number[];
  /** R5a: the height it left from, and how high its arc rises over that (a leap's; 0 skims the ground). */
  z0: number;
  lift: number;
  /** How much higher it ends than it began (a movement art aimed at other ground, RtFeel.reachHeights), else 0. */
  climb: number;
}

/**
 * A qinggong jump (RtFighter.hop): the feet's start and end, its arc's top, its seconds in the air, and how far
 * through them (below 0 while it crouches).
 */
export interface RtHop {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  top: number;
  seconds: number;
  t: number;
}

export interface RtFighter {
  index: number;
  id: string;
  name: string;
  side: number;
  realm: RealmId;
  stage: number;
  mastery: number;
  ai: boolean;
  /** The AI's skill, 0 to 1 (0.5 is R2's AI). */
  skill: number;
  /** Aim help on its attacks (RtFeel.aimSnap, aimBend). */
  assist: boolean;
  /** The sheet's size at this realm and stage. */
  size: number;
  /** Range, art size, flight and the arena's share of this fighter: (size ÷ 10) ^ RT_SCALE.reach. */
  reach: number;
  /** The fighter's clock (R2): its own seconds to a world second (RT_CLOCK), times the slow-down's. */
  tempo: number;
  /** Its realm's clock, without the slow-down. */
  baseTempo: number;
  /** Focus used, 0 to 1 (RT_FOCUS): full, it can't cast. */
  focus: number;
  /** In the slow-down (RT_FOCUS.slow), spending focus. */
  slowing: boolean;
  /** Knockback velocity in metres a world second, bleeding off (RT_KNOCK). */
  kx: number;
  ky: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Radians, where the fighter faces (the aim). */
  facing: number;
  hp: number;
  hpMax: number;
  shield: number;
  shieldMax: number;
  qi: number;
  qiMax: number;
  /** Its bar: the forms its slots cast. */
  bar: (RtSlot | null)[];
  /** Seconds left on each form's cooldown, by rtCooldownKey; missing is ready. */
  cooldowns: Record<string, number>;
  cast: RtCast | null;
  /** A second windup begun while `cast` winds up (R2b, simultaneous casting, paid from focus). */
  cast2: RtCast | null;
  /** Seconds of the fighter's own left in its recovery after a cast (R2b): no casting or dodging. */
  recover: number;
  /** A press that couldn't act yet, waiting up to RT_BUFFER of the fighter's seconds (R2b). */
  buffer: RtBuffered | null;
  /** The technique whose basic the left button plays (R2b), its next swing, and seconds since the last. */
  stance: string | null;
  combo: number;
  comboT: number;
  /** The art whose string just ended, open for a finisher until `linkT` passes its window (R2b). */
  link: string | null;
  linkT: number;
  dash: RtDash | null;
  chillT: number;
  chillSlow: number;
  burnT: number;
  /** Damage a second while burning. */
  burnRate: number;
  burnBy: number;
  alive: boolean;
  fled: boolean;
  rng: Rng;
  /** The AI's memory: its strafe side, its next think and its reaction to a shot in flight. */
  brain: {
    strafe: number;
    think: number;
    dodgeT: number;
    moveX: number;
    moveY: number;
    /** Its hand's error on the aim this think, radians (a low skill's). */
    aimErr: number;
  };
  /** Seconds of its own left staggered (R2c): no casting or dodging, slow feet. */
  stagger: number;
  /** A basic swing's step still to cover (R2c's lunge): its way, the metres left and its speed. */
  lunge: { ux: number; uy: number; left: number; v: number } | null;
  /** Seconds left that a backpedal's pace holds after a cast (RtFeel.backpedalHold). */
  backT: number;
  /** Seconds of its own before Focus empties again after a spend (R2c's Focus loop). */
  focusPause: number;
  /** Seconds of its own since it was last hurt (R2c: the Shield refills from Qi after RT_SHIELD.after). */
  unhurt: number;
  /** Seconds of its own left gathering the Shield (R2c, RT_GATHER); 0 when not. */
  gathering: number;
  /** Counts for the sims, the report and the duel record. */
  dealt: number;
  taken: number;
  hits: number;
  casts: number;
  dodges: number;
  /** Focus spent on casts and dodges, in bars. */
  focusSpent: number;
  /** Clashes its bodies met: won, lost and even. */
  clashWon: number;
  clashLost: number;
  clashEven: number;
  /** Its windups broken off by a hit (R2c's poise), and times staggered (by poise or a clash of cuts). */
  broken: number;
  staggered: number;
  /** Times it began gathering the Shield (R2c). */
  gathers: number;
  /** Presses of each form whose cut alternates (RtSweepPart.alternate), by rtCooldownKey: the next one's side. */
  turns: Record<string, number>;
  /**
   * R5a: height above the map's zero (metres), rising speed (metres a second of its own), in the air (a leap, a fall,
   * knocked off a ledge), and the highest it was since it left the ground (a fall hurts by the drop).
   */
  z: number;
  vz: number;
  air: boolean;
  fallFrom: number;
  /** The rise in its way that it can't step up, metres (0 when none): what the AI leaps. */
  rise: number;
  /** In a leap's arc (not a fall): the feet don't steer it, so it lands where it was sent. */
  leaping: boolean;
  /**
   * R5.10.13, a qinggong jump (RT_QINGGONG), null when not in one; how many jumps its chain has taken, seconds on the
   * ground since its last landed (a chain ends after RT_QINGGONG.rest), and a press waiting for the landing.
   */
  hop: RtHop | null;
  qgChain: number;
  qgRest: number;
  qgNext: boolean;
  /** Walked off a ledge (not leapt or hurled): it lands keeping its run. */
  stepOff: boolean;
  /**
   * Flight (Jan: "just try implementing flight now. Make it smooth have momentum, even a little slide-y", "an
   * ascend/descend button, depending on the heights"): flying, it rides RT_GROUND.flyHover over the ground under and
   * just ahead of it, so it climbs a cliff as it comes to it and sinks past a rim; landing, it is coming down to the
   * ground under it. Either way it is in the air (`air`), and no fall hurts it.
   */
  flying: boolean;
  landing: boolean;
  /** Flying: where it heads (radians; its way follows a little behind: RT_GROUND.flyDrift), and its flare, −1 thrusting
   *  (it sinks a little) to 1 braking (it rises), eased. */
  flyHead: number;
  flare: number;
  /** Flying and braking against its way: the way the keys hold it to (radians; the view turns the figure to face it
   *  and lean back into it), else null. */
  braking: number | null;
  /** How far a run has built toward its top speed, 0 to 1 (RtFeel.momentum). */
  run: number;
  /** Who last knocked it, for what it breaks when hurled into a thing (−1 none). */
  kBy: number;
  /** Leaps, hops and falls that hurt, for the sims. */
  leaps: number;
  hops: number;
  falls: number;
}

/** A buffered press: which form, how long it has waited, and for a dash, which way it goes. */
export interface RtBuffered {
  slot: RtSlot;
  t: number;
  along: boolean;
  /** The basic, not the technique. */
  basic: boolean;
}

/**
 * Something in flight (RA1: R2b's shots and R1's runes as one kind): a body running its form's chain of parts,
 * part by part. What it does each step is its part's kind: a cut or a thrust sweeps out and cuts, a bolt or a strike
 * flies and strikes, a wave flies on through, an orbit rests on its ring riding along with its caster, a homing bolt
 * homes. When it ends it hands on to the next part where it is.
 */
export interface RtBody {
  active: boolean;
  /** Whose technique, for the screen and the events. */
  art: string;
  /** Its chain, the part it runs now, and the part whose payload it carries (lands, and weighs in a clash). */
  parts: readonly RtPart[];
  part: number;
  pay: number;
  owner: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds in its part: flown, or since it was flung onto its orbit. */
  t: number;
  /** How long it may fly (a sweep or a bolt). */
  life: number;
  /** Metres: its band or its body; a wave's thickness. */
  radius: number;
  /** A wave's front, metres across its flight (RtWavePart.width); 0 for the rest. */
  width: number;
  /** Metres it meets another body at in a clash: its radius, or half a wave's front. */
  cr: number;
  /** A finisher's power on the form (RtForm.finisher), carried to the steps it hands on to. */
  scale: number;
  /** The payload's power, at the caster's mastery; a clash it wins dents it. */
  power: number;
  /** A sweep's seeded tilt and bend, its reach, and the fighters it already cut. */
  tilt: number;
  bend: number;
  reach: number;
  cut: Set<number>;
  /** Cast as a basic swing (R2b). */
  basic: boolean;
  /** An orbit's angle round the caster (radians), how far out it is, its fling speed and when it is loosed. */
  a: number;
  d: number;
  v: number;
  go: number;
  /** Homing (a homing bolt): its heading (radians), its speed, seconds since it turned, and the fighter it hunts. */
  homing: boolean;
  head: number;
  spd: number;
  age: number;
  target: number;
  /**
   * Within its commit distance of its foe it stops turning and flies on straight (R2 playtest: dodgeable); a dodge
   * by its foe breaks its lock the same way (R2b's switch).
   */
  committed: boolean;
  /** It has shown its tell, the moment before it turns (R2b). */
  told: boolean;
  /** It went off where it was (a blast). */
  popped: boolean;
  /** Its family: it hunts (an orbit, then a homing bolt) or flies straight. Its pool slot keeps it (obtainBody). */
  hunts: boolean;
  /** R5a: its height (metres above the map's zero), and how much it rises a metre flown (aimed up or down a tier). */
  z: number;
  slope: number;
}

export type RtEvent =
  | { kind: 'windup'; fighter: number; art: string }
  | {
      kind: 'release';
      fighter: number;
      art: string;
      x: number;
      y: number;
      angle: number;
      /** The body it flung first, or −1 for an orbit's ring. */
      body: number;
      hold: number;
    }
  | {
      kind: 'hit';
      fighter: number;
      by: number;
      art: string;
      x: number;
      y: number;
      angle: number;
      damage: number;
      held: boolean;
    }
  /** A body went off where it was (a homing bolt's blast). */
  | { kind: 'pop'; body: number; x: number; y: number }
  /** Two opposing bodies met (R2b, RT_CLASH); `broke` is the art that was destroyed, or both. */
  | { kind: 'clash'; x: number; y: number; broke: string; both: boolean; stagger?: boolean }
  /** A step thrown on from where the one before it ended (a cut's wave): its body, and the body it came from. */
  | { kind: 'throw'; body: number; from: number; fighter: number; art: string }
  /** A homing bolt about to turn on its mark (R2b's tell). */
  | { kind: 'tell'; body: number; target: number }
  /** A movement began (a dodge, or a charge loosed after its windup). */
  | { kind: 'dash'; fighter: number }
  /** A windup broken off by a dodge (a form that can't be cast on the move); its qi is spent. */
  | { kind: 'cancel'; fighter: number; art: string }
  /** A windup broken off by a heavy hit or an even clash of cuts (R2c); its qi and focus are spent. */
  | { kind: 'break'; fighter: number; art: string }
  /** A fighter staggered (R2c): by poise, or a clash of two cuts. */
  | { kind: 'stagger'; fighter: number; seconds: number }
  /** Gathering the Shield (R2c): begun, finished, ended early by a press, or broken by a hit. */
  | { kind: 'gather'; fighter: number; state: 'start' | 'done' | 'ended' | 'broken' }
  /** A windup's aim locked (R2c): it will land along `angle`, in `left` of its fighter's seconds. */
  | { kind: 'lock'; fighter: number; art: string; angle: number; left: number }
  /** A form linked as a finisher off its string (R2b). */
  | { kind: 'link'; fighter: number; art: string }
  | { kind: 'fall'; fighter: number }
  | { kind: 'flee'; fighter: number }
  | { kind: 'end'; winner: number | null };

export interface RtFight {
  seed: number;
  map: RtMap;
  /** Seconds since the fight began. */
  time: number;
  steps: number;
  radius: number;
  fighters: RtFighter[];
  /** Everything in flight, pooled. */
  bodies: RtBody[];
  /** The pool's slots by family, in slot order: what flies straight, and what hunts (obtainBody). */
  flyers: number[];
  hunters: number[];
  /** What happened in the last step, for the screen's effects and sounds; cleared each step. */
  events: RtEvent[];
  /** The winning side once the fight is over; −1 while it runs; null when no side wins (all fled). */
  winner: number | null | -1;
  /** R2b's switches (RtFeel); R2 as it was when all are off. */
  feel: RtFeel;
  /** The arts its fighters' bars name: the library, or any set of arts made as data. */
  arts: Readonly<Record<string, RtArt>>;
  /** R5a: the ground it is fought on (its tiers and the things on it), or null for the bare arena of R0 to R4. */
  ground: RtGround | null;
}

/** An art of the fight's, by id. */
export function rtArtOf(fight: RtFight, id: string): RtArt {
  const art = fight.arts[id];
  if (!art) throw new Error(`No art "${id}" in this fight.`);
  return art;
}

/** The key a form's cooldown is kept under. */
export const rtCooldownKey = (art: string, form = 0) => `${art}/${form}`;

/** Seconds left on a form's cooldown. */
export const rtCooldown = (f: RtFighter, art: string, form = 0) =>
  f.cooldowns[rtCooldownKey(art, form)] ?? 0;

/** The slot on a fighter's bar that casts this form, or −1. */
export function rtSlotOf(f: RtFighter, art: string, form = 0): number {
  return f.bar.findIndex((s) => !!s && s.art === art && s.form === form);
}

/** The form a windup casts: one of its art's, or a light form of its string. */
function castForm(fight: RtFight, cast: RtCast): RtForm {
  const art = rtArtOf(fight, cast.art);
  return cast.basic !== undefined ? art.basic!.forms[cast.basic]! : art.forms[cast.form]!;
}

/** The sheet's size at a realm and stage: the first stage's size, climbing to the realm's spread at the peak. */
export function rtSize(id: RealmId, stage: number): number {
  const stages = realm(id).stages;
  const s = Math.min(Math.max(stage, 1), stages);
  const climb = stages > 1 ? (s - 1) / (stages - 1) : 0;
  return realmSize(id) * realmSpread(id) ** climb;
}

export const rtReach = (size: number) => (size / 10) ** RT_SCALE.reach;

/**
 * A realm and stage's clock (R2): ×perRealm a major realm (×1.75 on R2c's lighter gap), up to ×(1 + stages)
 * across its stages.
 */
export function rtTempo(id: RealmId, stage: number, feel: RtFeel = RT_FEEL_R2): number {
  const stages = realm(id).stages;
  const s = Math.min(Math.max(stage, 1), stages);
  const climb = stages > 1 ? (s - 1) / (stages - 1) : 0;
  const per = feel.lighterGap ? RT_CLOCK.perRealmLighter : RT_CLOCK.perRealm;
  return per ** realmIndex(id) * (1 + RT_CLOCK.stages * climb);
}

/** The arena's radius in metres, set by the strongest fighter, `maps` times R2's (RtFeel.maps). */
export function rtArenaRadius(sizes: readonly number[], maps = 1): number {
  const top = Math.max(10, ...sizes);
  return RT_SCALE.arenaBase * (top / 10) ** RT_SCALE.arena * maps;
}

/** Can the fighter pay this form now (qi, and focus with `extra` on top)? */
export function rtCanAfford(fight: RtFight, f: RtFighter, id: string, extra = 0, form = 0): boolean {
  const art = rtArtOf(fight, id);
  return (
    f.qi >= art.forms[form]!.qi * f.qiMax &&
    f.focus + rtFormFor(art, form, f.mastery, fight.feel).focus + extra <= 1 + 1e-9
  );
}

/** The soft target (R2b): the foe nearest a point, the cursor for a player, that homing and targeted arts seek. */
export function rtSoftTarget(
  fighters: readonly RtFighter[],
  f: RtFighter,
  x: number,
  y: number,
): RtFighter | null {
  let best: RtFighter | null = null;
  let bd = Infinity;
  for (const o of fighters) {
    if (o.side === f.side || !o.alive || o.fled) continue;
    const d = (o.x - x) ** 2 + (o.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

export function createFight(
  seed: number,
  specs: readonly RtFighterSpec[],
  map: RtMap = 'ground',
  feel: RtFeel = RT_FEEL_R2,
  arts: Readonly<Record<string, RtArt>> = RT_ARTS,
  groundKind: RtGroundKind = 'none',
  /** R5.10.6: an arena made by hand (arena.ts), laid in place of the seeded ground; its grid sets the map's size. */
  arena?: RtArena,
): RtFight {
  const fighters = specs.map((s, index): RtFighter => {
    const size = rtSize(s.realm, s.stage);
    const bar = (s.bar ?? RT_BAR).map((slot) => (slot ? { ...slot } : null));
    // the left button starts on the first technique on the bar with a basic string
    const held = bar.find((slot) => slot && arts[slot.art]?.basic);
    return {
      index,
      id: s.id,
      name: s.name,
      side: s.side,
      realm: s.realm,
      stage: s.stage,
      mastery: s.mastery,
      ai: s.ai,
      skill: s.skill ?? 0.5,
      assist: s.assist ?? false,
      size,
      reach: rtReach(size),
      tempo: rtTempo(s.realm, s.stage, feel),
      baseTempo: rtTempo(s.realm, s.stage, feel),
      focus: 0,
      slowing: false,
      kx: 0,
      ky: 0,
      x: s.x,
      y: s.y,
      vx: 0,
      vy: 0,
      facing: 0,
      hp: size * RT_BODY.toughness,
      hpMax: size * RT_BODY.toughness,
      shield: size * RT_BODY.toughness,
      shieldMax: size * RT_BODY.toughness,
      qi: size * 6,
      qiMax: size * 6,
      bar,
      cooldowns: {},
      cast: null,
      cast2: null,
      recover: 0,
      buffer: null,
      stance: held ? held.art : null,
      combo: 0,
      comboT: 0,
      link: null,
      linkT: 0,
      dash: null,
      chillT: 0,
      chillSlow: 0,
      burnT: 0,
      burnRate: 0,
      burnBy: -1,
      alive: true,
      fled: false,
      rng: new Rng(hashSeed(`realtime/${seed >>> 0}/${s.id}`)),
      brain: { strafe: 1, think: 0, dodgeT: 0, moveX: 0, moveY: 0, aimErr: 0 },
      stagger: 0,
      lunge: null,
      backT: 0,
      focusPause: 0,
      unhurt: 0,
      gathering: 0,
      dealt: 0,
      taken: 0,
      hits: 0,
      casts: 0,
      dodges: 0,
      focusSpent: 0,
      clashWon: 0,
      clashLost: 0,
      clashEven: 0,
      broken: 0,
      staggered: 0,
      gathers: 0,
      turns: {},
      z: 0,
      vz: 0,
      air: false,
      fallFrom: 0,
      rise: 0,
      leaping: false,
      hop: null,
      qgChain: 0,
      qgRest: 99,
      qgNext: false,
      stepOff: false,
      flying: false,
      landing: false,
      flyHead: 0,
      flare: 0,
      braking: null,
      run: 0,
      kBy: -1,
      leaps: 0,
      hops: 0,
      falls: 0,
    };
  });
  // Face each fighter toward the nearest foe to start.
  for (const f of fighters) {
    const foe = nearestFoe(fighters, f);
    if (foe) f.facing = Math.atan2(foe.y - f.y, foe.x - f.x);
  }
  const radius = arena
    ? arenaRadius(arena)
    : rtArenaRadius(
        fighters.map((f) => f.size),
        feel.maps ?? 1,
      );
  const top = fighters.reduce((a, f) => (f.size > a.size ? f : a), fighters[0]!);
  const ground = top
    ? makeGround(
        groundKind,
        seed,
        radius,
        realmIndex(top.realm),
        classSize,
        fighters.map((f) => [f.x, f.y] as const),
        feel.rock,
        arena,
      )
    : null;
  if (ground) for (const f of fighters) f.z = groundAt(ground, f.x, f.y);
  return {
    seed,
    map,
    time: 0,
    steps: 0,
    radius,
    fighters,
    bodies: [],
    flyers: [],
    hunters: [],
    events: [],
    winner: -1,
    feel: { ...feel },
    arts,
    ground,
  };
}

/**
 * R5.10.6, the arena editor: lays a fight's ground again from an arena made by hand, in place (the same object, so
 * whatever holds it sees the new rock), its grid the same size. The fighters are stood on the new ground. Returns
 * false when there is no ground to lay or the arena's size isn't the ground's.
 */
export function rtRelayArena(fight: RtFight, arena: RtArena): boolean {
  const g = fight.ground;
  const top = fight.fighters.reduce((a, f) => (f.size > a.size ? f : a), fight.fighters[0]!);
  if (!g || !top || !g.kit || arena.n !== g.kit.n) return false;
  const fresh = makeGround(
    arena.kind,
    arena.seed,
    fight.radius,
    realmIndex(top.realm),
    classSize,
    fight.fighters.map((f) => [f.x, f.y] as const),
    fight.feel.rock,
    arena,
  );
  if (!fresh) return false;
  const rev = g.thingRev;
  Object.assign(g, fresh);
  g.thingRev = rev + 1;
  for (const f of fight.fighters) f.z = groundAt(g, f.x, f.y);
  return true;
}

/** The size a thing's class stands for (design § Scale of destruction): its realm at the fifth stage; mortal a tenth. */
function classSize(cls: number): number {
  if (cls < 0) return rtSize(REALMS[0]!.id, 1) * 0.1;
  const r = REALMS[Math.min(cls, REALMS.length - 1)]!;
  return rtSize(r.id, Math.min(5, r.stages));
}

/** Lays two sides out facing each other: n a side, in loose ranks across the arena's middle. */
export function lineUp(
  sides: readonly {
    realm: RealmId;
    stage: number;
    count: number;
    ai: boolean;
    mastery: number;
    skill?: number;
    /** The first fighter's bar (the player's, in a duel); the rest keep RT_BAR. */
    bar?: readonly (RtSlot | null)[];
    /** The others stand still as the first does (a side of dummies); else all but the first think for themselves. */
    still?: boolean;
    /** The others' realm and stage, where they are not the first fighter's (your allies' beside you). */
    rest?: { realm: RealmId; stage: number };
    /** The others' bars by their id (a rolled kit each, or a copy of yours); RT_BAR where it gives none. */
    barOf?(id: string): readonly (RtSlot | null)[] | undefined;
    /** Aim help for the first fighter (the player's, in a duel). */
    assist?: boolean;
  }[],
): RtFighterSpec[] {
  const sizes = sides.flatMap((s) => [
    rtSize(s.realm, s.stage),
    ...(s.rest && s.count > 1 ? [rtSize(s.rest.realm, s.rest.stage)] : []),
  ]);
  const radius = rtArenaRadius(sizes);
  const specs: RtFighterSpec[] = [];
  sides.forEach((side, si) => {
    const dir = si === 0 ? -1 : 1;
    const cols = Math.ceil(Math.sqrt(side.count));
    for (let k = 0; k < side.count; k++) {
      const row = Math.floor(k / cols);
      const col = k % cols;
      const spread = Math.min(radius * 0.5, 3 * cols);
      const id = `s${si}-${k}`;
      const who = k > 0 && side.rest ? side.rest : side;
      const bar = side.bar && k === 0 ? side.bar : k > 0 || !side.bar ? side.barOf?.(id) : undefined;
      specs.push({
        id,
        name: si === 0 ? (k === 0 ? 'You' : `Ally ${k}`) : `Foe ${k + 1}`,
        side: si,
        realm: who.realm,
        stage: who.stage,
        mastery: side.mastery,
        ...(side.skill !== undefined ? { skill: side.skill } : {}),
        ...(bar ? { bar } : {}),
        ...(side.assist && k === 0 ? { assist: true } : {}),
        ai: side.ai || (k > 0 && !side.still),
        x: dir * radius * (0.35 + row * 0.08),
        y: cols > 1 ? (col / (cols - 1) - 0.5) * spread : 0,
      });
    }
  });
  return specs;
}

function nearestFoe(fighters: readonly RtFighter[], f: RtFighter): RtFighter | null {
  let best: RtFighter | null = null;
  let bd = Infinity;
  for (const o of fighters) {
    if (o.side === f.side || !o.alive || o.fled) continue;
    const d = (o.x - f.x) ** 2 + (o.y - f.y) ** 2;
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}
export { nearestFoe as rtNearestFoe };

/**
 * Protective qi (design § Combat): a hit from a lower realm meets the bar with its plain Attack:
 * at or under half the bar's Defense ×0.01, at its Defense ×0.05, from a quarter past it the full
 * hit, straight ramps between.
 */
export function protectiveQi(
  attackerRealm: RealmId,
  attack: number,
  defenderRealm: RealmId,
  defense: number,
): number {
  if (realmIndex(attackerRealm) >= realmIndex(defenderRealm)) return 1;
  const r = attack / defense;
  if (r <= 0.5) return 0.01;
  if (r <= 1) return 0.01 + ((r - 0.5) / 0.5) * 0.04;
  if (r < 1.25) return 0.05 + ((r - 1) / 0.25) * 0.95;
  return 1;
}

/**
 * Mid-dodge and out of reach: the whole move, or on R2c's commitment switch only its middle (RT_POISE.safe, or the
 * dash part's own), so a dodge's start and end can be hit and Mountain Leap can be hit as it lands.
 */
export function rtUntouchable(fight: RtFight, f: RtFighter): boolean {
  const d = f.dash;
  if (!d) return false;
  if (!fight.feel.commit) return true;
  const part = rtArtOf(fight, d.art).forms[d.form]!.parts[0]!;
  if (part.delivery === 'dash' && part.charge) return false;
  const [a, b] = (part.delivery === 'dash' && part.safe) || RT_POISE.safe;
  const u = d.t / d.seconds;
  return u >= a && u <= b;
}

/**
 * Deals damage through the shield, then HP. Returns what was dealt. A burn's tick (`tick`) is only damage; a hit
 * also counts for R2c's poise and Focus (a heavy hit breaks a windup, any hit fills the bar a little).
 */
function harm(fight: RtFight, target: RtFighter, by: RtFighter, raw: number, tick = false): number {
  if (!target.alive || rtUntouchable(fight, target)) return 0;
  const m = protectiveQi(by.realm, by.size, target.realm, target.size);
  // R2c's lighter gap counts the hitter's size once (raw is already power × its size); R2 counted it twice.
  let dmg = raw * (fight.feel.lighterGap ? 1 : by.size / target.size) * m;
  const dealt = dmg;
  const toShield = Math.min(target.shield, dmg);
  target.shield -= toShield;
  dmg -= toShield;
  target.hp -= dmg;
  by.dealt += dealt;
  target.taken += dealt;
  target.unhurt = 0;
  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    target.cast = target.cast2 = null;
    target.buffer = null;
    fight.events.push({ kind: 'fall', fighter: target.index });
    return dealt;
  }
  if (tick) return dealt;
  // a hit that lands breaks off gathering the Shield (what was gathered stays)
  const brokeGather = target.gathering > 0 && dealt > 0;
  if (brokeGather) {
    target.gathering = 0;
    fight.events.push({ kind: 'gather', fighter: target.index, state: 'broken' });
  }
  // by its weight (a junior's sliver fills next to nothing), and holds it as a spend does, so a flurry builds up
  if (fight.feel.focusLoop) {
    const w = Math.min(1, dealt / (RT_FOCUS.hitFull * target.hpMax));
    target.focus = Math.min(1, target.focus + RT_FOCUS.hit * w);
    if (w >= 0.5) target.focusPause = RT_FOCUS.pause;
  }
  if (fight.feel.commit && dealt > RT_POISE.poise * target.hpMax) {
    const broke = breakWindups(fight, target);
    if (broke || brokeGather) stagger(fight, target, RT_POISE.stagger);
  }
  return dealt;
}

/** Breaks off a fighter's windups that aren't cast on the move (R2c): true if any was. */
function breakWindups(fight: RtFight, f: RtFighter): boolean {
  let any = false;
  for (const which of ['cast', 'cast2'] as const) {
    const cast = f[which];
    if (cast && !castForm(fight, cast).onTheMove) {
      fight.events.push({ kind: 'break', fighter: f.index, art: cast.art });
      f[which] = null;
      any = true;
    }
  }
  if (!f.cast && f.cast2) {
    f.cast = f.cast2;
    f.cast2 = null;
  }
  if (any) {
    f.broken++;
    f.buffer = null;
  }
  return any;
}

/** Staggers a fighter `seconds` of its own (R2c): no casting or dodging, slow feet, its step stopped. */
function stagger(fight: RtFight, f: RtFighter, seconds: number) {
  if (!f.alive) return;
  f.stagger = Math.max(f.stagger, seconds);
  f.lunge = null;
  f.staggered++;
  fight.events.push({ kind: 'stagger', fighter: f.index, seconds });
}

/** Shoves a target from a hit along (ux, uy): harder from a bigger, stronger hitter (RT_KNOCK). */
function knock(target: RtFighter, by: RtFighter, power: number, ux: number, uy: number) {
  if (!target.alive || target.dash) return;
  const len = Math.hypot(ux, uy) || 1;
  const v = Math.min(
    RT_KNOCK.most,
    RT_KNOCK.speed * power * by.reach * (by.size / target.size) ** RT_KNOCK.ratio,
  );
  target.kx += (ux / len) * v;
  target.ky += (uy / len) * v;
  target.kBy = by.index;
  target.leaping = false;
}

/** Pays a form's qi and focus, or neither: false when the pool is short or the focus would overfill. */
function spendQi(fight: RtFight, f: RtFighter, art: RtArt, form: number, extra = 0): boolean {
  const cost = art.forms[form]!.qi * f.qiMax;
  const focus = rtFormFor(art, form, f.mastery, fight.feel).focus + extra;
  if (f.qi < cost || f.focus + focus > 1 + 1e-9) return false;
  f.qi -= cost;
  f.focus += focus;
  f.focusSpent += focus;
  if (fight.feel.focusLoop) f.focusPause = RT_FOCUS.pause;
  return true;
}

/** Metres: the area a body carries, its next part's (a seeker's blast), or its own body when none follows. */
export function rtBodyArea(fight: RtFight, b: RtBody): number {
  const after = b.parts[b.part + 1];
  return after && 'radius' in after ? after.radius * fight.fighters[b.owner]!.reach : b.radius;
}

/**
 * A body from the pool, every field fresh. A slot is reused only by its own family (what flies straight, what hunts),
 * so bodies step in the order R2b's two pools stepped them and a seed replays as it did.
 */
function obtainBody(fight: RtFight, hunts: boolean): number {
  const family = hunts ? fight.hunters : fight.flyers;
  let i = -1;
  for (const k of family)
    if (!fight.bodies[k]!.active) {
      i = k;
      break;
    }
  if (i < 0) {
    i = fight.bodies.length;
    fight.bodies.push(freshBody(hunts));
    family.push(i);
  } else {
    // every field back to fresh, in place (one shape for every body keeps the hot loops fast)
    const b = fight.bodies[i]!;
    const cut = b.cut;
    cut.clear();
    Object.assign(b, freshBody(hunts), { cut });
  }
  fight.bodies[i]!.active = true;
  return i;
}

/** A body as it starts, every field in one order. */
function freshBody(hunts: boolean): RtBody {
  return {
    active: false,
    art: '',
    parts: NO_PARTS,
    part: 0,
    pay: 0,
    owner: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    t: 0,
    life: 0,
    radius: 0,
    width: 0,
    cr: 0,
    scale: 1,
    power: 0,
    tilt: 0,
    bend: 0,
    reach: 0,
    cut: new Set(),
    basic: false,
    a: 0,
    d: 0,
    v: 0,
    go: 0,
    homing: false,
    head: 0,
    spd: 0,
    age: 0,
    target: -1,
    committed: false,
    told: false,
    popped: false,
    hunts,
    z: RT_GROUND.chest,
    slope: 0,
  };
}
const NO_PARTS: readonly RtPart[] = [];

/** The first part from `from` on that lands a hit: the payload a body carries. */
function payloadIndex(parts: readonly RtPart[], from: number): number {
  for (let i = from; i < parts.length; i++) if (rtLands(parts[i]!)) return i;
  return parts.length - 1;
}

/**
 * Starts a form's windup, or its dash at once. False when it is cooling, too dear or the hands are busy:
 * recovering from a cast, mid-dodge for a form that can't be cast on the move, or two windups already going.
 * A form begun while another winds up is cast beside it (R2b, simultaneous casting), paying RT_FOCUS.simul
 * more of the bar.
 */
function begin(fight: RtFight, f: RtFighter, slot: RtSlot, c: RtControls, along: boolean): boolean {
  const art = rtArtOf(fight, slot.art);
  const form = art.forms[slot.form]!;
  if (f.recover > 0 || f.stagger > 0 || rtCooldown(f, slot.art, slot.form) > 0) return false;
  if (f.dash && !form.onTheMove) return false;
  if (rtDodges(form)) {
    // R2c's commitment: past the first half of a windup that can't be cast on the move, the dodge waits for it.
    if (fight.feel.commit)
      for (const cast of [f.cast, f.cast2])
        if (cast && !castForm(fight, cast).onTheMove && cast.t >= RT_POISE.dodgeUntil * cast.windup)
          return false;
    if (!spendQi(fight, f, art, slot.form)) return false;
    // A dodge breaks off a windup, unless that form can be cast on the move (R2 playtest, Jan).
    for (const which of ['cast', 'cast2'] as const) {
      const cast = f[which];
      if (cast && !castForm(fight, cast).onTheMove) {
        fight.events.push({ kind: 'cancel', fighter: f.index, art: cast.art });
        f[which] = null;
      }
    }
    if (!f.cast && f.cast2) {
      f.cast = f.cast2;
      f.cast2 = null;
    }
    startDash(fight, f, art, slot.form, c, along);
    f.cooldowns[rtCooldownKey(art.id, slot.form)] = rtFormFor(art, slot.form, f.mastery, fight.feel).cooldown;
    f.casts++;
    f.dodges++;
    return true;
  }
  if (f.cast && (f.cast2 || f.cast.art === slot.art)) return false;
  const extra = f.cast ? RT_FOCUS.simul : 0;
  if (!spendQi(fight, f, art, slot.form, extra)) return false;
  const tuned = rtFormFor(art, slot.form, f.mastery, fight.feel);
  // Pressed in time off its string's last swing, a finisher links (R2b).
  const linked = !!form.finisher && f.link === slot.art;
  const windup = tuned.windup * (linked ? form.finisher!.windup : 1);
  const cast: RtCast = {
    art: slot.art,
    form: slot.form,
    t: 0,
    windup,
    aimX: c.aimX,
    aimY: c.aimY,
    linked,
  };
  if (linked) {
    f.link = null;
    fight.events.push({ kind: 'link', fighter: f.index, art: slot.art });
  }
  if (f.cast) f.cast2 = cast;
  else f.cast = cast;
  fight.events.push({ kind: 'windup', fighter: f.index, art: slot.art });
  return true;
}

function startDash(
  fight: RtFight,
  f: RtFighter,
  art: RtArt,
  form: number,
  c: Pick<RtControls, 'aimX' | 'aimY' | 'moveX' | 'moveY'>,
  dashAlong: boolean,
) {
  const part = art.forms[form]!.parts[0]!;
  if (part.delivery !== 'dash') return;
  const along = dashAlong && Math.hypot(c.moveX, c.moveY) > 0.1;
  const dx = along ? c.moveX : c.aimX - f.x;
  const dy = along ? c.moveY : c.aimY - f.y;
  const len = Math.hypot(dx, dy) || 1;
  // (a charge runs its whole length toward the aim: it means to meet what is there, not stop short of it)
  let reach = along || part.charge ? part.range * f.reach : Math.min(len, part.range * f.reach);
  const ux = dx / len;
  const uy = dy / len;
  // Aimed at ground higher or lower, within its longer reach and what it can climb: it goes there, in an arc.
  const g = fight.ground;
  let climb = 0;
  if (g && fight.feel.reachHeights && !along && !part.charge && !f.air) {
    const far = Math.min(len, part.range * f.reach * RT_GROUND.dashFar);
    const dz = groundAt(g, f.x + ux * far, f.y + uy * far) - f.z;
    if (Math.abs(dz) > RT_GROUND.step * f.reach && Math.abs(dz) <= RT_GROUND.dashClimb * f.reach) {
      reach = far;
      climb = dz;
    }
  }
  // Bend toward the side the fighter was moving, or a seeded side from a stand.
  const side = ux * c.moveY - uy * c.moveX;
  const sign = Math.abs(side) > 0.2 ? Math.sign(side) : f.rng.next() < 0.5 ? -1 : 1;
  const bend = climb !== 0 ? 0 : sign * reach * (part.bend ?? 0.3 + f.rng.next() * 0.15);
  let x1 = f.x + ux * reach;
  let y1 = f.y + uy * reach;
  const r = fight.radius + 3;
  const d1 = Math.hypot(x1, y1);
  if (d1 > r) {
    x1 *= r / d1;
    y1 *= r / d1;
  }
  f.dash = {
    art: art.id,
    form,
    t: 0,
    seconds: part.seconds,
    x0: f.x,
    y0: f.y,
    cx: f.x + ux * reach * 0.5 - uy * bend,
    cy: f.y + uy * reach * 0.5 + ux * bend,
    x1,
    y1,
    struck: [],
    z0: f.z,
    lift: (part.height ?? 0) * f.reach,
    climb,
  };
  if (g && climb !== 0) {
    // the arc: over the line from where it leaves to where it lands, high enough to clear the ground between
    const d = f.dash;
    let lift = Math.max(d.lift, RT_GROUND.dashClear * f.reach + Math.abs(climb) * 0.25);
    for (let e = 0.05; e < 0.96; e += 0.05) {
      const a = 1 - e;
      const h = groundAt(g, a * a * d.x0 + 2 * a * e * d.cx + e * e * d.x1, a * a * d.y0 + 2 * a * e * d.cy + e * e * d.y1);
      lift = Math.max(lift, (h + RT_GROUND.dashClear * f.reach - d.z0 - climb * e) / (4 * e * a));
    }
    d.lift = lift;
  }
  f.lunge = null;
  // (R5.10.13: a dash ends a qinggong jump where it is, rather than the jump taking it back after; Jan: "theres a
  // rubber banding thing ... if you use a dash mid leap"; from the air it skims at its height and falls after)
  if (f.hop) {
    f.hop = null;
    f.qgNext = false;
    f.leaping = false;
    f.fallFrom = Math.max(f.fallFrom, f.z);
  }
  // (a leap leaving the ground goes with qinggong's small shock)
  if (g && f.dash.lift > 0 && !f.air) g.events.push({ kind: 'jump', fighter: f.index, qinggong: true });
  fight.events.push({ kind: 'dash', fighter: f.index });
  // A dodge breaks the lock of every seeker hunting the dodger that is homing or showing its tell (R2b, fair
  // homing): they fly on straight. The bodies still resting, untold, keep their mark. R2c turns it off (Jan: too
  // good); the counters are speed, a sidestep as a seeker commits and cutting them far out.
  if (fight.feel.dodgeBreaksLock)
    for (const i of fight.hunters) {
      const b = fight.bodies[i]!;
      if (b.active && (b.homing || b.told) && b.target === f.index) b.committed = true;
    }
}

function release(fight: RtFight, f: RtFighter, cast: RtCast) {
  const art = rtArtOf(fight, cast.art);
  const form = castForm(fight, cast);
  let angle = Math.atan2(cast.aimY - f.y, cast.aimX - f.x);
  // Aim help: what flies straight from the body turns onto a foe just off its aim.
  const lead = form.parts[0]!;
  if (fight.feel.aimSnap && f.assist && rtFlies(lead) && 'range' in lead)
    angle = snapAim(fight, f, angle, lead.range * f.reach * RT_ASSIST.reachSlack + RT_BODY.radius);
  f.facing = angle;
  if (f.cast === cast) {
    f.cast = f.cast2;
    f.cast2 = null;
  } else f.cast2 = null;
  // A light form of the string flies by its own numbers, starts no cooldown and moves the string on (R2b).
  const light = cast.basic !== undefined;
  const scale = light || !cast.linked ? 1 : form.finisher!.power;
  const first = form.parts[0]!;
  if (light) {
    f.recover = Math.max(f.recover, form.recovery ?? 0);
    // R2c's lunge: a swing or a punch steps you along its aim.
    const step = rtInHand(first.delivery) && 'step' in first ? first.step : undefined;
    if (fight.feel.lunge && step) {
      const left = step * f.reach;
      f.lunge = { ux: Math.cos(angle), uy: Math.sin(angle), left, v: left / RT_LUNGE_SECONDS };
    }
    f.combo = (cast.basic! + 1) % art.basic!.forms.length;
    f.comboT = 0;
    // The string's last swing opens the finisher's window.
    if (f.combo === 0 && art.forms.some((x) => x.finisher)) {
      f.link = art.id;
      f.linkT = 0;
    }
  } else {
    const tuned = rtFormFor(art, cast.form, f.mastery, fight.feel);
    f.recover = Math.max(f.recover, tuned.recovery);
    f.cooldowns[rtCooldownKey(art.id, cast.form)] = tuned.cooldown;
  }
  f.casts++;
  const pay = payloadIndex(form.parts, 0);
  const payPart = form.parts[pay]!;
  const power =
    'power' in payPart ? rtPower(art, payPart.power, f.mastery) * (scale === 1 ? 1 : scale) : 0;
  if (rtFlies(first)) {
    // A cut that alternates (Waxing Moon Edge's, down, then up) flips its side with each press of its form.
    let flip = 1;
    if (first.delivery === 'cut' && first.alternate) {
      const key = light ? `${art.id}/basic${cast.basic}` : rtCooldownKey(art.id, cast.form);
      const n = f.turns[key] ?? 0;
      f.turns[key] = n + 1;
      flip = n % 2 ? -1 : 1;
    }
    const i = launch(
      fight,
      f,
      art.id,
      form.parts,
      0,
      pay,
      f.x,
      f.y,
      angle,
      power,
      scale,
      light,
      flip,
      true,
      undefined,
      cast,
    );
    const s = fight.bodies[i]!;
    fight.events.push({
      kind: 'release',
      fighter: f.index,
      art: art.id,
      x: s.x,
      y: s.y,
      angle,
      body: i,
      hold: 0,
    });
  } else if (first.delivery === 'orbit') {
    fling(fight, f, art, form.parts, first, angle, cast, pay, power);
    fight.events.push({
      kind: 'release',
      fighter: f.index,
      art: art.id,
      x: f.x,
      y: f.y,
      angle,
      body: -1,
      hold: 0,
    });
  } else if (first.delivery === 'dash') {
    // A charge, loosed at the end of its windup (Mountain Ram's brace): it dashes along the locked aim.
    startDash(fight, f, art, cast.form, { aimX: cast.aimX, aimY: cast.aimY, moveX: 0, moveY: 0 }, false);
    fight.events.push({
      kind: 'release',
      fighter: f.index,
      art: art.id,
      x: f.x,
      y: f.y,
      angle,
      body: -1,
      hold: 0,
    });
  } else if (first.delivery === 'blast') {
    // A blast placed on yourself, as a form's first step: it goes off round the caster.
    fight.events.push({
      kind: 'release',
      fighter: f.index,
      art: art.id,
      x: f.x,
      y: f.y,
      angle,
      body: -1,
      hold: 0,
    });
    strikeArea(fight, f, art.id, first, f.x, f.y, power, f.z + RT_GROUND.chest);
  } else throw new Error(`A form that opens with a ${first.delivery} isn't run yet.`);
}

/**
 * A step that flies straight is loosed (a cut, a thrust, a strike, a wave, a bolt): out of the caster's body at a
 * release (`fromBody`), or from where the step before it ended (a cut's wave from the blade's reach). Returns its
 * slot. `flip` turns a cut's tilt to its other side (RtSweepPart.alternate), and gives a wave the side it leans.
 */
function launch(
  fight: RtFight,
  f: RtFighter,
  art: string,
  parts: readonly RtPart[],
  part: number,
  pay: number,
  x: number,
  y: number,
  angle: number,
  power: number,
  scale: number,
  light: boolean,
  flip: number,
  fromBody: boolean,
  z = f.z + RT_GROUND.chest,
  aim: { aimX: number; aimY: number } | null = null,
): number {
  const i = obtainBody(fight, false);
  const s = fight.bodies[i]!;
  const p = parts[part] as Extract<RtPart, { delivery: 'cut' | 'thrust' | 'strike' | 'wave' | 'bolt' }>;
  const sweep = rtSweeps(p.delivery);
  const inHand = rtInHand(p.delivery);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const speed = p.speed * f.reach;
  const reach = p.range * f.reach;
  // what is swung or punched starts at the body's edge; what is thrown, a little out from it
  const out = fromBody ? RT_BODY.radius + (inHand ? 0 : 0.6) : 0;
  // R2b's bolt grew its hit area with √reach while its look grew with the full reach; R2c matches them. What is in the
  // hand always grew with the reach.
  const radius = p.radius * (inHand || fight.feel.trueAreas ? f.reach : Math.sqrt(f.reach));
  const width = p.delivery === 'wave' ? p.width * f.reach : 0;
  Object.assign(s, {
    art,
    parts,
    part,
    pay,
    owner: f.index,
    x: x + ux * out,
    y: y + uy * out,
    vx: ux * speed,
    vy: uy * speed,
    life: reach / speed,
    radius,
    width,
    cr: width > 0 ? width / 2 : radius,
    power,
    scale,
    basic: light,
    z,
  });
  // R5a: a bolt aimed at a foe above or below flies up or down to them (the rest fly level)
  if (fight.ground && fromBody && p.delivery === 'bolt')
    s.slope = aimSlope(fight, f, s.x, s.y, angle, reach, z, aim);
  if (sweep) {
    // Seeded each time: a cut's tilt off the aim and how hard it bows (never alike twice); a set tilt (a string's
    // left cut, right cut) is roughened a little, and a thrust flies near straight.
    const tilt = 'tilt' in p ? p.tilt : undefined;
    if (p.delivery === 'thrust') {
      s.tilt = (tilt ?? 0) + (f.rng.next() - 0.5) * 0.15;
      s.bend = 0.15;
    } else {
      s.tilt =
        tilt !== undefined ? tilt * flip + (f.rng.next() - 0.5) * 0.15 : (f.rng.next() - 0.5) * 0.5;
      s.bend = 0.6 + f.rng.next() * 0.5;
    }
    s.reach = reach;
  } else if (p.delivery === 'wave') s.tilt = flip;
  return i;
}

/** Signed shortest turn from angle a to angle b, radians. */
function turnOff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Aim help at release (RT_ASSIST.snap): the bearing of the foe nearest the aim within the cone and reach, or the aim. */
function snapAim(fight: RtFight, f: RtFighter, angle: number, reach: number): number {
  const cone = (RT_ASSIST.snap * Math.PI) / 180;
  let best = angle;
  let off = cone;
  for (const o of fight.fighters) {
    if (o.side === f.side || !o.alive || o.fled) continue;
    const dx = o.x - f.x;
    const dy = o.y - f.y;
    if (dx * dx + dy * dy > reach * reach) continue;
    const bearing = Math.atan2(dy, dx);
    const d = Math.abs(turnOff(angle, bearing));
    if (d <= off) {
      off = d;
      best = bearing;
    }
  }
  return best;
}

/** Aim help in flight (RT_ASSIST.bend): a bolt turns a little toward the foe nearest its line ahead, never past it. */
function bendBolt(fight: RtFight, s: RtBody, owner: RtFighter, dt: number) {
  const speed = Math.hypot(s.vx, s.vy);
  if (speed === 0) return;
  const head = Math.atan2(s.vy, s.vx);
  const left = speed * Math.max(0, s.life - s.t);
  const cone = (RT_ASSIST.bendCone * Math.PI) / 180;
  let want = 0;
  let off = cone;
  for (const o of fight.fighters) {
    if (o.side === owner.side || !o.alive || o.fled) continue;
    const dx = o.x - s.x;
    const dy = o.y - s.y;
    if (dx * dx + dy * dy > left * left) continue;
    const d = turnOff(head, Math.atan2(dy, dx));
    if (Math.abs(d) <= off) {
      off = Math.abs(d);
      want = d;
    }
  }
  if (want === 0) return;
  const most = ((RT_ASSIST.bend * Math.PI) / 180) * dt;
  const turned = head + Math.max(-most, Math.min(most, want));
  s.vx = Math.cos(turned) * speed;
  s.vy = Math.sin(turned) * speed;
}

/** A body's drag while it is flung out to its orbit, a second (the Studio's mana burst: 4.2). */
const ORBIT_DRAG = 4.2;

/**
 * An orbit's bodies (the Studio's Kindling Ring): flung out evenly with a little scatter, slowing hard so each comes
 * to rest on the ring just as it is loosed; the foes in reach are shared out among them, the nearest the aim first.
 */
function fling(
  fight: RtFight,
  f: RtFighter,
  art: RtArt,
  parts: readonly RtPart[],
  o: RtOrbitPart,
  angle: number,
  cast: RtCast,
  pay: number,
  power: number,
) {
  const foes = huntedFoes(fight, f, o.range * f.reach * 1.3, cast.aimX, cast.aimY);
  const step = (Math.PI * 2) / o.count;
  const start = angle + f.rng.next() * step;
  const jitter = (14 * Math.PI) / 180;
  for (let k = 0; k < o.count; k++) {
    const a = start + k * step + (f.rng.next() * 2 - 1) * jitter;
    const want = o.dist * f.reach * (0.95 + f.rng.next() * 0.1);
    const go = o.spread + k * o.stagger + f.rng.next() * 0.05;
    const i = obtainBody(fight, true);
    Object.assign(fight.bodies[i]!, {
      art: art.id,
      parts,
      part: 0,
      pay,
      owner: f.index,
      x: f.x,
      y: f.y,
      a,
      v: (want * ORBIT_DRAG) / (1 - Math.exp(-ORBIT_DRAG * go)),
      go,
      head: a,
      target: foes.length ? foes[k % foes.length]!.index : -1,
      radius: o.radius * f.reach,
      cr: o.radius * f.reach,
      power,
    });
  }
}

function stepFighter(fight: RtFight, f: RtFighter, c: RtControls, worldDt: number) {
  // The slow-down: toggled, it quickens the fighter's clock while focus lasts (RT_FOCUS).
  if (c.slow) f.slowing = !f.slowing && f.focus < 1;
  if (f.slowing && f.focus >= 1) f.slowing = false;
  f.tempo = f.baseTempo * (f.slowing ? RT_FOCUS.slow : 1);
  // Everything the fighter does runs on its own clock (R2); knockback runs on the world's.
  const dt = worldDt * f.tempo;
  // R2c's Focus loop: the bar holds for a moment after a spend before it empties again.
  const paused = f.focusPause > 0;
  f.focusPause = Math.max(0, f.focusPause - dt);
  if (f.slowing) f.focus = Math.min(1, f.focus + RT_FOCUS.slowCost * dt);
  else if (!paused) f.focus = Math.max(0, f.focus - RT_FOCUS.regen * dt);
  for (const k in f.cooldowns) f.cooldowns[k] = Math.max(0, f.cooldowns[k]! - dt);
  f.recover = Math.max(0, f.recover - dt);
  f.stagger = Math.max(0, f.stagger - dt);
  // R2c: the Shield refills from Qi once the fighter has been left alone a moment.
  f.unhurt += dt;
  const spare = f.qi - RT_SHIELD.keep * f.qiMax;
  if (fight.feel.shieldRefill && f.unhurt >= RT_SHIELD.after && f.shield < f.shieldMax && spare > 0) {
    // (it draws only on the qi above what is kept for casting)
    const want = Math.min(f.shieldMax - f.shield, RT_SHIELD.rate * f.shieldMax * dt);
    const got = Math.min(want, spare / RT_SHIELD.qi);
    f.shield += got;
    f.qi -= got * RT_SHIELD.qi;
  }
  // The basic string goes back to its first swing once its window passes (R2b).
  f.comboT += dt;
  const held = f.stance ? rtArtOf(fight, f.stance).basic : undefined;
  if (held && f.comboT > held.window + (f.recover > 0 ? f.recover : 0)) f.combo = 0;
  if (f.link) {
    f.linkT += dt;
    const w = rtArtOf(fight, f.link).basic?.window ?? 0;
    if (f.linkT > w + (f.recover > 0 ? f.recover : 0)) f.link = null;
  }
  f.qi = Math.min(f.qiMax, f.qi + RT_BODY.qiRegen * f.qiMax * dt);
  if (f.gathering > 0) gatherStep(fight, f, dt);
  if (f.chillT > 0) f.chillT -= dt;
  if (f.burnT > 0) {
    f.burnT -= dt;
    const by = fight.fighters[f.burnBy];
    if (by) harm(fight, f, by, f.burnRate * dt, true);
    if (!f.alive) return;
  }

  // The dash carries the fighter along its curve; nothing else moves them meanwhile.
  if (f.dash) {
    const d = f.dash;
    d.t += dt;
    const u = Math.min(1, d.t / d.seconds);
    // Ease in and out: the flow gathers, runs and settles. A leap (one with lift: Mountain Leap's) flies at an even
    // pace instead, so its arc is gravity's, rising fast, hanging and dropping (R5.10.13, Jan: "the mountain leap
    // should get the same 'not like a png treatment'")
    const e = d.lift > 0 ? u : u * u * (3 - 2 * u);
    const a = 1 - e;
    const nx = a * a * d.x0 + 2 * a * e * d.cx + e * e * d.x1;
    const ny = a * a * d.y0 + 2 * a * e * d.cy + e * e * d.y1;
    const first = rtArtOf(fight, d.art).forms[d.form]!.parts[0]!;
    const charge = first.delivery === 'dash' ? first.charge : undefined;
    // R5a: a dash over the ground stops at a rise it can't step up; a leap's arc clears what is under it
    const g = fight.ground;
    const blocked = g ? dashOverGround(fight, g, f, d, nx, ny, e, charge) : false;
    if (!blocked) {
      f.vx = (nx - f.x) / dt;
      f.vy = (ny - f.y) / dt;
      f.x = nx;
      f.y = ny;
      // R5: a water movement art (Water Escape) puts out the fire it flows through
      if (g && g.burning.length && rtArtOf(fight, d.art).element === 'water')
        douseAt(g, f.x, f.y, 1.2 * Math.sqrt(f.reach));
    }
    f.kx = f.ky = 0;
    // A charge strikes what its body meets on the way (Mountain Ram's), and with `stop` ends on the first.
    const struck = !!charge && chargeStrikes(fight, f, d, charge);
    if (blocked) endDash(fight, f, !!charge);
    else if (struck && charge?.stop) endDash(fight, f, true);
    else if (u >= 1) endDash(fight, f, false);
    if (g && !f.dash) {
      settleAfterDash(f, g);
      // (a leap that comes down on its feet lands as qinggong does: its give and small shock)
      if (d.lift > 0 && !f.air) g.events.push({ kind: 'landed', fighter: f.index, drop: 0, damage: 0, qinggong: true });
    }
    casting(fight, f, c, dt);
    return;
  }

  const g = fight.ground;
  if (g && c.leap) startLeap(fight, g, f, c);
  if (g && c.fly) toggleFlight(g, f);

  // Facing follows the aim, unless a windup's aim has locked (R2c).
  if (f.cast?.locked) f.facing = Math.atan2(f.cast.aimY - f.y, f.cast.aimX - f.x);
  else {
    if (f.cast) aimCast(fight, f, f.cast, c);
    f.facing = Math.atan2(c.aimY - f.y, c.aimX - f.x);
  }

  // R5.10.13, qinggong: a press jumps to the aim, or waits for the jump it is in to land; a jump carries the feet to
  // where it was sent, and nothing else moves them meanwhile
  if (g && c.qinggong) {
    if (f.hop) f.qgNext = true;
    else if (!f.air) startQinggong(fight, g, f, c.jumpX ?? c.aimX, c.jumpY ?? c.aimY, false);
  }
  if (!f.air && !f.hop) f.qgRest += dt;
  if (g && f.hop && hopStep(fight, g, f, c, dt)) {
    casting(fight, f, c, dt);
    return;
  }

  // Move: toward the wanted velocity, slowed by a windup and a chill.
  let mx = c.moveX;
  let my = c.moveY;
  const ml = Math.hypot(mx, my);
  if (ml > 1) {
    mx /= ml;
    my /= ml;
  }
  // (backing away from its aim as it strikes, on the ground: RtFeel.backpedal)
  if (f.cast || f.recover > 0) f.backT = fight.feel.backpedalHold ?? 0;
  else if (f.backT > 0) f.backT = Math.max(0, f.backT - dt);
  const backing =
    !!(f.cast || f.recover > 0 || f.backT > 0) &&
    !f.air &&
    ml > 0.1 &&
    mx * Math.cos(f.facing) + my * Math.sin(f.facing) < -0.25 * Math.min(1, ml);
  const slow =
    (backing ? (fight.feel.backpedal ?? 1) : 1) *
    (f.cast || f.recover > 0 ? 0.55 : 1) *
    (f.chillT > 0 ? 1 - f.chillSlow : 1) *
    (f.stagger > 0 ? RT_POISE.staggerFeet : 1) *
    (f.gathering > 0 ? 0 : 1);
  const fast = fight.feel.fast;
  const rubble = g && !f.air && rubbleAt(g, f.x, f.y) ? RT_GROUND.rubbleSlow : 1;
  const top =
    (fast ? RT_BODY.walkFast : RT_BODY.walk) * f.reach ** fight.feel.walkReach * slow * rubble;
  // (in the air the feet only steer what the leap or the fall carries)
  const k =
    Math.min(1, dt / (fast ? RT_BODY.accelFast : RT_BODY.accel)) *
    (g && f.air ? RT_GROUND.airSteer : 1);
  const ox = f.x;
  const oy = f.y;
  if (g && f.flying) glideStep(f, mx, my, top * RT_GROUND.flySpeed, dt);
  else if (g && f.air && f.leaping) {
    // a leap flies as it was sent
  } else if (g && f.air) {
    // the drift keeps, and the feet add to it up to their share
    const want = top * RT_GROUND.airSteer;
    const along = f.vx * mx + f.vy * my;
    if (along < want) {
      f.vx += mx * (want - Math.max(0, along)) * k * 4;
      f.vy += my * (want - Math.max(0, along)) * k * 4;
    }
  } else if (fight.feel.momentum) {
    const ml2 = Math.hypot(mx, my);
    if (ml2 > 0.1) {
      // a run builds while it keeps its heading; a turn sharper than a right angle starts it again
      const sp = Math.hypot(f.vx, f.vy);
      const with_ = sp > 0.5 ? (f.vx * mx + f.vy * my) / (sp * ml2) : 1;
      f.run = with_ < 0 ? 0 : Math.min(1, f.run + dt / RT_BODY.runBuild);
      const want = top * (RT_BODY.runBase + (RT_BODY.runTop - RT_BODY.runBase) * f.run);
      const turn = Math.min(1, dt / RT_BODY.runTurn);
      f.vx += (mx * want - f.vx) * turn;
      f.vy += (my * want - f.vy) * turn;
    } else {
      f.run = Math.max(0, f.run - dt / RT_BODY.runStop);
      const stop = Math.min(1, dt / RT_BODY.runStop);
      f.vx -= f.vx * stop;
      f.vy -= f.vy * stop;
    }
  } else {
    f.vx += (mx * top - f.vx) * k;
    f.vy += (my * top - f.vy) * k;
  }
  f.x += f.vx * dt;
  f.y += f.vy * dt;
  // R2c's lunge: a basic swing's step, on the fighter's clock.
  if (f.lunge) {
    const step = Math.min(f.lunge.left, f.lunge.v * dt);
    f.x += f.lunge.ux * step;
    f.y += f.lunge.uy * step;
    f.lunge.left -= step;
    if (f.lunge.left <= 1e-6) f.lunge = null;
  }

  // Knockback: hurled on the world's clock, bleeding off; hurled into the edge, it stops there.
  if (f.kx !== 0 || f.ky !== 0) {
    f.x += f.kx * worldDt;
    f.y += f.ky * worldDt;
    const bleed = Math.exp(-RT_KNOCK.drag * worldDt);
    f.kx *= bleed;
    f.ky *= bleed;
    const knocked = Math.hypot(f.kx, f.ky) > 0.5;
    if (!knocked) f.kx = f.ky = 0;
    if (g && knocked) knockInto(fight, g, f);
    const d = Math.hypot(f.x, f.y);
    if (knocked && d > fight.radius) {
      f.x *= fight.radius / d;
      f.y *= fight.radius / d;
      f.kx = f.ky = 0;
    }
  }

  // R5a: the ground under the feet: steps, rises that block (and grip for a wall run), ledges walked off, falls
  if (g) {
    footing(fight, g, f, ox, oy);
    if (f.air) airStep(fight, g, f, dt);
    if (!f.alive) return;
  }

  // The edge: a fighter who walks out of the arena has retreated.
  if (Math.hypot(f.x, f.y) > fight.radius + RT_BODY.radius) {
    f.fled = true;
    f.cast = f.cast2 = null;
    fight.events.push({ kind: 'flee', fighter: f.index });
    return;
  }

  casting(fight, f, c, dt);
}

/**
 * Start what was pressed, carry the windups, release what is due. A press that can't act yet waits in the
 * buffer (R2b) and fires on the first step it can; a new press takes its place. While dodging only the forms
 * cast on the move start or carry on (R2 playtest, Jan; what decides it is the combat overhaul's).
 */
function casting(fight: RtFight, f: RtFighter, c: RtControls, dt: number) {
  const press = (slot: RtSlot, along: boolean, basic = false) => {
    // Pressing a technique with a basic string makes it the left button's (R2b), whether or not it casts now.
    if (!basic && rtArtOf(fight, slot.art).basic && f.stance !== slot.art) {
      f.stance = slot.art;
      f.combo = 0;
    }
    const ok = basic ? beginBasic(fight, f, c) : begin(fight, f, slot, c, along);
    f.buffer = ok ? null : { slot, t: 0, along, basic };
  };
  const waiting = f.buffer;
  if (waiting) {
    waiting.t += dt;
    if (waiting.t > RT_BUFFER) f.buffer = null;
    else if (
      waiting.basic ? beginBasic(fight, f, c) : begin(fight, f, waiting.slot, c, waiting.along)
    )
      f.buffer = null;
  }
  // any art or dodge pressed ends a gathering early (R2c, RT_GATHER)
  if (f.gathering > 0 && (c.dash || c.press.length > 0 || c.basic)) {
    f.gathering = 0;
    fight.events.push({ kind: 'gather', fighter: f.index, state: 'ended' });
  }
  if (c.gather) beginGather(fight, f);
  // Space: the movement art picked, along the feet
  const move = fight.arts[c.move];
  if (c.dash && move && rtMoves(move.forms[0]!)) press({ art: c.move, form: 0 }, c.dashAlong);
  for (const i of c.press) {
    const slot = f.bar[i];
    if (slot) press(slot, false);
  }
  if (c.basic && f.stance) press({ art: f.stance, form: 0 }, false, true);
  for (const cast of [f.cast, f.cast2]) {
    if (!cast) continue;
    aimCast(fight, f, cast, c);
    cast.t += dt;
    if (cast.t >= cast.windup) release(fight, f, cast);
  }
}

/**
 * Begins gathering the Shield (R2c, RT_GATHER): free hands only (no windup, recovery, stagger or dodge), a Shield
 * not full, qi for a little of it and the Focus to pay.
 */
function beginGather(fight: RtFight, f: RtFighter): boolean {
  if (!fight.feel.gather || f.gathering > 0 || f.cast || f.dash) return false;
  if (f.recover > 0 || f.stagger > 0 || f.shield >= f.shieldMax) return false;
  if (f.qi <= 0 || f.focus + RT_GATHER.focus > 1 + 1e-9) return false;
  f.focus += RT_GATHER.focus;
  f.focusSpent += RT_GATHER.focus;
  if (fight.feel.focusLoop) f.focusPause = RT_FOCUS.pause;
  f.gathering = RT_GATHER.seconds;
  // rooted: it stops where it stands
  f.vx = f.vy = 0;
  f.buffer = null;
  f.lunge = null;
  f.gathers++;
  fight.events.push({ kind: 'gather', fighter: f.index, state: 'start' });
  return true;
}

/** A step of gathering: the Shield fills from qi until the channel ends, the Shield is full or the qi runs out. */
function gatherStep(fight: RtFight, f: RtFighter, dt: number) {
  const step = Math.min(dt, f.gathering);
  const want = Math.min(
    f.shieldMax - f.shield,
    (RT_GATHER.shield * f.shieldMax * step) / RT_GATHER.seconds,
  );
  const got = Math.max(0, Math.min(want, f.qi / RT_GATHER.qi));
  f.shield += got;
  f.qi -= got * RT_GATHER.qi;
  f.gathering -= step;
  if (f.gathering <= 1e-9 || f.shield >= f.shieldMax || f.qi <= 1e-9) {
    f.gathering = 0;
    fight.events.push({ kind: 'gather', fighter: f.index, state: 'done' });
  }
}

/**
 * A windup follows the aim until R2c's commitment locks it, `lockAt` of the way in: from then it lands where it
 * pointed, and the lock is its tell (a basic swing's windup is too short to show one).
 */
function aimCast(fight: RtFight, f: RtFighter, cast: RtCast, c: RtControls) {
  if (cast.locked) return;
  cast.aimX = c.aimX;
  cast.aimY = c.aimY;
  if (!fight.feel.commit || cast.t < RT_POISE.lockAt * cast.windup) return;
  cast.locked = true;
  // (an orbit's bodies don't fly along its aim, so it shows none)
  if (cast.basic === undefined && castForm(fight, cast).parts[0]!.delivery !== 'orbit')
    fight.events.push({
      kind: 'lock',
      fighter: f.index,
      art: cast.art,
      angle: Math.atan2(cast.aimY - f.y, cast.aimX - f.x),
      left: cast.windup - cast.t,
    });
}

/**
 * Starts the next light form of the held technique's basic string (R2b): free hands only (no windup going, no
 * recovery, not mid-dodge unless it casts on the move); its qi, no focus or cooldown.
 */
function beginBasic(fight: RtFight, f: RtFighter, c: RtControls): boolean {
  const id = f.stance;
  const art = id ? rtArtOf(fight, id) : null;
  if (!id || !art?.basic || f.cast || f.recover > 0 || f.stagger > 0) return false;
  const k = f.combo % art.basic.forms.length;
  const form = art.basic.forms[k]!;
  if (f.dash && !form.onTheMove) return false;
  // A ranged basic costs a little qi (Jan); the melee's is free.
  const qi = form.qi * f.qiMax;
  if (f.qi < qi) return false;
  f.qi -= qi;
  f.cast = { art: id, form: 0, t: 0, windup: form.windup, aimX: c.aimX, aimY: c.aimY, basic: k };
  fight.events.push({ kind: 'windup', fighter: f.index, art: id });
  return true;
}

/**
 * A dash ends: it hands on to a blast on yourself (Mountain Leap's landing) and carries a little of the flow out, so it
 * doesn't stop dead; a charge that struck its foe and stops (`rebound`) is thrown back off it instead.
 */
function endDash(fight: RtFight, f: RtFighter, rebound: boolean) {
  const d = f.dash!;
  const art = rtArtOf(fight, d.art);
  f.dash = null;
  const next = art.forms[d.form]!.parts[1];
  if (next && next.delivery === 'blast')
    strikeArea(
      fight,
      f,
      art.id,
      next,
      f.x,
      f.y,
      rtPower(art, next.power, f.mastery),
      f.z + RT_GROUND.chest,
    );
  if (rebound) {
    const len = Math.hypot(d.x1 - d.x0, d.y1 - d.y0) || 1;
    f.vx = (-(d.x1 - d.x0) / len) * RAM_REBOUND * f.reach;
    f.vy = (-(d.y1 - d.y0) / len) * RAM_REBOUND * f.reach;
  } else if (fight.feel.momentum) {
    // (Jan: "let dashes retain momentum"): it comes out running the way it was going, at a run's top speed
    const ex = d.x1 - d.cx;
    const ey = d.y1 - d.cy;
    const el = Math.hypot(ex, ey) || 1;
    const top = RT_BODY.walk * f.reach ** fight.feel.walkReach * RT_BODY.runTop;
    f.vx = (ex / el) * top;
    f.vy = (ey / el) * top;
    f.run = 1;
  } else {
    f.vx *= 0.35;
    f.vy *= 0.35;
  }
}

/** Metres a second a charge rebounds off what it struck (× reach), easing away as the fighter's feet take over. */
const RAM_REBOUND = 5;

/**
 * A charge's blow (RtCharge): each foe the dasher's body meets on the way, once, is struck with its payload and hurled
 * along the charge; a charge that stops strikes only the first. True if it struck.
 */
function chargeStrikes(fight: RtFight, f: RtFighter, d: RtDash, charge: RtCharge): boolean {
  const art = rtArtOf(fight, d.art);
  const rr = charge.radius * f.reach + RT_BODY.radius;
  const ux = d.x1 - d.x0;
  const uy = d.y1 - d.y0;
  let any = false;
  for (const o of fight.fighters) {
    if (o.side === f.side || !o.alive || o.fled || rtUntouchable(fight, o)) continue;
    if (d.struck.includes(o.index)) continue;
    const dx = o.x - f.x;
    const dy = o.y - f.y;
    if (dx * dx + dy * dy > rr * rr) continue;
    if (fight.ground && !reachesZ(o, f.z + RT_GROUND.chest, rr)) continue;
    d.struck.push(o.index);
    const power = rtPower(art, charge.power, f.mastery);
    const dealt = harm(fight, o, f, power * f.size);
    f.hits++;
    landStatus(o, f, charge, dealt);
    knock(o, f, power * (charge.knock ?? 1), ux, uy);
    const dd = Math.hypot(dx, dy) || 1;
    fight.events.push({
      kind: 'hit',
      fighter: o.index,
      by: f.index,
      art: art.id,
      x: o.x - (dx / dd) * RT_BODY.radius,
      y: o.y - (dy / dd) * RT_BODY.radius,
      angle: Math.atan2(uy, ux),
      damage: dealt,
      held: false,
    });
    any = true;
    if (charge.stop) break;
  }
  return any;
}

/**
 * An area goes off at (x, y) (a homing bolt's blast where it ends, a landing's blast round the fighter): every foe
 * within it is struck, shoved out from it and given its status.
 */
function strikeArea(
  fight: RtFight,
  owner: RtFighter,
  art: string,
  part: RtAreaPart,
  x: number,
  y: number,
  power: number,
  z: number,
) {
  const radius = part.radius * owner.reach;
  const rr = radius + RT_BODY.radius;
  const g = fight.ground;
  if (g) {
    areaOnThings(g, owner, x, y, z, radius, power);
    if (z - tierAt(g, x, y) < radius + RT_GROUND.tall) elementOnGround(fight, g, art, owner, x, y, radius);
  }
  for (const f of fight.fighters) {
    if (f.side === owner.side || !f.alive || f.fled || rtUntouchable(fight, f)) continue;
    const dx = f.x - x;
    const dy = f.y - y;
    if (dx * dx + dy * dy > rr * rr) continue;
    if (g && !reachesZ(f, z, radius)) continue;
    const dealt = harm(fight, f, owner, power * owner.size);
    owner.hits++;
    landStatus(f, owner, part, dealt);
    knock(f, owner, power * (part.knock ?? 1), dx, dy);
    const d = Math.hypot(dx, dy) || 1;
    fight.events.push({
      kind: 'hit',
      fighter: f.index,
      by: owner.index,
      art,
      x: f.x - (dx / d) * RT_BODY.radius,
      y: f.y - (dy / d) * RT_BODY.radius,
      angle: Math.atan2(dy, dx),
      damage: dealt,
      held: false,
    });
  }
}

function landStatus(target: RtFighter, by: RtFighter, pay: RtPayload, dealt: number) {
  if (pay.chill) {
    target.chillT = pay.chill.seconds;
    target.chillSlow = pay.chill.slow;
  }
  if (pay.burn && dealt > 0) {
    // The burn's rate is in raw units: harm() applies Attack ÷ Defense and protective qi again.
    target.burnT = pay.burn.seconds;
    target.burnRate = (pay.power * by.size * pay.burn.share) / pay.burn.seconds;
    target.burnBy = by.index;
  }
}

/**
 * A body ends where it is (it struck, ran out, or a homing bolt reached its foe) and hands on to its next step: a
 * blast goes off there (or round the caster, placed on yourself) with the power it carries; a step that flies is
 * thrown on from there the way it was going (a cut's wave from the blade's reach). With no next step it is gone.
 */
function endBody(fight: RtFight, b: RtBody, i: number) {
  const next = b.parts[b.part + 1];
  if (!next) {
    b.active = false;
    return;
  }
  const owner = fight.fighters[b.owner]!;
  if (next.delivery === 'blast') {
    b.active = false;
    b.popped = true;
    fight.events.push({ kind: 'pop', body: i, x: b.x, y: b.y });
    const power =
      b.pay === b.part + 1 ? b.power : rtPower(rtArtOf(fight, b.art), next.power, owner.mastery);
    strikeArea(
      fight,
      owner,
      b.art,
      next,
      next.self ? owner.x : b.x,
      next.self ? owner.y : b.y,
      power,
      next.self ? owner.z + RT_GROUND.chest : b.z,
    );
  } else if (rtFlies(next)) {
    // (launched while this body still holds its slot, so a look following that slot sees this one end)
    const art = rtArtOf(fight, b.art);
    const power = rtPower(art, (next as RtPayload).power, owner.mastery) * b.scale;
    const pay = payloadIndex(b.parts, b.part + 1);
    const flip = b.tilt < 0 ? -1 : 1;
    const j = launch(
      fight,
      owner,
      b.art,
      b.parts,
      b.part + 1,
      pay,
      b.x,
      b.y,
      Math.atan2(b.vy, b.vx),
      power,
      b.scale,
      b.basic,
      flip,
      false,
      b.z,
    );
    b.active = false;
    fight.events.push({ kind: 'throw', body: j, from: i, fighter: b.owner, art: b.art });
  } else b.active = false;
}

/** A body broken in a clash: it lands what it carries where it is if that is an area (a cut rune erupts). */
function breakBody(fight: RtFight, b: RtBody, i: number) {
  const pay = b.parts[b.pay]!;
  if (b.pay > b.part && pay.delivery === 'blast') {
    b.active = false;
    b.popped = true;
    fight.events.push({ kind: 'pop', body: i, x: b.x, y: b.y });
    strikeArea(fight, fight.fighters[b.owner]!, b.art, pay, b.x, b.y, b.power, b.z);
  } else b.active = false;
}

/** What flies straight, one step: it flies, and strikes what it meets (a wave along its whole front). */
function stepFlyer(fight: RtFight, s: RtBody, i: number, worldDt: number) {
  // What a fighter throws flies on its clock (R2).
  const owner = fight.fighters[s.owner]!;
  const dt = worldDt * owner.tempo;
  s.t += dt;
  const part = s.parts[s.part]!;
  const sweep = rtSweeps(part.delivery);
  const x0 = s.x;
  const y0 = s.y;
  if (sweep) {
    // A sweep flies out and slows as its cut finishes.
    const u = s.t / s.life;
    const slow = 1 - 0.6 * u;
    s.x += s.vx * dt * slow;
    s.y += s.vy * dt * slow;
  } else {
    if (fight.feel.aimBend && owner.assist && part.delivery === 'bolt') bendBolt(fight, s, owner, dt);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }
  const g = fight.ground;
  if (g) {
    // The ground is met all along the step, not only where it ends: a high realm's shot flies a hundred metres a
    // step, and would skip a cliff whole (Jan, at Nascent Soul: an ice shard "struggling to destroy some chunks").
    const x1 = s.x;
    const y1 = s.y;
    const dz = s.slope * Math.hypot(s.vx, s.vy) * dt;
    const z0 = s.z;
    const n = Math.max(1, Math.min(48, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(g.cell, 0.5))));
    const inHand = rtInHand(part.delivery);
    for (let q = 1; q <= n; q++) {
      s.x = x0 + ((x1 - x0) * q) / n;
      s.y = y0 + ((y1 - y0) * q) / n;
      s.z = z0 + (dz * q) / n;
      if (!bodyOnGround(fight, g, s, i, owner, inHand)) return;
    }
  }
  const pay = s.parts[s.pay]! as RtPayload;
  const passes = rtPasses(part.delivery);
  const wave = s.width > 0;
  // a wave's front lies across its flight
  const sp = wave ? Math.hypot(s.vx, s.vy) || 1 : 1;
  const hx = s.vx / sp;
  const hy = s.vy / sp;
  for (const f of fight.fighters) {
    if (f.side === owner.side || !f.alive || f.fled || rtUntouchable(fight, f)) continue;
    if (passes && s.cut.has(f.index)) continue;
    if (g && !reachesZ(f, s.z, s.radius)) continue;
    const dx = f.x - s.x;
    const dy = f.y - s.y;
    if (wave) {
      const along = dx * hx + dy * hy;
      const across = dy * hx - dx * hy;
      if (Math.abs(along) > s.radius + RT_BODY.radius) continue;
      if (Math.abs(across) > s.width / 2 + RT_BODY.radius) continue;
    } else {
      const r = s.radius + RT_BODY.radius;
      if (dx * dx + dy * dy > r * r) continue;
    }
    const dealt = harm(fight, f, owner, s.power * owner.size);
    owner.hits++;
    landStatus(f, owner, pay, dealt);
    if (g && !f.air) elementOnGround(fight, g, s.art, owner, f.x, f.y, Math.max(s.cr, 0.5));
    knock(f, owner, s.power * (pay.knock ?? 1), s.vx, s.vy);
    const angle = Math.atan2(s.vy, s.vx);
    fight.events.push({
      kind: 'hit',
      fighter: f.index,
      by: owner.index,
      art: s.art,
      x: f.x - (dx / (Math.hypot(dx, dy) || 1)) * RT_BODY.radius,
      y: f.y - (dy / (Math.hypot(dx, dy) || 1)) * RT_BODY.radius,
      angle,
      damage: dealt,
      held: false,
    });
    if (passes) s.cut.add(f.index);
    else {
      endBody(fight, s, i);
      break;
    }
  }
  if (s.active && s.t >= s.life) endBody(fight, s, i);
}

/** The foes an orbit hunts: those within reach of the caster, the soft target first (R2b). */
function huntedFoes(
  fight: RtFight,
  f: RtFighter,
  reach: number,
  aimX: number,
  aimY: number,
): RtFighter[] {
  const out: RtFighter[] = [];
  for (const o of fight.fighters) {
    if (o.side === f.side || !o.alive || o.fled) continue;
    if ((o.x - f.x) ** 2 + (o.y - f.y) ** 2 <= reach * reach) out.push(o);
  }
  // The soft target first (R2b): the foes nearest the aim, the cursor for a player.
  out.sort((a, b) => (a.x - aimX) ** 2 + (a.y - aimY) ** 2 - ((b.x - aimX) ** 2 + (b.y - aimY) ** 2));
  return out;
}

const turnToward = (head: number, want: number, most: number) => {
  let d = want - head;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return head + Math.max(-most, Math.min(most, d));
};

/** An orbit or a homing bolt, one step. */
function stepHunter(fight: RtFight, r: RtBody, i: number, worldDt: number) {
  const owner = fight.fighters[r.owner]!;
  const dt = worldDt * owner.tempo;
  r.t += dt;
  const part = r.parts[r.part]!;
  if (part.delivery === 'orbit') {
    const next = r.parts[r.part + 1];
    const seeker = next?.delivery === 'bolt' && next.homing ? next.homing : null;
    if (seeker && !r.told && r.t >= r.go - seeker.tell && r.target >= 0) {
      // Its tell (R2b): a moment before it turns, it shows its mark.
      r.told = true;
      fight.events.push({ kind: 'tell', body: i, target: r.target });
    }
    // Resting on the ring, riding along with its caster (where they stood if they have fallen).
    r.d = (r.v / ORBIT_DRAG) * (1 - Math.exp(-ORBIT_DRAG * r.t));
    r.x = owner.x + Math.cos(r.a) * r.d;
    r.y = owner.y + Math.sin(r.a) * r.d;
    r.z = owner.z + RT_GROUND.chest;
    if (r.t >= r.go) {
      // Loosed: it hands on to the homing bolt from where it rests, its way out, speeding up.
      if (!seeker) {
        endBody(fight, r, i);
        return;
      }
      r.part++;
      r.homing = true;
      r.head = r.a;
      r.spd = r.v * Math.exp(-ORBIT_DRAG * r.t);
      r.age = 0;
    }
    return;
  }
  const bolt = part as RtBoltPart;
  const sk = bolt.homing!;
  r.age += dt;
  let tgt = fight.fighters[r.target];
  if (!tgt || !tgt.alive || tgt.fled) {
    const next = nearestFoe(fight.fighters, owner);
    tgt = next ?? undefined;
    r.target = next ? next.index : -1;
  }
  const top = bolt.speed * owner.reach;
  if (tgt && !r.committed) {
    const want = Math.atan2(tgt.y - r.y, tgt.x - r.x);
    const rate =
      (r.age <= sk.aimFor ? sk.aim : sk.turn) *
      (1 + sk.masteryTurn * Math.min(1, Math.max(0, owner.mastery)));
    r.head = turnToward(r.head, want, ((rate * Math.PI) / 180) * dt);
    // Once it bears on its foe from close in, it commits to that line: the moment to sidestep.
    let off = want - r.head;
    while (off > Math.PI) off -= Math.PI * 2;
    while (off < -Math.PI) off += Math.PI * 2;
    const near = (tgt.x - r.x) ** 2 + (tgt.y - r.y) ** 2 < (sk.commit * owner.reach) ** 2;
    if (near && Math.abs(off) < 0.2) r.committed = true;
  }
  r.spd = Math.min(top, r.spd + (top / 0.4) * dt);
  r.x += Math.cos(r.head) * r.spd * dt;
  r.y += Math.sin(r.head) * r.spd * dt;
  const g = fight.ground;
  if (g) {
    // it climbs or dives toward its foe's chest as it turns toward them
    if (tgt && !r.committed) {
      const most = r.spd * dt * 0.8;
      r.z += Math.max(-most, Math.min(most, tgt.z + RT_GROUND.chest - r.z));
    }
    if (!bodyOnGround(fight, g, r, i, owner, false)) return;
  }
  // A proximity fuse: it goes off once its foe is well inside the area that follows it. (The Studio's runes struck
  // a frigate's hull; a cultivator is a far smaller mark, and at full speed a rune would circle one it cannot turn
  // onto.)
  const fuse = rtBodyArea(fight, r) * sk.fuse + RT_BODY.radius;
  const dz = g && tgt ? tgt.z + RT_GROUND.chest - r.z : 0;
  const struck =
    !!tgt &&
    !rtUntouchable(fight, tgt) &&
    (tgt.x - r.x) ** 2 + (tgt.y - r.y) ** 2 + dz * dz <= fuse * fuse;
  if (struck || r.age >= sk.life) endBody(fight, r, i);
}

/**
 * Everything in flight, one step: what flies straight first, then what hunts (R2b's order, so a seed replays as
 * it did).
 */
function stepBodies(fight: RtFight, worldDt: number) {
  const bodies = fight.bodies;
  for (const i of fight.flyers) {
    const b = bodies[i]!;
    if (b.active) stepFlyer(fight, b, i, worldDt);
  }
  for (const i of fight.hunters) {
    const b = bodies[i]!;
    if (b.active) stepHunter(fight, b, i, worldDt);
  }
}

/**
 * Bodies that meet clash (R2b, RT_CLASH): a flyer against an opposing flyer or hunter; hunters pass through each
 * other. The heavier flies on, less what the lighter weighed; the lighter is broken (a rune lands its blast).
 */
function clashes(fight: RtFight) {
  const { bodies, fighters, flyers, hunters } = fight;
  for (let fi = 0; fi < flyers.length; fi++) {
    const i = flyers[fi]!;
    const a = bodies[i]!;
    if (!a.active) continue;
    const oa = fighters[a.owner]!;
    for (let fj = fi + 1; fj < flyers.length && a.active; fj++) {
      const j = flyers[fj]!;
      const b = bodies[j]!;
      if (!b.active) continue;
      const ob = fighters[b.owner]!;
      if (ob.side === oa.side) continue;
      const r = a.cr + b.cr;
      if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 > r * r) continue;
      clash(fight, a, i, oa, b, j, ob);
    }
    for (let hj = 0; hj < hunters.length && a.active; hj++) {
      const j = hunters[hj]!;
      const n = bodies[j]!;
      if (!n.active) continue;
      const on = fighters[n.owner]!;
      if (on.side === oa.side) continue;
      const r = a.cr + n.cr;
      if ((a.x - n.x) ** 2 + (a.y - n.y) ** 2 > r * r) continue;
      clash(fight, a, i, oa, n, j, on);
    }
  }
}

/** One clash between two bodies (indices for their ends). */
function clash(
  fight: RtFight,
  a: RtBody,
  ai: number,
  oa: RtFighter,
  b: RtBody,
  bi: number,
  ob: RtFighter,
) {
  // A clash weighs power × size × the payload's clash weight (RtPayload.clash).
  const ka = clashWeight(fight, a);
  const kb = clashWeight(fight, b);
  const wa = a.power * oa.size * ka;
  const wb = b.power * ob.size * kb;
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  // Even: exactly (R2b), or within RT_CLASH.even of each other on R2c's switch.
  const even = fight.feel.clashes
    ? Math.abs(wa - wb) <= RT_CLASH.even * Math.max(wa, wb)
    : Math.abs(wa - wb) < 1e-9;
  if (even) {
    breakBody(fight, a, ai);
    breakBody(fight, b, bi);
    oa.clashEven++;
    ob.clashEven++;
    // Two blows in the hand that meet even: both fighters reel (R2c, a parry exchange). Not a wave: its swinger is far.
    const cuts =
      fight.feel.clashes &&
      rtInHand(a.parts[a.part]!.delivery) &&
      rtInHand(b.parts[b.part]!.delivery);
    fight.events.push({ kind: 'clash', x, y, broke: a.art, both: true, stagger: cuts });
    if (cuts)
      for (const o of [oa, ob]) {
        breakWindups(fight, o);
        stagger(fight, o, RT_CLASH.stagger);
      }
  } else if (wa > wb) {
    a.power -= wb / (oa.size * ka);
    breakBody(fight, b, bi);
    oa.clashWon++;
    ob.clashLost++;
    fight.events.push({ kind: 'clash', x, y, broke: b.art, both: false });
  } else {
    b.power -= wa / (ob.size * kb);
    breakBody(fight, a, ai);
    ob.clashWon++;
    oa.clashLost++;
    fight.events.push({ kind: 'clash', x, y, broke: a.art, both: false });
  }
}

/** A body's clash weight: its payload's, but a blow in the hand's only on R2c's clash switch (R2b's cut weighed 1). */
function clashWeight(fight: RtFight, b: RtBody): number {
  if (rtInHand(b.parts[b.part]!.delivery) && !fight.feel.clashes) return 1;
  return (b.parts[b.pay] as RtPayload).clash ?? 1;
}

/** Keeps fighters from standing inside each other. */
function separate(fight: RtFight) {
  const fs = fight.fighters;
  const min = RT_BODY.radius * 2;
  for (let i = 0; i < fs.length; i++) {
    const a = fs[i]!;
    if (!a.alive || a.fled || a.dash) continue;
    for (let j = i + 1; j < fs.length; j++) {
      const b = fs[j]!;
      if (!b.alive || b.fled || b.dash) continue;
      if (Math.abs(a.z - b.z) > RT_GROUND.tall) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (min - d) / 2;
      a.x -= (dx / d) * push;
      a.y -= (dy / d) * push;
      b.x += (dx / d) * push;
      b.y += (dy / d) * push;
    }
  }
}

// ── R5a, the ground that plays ──────────────────────────────────────────────────────────────────────────────────

/** Whether something at height z, r round, reaches a fighter's body (its feet to its crown). */
function reachesZ(f: RtFighter, z: number, r: number): boolean {
  const rr = Math.max(r, 0.3);
  return z + rr >= f.z && z - rr <= f.z + RT_GROUND.tall;
}

/**
 * The rise a bolt leaving (x0, y0) along `angle` flies at: up or down to the chest of the foe nearest that line, else
 * level.
 */
function aimSlope(
  fight: RtFight,
  f: RtFighter,
  x0: number,
  y0: number,
  angle: number,
  reach: number,
  z: number,
  aim: { aimX: number; aimY: number } | null,
): number {
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  let best: RtFighter | null = null;
  let bestOff = 0.35;
  for (const o of fight.fighters) {
    if (o.side === f.side || !o.alive || o.fled) continue;
    const dx = o.x - f.x;
    const dy = o.y - f.y;
    const along = dx * ux + dy * uy;
    if (along <= 0 || along > reach * 1.3) continue;
    const off = Math.abs(-dx * uy + dy * ux) / along;
    if (off < bestOff) {
      bestOff = off;
      best = o;
    }
  }
  if (!best) {
    // R5 (Jan: "give projectiles direction"): with no foe on the line it flies at the ground the aim points to, down
    // off a ledge or up onto one, and level over flat ground
    const g = fight.ground;
    if (!g || !aim) return 0;
    const dist = Math.hypot(aim.aimX - x0, aim.aimY - y0);
    if (dist < 1) return 0;
    const to = groundAt(g, aim.aimX, aim.aimY) + RT_GROUND.chest;
    return Math.abs(to - z) < RT_GROUND.step ? 0 : (to - z) / Math.min(dist, reach);
  }
  const dist = Math.hypot(best.x - x0, best.y - y0) || 1;
  return (best.z + RT_GROUND.chest - z) / dist;
}

/**
 * A body meets the ground: a thing in its way takes the blow (it flies on with what is left if that broke it, and
 * ends there if not), and a tier rising over it stops it (a blow in the hand passes over the ground). False if it
 * ended.
 */
function bodyOnGround(
  fight: RtFight,
  g: RtGround,
  s: RtBody,
  i: number,
  owner: RtFighter,
  inHand: boolean,
): boolean {
  if (g.dress.length)
    flattenDress(g, s.x, s.y, s.cr, s.z, s.hunts ? s.head : Math.atan2(s.vy, s.vx));
  const t = thingHit(g, s.x, s.y, s.z, s.width > 0 ? s.width / 2 : s.radius);
  if (t && !s.cut.has(-1 - t.id)) {
    s.cut.add(-1 - t.id);
    const raw = s.power * owner.size;
    const dir = s.hunts ? s.head : Math.atan2(s.vy, s.vx);
    const left = hitThing(g, t, realmIndex(owner.realm), raw, dir, owner.index);
    elementOnGround(fight, g, s.art, owner, s.x, s.y, Math.max(s.cr, 0.5));
    if (left < 0.05 * raw) {
      endBody(fight, s, i);
      return false;
    }
    s.power = left / owner.size;
  }
  if (!inHand && tierAt(g, s.x, s.y) > s.z) {
    // it struck the rock: the chunk there takes the blow, and what is left of a blow that broke it flies on into
    // the rock behind
    const c = chunkAt(g, s.x, s.y);
    const raw = rockWorth(g, owner, s.power);
    const dir = s.hunts ? s.head : Math.atan2(s.vy, s.vx);
    const left = c ? hitChunk(g, c, raw, s.x, s.y, dir) : -1;
    elementOnGround(fight, g, s.art, owner, s.x, s.y, Math.max(s.cr, 0.5));
    if (left < 0.05 * raw) {
      endBody(fight, s, i);
      return false;
    }
    s.power *= left / raw;
  }
  return true;
}

/**
 * R5: an art's element meets the ground at (x, y): fire lights what burns there, water puts fire out and leaves it
 * wet. The other elements leave the ground as it is.
 */
function elementOnGround(
  fight: RtFight,
  g: RtGround,
  art: string,
  owner: RtFighter,
  x: number,
  y: number,
  radius: number,
) {
  const el = rtArtOf(fight, art).element;
  if (el === 'fire') igniteAt(g, x, y, radius, owner.index);
  else if (el === 'water') douseAt(g, x, y, radius);
}

/**
 * R5: fire on the ground burns whoever stands in it, the one who lit it too, as hot as whoever lit it is strong
 * (RT_GROUND.fireHurt), through protective qi; standing water puts a burning fighter out.
 */
function standInFire(fight: RtFight, g: RtGround, f: RtFighter, worldDt: number) {
  if (f.air || f.z - tierAt(g, f.x, f.y) > RT_GROUND.tall) return;
  if (f.burnT > 0 && waterAt(g, f.x, f.y)) f.burnT = 0;
  const lit = fight.fighters[fireAt(g, f.x, f.y)];
  if (!lit || rtUntouchable(fight, f)) return;
  const m = protectiveQi(lit.realm, lit.size, f.realm, f.size);
  const raw = RT_GROUND.fireHurt * lit.size * worldDt;
  hurtBody(fight, f, raw * (fight.feel.lighterGap ? 1 : lit.size / f.size) * m);
}

/**
 * R5, thrown into terrain (Jan: it hurts "by what held"): the one hurled takes the share of the blow the terrain
 * soaked up (all of it from a wall that holds), dealt as by whoever threw them.
 */
function slam(fight: RtFight, f: RtFighter, raw: number, left: number) {
  const by = fight.fighters[f.kBy];
  const soaked = left < 0 ? raw : Math.max(0, raw - left);
  if (!by || by === f || soaked <= 0) return;
  const dealt = harm(fight, f, by, RT_GROUND.impactHurt * soaked);
  fight.ground?.events.push({ kind: 'slam', fighter: f.index, x: f.x, y: f.y, damage: dealt });
}

/**
 * What a blow of `power` from a fighter is worth against rock, in the rock's integrity: the cubic metres its realm
 * breaks (RT_GROUND.blow, design § Scale of destruction), by its size within the realm.
 */
function rockWorth(g: RtGround, by: RtFighter, power: number): number {
  const r = realmIndex(by.realm);
  const table = RT_GROUND.blow;
  const base = table[Math.min(r, table.length - 1)]! * 50 ** Math.max(0, r - table.length + 1);
  return power * base * (by.size / classSize(r)) * g.rock;
}

/** Hurled into a face of rock at `sp` metres a second: the chunk takes the blow, and the one hurled its share. */
function slamRock(fight: RtFight, g: RtGround, f: RtFighter, by: RtFighter, c: RtChunk, sp: number) {
  const power = (RT_GROUND.impact * sp) / f.reach;
  const worth = rockWorth(g, by, power);
  const left = hitChunk(g, c, worth, f.x, f.y, Math.atan2(f.ky, f.kx));
  const raw = power * by.size;
  slam(fight, f, raw, left < 0 ? -1 : (raw * left) / worth);
}

/** An area goes off among the things: each it reaches takes the blow, pushed out from the middle. */
function areaOnThings(
  g: RtGround,
  owner: RtFighter,
  x: number,
  y: number,
  z: number,
  radius: number,
  power: number,
) {
  const realm = realmIndex(owner.realm);
  // a blast near the ground scars it, and the rock it reaches takes the blow
  if (z - tierAt(g, x, y) < radius + RT_GROUND.tall) g.events.push({ kind: 'scar', x, y, r: radius * 0.6 });
  blastChunks(g, x, y, z, radius, rockWorth(g, owner, power));
  if (g.dress.length) flattenDress(g, x, y, radius, z, 0);
  for (const t of g.things) {
    if (t.state !== 'whole' || t.kind === 'rubble') continue;
    if (z + radius < t.base || z - radius > t.base + t.h) continue;
    if (Math.hypot(t.x - x, t.y - y) > radius + Math.max(t.w, t.d) / 2) continue;
    hitThing(g, t, realm, power * owner.size, Math.atan2(t.y - y, t.x - x), owner.index);
  }
}

/**
 * A dash over the ground, one step to (nx, ny): a leap's arc rides over what is under it, a dash along the ground
 * stops at a rise it can't step up or a trunk, and a charge breaks what it runs into or stops on it. True if it is
 * blocked there (the dash ends where it stood).
 */
function dashOverGround(
  fight: RtFight,
  g: RtGround,
  f: RtFighter,
  d: RtDash,
  nx: number,
  ny: number,
  e: number,
  charge: RtCharge | undefined,
): boolean {
  const step = RT_GROUND.step * f.reach;
  if (charge) {
    const t = thingHit(g, nx, ny, f.z + RT_GROUND.chest, RT_BODY.radius);
    if (t && !d.struck.includes(-1 - t.id)) {
      d.struck.push(-1 - t.id);
      const power = rtPower(rtArtOf(fight, d.art), charge.power, f.mastery);
      const dir = Math.atan2(d.y1 - d.y0, d.x1 - d.x0);
      if (hitThing(g, t, realmIndex(f.realm), power * f.size, dir, f.index) < 0) return true;
    }
  }
  const h = groundAt(g, nx, ny);
  if (d.lift > 0) {
    const arc = d.z0 + d.climb * e + 4 * d.lift * e * (1 - e);
    if (h > arc + step) return true;
    f.z = Math.max(h, arc);
    // (how fast it rises, for the figure's lean: R5.10.13)
    f.vz = (d.climb + 4 * d.lift * (1 - 2 * e)) / d.seconds;
    return false;
  }
  if (h > f.z + step || trunkAt(g, nx, ny, f.z, RT_BODY.radius)) return true;
  // (on a kit's grid, the body's edge meets the wall line)
  if ((g.kit || g.props) && bodyOut(g, nx, ny, f.z + step, bodyRadius(g))) return true;
  // (over a drop it skims on at its height, and falls once it ends)
  if (h >= f.z - step) f.z = h;
  return false;
}

/** Where a dash ends: on the ground there, or in the air over a drop. */
function settleAfterDash(f: RtFighter, g: RtGround) {
  const h = groundAt(g, f.x, f.y);
  if (f.z > h + RT_GROUND.step * f.reach) {
    f.air = true;
    f.vz = 0;
    f.fallFrom = f.z;
  } else f.z = h;
}

/**
 * The ground under the feet after a step from (ox, oy): trunks push you out round them; in the air you slide down a
 * face you meet; on foot you step up what is low, slide along a rise you can't, and walk off a ledge into a fall.
 */
function footing(fight: RtFight, g: RtGround, f: RtFighter, ox: number, oy: number) {
  for (const t of g.things) {
    if (t.stand || (t.state !== 'whole' && t.state !== 'lean')) continue;
    if (f.z >= t.base + t.h) continue;
    const r = t.w / 2 + RT_BODY.radius;
    const dx = f.x - t.x;
    const dy = f.y - t.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r * r) continue;
    const d = Math.sqrt(d2) || 1;
    f.x = t.x + (dx / d) * r;
    f.y = t.y + (dy / d) * r;
  }
  if (f.air) {
    // (a flyer that meets a face remembers how high it stands over it, and rises up it: flightStep)
    f.rise = f.flying ? Math.max(0, groundAt(g, f.x, f.y) - f.z) : 0;
    if (g.kit || g.props) {
      const wall = kitWall(fight, g, f, f.z + 0.05);
      if (wall > 0 && f.flying) f.rise = Math.max(f.rise, wall - f.z);
    }
    if (groundAt(g, f.x, f.y) > f.z + 0.05) {
      // it struck a face in the air: hurled into it, the rock takes the blow; then it slides down along it
      const sp = Math.hypot(f.kx, f.ky);
      const c = sp > 2 ? chunkAt(g, f.x, f.y) : null;
      if (c) {
        const by = fight.fighters[f.kBy] ?? f;
        slamRock(fight, g, f, by, c, sp);
      }
      if (groundAt(g, f.x, oy) <= f.z) {
        f.y = oy;
        f.vy = 0;
      } else if (groundAt(g, ox, f.y) <= f.z) {
        f.x = ox;
        f.vx = 0;
      } else {
        f.x = ox;
        f.y = oy;
        f.vx = f.vy = 0;
      }
      f.kx = f.ky = 0;
    }
    return;
  }
  const step = RT_GROUND.step * f.reach;
  // R5.10.1: on a kit's grid the body's circle stops on the wall line, where the wall is drawn
  // (and on the hybrid: its rock stops the body's whole circle, kept clear of the figure's lean and sword)
  const wall = g.kit || g.props ? kitWall(fight, g, f, f.z + step) : 0;
  let h = groundAt(g, f.x, f.y);
  // A slope too steep to walk (Jan: "its walking into the cliff"): the grid's cells are small, so a face that leans
  // back a little is a stair of steps each low enough to take, and feet went up it. What rises faster than
  // RT_GROUND.steep over the next stretch of the way is a wall, as it is drawn.
  let steep = false;
  if (fight.feel.steep && h > f.z + 0.02) {
    const mx = f.x - ox;
    const my = f.y - oy;
    const ml = Math.hypot(mx, my);
    if (ml > 1e-6) {
      const run = RT_GROUND.steepRun * f.reach;
      const ahead = groundAt(g, ox + (mx / ml) * run, oy + (my / ml) * run);
      steep = ahead - f.z > run * RT_GROUND.steep;
    }
  }
  if (h > f.z + step || steep) {
    f.rise = Math.max(h - f.z, step);
    // hurled along the ground into a rise: the rock takes the blow, and so does the one hurled
    const sp = Math.hypot(f.kx, f.ky);
    const c = sp > 2 ? chunkAt(g, f.x, f.y) : null;
    if (c) {
      slamRock(fight, g, f, fight.fighters[f.kBy] ?? f, c, sp);
    }
    f.kx = f.ky = 0;
    // (along a face it slides; up a steep one's stair it doesn't)
    const most = f.z + (steep ? 0.02 : step);
    if (groundAt(g, f.x, oy) <= most) {
      f.y = oy;
      f.vy = 0;
    } else if (groundAt(g, ox, f.y) <= most) {
      f.x = ox;
      f.vx = 0;
    } else {
      f.x = ox;
      f.y = oy;
      f.vx = f.vy = 0;
    }
    h = groundAt(g, f.x, f.y);
  } else f.rise = wall > 0 ? wall - f.z : 0;
  if (h < f.z - step) {
    f.air = true;
    f.vz = 0;
    f.fallFrom = f.z;
    // (walked off, not hurled: R5.10.13, it lands keeping its run)
    f.stepOff = f.kx === 0 && f.ky === 0;
  } else f.z = h;
}

/** The body's circle against the rock: its radius, and on the hybrid its pad (RT_GROUND.rockPad) more. */
const bodyRadius = (g: RtGround) => RT_BODY.radius + (g.props ? RT_GROUND.rockPad : 0);

/**
 * R5.10.1: the body's circle against the walls of a kit's grid (bodyOut): pushed back onto the wall line and sliding
 * along it, its way into the wall taken off its speed; hurled into it, the rock takes the blow. The height of the
 * rock it met (0 none).
 */
function kitWall(fight: RtFight, g: RtGround, f: RtFighter, top: number): number {
  const out = bodyOut(g, f.x, f.y, top, bodyRadius(g));
  if (!out) return 0;
  const sp = Math.hypot(f.kx, f.ky);
  if (sp > 2) {
    const c = out.chunk >= 0 ? g.chunks[out.chunk]! : null;
    if (c) slamRock(fight, g, f, fight.fighters[f.kBy] ?? f, c, sp);
    f.kx = f.ky = 0;
  }
  const nx = out.x - f.x;
  const ny = out.y - f.y;
  const nl = Math.hypot(nx, ny) || 1;
  const into = (f.vx * nx + f.vy * ny) / nl;
  if (into < 0) {
    f.vx -= (nx / nl) * into;
    f.vy -= (ny / nl) * into;
  }
  f.x = out.x;
  f.y = out.y;
  return out.high;
}

/**
 * R5.10.13, qinggong (Jan: "make space the qigong button? You jump to your cursor when you press it. Then you can chain
 * it, the longer the chain, the more focus it costs"; RT_QINGGONG): where a jump from where the body stands toward a
 * point lands, or null if none. The point itself if the body fits there (moved up to `fit` metres to, on the same
 * top) within `range` and `up` metres of it, and a jump's arc gets there over the rock between; else the furthest such
 * place back along the line to it, no nearer than `least`. For the cursor's mark too.
 */
export function qinggongTarget(
  fight: RtFight,
  f: RtFighter,
  x: number,
  y: number,
): RtLeapTo | null {
  const g = fight.ground;
  if (!g) return null;
  const Q = RT_QINGGONG;
  const dx = x - f.x;
  const dy = y - f.y;
  const dist = Math.hypot(dx, dy);
  const least = Q.least * f.reach;
  if (dist < least) return null;
  const far = Math.min(dist, Q.range * f.reach);
  for (let s = far; s >= least - 1e-9; s -= 0.25) {
    const to = landsAt(fight, g, f, f.x + (dx / dist) * s, f.y + (dy / dist) * s);
    if (to) return to;
  }
  return null;
}

/** Where a qinggong jump lands is a point: the place the body fits there, and the arc to it; null if not. */
export interface RtLeapTo {
  x: number;
  y: number;
  z: number;
  /** How far its arc's top stands over the higher of its two ends, and its seconds. */
  lift: number;
  seconds: number;
}

/** A qinggong jump's landing at a point, if the body fits there and an arc clears the rock on the way (qinggongTarget). */
function landsAt(
  fight: RtFight,
  g: RtGround,
  f: RtFighter,
  px: number,
  py: number,
): RtLeapTo | null {
  const Q = RT_QINGGONG;
  const step = RT_GROUND.step * f.reach;
  const R = bodyRadius(g);
  const h = groundAt(g, px, py);
  const out = bodyOut(g, px, py, h + step, R);
  const x = out ? out.x : px;
  const y = out ? out.y : py;
  if (out && Math.hypot(x - px, y - py) > Q.fit * f.reach) return null;
  const z = groundAt(g, x, y);
  if (Math.abs(z - h) > step || z - f.z > Q.up * f.reach || Math.hypot(x, y) > fight.radius - R)
    return null;
  // (the arc: its top over the higher end by at least `lift` and `arc` a metre across, raised till it clears)
  const D = Math.hypot(x - f.x, y - f.y);
  const grav = RT_GROUND.gravity * f.reach;
  for (
    let lift = (Q.lift + Q.arc * D) * f.reach;
    lift <= Q.liftMost * f.reach + 1e-9;
    lift += 0.25 * f.reach
  ) {
    const top = Math.max(f.z, z) + lift;
    const seconds = Math.sqrt((2 * (top - f.z)) / grav) + Math.sqrt((2 * (top - z)) / grav);
    const at = (u: number) => arcZ(f.z, top, grav, seconds * u);
    let clear = true;
    for (let s = 0.2; s < D && clear; s += 0.2) {
      const u = s / D;
      if (groundAt(g, f.x + (x - f.x) * u, f.y + (y - f.y) * u) + 0.05 > at(u)) clear = false;
    }
    if (clear) return { x, y, z, lift, seconds };
  }
  return null;
}

/** A body's height t seconds into an arc from z0 whose top is `top`, falling at `grav`. */
function arcZ(z0: number, top: number, grav: number, t: number): number {
  const vz = Math.sqrt(2 * grav * (top - z0));
  return z0 + vz * t - 0.5 * grav * t * t;
}

/**
 * Starts a qinggong jump toward a point (qinggongTarget), for Focus that grows with each in a chain (RT_QINGGONG.focus,
 * grow; a chain ends `rest` seconds on the ground). It crouches `crouch` seconds first, unless it chains off a
 * landing. False if there is nowhere to land, or not the Focus.
 */
function startQinggong(
  fight: RtFight,
  g: RtGround,
  f: RtFighter,
  x: number,
  y: number,
  chained: boolean,
): boolean {
  if (f.dash || f.flying || f.stagger > 0 || f.gathering > 0 || !f.alive) return false;
  const Q = RT_QINGGONG;
  const to = qinggongTarget(fight, f, x, y);
  if (!to) return false;
  const chain = chained || f.qgRest <= Q.rest ? f.qgChain : 0;
  const cost = Q.focus * Q.grow ** chain;
  if (f.focus + cost > 1 + 1e-9) return false;
  f.focus += cost;
  f.focusSpent += cost;
  if (fight.feel.focusLoop) f.focusPause = RT_FOCUS.pause;
  f.qgChain = chain + 1;
  f.hop = {
    x0: f.x,
    y0: f.y,
    z0: f.z,
    x1: to.x,
    y1: to.y,
    z1: to.z,
    top: Math.max(f.z, to.z) + to.lift,
    seconds: to.seconds,
    t: chained ? 0 : -Q.crouch,
  };
  f.vx = f.vy = 0;
  f.lunge = null;
  f.hops++;
  if (chained) liftOff(g, f);
  return true;
}

/** The feet leave the ground: in the air, a jump's dust and its small shock. */
function liftOff(g: RtGround, f: RtFighter) {
  f.air = true;
  f.leaping = true;
  f.stepOff = false;
  f.fallFrom = f.z;
  g.events.push({ kind: 'jump', fighter: f.index, qinggong: true });
}

/**
 * Carries a qinggong jump on (RtFighter.hop): crouched still a moment, then along at an even speed on its arc,
 * landing exactly where it was sent with none of a fall's hurt, keeping its way on as a run; a press during it leaves
 * again as it lands. Hurled mid-jump, it falls from there. True while it carries (and on the step it lands).
 */
function hopStep(fight: RtFight, g: RtGround, f: RtFighter, c: RtControls, dt: number): boolean {
  const h = f.hop!;
  const grav = RT_GROUND.gravity * f.reach;
  const T = h.seconds;
  const vz0 = Math.sqrt(2 * grav * (h.top - h.z0));
  if (f.kx !== 0 || f.ky !== 0) {
    // (knocked out of it: it falls from where it was, with the way it was rising or falling)
    f.vz = h.t > 0 ? vz0 - grav * h.t : 0;
    f.hop = null;
    f.qgNext = false;
    f.air = true;
    f.leaping = false;
    f.fallFrom = Math.max(f.fallFrom, f.z);
    return false;
  }
  if (h.t < 0) {
    // (the crouch: still on the ground)
    h.t += dt;
    f.vx = f.vy = 0;
    if (h.t < 0) return true;
    liftOff(g, f);
  } else h.t += dt;
  const t = Math.min(T, h.t);
  const u = t / T;
  f.vx = (h.x1 - h.x0) / T;
  f.vy = (h.y1 - h.y0) / T;
  f.vz = vz0 - grav * t;
  f.x = h.x0 + (h.x1 - h.x0) * u;
  f.y = h.y0 + (h.y1 - h.y0) * u;
  f.z = arcZ(h.z0, h.top, grav, t);
  if (h.t < T) return true;
  // landed: on its spot, softly, its way kept as a run up to the feet's speed
  f.hop = null;
  f.air = false;
  f.leaping = false;
  f.vz = 0;
  f.z = groundAt(g, f.x, f.y);
  f.qgRest = 0;
  const sp = Math.hypot(f.vx, f.vy) || 1;
  const keep = Math.min(sp, RT_BODY.walk * RT_BODY.runTop * f.reach) / sp;
  f.vx *= keep;
  f.vy *= keep;
  g.events.push({
    kind: 'landed',
    fighter: f.index,
    drop: Math.max(0, h.top - f.z),
    damage: 0,
    qinggong: true,
  });
  if (f.qgNext) {
    f.qgNext = false;
    startQinggong(fight, g, f, c.jumpX ?? c.aimX, c.jumpY ?? c.aimY, true);
  }
  return true;
}

/**
 * Leaps (R5a, Jan: no wall run, "it just looks weird"): one arc to a point, lightness skill. The player's lands on
 * the aim, the AI's a leap's length along its feet; either as far as a leap reaches and as high as it rises
 * (RT_GROUND.leapRange, leapRise), for Focus by how high it climbs. A point too far is pulled in; ground too high
 * is leapt at anyway, and the face stops you.
 */
function startLeap(fight: RtFight, g: RtGround, f: RtFighter, c: RtControls) {
  if (f.air || f.dash || f.stagger > 0 || f.gathering > 0) return;
  const L = RT_GROUND.leap * f.reach;
  let dx = c.leapAlong ? c.moveX : c.aimX - f.x;
  let dy = c.leapAlong ? c.moveY : c.aimY - f.y;
  let dist = Math.hypot(dx, dy);
  if (c.leapAlong && dist < 0.1) {
    dx = c.aimX - f.x;
    dy = c.aimY - f.y;
    dist = Math.hypot(dx, dy);
  }
  if (dist < 1e-6) return;
  const most = RT_GROUND.leapRange * f.reach;
  const far = c.leapAlong ? L * RT_GROUND.leapAcross : Math.min(dist, most);
  const tx = f.x + (dx / dist) * far;
  const ty = f.y + (dy / dist) * far;
  const rise = Math.min(groundAt(g, tx, ty) - f.z, RT_GROUND.leapRise * L);
  const cost = RT_GROUND.leapFocus + RT_GROUND.leapClimb * Math.max(0, rise / L);
  if (f.focus + cost > 1 + 1e-9) return;
  f.focus += cost;
  f.focusSpent += cost;
  if (fight.feel.focusLoop) f.focusPause = RT_FOCUS.pause;
  // a ballistic arc: its top a little over the higher of its two ends, more the farther it goes
  const grav = RT_GROUND.gravity * f.reach;
  const apex = Math.max(0, rise) + L * (0.35 + 0.4 * (far / most));
  f.vz = Math.sqrt(2 * grav * apex);
  const down = Math.sqrt((2 * Math.max(0.01, apex - rise)) / grav);
  const airtime = f.vz / grav + down;
  f.vx = (tx - f.x) / airtime;
  f.vy = (ty - f.y) / airtime;
  f.air = true;
  f.leaping = true;
  f.hop = null;
  f.stepOff = false;
  f.fallFrom = f.z;
  f.lunge = null;
  f.leaps++;
  g.events.push({ kind: 'jump', fighter: f.index });
}

/**
 * Flight's one button: on the ground, or falling, it takes off; flying, it starts down. Not mid-dash, staggered or
 * gathering. Free for now (a placeholder for Jan's hands: its realm and its cost are the design's to set).
 */
function toggleFlight(g: RtGround, f: RtFighter) {
  if (f.flying) {
    f.flying = false;
    f.landing = true;
    f.braking = null;
    return;
  }
  if (f.dash || f.stagger > 0 || f.gathering > 0) return;
  f.flying = true;
  f.landing = false;
  f.leaping = false;
  // (it heads where it was going, or where it faces from a standstill)
  f.flyHead = Math.hypot(f.vx, f.vy) > 0.3 ? Math.atan2(f.vy, f.vx) : f.facing;
  f.flare = 0;
  if (!f.air) g.events.push({ kind: 'jump', fighter: f.index });
  f.air = true;
  f.hop = null;
  f.stepOff = false;
  f.fallFrom = f.z;
  f.lunge = null;
}

/** The way from angle `a` round to angle `b`, −π to π. */
function angleTo(a: number, b: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * A flyer's glide, one step (RT_GROUND.flyThrust and the rest): the keys turn its heading, no faster than its speed
 * allows, and push it along it; let go, it coasts; held against its way, it brakes, then turns and goes. Its way
 * follows its heading a little behind, so a turn slides wide.
 */
function glideStep(f: RtFighter, mx: number, my: number, top: number, dt: number) {
  const G = RT_GROUND;
  let sp = Math.hypot(f.vx, f.vy);
  let way = sp > 1e-4 ? Math.atan2(f.vy, f.vx) : f.flyHead;
  const push = Math.min(1, Math.hypot(mx, my));
  let flare = 0;
  f.braking = null;
  if (push > 0.1) {
    const want = Math.atan2(my, mx);
    const slow = sp < top * G.flySnap;
    if (!slow && Math.abs(angleTo(way, want)) > G.flyBack) {
      // held against its way: it brakes in a straight line (no turning: the heading stays on its way), facing where
      // it will go, then sets off from still
      sp = Math.max(0, sp - (top / G.flyBrake) * dt);
      f.flyHead = way;
      f.braking = want;
      flare = 1;
    } else {
      // (slow, it pivots: heading and way swing straight to the keys; fast, it carves)
      if (slow) f.flyHead = way = want;
      else {
        const most = ((G.flyTurn * f.reach) / sp) * dt;
        f.flyHead += Math.max(-most, Math.min(most, angleTo(f.flyHead, want)));
      }
      const goal = top * push;
      if (sp < goal) {
        // building: quick off the mark, still gaining near the top (top · tanh(t ÷ flyThrust))
        const u = sp / goal;
        sp = Math.min(goal, sp + (goal / G.flyThrust) * Math.max(0.05, 1 - u * u) * dt);
        flare = -0.6;
      } else sp *= Math.exp(-dt / G.flyCoast);
    }
  } else sp *= Math.exp(-dt / G.flyCoast);
  // its way comes round to its heading a little behind (the slide)
  way += angleTo(way, f.flyHead) * (1 - Math.exp(-dt / G.flyDrift));
  f.vx = Math.cos(way) * sp;
  f.vy = Math.sin(way) * sp;
  f.flare += (flare - f.flare) * (1 - Math.exp(-dt * 4));
}

/** The top of the tallest thing standing at a point (a trunk, a boulder), or −∞ where none stands. */
function thingTop(g: RtGround, x: number, y: number): number {
  let top = -Infinity;
  for (const t of g.things) {
    if (t.stand || (t.state !== 'whole' && t.state !== 'lean')) continue;
    const r = t.w / 2 + RT_BODY.radius;
    const dx = x - t.x;
    const dy = y - t.y;
    if (dx * dx + dy * dy < r * r) top = Math.max(top, t.base + t.h);
  }
  return top;
}

/**
 * A flying fighter's height, one step: it eases toward its hover over the highest ground under it and a little way
 * along its course (so a wall ahead lifts it before it meets it), no faster than flyClimb; landing, toward the
 * ground under it, where it touches down unhurt.
 */
function flightStep(g: RtGround, f: RtFighter, dt: number) {
  const G = RT_GROUND;
  const h = groundAt(g, f.x, f.y);
  let want = h;
  const sp = Math.hypot(f.vx, f.vy);
  // (fast, it pulls up harder)
  const most = G.flyClimb * f.reach + (f.flying ? sp * G.flyPull : 0);
  /** The climb what is coming needs (m/s), flying at speed. */
  let need = -Infinity;
  if (f.flying) {
    const hover =
      G.flyHover * f.reach +
      // (a glider trades speed for height: up as it brakes, down as it thrusts)
      f.flare * G.flyFlare * f.reach;
    want = h + hover;
    if (sp > 0.3) {
      // what is coming: the ground and the things on it down three lanes ahead, each a height it must be over by
      // the time it is there; it climbs as fast as the hardest of them asks (a little early, for its climb's own
      // ease), so it rises before a tall face rather than meeting it
      const ux = f.vx / sp;
      const uy = f.vy / sp;
      const far = Math.max(G.flyLookLeast * f.reach, sp * G.flyLook);
      const side = RT_BODY.radius * 1.5;
      for (let k = 1; k <= G.flySamples; k++) {
        const d = (far * k) / G.flySamples;
        const t = d / sp;
        for (const lane of [-1, 0, 1]) {
          const x = f.x + ux * d - uy * side * lane;
          const y = f.y + uy * d + ux * side * lane;
          const top = Math.max(groundAt(g, x, y), thingTop(g, x, y));
          need = Math.max(need, (top + hover - f.z) / Math.max(0.05, t - G.flyEarly));
        }
      }
    }
    // against a face it couldn't see coming (it had stopped): up it
    if (f.rise > 0) want = Math.max(want, f.z + f.rise + G.flyHover * f.reach);
  }
  const vz = Math.max(-most, Math.min(most, Math.max((want - f.z) * G.flyEase, need)));
  f.vz += (vz - f.vz) * (1 - Math.exp(-dt * 10));
  f.z = Math.max(h, f.z + f.vz * dt);
  f.fallFrom = f.z;
  if (f.landing && f.z <= h + 0.03) {
    f.z = h;
    f.vz = 0;
    f.air = false;
    f.landing = false;
    g.events.push({ kind: 'landed', fighter: f.index, drop: 0, damage: 0 });
  }
}

/** In the air, one step of the fighter's own: gravity, and the landing, which hurts by the drop (RT_GROUND.fall). */
function airStep(fight: RtFight, g: RtGround, f: RtFighter, dt: number) {
  if (f.flying || f.landing) {
    flightStep(g, f, dt);
    return;
  }
  f.vz -= RT_GROUND.gravity * f.reach * dt;
  f.z += f.vz * dt;
  f.fallFrom = Math.max(f.fallFrom, f.z);
  const h = groundAt(g, f.x, f.y);
  if (f.z > h) return;
  f.z = h;
  f.air = false;
  f.leaping = false;
  f.vz = 0;
  // (a leap's landing checks its drift; walked off a ledge, the run carries on: R5.10.13)
  if (!f.stepOff) {
    f.vx *= 0.3;
    f.vy *= 0.3;
  }
  f.stepOff = false;
  const drop = f.fallFrom - h;
  const past = drop / (RT_GROUND.leap * f.reach) - RT_GROUND.fallSafe;
  let dealt = 0;
  if (past > 0) {
    dealt = hurtBody(fight, f, Math.min(RT_GROUND.fallMost, RT_GROUND.fallHurt * past) * f.hpMax);
    f.falls++;
    // a fall that hurts marks the ground it lands on
    g.events.push({ kind: 'scar', x: f.x, y: f.y, r: RT_BODY.radius * 2.5 * Math.sqrt(f.reach) });
  }
  g.events.push({ kind: 'landed', fighter: f.index, drop, damage: dealt });
}

/** Hurt with no one dealing it (a fall): through the Shield, then Vitality. */
function hurtBody(fight: RtFight, f: RtFighter, amount: number): number {
  const toShield = Math.min(f.shield, amount);
  f.shield -= toShield;
  f.hp -= amount - toShield;
  f.taken += amount;
  f.unhurt = 0;
  if (f.hp <= 0) {
    f.hp = 0;
    f.alive = false;
    f.cast = f.cast2 = null;
    f.buffer = null;
    fight.events.push({ kind: 'fall', fighter: f.index });
  }
  return amount;
}

/** Hurled into a thing: it takes the blow (by whoever hurled you); if it holds, you stop against it. */
function knockInto(fight: RtFight, g: RtGround, f: RtFighter) {
  if (g.dress.length) flattenDress(g, f.x, f.y, RT_BODY.radius, f.z + RT_GROUND.chest * 0.5, Math.atan2(f.ky, f.kx));
  const t = thingHit(g, f.x, f.y, f.z + RT_GROUND.chest * 0.5, RT_BODY.radius);
  if (!t || t.state !== 'whole') return;
  const by = fight.fighters[f.kBy] ?? f;
  const speed = Math.hypot(f.kx, f.ky);
  const raw = (RT_GROUND.impact * speed * by.size) / f.reach;
  const left = hitThing(g, t, realmIndex(by.realm), raw, Math.atan2(f.ky, f.kx), by.index);
  slam(fight, f, raw, left);
  if (left < 0) f.kx = f.ky = 0;
  else {
    f.kx *= 0.5;
    f.ky *= 0.5;
  }
}

/** The ground's step: what leans falls, and what lands crushes those under it and lies where it fell. */
function stepGround(fight: RtFight, g: RtGround, dt: number) {
  stepFire(g, dt);
  for (const f of fight.fighters) if (f.alive && !f.fled) standInFire(fight, g, f, dt);
  for (const t of stepThings(g, dt)) {
    const by = fight.fighters[t.by];
    const raw = (RT_GROUND.crush * t.hpMax) / RT_GROUND.integrity;
    for (const f of fight.fighters) {
      if (!f.alive || f.fled || !underFall(t, f.x, f.y, RT_BODY.radius)) continue;
      if (f.z > t.base + t.w + RT_GROUND.tall) continue;
      if (by) {
        harm(fight, f, by, raw);
        knock(f, by, 1, -Math.sin(t.dir), Math.cos(t.dir));
      } else hurtBody(fight, f, raw);
    }
    // where it lands it scars the ground along its length
    for (let u = 0.1; u <= 1 && g.dress.length; u += 0.2)
      flattenDress(g, t.x + Math.cos(t.dir) * t.h * u, t.y + Math.sin(t.dir) * t.h * u, t.w + t.h * 0.1, t.base, t.dir);
    for (let u = 0.2; u <= 1; u += 0.27)
      g.events.push({ kind: 'scar', x: t.x + Math.cos(t.dir) * t.h * u, y: t.y + Math.sin(t.dir) * t.h * u, r: t.w });
    layDown(g, t, classSize);
  }
}

function settle(fight: RtFight) {
  if (fight.winner !== -1) return;
  const standing = new Set<number>();
  for (const f of fight.fighters) if (f.alive && !f.fled) standing.add(f.side);
  if (standing.size > 1) return;
  fight.winner = standing.size === 1 ? [...standing][0]! : null;
  fight.events.push({ kind: 'end', winner: fight.winner });
}

/**
 * One fixed step. controls[i] are fighter i's hands; an AI fighter's are written by the caller
 * (rtThink in ai.ts) before the step, so the rules never ask who is at the keys.
 */
export function stepFight(fight: RtFight, controls: readonly RtControls[], dt = RT_DT) {
  fight.events.length = 0;
  if (fight.ground) fight.ground.events.length = 0;
  if (fight.winner !== -1) return;
  fight.time += dt;
  fight.steps++;
  for (const f of fight.fighters) {
    if (!f.alive || f.fled) continue;
    stepFighter(fight, f, controls[f.index] ?? NONE, dt);
  }
  if (fight.ground) stepGround(fight, fight.ground, dt);
  separate(fight);
  stepBodies(fight, dt);
  clashes(fight);
  settle(fight);
}

const NONE = noControls();

/** The realm that sets the arena, for its name. */
export function arenaRealm(fight: RtFight): RealmId {
  let top = fight.fighters[0]!;
  for (const f of fight.fighters) if (f.size > top.size) top = f;
  return top.realm;
}

export const RT_REALM_CHOICES = REALMS.slice(0, 4).map((r) => ({
  id: r.id,
  name: r.name,
  stages: r.stages,
}));
