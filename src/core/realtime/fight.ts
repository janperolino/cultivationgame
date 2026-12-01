// The real-time fight's rules (plan.md, R0): fighters on a round arena, moved and cast by controls,
// stepped at a fixed 60 Hz. No React, no rendering, no network: the screen, the tests and
// `npm run sim -- realtime` all run this. Randomness rolls from a seed keyed by the fight and the
// fighter, so a seed and the same controls replay the same fight.
//
// The fight reads a white-kit sheet from the realm (design § Combat, Realms are sizes): HP and the
// qi shield ten times the size, the qi pool six times it, Attack and Defense the size. Aiming and
// dodging stand in for Accuracy and Evasion: what lands, lands. Protective qi holds as in the
// turn-based fights, so a realm gap is as hard here as there.
import { Rng, hashSeed } from '../rng.ts';
import {
  RT_ARTS,
  RT_ART_IDS,
  RT_BODY,
  RT_CLOCK,
  RT_KNOCK,
  RT_FOCUS,
  RT_SCALE,
  RT_BUFFER,
  RT_CLASH,
  RT_DODGE_FOCUS,
  RT_FEEL_R2,
  RT_POISE,
  RT_SHIELD,
  RT_GATHER,
  RT_LUNGE_SECONDS,
  type RtFeel,
  type RtArt,
  type RtArtId,
  type RtMap,
} from '../../content/realtime.ts';
import {
  REALMS,
  realm,
  realmIndex,
  realmSize,
  realmSpread,
  type RealmId,
} from '../../content/realms.ts';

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
}

/** One fighter's hands for a step: what the keys and mouse say, or what the AI decided. */
export interface RtControls {
  /** −1 to 1 each; normalised if longer than 1. */
  moveX: number;
  moveY: number;
  /** A point in the arena, in metres. */
  aimX: number;
  aimY: number;
  /** Pressed this step (R2 playtest, Jan: no holding; every art is a press). */
  cut: boolean;
  shard: boolean;
  ring: boolean;
  dash: boolean;
  /** Pressed this step: the left button, the basic of the technique you hold (R2b). */
  basic: boolean;
  /** Pressed this step: the slow-down on or off (RT_FOCUS). */
  slow: boolean;
  /** Pressed this step: gather the Shield (R2c, RT_GATHER), a rooted channel. */
  gather: boolean;
  /** The movement art `dash` uses (the player cycles them, RT_MOVES). */
  move: RtArtId;
  /**
   * The dash goes the way the fighter is moving, its full length, rather than to the aim (R2 playtest, Jan:
   * Space dodges along your feet so you keep aiming; a movement art cast from the hotbar goes to the cursor).
   * Standing still, it goes to the aim.
   */
  dashAlong: boolean;
}

export const noControls = (): RtControls => ({
  moveX: 0,
  moveY: 0,
  aimX: 0,
  aimY: 0,
  cut: false,
  shard: false,
  ring: false,
  dash: false,
  basic: false,
  slow: false,
  gather: false,
  move: 'water-escape',
  dashAlong: false,
});

export interface RtCast {
  art: RtArtId;
  /** Seconds since the windup began. */
  t: number;
  /** The windup's length. */
  windup: number;
  aimX: number;
  aimY: number;
  /** A basic swing (R2b): which swing of the art's string. */
  basic?: number;
  /** Linked as a finisher off the string's last swing (R2b): stronger. */
  linked?: boolean;
  /** Its aim has locked (R2c's commitment, RT_POISE.lockAt): it lands where the tell shows. */
  locked?: boolean;
}

export interface RtDash {
  /** Which movement art it is. */
  art: RtArtId;
  t: number;
  seconds: number;
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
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
  /** Seconds left on each art's cooldown, by RT_ART_IDS order. */
  cooldowns: number[];
  cast: RtCast | null;
  /** A second windup begun while `cast` winds up (R2b, simultaneous casting, paid from focus). */
  cast2: RtCast | null;
  /** Seconds of the fighter's own left in its recovery after a cast (R2b): no casting or dodging. */
  recover: number;
  /** A press that couldn't act yet, waiting up to RT_BUFFER of the fighter's seconds (R2b). */
  buffer: RtBuffered | null;
  /** The technique whose basic the left button plays (R2b), its next swing, and seconds since the last. */
  stance: RtArtId | null;
  combo: number;
  comboT: number;
  /** The art whose string just ended, open for a finisher until `linkT` passes its window (R2b). */
  link: RtArtId | null;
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
  /** The AI's memory: its strafe side, its next think and its reaction to a shard in flight. */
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
  /** Clashes its projectiles met: won, lost and even. */
  clashWon: number;
  clashLost: number;
  clashEven: number;
  /** Its windups broken off by a hit (R2c's poise), and times staggered (by poise or a clash of cuts). */
  broken: number;
  staggered: number;
  /** Times it began gathering the Shield (R2c). */
  gathers: number;
}

/** A buffered press: which art, how long it has waited, and for a dash, which way it goes. */
export interface RtBuffered {
  art: RtArtId;
  t: number;
  along: boolean;
  /** The basic, not the technique. */
  basic: boolean;
}

export interface RtShot {
  active: boolean;
  art: RtArtId;
  owner: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds it has flown, and how long it may. */
  t: number;
  life: number;
  radius: number;
  power: number;
  /** A crescent's sweep: its seeded tilt and bend, its reach, and the fighters it already cut. */
  tilt: number;
  bend: number;
  reach: number;
  cut: Set<number>;
  /** A basic swing (R2b): it lands no status. */
  basic: boolean;
}

