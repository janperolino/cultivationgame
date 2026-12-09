// Duel records (plan.md, R2c; Jan: a playtest with a friend gave valuable info). A duel in the dev screen keeps its
// setup, its seed and the player's hands step by step, so the same fight replays exactly: the AI and every roll
// are seeded, and the rules step at a fixed rate. The end screen copies a short summary for Discord and saves the
// whole record as a file; the launcher loads one to replay, and `npm run sim -- realtime` replays the records kept
// in docs/playtests/realtime. No backend: nothing is sent anywhere by itself.
import { rtScars, scarText, type RtScar } from './ground.ts';
import {
  RT_ARTS,
  RT_BAR,
  RT_BAR_SLOTS,
  RT_FEEL_R2,
  type RtFeel,
  type RtMap,
  type RtSlot,
} from '../../content/realtime.ts';
import { REALMS, type RealmId } from '../../content/realms.ts';
import type { RtGroundKind } from '../../content/realtimeGround.ts';
import type { RtArenaLook } from '../../content/realtimeHybrid.ts';
import {
  RT_DT,
  createFight,
  lineUp,
  noControls,
  stepFight,
  type RtControls,
  type RtFight,
  type RtFighter,
} from './fight.ts';
import { controlsFor, thinkAll } from './run.ts';
import { Rng, hashSeed } from '../rng.ts';

/**
 * Whose arts a side's fighters carry (Jan: "change the testing to allow random kits or self made kits"): the
 * library's starting bar, a bar rolled for each of them, or a copy of the one you made in the Loadout.
 */
export type RtKit = 'default' | 'random' | 'yours';

/**
 * A rolled bar: four of the library's arts that strike and one that moves, from a seed keyed by who carries it (so
 * the same fight rolls the same kits, and a new fighter never shifts another's).
 */
export function rtRandomBar(key: string): (RtSlot | null)[] {
  const rng = new Rng(hashSeed(`realtime/kit/${key}`));
  const ids = Object.keys(RT_ARTS) as (keyof typeof RT_ARTS)[];
  const first = (id: keyof typeof RT_ARTS) => RT_ARTS[id].forms[0]!.parts[0]!;
  const moves = ids.filter((id) => {
    const part = first(id);
    return part.delivery === 'dash' && !part.charge;
  });
  const strikes = ids.filter((id) => !moves.includes(id));
  const take = <T>(from: T[]): T => from.splice(rng.int(0, from.length - 1), 1)[0]!;
  const bar: (RtSlot | null)[] = [];
  for (let i = 0; i < 4 && strikes.length; i++) bar.push({ art: take(strikes), form: 0 });
  if (moves.length) bar.push({ art: take(moves), form: 0 });
  while (bar.length < RT_BAR_SLOTS) bar.push(null);
  return bar;
}

/** What a duel in the dev screen is made from: the launcher's settings that change the fight. */
export interface RtDuelSetup {
  youRealm: RealmId;
  youStage: number;
  foeRealm: RealmId;
  foeStage: number;
  map: RtMap;
  mastery: number;
  seed: number;
  /** Off: the foe stands still. */
  foeFights: boolean;
  /** The foe's skill, 0 to 1. */
  skill: number;
  /** The screen on your clock (a realm below crawls) or the world's. */
  clock: 'mine' | 'world';
  feel: RtFeel;
  /** Your bar (RA1; RT_BAR when unset, as in a record made before it). */
  bar?: (RtSlot | null)[];
  /** The ground it is fought on (R5a; the bare arena when unset, as in a record made before it). */
  ground?: RtGroundKind;
  /**
   * More than one a side (unset in a record made before it: you against one foe with the library's bar): how many
   * foes, how many allies beside you with their realm and stage (yours when unset), and each side's kit.
   */
  foes?: number;
  allies?: number;
  allyRealm?: RealmId;
  allyStage?: number;
  foeKit?: RtKit;
  allyKit?: RtKit;
  /**
   * R5.10.7: the world day's moment the fight began at (its fraction the hour), which the view lights the scene by,
   * so a record replays in the same light (the dev screen's morning when unset, as in a record made before it).
   */
  day?: number;
  /**
   * R5.10.17: the ground's look, its variant, modifiers, season and weather (a record made before it: the variant its
   * seed picks, nothing over it).
   */
  look?: RtArenaLook;
}

