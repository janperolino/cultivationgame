// RA1, the parts shape (plan.md): the rules run parts, not arts. An R2c duel record replays to the same end, a bar's
// slots replay from a record, and a seventh art of a delivery the rules already run is added as data only.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  createFight,
  lineUp,
  noControls,
  stepFight,
  type RtControls,
  type RtEvent,
  type RtFight,
  type RtFighter,
} from './fight.ts';
import { controlsFor, thinkAll } from './run.ts';
import {
  RtRecorder,
  createDuel,
  duelWorldDt,
  parseRecord,
  replayMatches,
  replayRecord,
  rtSettleHands,
  rtSummary,
  type RtDuelSetup,
} from './record.ts';
import { rtTags } from './parts.ts';
import { Rng } from '../rng.ts';
import { RT_ARTS, RT_ART_IDS, RT_BAR, RT_FEEL_R2C, type RtArt } from '../../content/realtime.ts';

const steps = (fight: RtFight, n: number, hands: (i: number) => RtControls[]) => {
  const seen: RtEvent[] = [];
  for (let i = 0; i < n; i++) {
    stepFight(fight, hands(i));
    seen.push(...fight.events);
  }
  return seen;
};

describe('RA1: records', () => {
  it('replays a duel recorded under R2c, before the bar, to the same end', () => {
    // made with R2c's rules (e1e3dc5): a scripted player pressing the old art keys against the AI at skill 0.75
    const text = readFileSync(new URL('./fixtures/r2c-duel.json', import.meta.url), 'utf8');
    const record = parseRecord(text);
    expect(record.v).toBe(1);
    const fight = replayRecord(record);
    expect(replayMatches(record, fight)).toBe(true);
    expect(rtSummary(fight)).toEqual(record.summary);
  });

  it('records the bar’s slots, and replays a bar of your own', () => {
    const setup: RtDuelSetup = {
      youRealm: 'qi-condensation',
      youStage: 5,
      foeRealm: 'qi-condensation',
      foeStage: 5,
      map: 'ground',
      mastery: 0.3,
      seed: 9,
      foeFights: true,
      skill: 0.75,
      clock: 'mine',
      feel: RT_FEEL_R2C,
      // the ring on key 6, Ice Shard on key 1, the crescent gone
      bar: [
        { art: 'ice-shard', form: 0 },
        null,
        null,
        { art: 'leap', form: 0 },
        null,
        {
          art: 'kindling-ring',
          form: 0,
        },
      ],
    };
    const fight = createDuel(setup);
    expect(fight.fighters[0]!.stance).toBe('ice-shard');
    const controls = controlsFor(fight);
    const rec = new RtRecorder(setup);
    const rng = new Rng(5);
    const me = fight.fighters[0]!;
    while (fight.winner === -1 && fight.steps < 60 * 40) {
      const foe = fight.fighters[1]!;
      const c = controls[0]!;
      Object.assign(c, noControls(), {
        moveX: Math.sign(foe.x - me.x),
        moveY: rng.next() < 0.5 ? 1 : -1,
        aimX: foe.x,
        aimY: foe.y,
        basic: rng.next() < 0.2,
        press: [0, 3, 5].filter(() => rng.next() < 0.02),
      });
      rtSettleHands(c);
      rec.note(fight.steps, c);
      const dt = duelWorldDt(fight, setup.clock);
      thinkAll(fight, controls, dt);
      stepFight(fight, controls, dt);
    }
    const record = rec.finish(fight, new Date('2026-12-01T12:00:00Z'));
    expect(record.v).toBe(2);
    expect(record.inputs.some(([, k, v]) => k === 'p' && String(v).includes('s5'))).toBe(true);
    const back = parseRecord(JSON.stringify(record));
    const again = replayRecord(back);
    expect(rtSummary(again)).toEqual(record.summary);
  });
});

/** An art the library doesn't have, a fire dart: an existing delivery and payload, as data only. */
const CINDER: RtArt = {
  id: 'cinder-dart',
  name: 'Cinder Dart',
  class: 'spell',
  element: 'fire',
  tags: ['spell'],
  mastery: { cooldown: -0.3, windup: -0.3, power: 0.2, focus: -0.5 },
  forms: [
    {
      qi: 0.02,
      focus: 0.12,
      cooldown: 1.2,
      windup: 0.3,
      recovery: 0.1,
      parts: [
        {
          delivery: 'bolt',
          power: 0.9,
          range: 18,
          speed: 34,
          radius: 0.3,
          burn: { share: 0.4, seconds: 2 },
        },
      ],
    },
  ],
};

/** And a chain as data: a bolt, then a blast where it lands (Great Sun Fireball's shape). */
const SUNFALL: RtArt = {
  id: 'sunfall',
  name: 'Sunfall Bolt',
  class: 'spell',
  element: 'fire',
  tags: ['spell'],
  mastery: { cooldown: 0, windup: 0, power: 0, focus: 0 },
  forms: [
    {
      qi: 0.03,
      focus: 0.2,
      cooldown: 3,
      windup: 0.4,
      parts: [
        { delivery: 'bolt', power: 0.5, range: 18, speed: 30, radius: 0.3 },
        { delivery: 'blast', power: 0.6, radius: 2 },
      ],
    },
  ],
};