/**
 * A Kindling Ring rune (R1, homing): flung out from its caster to rest on the ring, it hangs there riding
 * along with them, then turns and homes into its foe and erupts where it strikes or burns out.
 */
export interface RtRune {
  active: boolean;
  owner: number;
  /** Where it is, in metres. */
  x: number;
  y: number;
  /** Seconds since it was flung. */
  t: number;
  /** Its angle round the caster (radians), how far out it is, its fling speed and when it turns to home. */
  a: number;
  d: number;
  v: number;
  go: number;
  homing: boolean;
  /** Homing: its heading (radians), its speed, seconds since it turned, and the fighter it hunts. */
  head: number;
  spd: number;
  age: number;
  target: number;
  /**
   * Within `commit` metres of its foe it stops turning and flies on straight (R2 playtest: dodgeable); a dodge
   * by its foe breaks its lock the same way (R2b).
   */
  committed: boolean;
  /** It has shown its tell, the moment before it turns (R2b). */
  told: boolean;
  radius: number;
  power: number;
  popped: boolean;
}

export type RtEvent =
  | { kind: 'windup'; fighter: number; art: RtArtId }
  | {
      kind: 'release';
      fighter: number;
      art: RtArtId;
      x: number;
      y: number;
      angle: number;
      shot: number;
      hold: number;
    }
  | {
      kind: 'hit';
      fighter: number;
      by: number;
      art: RtArtId;
      x: number;
      y: number;
      angle: number;
      damage: number;
      held: boolean;
    }
  | { kind: 'pop'; rune: number; x: number; y: number }
  /** Two opposing projectiles met (R2b, RT_CLASH); `broke` is the art that was destroyed, or both. */
  | { kind: 'clash'; x: number; y: number; broke: RtArtId; both: boolean; stagger?: boolean }
  /** A rune about to turn on its mark (R2b's tell). */
  | { kind: 'tell'; rune: number; target: number }
  | { kind: 'dash'; fighter: number }
  /** A windup broken off by a dodge (an art that can't be cast on the move); its qi is spent. */
  | { kind: 'cancel'; fighter: number; art: RtArtId }
  /** A windup broken off by a heavy hit or an even clash of cuts (R2c); its qi and focus are spent. */
  | { kind: 'break'; fighter: number; art: RtArtId }
  /** A fighter staggered (R2c): by poise, or a clash of two cuts. */
  | { kind: 'stagger'; fighter: number; seconds: number }
  /** Gathering the Shield (R2c): begun, finished, ended early by a press, or broken by a hit. */
  | { kind: 'gather'; fighter: number; state: 'start' | 'done' | 'ended' | 'broken' }
  /** A windup's aim locked (R2c): it will land along `angle`, in `left` of its fighter's seconds. */
  | { kind: 'lock'; fighter: number; art: RtArtId; angle: number; left: number }
  /** A form linked as a finisher off its string (R2b). */
  | { kind: 'link'; fighter: number; art: RtArtId }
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
  shots: RtShot[];
  runes: RtRune[];
  /** What happened in the last step, for the screen's effects and sounds; cleared each step. */
  events: RtEvent[];
  /** The winning side once the fight is over; −1 while it runs; null when no side wins (all fled). */
  winner: number | null | -1;
  /** R2b's switches (RtFeel); R2 as it was when all are off. */
  feel: RtFeel;
}

const ART_INDEX = new Map(RT_ART_IDS.map((id, i) => [id, i]));
const artIndex = (id: RtArtId) => ART_INDEX.get(id)!;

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

/** The arena's radius in metres, set by the strongest fighter. */
export function rtArenaRadius(sizes: readonly number[]): number {
  const top = Math.max(10, ...sizes);
  return RT_SCALE.arenaBase * (top / 10) ** RT_SCALE.arena;
}

/** An art's numbers for a fighter's mastery. */
export function rtArtFor(art: RtArt, mastery: number, feel: RtFeel = RT_FEEL_R2) {
  const m = Math.min(Math.max(mastery, 0), 1);
  // A dodge by its length (R2b's switch): the same share of the bar at every realm, since the realm sets only
  // how far that length carries you.
  const focus =
    art.kind === 'dash' && feel.dodgeByDistance
      ? RT_DODGE_FOCUS.base + RT_DODGE_FOCUS.perMetre * art.range
      : art.focus;
  return {
    cooldown: art.cooldown * (1 + art.mastery.cooldown * m),
    windup: (feel.fast ? (art.windupFast ?? art.windup) : art.windup) * (1 + art.mastery.windup * m),
    power: art.power * (1 + art.mastery.power * m),
    focus: focus * (1 + art.mastery.focus * m),
    recovery: feel.recovery && !art.onTheMove ? (art.recovery ?? 0) : 0,
  };
}