/** You (and your allies) against the foes, as the dev screen lays it out. */
export function createDuel(s: RtDuelSetup): RtFight {
  const kit = (choice: RtKit | undefined) =>
    choice === 'random'
      ? (id: string) => rtRandomBar(`${s.seed}/${id}`)
      : choice === 'yours' && s.bar
        ? () => s.bar
        : undefined;
  const allyKit = kit(s.allyKit);
  const foeKit = kit(s.foeKit);
  return createFight(
    s.seed,
    lineUp([
      {
        realm: s.youRealm,
        stage: s.youStage,
        count: 1 + Math.max(0, s.allies ?? 0),
        ai: false,
        mastery: s.mastery,
        // (your allies think as well as your foes do; a record made before them keeps the fighter's own default)
        ...(s.allies ? { skill: s.skill } : {}),
        ...(s.bar ? { bar: s.bar } : {}),
        ...(s.allyRealm ? { rest: { realm: s.allyRealm, stage: s.allyStage ?? 1 } } : {}),
        ...(allyKit ? { barOf: allyKit } : {}),
        // aim help is yours; it acts only on the feel's switches (RtFeel.aimSnap, aimBend)
        assist: true,
      },
      {
        realm: s.foeRealm,
        stage: s.foeStage,
        count: Math.max(1, s.foes ?? 1),
        ai: s.foeFights,
        still: !s.foeFights,
        mastery: s.mastery,
        skill: s.skill,
        ...(foeKit ? { barOf: foeKit } : {}),
      },
    ]),
    s.map,
    s.feel,
    RT_ARTS,
    s.ground ?? 'none',
    s.look,
  );
}

/**
 * The world's seconds in the next step: on your clock, 1 ÷ your tempo of a second for each of yours (read each
 * step, as the slow-down quickens it); on the world's, a fixed step.
 */
export function duelWorldDt(fight: RtFight, clock: RtDuelSetup['clock']): number {
  return RT_DT / (clock === 'mine' ? fight.fighters[0]!.tempo : 1);
}

/** Rounds the player's aim to the centimetre a record keeps, so a live fight and its replay step alike. */
export function rtSettleHands(c: RtControls) {
  c.aimX = Math.round(c.aimX * 100) / 100;
  c.aimY = Math.round(c.aimY * 100) / 100;
}

const PRESSES = ['dash', 'basic', 'slow', 'gather', 'leap', 'fly', 'qinggong'] as const;
type Press = (typeof PRESSES)[number];
/**
 * A version 1 record's art keys (R2c, before the bar), as the arts they cast, in the order R2c's rules took them in a
 * step: they replay as presses of the slots that hold those arts.
 */
const V1_KEYS = [
  ['shard', 'ice-shard'],
  ['ring', 'kindling-ring'],
  ['cut', 'crescent'],
] as const;
const HELD = {
  mx: 'moveX',
  my: 'moveY',
  ax: 'aimX',
  ay: 'aimY',
  mv: 'move',
  al: 'dashAlong',
  la: 'leapAlong',
} as const;
type Held = keyof typeof HELD;

/**
 * One change in the player's hands: [step, what, value]; 'p' is that step's presses, joined by '+': a slot as `s`
 * and its index, in the order pressed, and dash, basic, slow and gather.
 */
export type RtInput = [number, Held | 'p', number | string];

/** One side's count in a duel. */
export interface RtSideSummary {
  realm: RealmId;
  stage: number;
  hits: number;
  casts: number;
  dodges: number;
  /** Focus spent, in bars. */
  focus: number;
  dealt: number;
  taken: number;
  clashes: { won: number; lost: number; even: number };
  /** Windups broken off by a hit, and times staggered. */
  broken: number;
  staggered: number;
  /** Times it gathered its Shield (R2c; missing in a record made before it). */
  gathers?: number;
  /** Vitality and Shield left, as shares. */
  hp: number;
  shield: number;
}

export interface RtSummary {
  /** World seconds. */
  time: number;
  /** How it ended for you. */
  end: 'won' | 'fell' | 'fled' | 'open';
  you: RtSideSummary;
  foe: RtSideSummary;
  /**
   * R5: what the fight left on the place (design § Scale of destruction, Scars stay), from Core Formation up; R6
   * writes these onto the place. Unset in a record made before it.
   */
  scars?: RtScar[];
}