/** Two hand-driven Qi Condensation fighters `apart` metres apart, me with `bar`, fighting with these arts. */
function pair(apart: number, bar: typeof RT_BAR, arts: Record<string, RtArt>, foes = 1) {
  const fight = createFight(
    3,
    lineUp([
      { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0, bar },
      { realm: 'qi-condensation', stage: 1, count: foes, ai: false, mastery: 0 },
    ]),
    'ground',
    RT_FEEL_R2C,
    arts,
  );
  const [me, ...them] = fight.fighters as [RtFighter, ...RtFighter[]];
  me.x = -apart / 2;
  me.y = 0;
  them.forEach((f, k) => {
    f.x = apart / 2;
    f.y = k * 1.5;
  });
  return { fight, me, foe: them[0]! };
}

describe('RA1: a new art is data', () => {
  it('casts a seventh art from a slot, with no rule written for it', () => {
    const bar = [...RT_BAR];
    bar[4] = { art: 'cinder-dart', form: 0 };
    const { fight, me, foe } = pair(10, bar, { ...RT_ARTS, 'cinder-dart': CINDER });
    const at = { ...noControls(), aimX: foe.x, aimY: foe.y };
    const before = foe.hp + foe.shield;
    const seen = steps(fight, 60, (i) => [{ ...at, press: i === 0 ? [4] : [] }, noControls()]);
    expect(seen.some((e) => e.kind === 'release' && e.art === 'cinder-dart')).toBe(true);
    expect(
      seen.some((e) => e.kind === 'hit' && e.art === 'cinder-dart' && e.fighter === foe.index),
    ).toBe(true);
    // its payload landed: a hit, then the burn it carries
    expect(foe.burnT).toBeGreaterThan(0);
    expect(foe.hp + foe.shield).toBeLessThan(before);
    expect(me.cooldowns['cinder-dart/0']).toBeGreaterThan(0);
    // its tags come off its parts and payload
    expect(rtTags(CINDER)).toEqual(expect.arrayContaining(['spell', 'fire', 'bolt', 'burn']));
  });

  it('runs a chain as data: a bolt, then a blast where it lands', () => {
    const bar = [...RT_BAR];
    bar[5] = { art: 'sunfall', form: 0 };
    const { fight, foe } = pair(10, bar, { ...RT_ARTS, sunfall: SUNFALL }, 2);
    const other = fight.fighters[2]!;
    const at = { ...noControls(), aimX: foe.x, aimY: foe.y };
    const seen = steps(fight, 60, (i) => [
      { ...at, press: i === 0 ? [5] : [] },
      noControls(),
      noControls(),
    ]);
    const hits = seen.filter((e) => e.kind === 'hit' && e.art === 'sunfall');
    // the bolt strikes the first foe, and its blast catches the one standing beside it
    expect(hits.filter((e) => e.kind === 'hit' && e.fighter === foe.index)).toHaveLength(2);
    expect(hits.some((e) => e.kind === 'hit' && e.fighter === other.index)).toBe(true);
    expect(seen.some((e) => e.kind === 'pop')).toBe(true);
  });

  it.each(['ember-bolt', 'blood-drop-needle'] as const)(
    'casts the starting art %s from a slot and lands its burn',
    (id) => {
      const bar = [...RT_BAR];
      bar[4] = { art: id, form: 0 };
      const { fight, foe } = pair(10, bar, RT_ARTS);
      const at = { ...noControls(), aimX: foe.x, aimY: foe.y };
      const seen = steps(fight, 150, (i) => [{ ...at, press: i === 0 ? [4] : [] }, noControls()]);
      expect(seen.some((e) => e.kind === 'hit' && e.art === id && e.fighter === foe.index)).toBe(
        true,
      );
      expect(foe.burnT).toBeGreaterThan(0);
    },
  );

  it('names no technique in the rules', () => {
    const rules = readFileSync(new URL('./fight.ts', import.meta.url), 'utf8');
    for (const id of RT_ART_IDS) expect(rules).not.toContain(`'${id}'`);
    for (const id of RT_ART_IDS) expect(rules).not.toContain(`RT_ARTS.${id}`);
  });
});

describe('aim help (after RA1)', () => {
  /** You at the left, a still foe 12 m off; you aim `off` degrees wide of it and press Ice Shard (slot 2). */
  const shoot = (feel: typeof RT_FEEL_R2C, off: number, assist = true) => {
    const fight = createFight(
      4,
      lineUp([
        { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0, assist },
        { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
      ]),
      'ground',
      feel,
    );
    const [me, foe] = fight.fighters as [RtFighter, RtFighter];
    me.x = -6;
    me.y = 0;
    foe.x = 6;
    foe.y = 0;
    const a = (off * Math.PI) / 180;
    const at = { ...noControls(), aimX: me.x + Math.cos(a) * 12, aimY: me.y + Math.sin(a) * 12 };
    const seen = steps(fight, 90, (i) => [{ ...at, press: i === 0 ? [1] : [] }, noControls()]);
    return seen.some((e) => e.kind === 'hit' && e.art === 'ice-shard' && e.fighter === foe.index);
  };
  const off = { ...RT_FEEL_R2C, aimSnap: false, aimBend: false };

  it('snaps a shot aimed just wide onto the foe, and not one aimed well wide', () => {
    expect(shoot(off, 8)).toBe(false);
    expect(shoot({ ...off, aimSnap: true }, 8)).toBe(true);
    expect(shoot({ ...off, aimSnap: true }, 25)).toBe(false);
    // only for a fighter that has it
    expect(shoot({ ...off, aimSnap: true }, 8, false)).toBe(false);
  });

  it('bends a bolt very slightly toward a foe just ahead', () => {
    // 4° wide misses a foe 12 m off; bent at 15°/s over its flight it lands
    expect(shoot(off, 4)).toBe(false);
    expect(shoot({ ...off, aimBend: true }, 4)).toBe(true);
    expect(shoot({ ...off, aimBend: true }, 15)).toBe(false);
  });
});