/** Can the fighter pay this art now (qi, and focus with `extra` on top)? */
export function rtCanAfford(fight: RtFight, f: RtFighter, id: RtArtId, extra = 0): boolean {
  const art = RT_ARTS[id];
  return (
    f.qi >= art.qi * f.qiMax &&
    f.focus + rtArtFor(art, f.mastery, fight.feel).focus + extra <= 1 + 1e-9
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
): RtFight {
  const fighters = specs.map((s, index): RtFighter => {
    const size = rtSize(s.realm, s.stage);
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
      cooldowns: RT_ART_IDS.map(() => 0),
      cast: null,
      cast2: null,
      recover: 0,
      buffer: null,
      stance: 'crescent',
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
    };
  });
  // Face each fighter toward the nearest foe to start.
  for (const f of fighters) {
    const foe = nearestFoe(fighters, f);
    if (foe) f.facing = Math.atan2(foe.y - f.y, foe.x - f.x);
  }
  return {
    seed,
    map,
    time: 0,
    steps: 0,
    radius: rtArenaRadius(fighters.map((f) => f.size)),
    fighters,
    shots: [],
    runes: [],
    events: [],
    winner: -1,
    feel: { ...feel },
  };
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
  }[],
): RtFighterSpec[] {
  const sizes = sides.map((s) => rtSize(s.realm, s.stage));
  const radius = rtArenaRadius(sizes);
  const specs: RtFighterSpec[] = [];
  sides.forEach((side, si) => {
    const dir = si === 0 ? -1 : 1;
    const cols = Math.ceil(Math.sqrt(side.count));
    for (let k = 0; k < side.count; k++) {
      const row = Math.floor(k / cols);
      const col = k % cols;
      const spread = Math.min(radius * 0.5, 3 * cols);
      specs.push({
        id: `s${si}-${k}`,
        name: si === 0 ? (k === 0 ? 'You' : `Ally ${k}`) : `Foe ${k + 1}`,
        side: si,
        realm: side.realm,
        stage: side.stage,
        mastery: side.mastery,
        ...(side.skill !== undefined ? { skill: side.skill } : {}),
        ai: side.ai || k > 0,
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
 * art's own), so a dodge's start and end can be hit and Mountain Leap can be hit as it lands.
 */
export function rtUntouchable(fight: RtFight, f: RtFighter): boolean {
  const d = f.dash;
  if (!d) return false;
  if (!fight.feel.commit) return true;
  const [a, b] = RT_ARTS[d.art].dash!.safe ?? RT_POISE.safe;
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
    if (cast && !RT_ARTS[cast.art].onTheMove) {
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
}

/** Pays an art's qi and focus, or neither: false when the pool is short or the focus would overfill. */
function spendQi(fight: RtFight, f: RtFighter, art: RtArt, extra = 0): boolean {
  const cost = art.qi * f.qiMax;
  const focus = rtArtFor(art, f.mastery, fight.feel).focus + extra;
  if (f.qi < cost || f.focus + focus > 1 + 1e-9) return false;
  f.qi -= cost;
  f.focus += focus;
  f.focusSpent += focus;
  if (fight.feel.focusLoop) f.focusPause = RT_FOCUS.pause;
  return true;
}

function obtainShot(fight: RtFight): number {
  for (let i = 0; i < fight.shots.length; i++) if (!fight.shots[i]!.active) return i;
  fight.shots.push({
    active: false,
    art: 'ice-shard',
    owner: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    t: 0,
    life: 0,
    radius: 0,
    power: 0,
    tilt: 0,
    bend: 0,
    reach: 0,
    cut: new Set(),
    basic: false,
  });
  return fight.shots.length - 1;
}

function obtainRune(fight: RtFight): number {
  for (let i = 0; i < fight.runes.length; i++) if (!fight.runes[i]!.active) return i;
  fight.runes.push({
    active: false,
    owner: 0,
    x: 0,
    y: 0,
    t: 0,
    a: 0,
    d: 0,
    v: 0,
    go: 0,
    homing: false,
    committed: false,
    told: false,
    head: 0,
    spd: 0,
    age: 0,
    target: -1,
    radius: 0,
    power: 0,
    popped: false,
  });
  return fight.runes.length - 1;
}

/**
 * Starts an art's windup, or the dash at once. False when it is cooling, too dear or the hands are busy:
 * recovering from a cast, mid-dodge for an art that can't be cast on the move, or two windups already going.
 * An art begun while another winds up is cast beside it (R2b, simultaneous casting), paying RT_FOCUS.simul
 * more of the bar.
 */
function begin(fight: RtFight, f: RtFighter, id: RtArtId, c: RtControls, along: boolean): boolean {
  const art = RT_ARTS[id];
  if (f.recover > 0 || f.stagger > 0 || f.cooldowns[artIndex(id)]! > 0) return false;
  if (f.dash && !art.onTheMove) return false;
  if (art.kind === 'dash') {
    // R2c's commitment: past the first half of a windup that can't be cast on the move, the dodge waits for it.
    if (fight.feel.commit)
      for (const cast of [f.cast, f.cast2])
        if (cast && !RT_ARTS[cast.art].onTheMove && cast.t >= RT_POISE.dodgeUntil * cast.windup)
          return false;
    if (!spendQi(fight, f, art)) return false;
    // A dodge breaks off a windup, unless that art can be cast on the move (R2 playtest, Jan).
    for (const which of ['cast', 'cast2'] as const) {
      const cast = f[which];
      if (cast && !RT_ARTS[cast.art].onTheMove) {
        fight.events.push({ kind: 'cancel', fighter: f.index, art: cast.art });
        f[which] = null;
      }
    }
    if (!f.cast && f.cast2) {
      f.cast = f.cast2;
      f.cast2 = null;
    }
    startDash(fight, f, art, c, along);
    return true;
  }
  if (f.cast && (f.cast2 || f.cast.art === id)) return false;
  const extra = f.cast ? RT_FOCUS.simul : 0;
  if (!spendQi(fight, f, art, extra)) return false;
  const tuned = rtArtFor(art, f.mastery, fight.feel);
  // Pressed in time off its string's last swing, a finisher links (R2b).
  const linked = !!art.finisher && f.link === id;
  const windup = tuned.windup * (linked ? art.finisher!.windup : 1);
  const cast: RtCast = { art: id, t: 0, windup, aimX: c.aimX, aimY: c.aimY, linked };
  if (linked) {
    f.link = null;
    fight.events.push({ kind: 'link', fighter: f.index, art: id });
  }
  if (f.cast) f.cast2 = cast;
  else f.cast = cast;
  fight.events.push({ kind: 'windup', fighter: f.index, art: id });
  return true;
}

function startDash(fight: RtFight, f: RtFighter, art: RtArt, c: RtControls, dashAlong: boolean) {
  const along = dashAlong && Math.hypot(c.moveX, c.moveY) > 0.1;
  const dx = along ? c.moveX : c.aimX - f.x;
  const dy = along ? c.moveY : c.aimY - f.y;
  const len = Math.hypot(dx, dy) || 1;
  const reach = along ? art.range * f.reach : Math.min(len, art.range * f.reach);
  const ux = dx / len;
  const uy = dy / len;
  // Bend toward the side the fighter was moving, or a seeded side from a stand.
  const side = ux * c.moveY - uy * c.moveX;
  const sign = Math.abs(side) > 0.2 ? Math.sign(side) : f.rng.next() < 0.5 ? -1 : 1;
  const bend = sign * reach * (art.dash!.bend ?? 0.3 + f.rng.next() * 0.15);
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
    t: 0,
    seconds: art.dash!.seconds,
    x0: f.x,
    y0: f.y,
    cx: f.x + ux * reach * 0.5 - uy * bend,
    cy: f.y + uy * reach * 0.5 + ux * bend,
    x1,
    y1,
  };
  f.cooldowns[artIndex(art.id)] = rtArtFor(art, f.mastery, fight.feel).cooldown;
  f.casts++;
  f.dodges++;
  f.lunge = null;
  fight.events.push({ kind: 'dash', fighter: f.index });
  // A dodge breaks the lock of every rune hunting the dodger that is homing or showing its tell (R2b, fair
  // homing): they fly on straight. The runes still resting, untold, keep their mark. R2c turns it off (Jan: too
  // good); the counters are speed, a sidestep as a rune commits and cutting runes far out.
  if (fight.feel.dodgeBreaksLock)
    for (const r of fight.runes)
      if (r.active && (r.homing || r.told) && r.target === f.index) r.committed = true;
}

function release(fight: RtFight, f: RtFighter, cast: RtCast) {
  const art = RT_ARTS[cast.art];
  const tuned = rtArtFor(art, f.mastery, fight.feel);
  const angle = Math.atan2(cast.aimY - f.y, cast.aimX - f.x);
  f.facing = angle;
  if (f.cast === cast) {
    f.cast = f.cast2;
    f.cast2 = null;
  } else f.cast2 = null;
  // A basic swing flies by its own numbers, starts no cooldown and moves the string on (R2b).
  const swing = cast.basic !== undefined ? art.basic!.swings[cast.basic]! : null;
  const m = Math.min(Math.max(f.mastery, 0), 1);
  const shape = swing ?? art;
  const power = swing
    ? swing.power * (1 + art.mastery.power * m)
    : tuned.power * (cast.linked ? art.finisher!.power : 1);
  if (swing) {
    f.recover = Math.max(f.recover, swing.recovery);
    // R2c's lunge: the swing steps you along its aim.
    if (fight.feel.lunge && swing.step) {
      const left = swing.step * f.reach;
      f.lunge = { ux: Math.cos(angle), uy: Math.sin(angle), left, v: left / RT_LUNGE_SECONDS };
    }
    f.combo = (cast.basic! + 1) % art.basic!.swings.length;
    f.comboT = 0;
    // The string's last swing opens the finisher's window.
    if (f.combo === 0 && art.finisher) {
      f.link = art.id;
      f.linkT = 0;
    }
  } else {
    f.recover = Math.max(f.recover, tuned.recovery);
    f.cooldowns[artIndex(art.id)] = tuned.cooldown;
  }
  f.casts++;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  if (art.kind === 'bolt') {
    const i = obtainShot(fight);
    const s = fight.shots[i]!;
    const speed = shape.speed * f.reach;
    Object.assign(s, {
      active: true,
      art: art.id,
      owner: f.index,
      x: f.x + ux * (RT_BODY.radius + 0.6),
      y: f.y + uy * (RT_BODY.radius + 0.6),
      vx: ux * speed,
      vy: uy * speed,
      t: 0,
      life: (shape.range * f.reach) / speed,
      // R2b's bolt grew its hit area with √reach while its look grew with the full reach; R2c matches them.
      radius: shape.radius * (fight.feel.trueAreas ? f.reach : Math.sqrt(f.reach)),
      power,
      tilt: 0,
      bend: 0,
      reach: 0,
      basic: !!swing,
    });
    s.cut.clear();
    fight.events.push({
      kind: 'release',
      fighter: f.index,
      art: art.id,
      x: s.x,
      y: s.y,
      angle,
      shot: i,
      hold: 0,
    });
  } else if (art.kind === 'crescent') {
    const reach = shape.range * f.reach;
    const speed = shape.speed * f.reach;
    const i = obtainShot(fight);
    const s = fight.shots[i]!;
    Object.assign(s, {
      active: true,
      art: art.id,
      owner: f.index,
      x: f.x + ux * RT_BODY.radius,
      y: f.y + uy * RT_BODY.radius,
      vx: ux * speed,
      vy: uy * speed,
      t: 0,
      life: reach / speed,
      radius: shape.radius * f.reach,
      power,
      // Seeded per swing: tilt off the aim and how hard it bows (never alike twice); a basic's tilt is its
      // swing's (a left cut, a right cut, a thrust), roughened a little.
      tilt: swing ? (swing.tilt ?? 0) + (f.rng.next() - 0.5) * 0.15 : (f.rng.next() - 0.5) * 0.5,
      bend: swing && swing.tilt === 0 ? 0.15 : 0.6 + f.rng.next() * 0.5,
      reach,
      basic: !!swing,
    });
    s.cut.clear();
    fight.events.push({
      kind: 'release',
      fighter: f.index,
      art: art.id,
      x: s.x,
      y: s.y,
      angle,
      shot: i,
      hold: 0,
    });
  } else if (art.kind === 'ring') {
    // The Studio's Kindling Ring: flung out evenly with a little scatter, slowing hard (a drag of 4.2/s) so
    // each comes to rest on the ring just as its turn to home comes; the foes in reach are shared out among
    // the runes, the nearest first.
    const r = art.ring!;
    const foes = ringFoes(fight, f, art.range * f.reach * 1.3, cast.aimX, cast.aimY);
    const step = (Math.PI * 2) / r.runes;
    const start = angle + f.rng.next() * step;
    const jitter = (14 * Math.PI) / 180;
    for (let k = 0; k < r.runes; k++) {
      const a = start + k * step + (f.rng.next() * 2 - 1) * jitter;
      const want = r.dist * f.reach * (0.95 + f.rng.next() * 0.1);
      const go = r.spread + k * r.stagger + f.rng.next() * 0.05;
      const i = obtainRune(fight);
      Object.assign(fight.runes[i]!, {
        active: true,
        owner: f.index,
        x: f.x,
        y: f.y,
        t: 0,
        a,
        d: 0,
        v: (want * RUNE_DRAG) / (1 - Math.exp(-RUNE_DRAG * go)),
        go,
        homing: false,
        committed: false,
        told: false,
        head: a,
        spd: 0,
        age: 0,
        target: foes.length ? foes[k % foes.length]!.index : -1,
        radius: art.radius * f.reach,
        power: tuned.power,
        popped: false,
      });
    }
    fight.events.push({
      kind: 'release',
      fighter: f.index,
      art: art.id,
      x: f.x,
      y: f.y,
      angle,
      shot: -1,
      hold: 0,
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
  for (let i = 0; i < f.cooldowns.length; i++) f.cooldowns[i] = Math.max(0, f.cooldowns[i]! - dt);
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
  const held = f.stance ? RT_ARTS[f.stance].basic : undefined;
  if (held && f.comboT > held.window + (f.recover > 0 ? f.recover : 0)) f.combo = 0;
  if (f.link) {
    f.linkT += dt;
    const w = RT_ARTS[f.link].basic?.window ?? 0;
    if (f.linkT > w + (f.recover > 0 ? f.recover : 0)) f.link = null;
  }
  f.qi = Math.min(f.qiMax, f.qi + RT_BODY.qiRegen * f.qiMax * dt);
  if (f.gathering > 0) gatherStep(fight, f, dt);
  if (f.chillT > 0) f.chillT -= dt;
  if (f.burnT > 0) {
    f.burnT -= dt;
    const by = fight.fighters[f.burnBy];
    if (by) harmBurn(fight, f, by, f.burnRate * dt);
    if (!f.alive) return;
  }

  // The dash carries the fighter along its curve; nothing else moves them meanwhile.
  if (f.dash) {
    const d = f.dash;
    d.t += dt;
    const u = Math.min(1, d.t / d.seconds);
    // Ease in and out: the flow gathers, runs and settles.
    const e = u * u * (3 - 2 * u);
    const a = 1 - e;
    const nx = a * a * d.x0 + 2 * a * e * d.cx + e * e * d.x1;
    const ny = a * a * d.y0 + 2 * a * e * d.cy + e * e * d.y1;
    f.vx = (nx - f.x) / dt;
    f.vy = (ny - f.y) / dt;
    f.x = nx;
    f.y = ny;
    if (u >= 1) {
      const art = RT_ARTS[d.art];
      f.dash = null;
      if (art.dash!.land) land(fight, f, art);
      // Carry a little of the flow out, so it doesn't stop dead.
      f.vx *= 0.35;
      f.vy *= 0.35;
    }
    f.kx = f.ky = 0;
    casting(fight, f, c, dt);
    return;
  }

  // Facing follows the aim, unless a windup's aim has locked (R2c).
  if (f.cast?.locked) f.facing = Math.atan2(f.cast.aimY - f.y, f.cast.aimX - f.x);
  else {
    if (f.cast) aimCast(fight, f, f.cast, c);
    f.facing = Math.atan2(c.aimY - f.y, c.aimX - f.x);
  }

  // Move: toward the wanted velocity, slowed by a windup and a chill.
  let mx = c.moveX;
  let my = c.moveY;
  const ml = Math.hypot(mx, my);
  if (ml > 1) {
    mx /= ml;
    my /= ml;
  }
  const slow =
    (f.cast || f.recover > 0 ? 0.55 : 1) *
    (f.chillT > 0 ? 1 - f.chillSlow : 1) *
    (f.stagger > 0 ? RT_POISE.staggerFeet : 1) *
    (f.gathering > 0 ? 0 : 1);
  const fast = fight.feel.fast;
  const top = (fast ? RT_BODY.walkFast : RT_BODY.walk) * f.reach ** fight.feel.walkReach * slow;
  const k = Math.min(1, dt / (fast ? RT_BODY.accelFast : RT_BODY.accel));
  f.vx += (mx * top - f.vx) * k;
  f.vy += (my * top - f.vy) * k;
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
    const d = Math.hypot(f.x, f.y);
    if (knocked && d > fight.radius) {
      f.x *= fight.radius / d;
      f.y *= fight.radius / d;
      f.kx = f.ky = 0;
    }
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
 * buffer (R2b) and fires on the first step it can; a new press takes its place. While dodging only the arts
 * cast on the move start or carry on (R2 playtest, Jan; what decides it is the combat overhaul's).
 */
function casting(fight: RtFight, f: RtFighter, c: RtControls, dt: number) {
  const press = (art: RtArtId, along: boolean, basic = false) => {
    // Pressing a technique with a basic form makes it the left button's (R2b), whether or not it casts now.
    if (!basic && RT_ARTS[art].basic && f.stance !== art) {
      f.stance = art;
      f.combo = 0;
    }
    const ok = basic ? beginBasic(fight, f, c) : begin(fight, f, art, c, along);
    f.buffer = ok ? null : { art, t: 0, along, basic };
  };
  const waiting = f.buffer;
  if (waiting) {
    waiting.t += dt;
    if (waiting.t > RT_BUFFER) f.buffer = null;
    else if (
      waiting.basic ? beginBasic(fight, f, c) : begin(fight, f, waiting.art, c, waiting.along)
    )
      f.buffer = null;
  }
  // any art or dodge pressed ends a gathering early (R2c, RT_GATHER)
  if (f.gathering > 0 && (c.dash || c.shard || c.ring || c.cut || c.basic)) {
    f.gathering = 0;
    fight.events.push({ kind: 'gather', fighter: f.index, state: 'ended' });
  }
  if (c.gather) beginGather(fight, f);
  if (c.dash && RT_ARTS[c.move].kind === 'dash') press(c.move, c.dashAlong);
  if (c.shard) press('ice-shard', false);
  if (c.ring) press('kindling-ring', false);
  if (c.cut) press('crescent', false);
  if (c.basic && f.stance) press(f.stance, false, true);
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
  // (a ring's runes don't fly along its aim, so it shows none)
  if (cast.basic === undefined && RT_ARTS[cast.art].kind !== 'ring')
    fight.events.push({
      kind: 'lock',
      fighter: f.index,
      art: cast.art,
      angle: Math.atan2(cast.aimY - f.y, cast.aimX - f.x),
      left: cast.windup - cast.t,
    });
}

/**
 * Starts the next swing of the held technique's basic string (R2b): free hands only (no windup going, no
 * recovery, not mid-dodge unless the art casts on the move); no qi, focus or cooldown.
 */
function beginBasic(fight: RtFight, f: RtFighter, c: RtControls): boolean {
  const id = f.stance;
  const art = id ? RT_ARTS[id] : null;
  if (!id || !art?.basic || f.cast || f.recover > 0 || f.stagger > 0 || (f.dash && !art.onTheMove))
    return false;
  // A ranged basic costs a little qi (Jan); the melee's is free.
  const qi = (art.basic.qi ?? 0) * f.qiMax;
  if (f.qi < qi) return false;
  f.qi -= qi;
  const k = f.combo % art.basic.swings.length;
  const swing = art.basic.swings[k]!;
  f.cast = { art: id, t: 0, windup: swing.windup, aimX: c.aimX, aimY: c.aimY, basic: k };
  fight.events.push({ kind: 'windup', fighter: f.index, art: id });
  return true;
}

/** A landing (Mountain Leap): every foe within the blast is struck and shoved out from it. */
function land(fight: RtFight, f: RtFighter, art: RtArt) {
  const power = rtArtFor(art, f.mastery).power;
  const rr = art.radius * f.reach + RT_BODY.radius;
  for (const o of fight.fighters) {
    if (o.side === f.side || !o.alive || o.fled || rtUntouchable(fight, o)) continue;
    const dx = o.x - f.x;
    const dy = o.y - f.y;
    if (dx * dx + dy * dy > rr * rr) continue;
    const dealt = harm(fight, o, f, power * f.size);
    f.hits++;
    knock(o, f, power, dx, dy);
    const d = Math.hypot(dx, dy) || 1;
    fight.events.push({
      kind: 'hit',
      fighter: o.index,
      by: f.index,
      art: art.id,
      x: o.x - (dx / d) * RT_BODY.radius,
      y: o.y - (dy / d) * RT_BODY.radius,
      angle: Math.atan2(dy, dx),
      damage: dealt,
      held: false,
    });
  }
}

function harmBurn(fight: RtFight, target: RtFighter, by: RtFighter, amount: number) {
  harm(fight, target, by, amount, true);
}

function landStatus(target: RtFighter, by: RtFighter, art: RtArt, dealt: number) {
  if (art.chill) {
    target.chillT = art.chill.seconds;
    target.chillSlow = art.chill.slow;
  }
  if (art.burn && dealt > 0) {
    // The burn's rate is in raw units: harm() applies Attack ÷ Defense and protective qi again.
    target.burnT = art.burn.seconds;
    target.burnRate = (art.power * by.size * art.burn.share) / art.burn.seconds;
    target.burnBy = by.index;
  }
}

function stepShots(fight: RtFight, worldDt: number) {
  for (const s of fight.shots) {
    if (!s.active) continue;
    // What a fighter throws flies on its clock (R2).
    const owner = fight.fighters[s.owner]!;
    const dt = worldDt * owner.tempo;
    s.t += dt;
    const art = RT_ARTS[s.art];
    if (art.kind === 'crescent') {
      // A crescent flies out and slows as its cut finishes.
      const u = s.t / s.life;
      const slow = 1 - 0.6 * u;
      s.x += s.vx * dt * slow;
      s.y += s.vy * dt * slow;
    } else {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    for (const f of fight.fighters) {
      if (f.side === owner.side || !f.alive || f.fled || rtUntouchable(fight, f)) continue;
      if (art.kind === 'crescent' && s.cut.has(f.index)) continue;
      const dx = f.x - s.x;
      const dy = f.y - s.y;
      const r = s.radius + RT_BODY.radius;
      if (dx * dx + dy * dy > r * r) continue;
      const dealt = harm(fight, f, owner, s.power * owner.size);
      owner.hits++;
      if (!s.basic) landStatus(f, owner, art, dealt);
      knock(f, owner, s.power, s.vx, s.vy);
      const angle = Math.atan2(s.vy, s.vx);
      fight.events.push({
        kind: 'hit',
        fighter: f.index,
        by: owner.index,
        art: art.id,
        x: f.x - (dx / (Math.hypot(dx, dy) || 1)) * RT_BODY.radius,
        y: f.y - (dy / (Math.hypot(dx, dy) || 1)) * RT_BODY.radius,
        angle,
        damage: dealt,
        held: false,
      });
      if (art.kind === 'crescent') s.cut.add(f.index);
      else {
        s.active = false;
        break;
      }
    }
    if (s.active && s.t >= s.life) s.active = false;
  }
}

/** A rune's drag while it is flung out to the ring, a second (the Studio's mana burst: 4.2). */
const RUNE_DRAG = 4.2;

/** The foes a ring hunts: those within reach of the caster, nearest first. */
function ringFoes(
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

function stepRunes(fight: RtFight, worldDt: number) {
  const art = RT_ARTS['kindling-ring'];
  const ring = art.ring!;
  for (let i = 0; i < fight.runes.length; i++) {
    const r = fight.runes[i]!;
    if (!r.active) continue;
    const owner = fight.fighters[r.owner]!;
    const dt = worldDt * owner.tempo;
    r.t += dt;
    if (!r.homing && !r.told && r.t >= r.go - ring.tell && r.target >= 0) {
      // Its tell (R2b): a moment before it turns, it shows its mark.
      r.told = true;
      fight.events.push({ kind: 'tell', rune: i, target: r.target });
    }
    if (!r.homing) {
      // Resting on the ring, riding along with its caster (where they stood if they have fallen).
      r.d = (r.v / RUNE_DRAG) * (1 - Math.exp(-RUNE_DRAG * r.t));
      r.x = owner.x + Math.cos(r.a) * r.d;
      r.y = owner.y + Math.sin(r.a) * r.d;
      if (r.t >= r.go) {
        // It turns and homes: from where it rests, its way out, speeding up.
        r.homing = true;
        r.head = r.a;
        r.spd = r.v * Math.exp(-RUNE_DRAG * r.t);
        r.age = 0;
      }
      continue;
    }
    r.age += dt;
    let tgt = fight.fighters[r.target];
    if (!tgt || !tgt.alive || tgt.fled) {
      const next = nearestFoe(fight.fighters, owner);
      tgt = next ?? undefined;
      r.target = next ? next.index : -1;
    }
    const top = ring.home * owner.reach;
    if (tgt && !r.committed) {
      const want = Math.atan2(tgt.y - r.y, tgt.x - r.x);
      const rate =
        (r.age <= ring.aimFor ? ring.aim : ring.turn) *
        (1 + ring.masteryTurn * Math.min(1, Math.max(0, owner.mastery)));
      r.head = turnToward(r.head, want, ((rate * Math.PI) / 180) * dt);
      // Once it bears on its foe from close in, it commits to that line: the moment to sidestep.
      let off = want - r.head;
      while (off > Math.PI) off -= Math.PI * 2;
      while (off < -Math.PI) off += Math.PI * 2;
      const near = (tgt.x - r.x) ** 2 + (tgt.y - r.y) ** 2 < (ring.commit * owner.reach) ** 2;
      if (near && Math.abs(off) < 0.2) r.committed = true;
    }
    r.spd = Math.min(top, r.spd + (top / 0.4) * dt);
    r.x += Math.cos(r.head) * r.spd * dt;
    r.y += Math.sin(r.head) * r.spd * dt;
    // A proximity fuse: it erupts once its foe is well inside its blast. (The Studio's runes struck a frigate's
    // hull; a cultivator is a far smaller mark, and at full speed a rune would circle one it cannot turn onto.)
    const fuse = r.radius * ring.fuse + RT_BODY.radius;
    const struck =
      !!tgt && !rtUntouchable(fight, tgt) && (tgt.x - r.x) ** 2 + (tgt.y - r.y) ** 2 <= fuse * fuse;
    if (struck || r.age >= ring.life) erupt(fight, r, i);
  }
}

/** A rune erupts where it is: every foe within the blast is struck and left burning. */
function erupt(fight: RtFight, r: RtRune, i: number) {
  const art = RT_ARTS['kindling-ring'];
  const owner = fight.fighters[r.owner]!;
  r.popped = true;
  r.active = false;
  fight.events.push({ kind: 'pop', rune: i, x: r.x, y: r.y });
  for (const f of fight.fighters) {
    if (f.side === owner.side || !f.alive || f.fled || rtUntouchable(fight, f)) continue;
    const dx = f.x - r.x;
    const dy = f.y - r.y;
    const rr = r.radius + RT_BODY.radius;
    if (dx * dx + dy * dy > rr * rr) continue;
    const dealt = harm(fight, f, owner, r.power * owner.size);
    owner.hits++;
    landStatus(f, owner, art, dealt);
    knock(f, owner, r.power, dx, dy);
    const d = Math.hypot(dx, dy) || 1;
    fight.events.push({
      kind: 'hit',
      fighter: f.index,
      by: owner.index,
      art: art.id,
      x: f.x - (dx / d) * RT_BODY.radius,
      y: f.y - (dy / d) * RT_BODY.radius,
      angle: Math.atan2(dy, dx),
      damage: dealt,
      held: false,
    });
  }
}

/**
 * Projectiles that meet clash (R2b, RT_CLASH): shots against opposing shots and runes. The heavier flies on,
 * less what the lighter weighed; the lighter is gone (a rune erupts where it is cut, burning whoever is close).
 */
function clashes(fight: RtFight) {
  const { shots, runes, fighters } = fight;
  for (let i = 0; i < shots.length; i++) {
    const a = shots[i]!;
    if (!a.active) continue;
    const oa = fighters[a.owner]!;
    for (let j = i + 1; j < shots.length && a.active; j++) {
      const b = shots[j]!;
      if (!b.active) continue;
      const ob = fighters[b.owner]!;
      if (ob.side === oa.side) continue;
      const r = a.radius + b.radius;
      if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 > r * r) continue;
      clash(fight, a, oa, b, ob);
    }
    for (let j = 0; j < runes.length && a.active; j++) {
      const n = runes[j]!;
      if (!n.active) continue;
      const on = fighters[n.owner]!;
      if (on.side === oa.side) continue;
      const r = a.radius + RT_CLASH.rune * on.reach;
      if ((a.x - n.x) ** 2 + (a.y - n.y) ** 2 > r * r) continue;
      clash(fight, a, oa, n, on, j);
    }
  }
}

/** One clash: a shot against a shot, or against a rune (with its index, for its eruption). */
function clash(
  fight: RtFight,
  a: RtShot,
  oa: RtFighter,
  b: RtShot | RtRune,
  ob: RtFighter,
  rune = -1,
) {
  // A clash weighs power × size × the art's clash weight (a rune is heavy to cut, RT_ARTS clash; a sword's edge
  // is heavy too, on R2c's clash switch).
  const bArt: RtArtId = rune >= 0 ? 'kindling-ring' : (b as RtShot).art;
  const ka = clashWeight(fight, a.art);
  const kb = clashWeight(fight, bArt);
  const wa = a.power * oa.size * ka;
  const wb = b.power * ob.size * kb;
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  // A rune that is cut erupts where it is, at the power it had (its blast still burns whoever is close).
  const gone = (which: RtShot | RtRune) => {
    if (which === b && rune >= 0) erupt(fight, b as RtRune, rune);
    else which.active = false;
  };
  // Even: exactly (R2b), or within RT_CLASH.even of each other on R2c's switch.
  const even = fight.feel.clashes
    ? Math.abs(wa - wb) <= RT_CLASH.even * Math.max(wa, wb)
    : Math.abs(wa - wb) < 1e-9;
  if (even) {
    gone(a);
    gone(b);
    oa.clashEven++;
    ob.clashEven++;
    // Two cuts that meet even: both swingers reel (R2c, a parry exchange).
    const cuts =
      fight.feel.clashes &&
      rune < 0 &&
      RT_ARTS[a.art].kind === 'crescent' &&
      RT_ARTS[bArt].kind === 'crescent';
    fight.events.push({ kind: 'clash', x, y, broke: a.art, both: true, stagger: cuts });
    if (cuts)
      for (const o of [oa, ob]) {
        breakWindups(fight, o);
        stagger(fight, o, RT_CLASH.stagger);
      }
  } else if (wa > wb) {
    a.power -= wb / (oa.size * ka);
    gone(b);
    oa.clashWon++;
    ob.clashLost++;
    fight.events.push({ kind: 'clash', x, y, broke: bArt, both: false });
  } else {
    b.power -= wa / (ob.size * kb);
    gone(a);
    ob.clashWon++;
    oa.clashLost++;
    fight.events.push({ kind: 'clash', x, y, broke: a.art, both: false });
  }
}

/** An art's clash weight: its own, but a cut's only on R2c's clash switch (R2b's cut weighed 1). */
function clashWeight(fight: RtFight, id: RtArtId): number {
  const art = RT_ARTS[id];
  if (art.kind === 'crescent' && !fight.feel.clashes) return 1;
  return art.clash ?? 1;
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
  if (fight.winner !== -1) return;
  fight.time += dt;
  fight.steps++;
  for (const f of fight.fighters) {
    if (!f.alive || f.fled) continue;
    stepFighter(fight, f, controls[f.index] ?? NONE, dt);
  }
  separate(fight);
  stepShots(fight, dt);
  stepRunes(fight, dt);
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