export interface RtRecord {
  kind: 'severed-heaven/duel';
  /** 2 since RA1 (slots on a bar); 1 pressed R2c's art keys, read as the default bar's slots. */
  v: 1 | 2;
  /** When it was fought (ISO). */
  made: string;
  setup: RtDuelSetup;
  /** Steps the fight ran. */
  steps: number;
  inputs: RtInput[];
  summary: RtSummary;
}

const side = (f: RtFighter): RtSideSummary => ({
  realm: f.realm,
  stage: f.stage,
  hits: f.hits,
  casts: f.casts,
  dodges: f.dodges,
  focus: Math.round(f.focusSpent * 100) / 100,
  dealt: Math.round(f.dealt),
  taken: Math.round(f.taken),
  clashes: { won: f.clashWon, lost: f.clashLost, even: f.clashEven },
  broken: f.broken,
  staggered: f.staggered,
  gathers: f.gathers,
  hp: Math.round((f.hp / f.hpMax) * 1000) / 1000,
  shield: Math.round((f.shield / f.shieldMax) * 1000) / 1000,
});

export function rtSummary(fight: RtFight): RtSummary {
  // (the first foe's, where there are several)
  const you = fight.fighters[0]!;
  const foe = fight.fighters.find((f) => f.side !== you.side) ?? fight.fighters[1]!;
  const scars = rtScars(fight.ground);
  return {
    time: Math.round(fight.time * 1000) / 1000,
    end:
      fight.winner === -1 ? 'open' : you.fled ? 'fled' : fight.winner === you.side ? 'won' : 'fell',
    you: side(you),
    foe: side(foe),
    ...(scars.length ? { scars } : {}),
  };
}

/** Writes down the player's hands each step, only where they changed. */
export class RtRecorder {
  readonly inputs: RtInput[] = [];
  private readonly last = noControls();

  constructor(readonly setup: RtDuelSetup) {}

  /** The hands about to step the fight at `step` (fight.steps before the step). */
  note(step: number, c: RtControls) {
    for (const [k, field] of Object.entries(HELD) as [Held, (typeof HELD)[Held]][]) {
      const v = c[field];
      if (v !== this.last[field]) {
        this.inputs.push([step, k, typeof v === 'boolean' ? (v ? 1 : 0) : v]);
        (this.last as unknown as Record<string, unknown>)[field] = v;
      }
    }
    const pressed = [...c.press.map((i) => `s${i}`), ...PRESSES.filter((p) => c[p])];
    if (pressed.length) this.inputs.push([step, 'p', pressed.join('+')]);
  }

  /** `made` is when it was fought (src/core takes the time as an input). */
  finish(fight: RtFight, made: Date): RtRecord {
    return {
      kind: 'severed-heaven/duel',
      v: 2,
      made: made.toISOString(),
      setup: this.setup,
      steps: fight.steps,
      inputs: this.inputs,
      summary: rtSummary(fight),
    };
  }
}

/** Plays a record's hands back, step by step. */
export class RtReplayHands {
  private i = 0;
  private readonly held = noControls();
  private readonly bar: (RtSlot | null)[];

  constructor(private readonly record: RtRecord) {
    this.bar = record.setup.bar ?? RT_BAR;
  }

  /** Writes the hands for `step` into `out` (presses last one step). */
  apply(step: number, out: RtControls) {
    const ins = this.record.inputs;
    for (const p of PRESSES) this.held[p] = false;
    this.held.press = [];
    while (this.i < ins.length && ins[this.i]![0] <= step) {
      const [, k, v] = ins[this.i]!;
      if (k === 'p') {
        const tokens = String(v).split('+');
        for (const p of tokens) {
          if (/^s\d+$/.test(p)) this.held.press.push(Number(p.slice(1)));
          else if ((PRESSES as readonly string[]).includes(p)) this.held[p as Press] = true;
        }
        for (const [key, art] of V1_KEYS)
          if (tokens.includes(key)) {
            const slot = this.bar.findIndex((x) => x?.art === art && x.form === 0);
            if (slot >= 0) this.held.press.push(slot);
          }
      } else if (k === 'mv') this.held.move = String(v);
      else if (k === 'al') this.held.dashAlong = v === 1;
      else if (k === 'la') this.held.leapAlong = v === 1;
      else this.held[HELD[k]] = Number(v);
      this.i++;
    }
    Object.assign(out, this.held, { press: [...this.held.press] });
  }
}

/** Replays a record headless: the fight it makes, stepped as the screen stepped it. */
export function replayRecord(record: RtRecord): RtFight {
  const fight = createDuel(record.setup);
  const controls = controlsFor(fight);
  const hands = new RtReplayHands(record);
  while (fight.winner === -1 && fight.steps < record.steps) {
    hands.apply(fight.steps, controls[0]!);
    const dt = duelWorldDt(fight, record.setup.clock);
    thinkAll(fight, controls, dt);
    stepFight(fight, controls, dt);
  }
  return fight;
}

/** Whether a replay came out as the record says (a different browser's maths can drift). */
export function replayMatches(record: RtRecord, fight: RtFight): boolean {
  const s = rtSummary(fight);
  return (
    s.end === record.summary.end &&
    Math.abs(s.time - record.summary.time) < 1e-3 &&
    s.you.hits === record.summary.you.hits &&
    s.foe.hits === record.summary.foe.hits
  );
}

/** Reads a record from a file's text; throws with a plain message when it isn't one. */
export function parseRecord(text: string): RtRecord {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Not a duel record: the file isn’t JSON.');
  }
  const r = data as Partial<RtRecord>;
  if (r?.kind !== 'severed-heaven/duel') throw new Error('Not a duel record.');
  if (r.v !== 1 && r.v !== 2)
    throw new Error(`A duel record of version ${String(r.v)}; this build reads 1 and 2.`);
  if (!r.setup || !Array.isArray(r.inputs) || typeof r.steps !== 'number' || !r.summary)
    throw new Error('The duel record is missing parts.');
  // Switches added after the record was made keep R2's behaviour (off).
  return { ...r, setup: { ...r.setup, feel: { ...RT_FEEL_R2, ...r.setup.feel } } } as RtRecord;
}

const realmName = (id: RealmId) => REALMS.find((r) => r.id === id)?.name ?? id;

/** Which feel a record ran: R2, R2b, R2c or a mix. */
export function feelName(feel: RtFeel): string {
  const r2c = [
    feel.commit,
    !feel.dodgeBreaksLock,
    feel.clashes,
    feel.lunge,
    feel.focusLoop,
    feel.gather,
    feel.trueAreas,
    feel.lighterGap,
  ];
  const r2b = feel.recovery && feel.fast && feel.dodgeByDistance;
  if (r2b && r2c.every(Boolean)) return 'R2c';
  if (r2b && !r2c.some(Boolean)) return 'R2b';
  if (!feel.recovery && !feel.fast && !feel.dodgeByDistance && !r2c.some(Boolean)) return 'R2';
  return 'mixed switches';
}

/** A few lines for a chat message: who fought, how it ended, and each side's counts. */
export function formatSummary(record: RtRecord): string {
  const { setup: s, summary: m } = record;
  const ends = {
    won: `won in ${m.time.toFixed(1)} s`,
    fell: `fell after ${m.time.toFixed(1)} s`,
    fled: `fled after ${m.time.toFixed(1)} s`,
    open: `stopped at ${m.time.toFixed(1)} s`,
  };
  const line = (who: string, x: RtSideSummary) =>
    `${who}: ${x.hits} hits of ${x.casts} casts, ${x.dodges} dodges, ${x.focus.toFixed(1)} bars of Focus, ` +
    `clashes ${x.clashes.won}/${x.clashes.lost}/${x.clashes.even} (won/lost/even), ${x.broken} windups broken, ` +
    `${x.staggered} staggers, ${x.gathers ?? 0} Shield gathers, Vitality ${Math.round(x.hp * 100)}% Shield ${Math.round(x.shield * 100)}%`;
  return [
    `Severed Heaven duel (${feelName(s.feel)}, seed ${s.seed}, ${record.made.slice(0, 10)})`,
    `You ${realmName(s.youRealm)} ${s.youStage} vs ${realmName(s.foeRealm)} ${s.foeStage}` +
      ` (foe skill ${Math.round(s.skill * 100)}%${s.foeFights ? '' : ', standing still'}): ${ends[m.end]}`,
    line('You', m.you),
    line('Foe', m.foe),
    ...(m.scars?.length ? [`Scars left on the place: ${m.scars.map(scarText).join('; ')}`] : []),
  ].join('\n');
}

/** A file name for a record: the date, the realms and the seed. */
export function recordFileName(record: RtRecord): string {
  const s = record.setup;
  const short = (id: RealmId) => id.split('-')[0];
  return `duel-${record.made.slice(0, 10)}-${short(s.youRealm)}${s.youStage}-vs-${short(s.foeRealm)}${s.foeStage}-seed${s.seed}.json`;
}
