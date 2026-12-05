// R2c, the feel pass's second round (plan.md): each switch, and duel records that replay.
import { describe, expect, it } from 'vitest';
import {
  createFight,
  lineUp,
  noControls,
  rtTempo,
  rtUntouchable,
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
  rtRandomBar,
  duelWorldDt,
  formatSummary,
  parseRecord,
  replayMatches,
  replayRecord,
  rtSettleHands,
  rtSummary,
  type RtDuelSetup,
} from './record.ts';
import { Rng } from '../rng.ts';
import {
  RT_ARTS,
  RT_FEEL_R2B,
  RT_FEEL_R2C,
  RT_FOCUS,
  RT_GATHER,
  RT_SHIELD,
  type RtBoltPart,
  type RtFeel,
  type RtSweepPart,
} from '../../content/realtime.ts';

/** Ice Shard's bolt. */
const SHARD = RT_ARTS['ice-shard'].forms[0]!.parts[0] as RtBoltPart;
import type { RealmId } from '../../content/realms.ts';

/** Two hand-driven fighters `apart` metres apart on the x axis, me on the left. */
function pair(
  feel: RtFeel,
  apart: number,
  a: [RealmId, number] = ['qi-condensation', 1],
  b: [RealmId, number] = ['qi-condensation', 1],
) {
  const fight = createFight(
    7,
    lineUp([
      { realm: a[0], stage: a[1], count: 1, ai: false, mastery: 0 },
      { realm: b[0], stage: b[1], count: 1, ai: false, mastery: 0 },
    ]),
    'ground',
    feel,
  );
  const [me, foe] = fight.fighters as [RtFighter, RtFighter];
  me.x = -apart / 2;
  me.y = 0;
  foe.x = apart / 2;
  foe.y = 0;
  return { fight, me, foe };
}

/** Hands aiming at a point (the first argument names whose, for reading). */
const at = (_who: RtFighter, x: number, y: number): RtControls => ({
  ...noControls(),
  aimX: x,
  aimY: y,
});

/** Steps `n` times with each side's hands from `hands(step)`, collecting the events. */
function steps(fight: RtFight, n: number, hands: (i: number) => [RtControls, RtControls]) {
  const events: RtEvent[] = [];
  for (let i = 0; i < n; i++) {
    stepFight(fight, hands(i));
    events.push(...fight.events);
  }
  return events;
}

describe('R2c: commitment', () => {
  // the foe's full cut lands on me while my Kindling Ring winds up (a crescent is about 16% of a peer's Vitality)
  const cutDuringRing = (feel: RtFeel, a?: [RealmId, number], b?: [RealmId, number]) => {
    const { fight, me, foe } = pair(feel, 1.6, a, b);
    const events = steps(fight, 40, (i) => [
      { ...at(me, 20, 0), press: i === 0 ? [2] : [] },
      { ...at(foe, -20, 0), press: i === 0 ? [0] : [] },
    ]);
    return { me, events: events.filter((e) => 'fighter' in e && e.fighter === me.index) };
  };

  it('breaks off a windup with a heavy hit and staggers, on the switch', () => {
    const on = cutDuringRing(RT_FEEL_R2C);
    expect(on.events.map((e) => e.kind)).toContain('break');
    expect(on.events.map((e) => e.kind)).toContain('stagger');
    expect(on.events.some((e) => e.kind === 'release')).toBe(false);
    const off = cutDuringRing(RT_FEEL_R2B);
    expect(off.events.some((e) => e.kind === 'release')).toBe(true);
  });

  it('never lets a junior break a senior’s windup (protective qi comes first)', () => {
    const r = cutDuringRing(RT_FEEL_R2C, ['foundation-establishment', 1], ['qi-condensation', 9]);
    expect(r.events.some((e) => e.kind === 'break')).toBe(false);
    expect(r.events.some((e) => e.kind === 'release')).toBe(true);
  });

  it('locks a windup’s aim 60% of the way in', () => {
    const angle = (feel: RtFeel) => {
      const { fight, me, foe } = pair(feel, 30);
      // the cut's windup is about 7 steps; the aim swings away at step 6
      const events = steps(fight, 12, (i) => [
        { ...(i < 6 ? at(me, 10, 0) : at(me, me.x, 10)), press: i === 0 ? [0] : [] },
        noControls(),
      ]);
      void foe;
      const rel = events.find((e) => e.kind === 'release' && e.fighter === me.index);
      return rel && rel.kind === 'release' ? rel.angle : NaN;
    };
    expect(Math.abs(angle(RT_FEEL_R2C))).toBeLessThan(0.1);
    expect(angle(RT_FEEL_R2B)).toBeCloseTo(Math.PI / 2, 1);
  });

  it('lets a dodge break off only the first half of a windup', () => {
    const kinds = (dodgeAt: number) => {
      const { fight, me } = pair(RT_FEEL_R2C, 30);
      return steps(fight, 30, (i) => [
        { ...at(me, 20, 0), press: i === 0 ? [2] : [], dash: i === dodgeAt },
        noControls(),
      ])
        .filter((e) => 'fighter' in e && e.fighter === me.index)
        .map((e) => e.kind);
    };
    // the ring's windup is about 13 steps: early, the dodge cancels it; past halfway, the ring goes off first
    expect(kinds(2)).toContain('cancel');
    const late = kinds(9);
    expect(late).not.toContain('cancel');
    expect(late).toContain('release');
  });

  it('makes a dash untouchable only in its middle', () => {
    for (const [feel, start] of [
      [RT_FEEL_R2C, false],
      [RT_FEEL_R2B, true],
    ] as const) {
      const { fight, me } = pair(feel, 30);
      stepFight(fight, [{ ...at(me, 10, 0), dash: true }, noControls()]);
      expect(rtUntouchable(fight, me)).toBe(start);
      for (let i = 0; i < 10; i++) stepFight(fight, [at(me, 10, 0), noControls()]);
      expect(rtUntouchable(fight, me)).toBe(true);
    }
  });
});

describe('R2c: homing, clashes and basics', () => {
  it('keeps a rune’s lock through a dodge', () => {
    const lockKept = (feel: RtFeel) => {
      const { fight, me, foe } = pair(feel, 10);
      steps(fight, 40, (i) => [{ ...at(me, foe.x, 0), press: i === 0 ? [2] : [] }, noControls()]);
      // the first runes are homing on the foe: it dodges
      steps(fight, 3, (i) => [at(me, foe.x, 0), { ...at(foe, foe.x, 10), dash: i === 0 }]);
      return fight.bodies.some((r) => r.active && r.homing && !r.committed);
    };
    expect(lockKept(RT_FEEL_R2C)).toBe(true);
    expect(lockKept(RT_FEEL_R2B)).toBe(false);
  });

  it('staggers both swingers when two even cuts meet', () => {
    const { fight, me, foe } = pair(RT_FEEL_R2C, 3);
    const events = steps(fight, 12, (i) => [
      { ...at(me, 10, 0), basic: i === 0 },
      { ...at(foe, -10, 0), basic: i === 0 },
    ]);
    const clash = events.find((e) => e.kind === 'clash');
    expect(clash && clash.kind === 'clash' && clash.stagger).toBe(true);
    expect(me.staggered).toBe(1);
    expect(foe.staggered).toBe(1);
  });

  it('breaks a peer’s Ice Shard with a well-timed basic cut', () => {
    const broke = (feel: RtFeel) => {
      for (let press = 18; press < 40; press++) {
        const { fight, me, foe } = pair(feel, 7);
        const events = steps(fight, 60, (i) => [
          { ...at(me, 10, 0), basic: i === press },
          { ...at(foe, -10, 0), press: i === 0 ? [1] : [] },
        ]);
        if (events.some((e) => e.kind === 'clash' && e.broke === 'ice-shard' && !e.both))
          return true;
      }
      return false;
    };
    expect(broke(RT_FEEL_R2C)).toBe(true);
    expect(broke(RT_FEEL_R2B)).toBe(false);
  });

  it('steps in with each swing of the string, the thrust further', () => {
    const moved = (feel: RtFeel) => {
      const { fight, me } = pair(feel, 30);
      const x0 = me.x;
      steps(fight, 20, (i) => [{ ...at(me, 20, 0), basic: i === 0 }, noControls()]);
      return me.x - x0;
    };
    expect(moved(RT_FEEL_R2C)).toBeCloseTo(
      (RT_ARTS.crescent.basic!.forms[0]!.parts[0] as RtSweepPart).step!,
      1,
    );
    expect(moved(RT_FEEL_R2B)).toBeCloseTo(0, 2);
  });

  it('gives a bolt a hit area as wide as its look at every realm', () => {
    const radius = (feel: RtFeel) => {
      const { fight, me } = pair(
        feel,
        40,
        ['foundation-establishment', 1],
        ['foundation-establishment', 1],
      );
      steps(fight, 30, (i) => [{ ...at(me, 30, 0), press: i === 0 ? [1] : [] }, noControls()]);
      return { r: fight.bodies.find((s) => s.art === 'ice-shard')!.radius, reach: me.reach };
    };
    const on = radius(RT_FEEL_R2C);
    expect(on.r).toBeCloseTo(SHARD.radius * on.reach);
    const off = radius(RT_FEEL_R2B);
    expect(off.r).toBeCloseTo(SHARD.radius * Math.sqrt(off.reach));
  });
});

describe('R2c: Focus, the Shield and the realm gap', () => {
  it('fills Focus a little with each hit taken, and holds it a moment after a spend', () => {
    const { fight, me, foe } = pair(RT_FEEL_R2C, 1.6);
    steps(fight, 20, (i) => [at(me, 20, 0), { ...at(foe, -20, 0), basic: i === 0 }]);
    // one hit, held a moment: a flurry builds up
    expect(me.focus).toBeCloseTo(RT_FOCUS.hit);
    // a spend: the bar holds for the pause, then empties
    const { fight: f2, me: m2 } = pair(RT_FEEL_R2C, 30);
    stepFight(f2, [{ ...at(m2, 10, 0), press: [0] }, noControls()]);
    const spent = m2.focus;
    steps(f2, Math.floor(RT_FOCUS.pause * 60) - 2, () => [at(m2, 10, 0), noControls()]);
    expect(m2.focus).toBeCloseTo(spent);
    steps(f2, 30, () => [at(m2, 10, 0), noControls()]);
    expect(m2.focus).toBeLessThan(spent);
  });

  it('refills the Shield from the qi above half the pool once left alone, on its switch', () => {
    const { fight, me } = pair({ ...RT_FEEL_R2C, shieldRefill: true }, 30);
    me.shield = 0;
    me.qi = me.qiMax * 0.6;
    steps(fight, Math.ceil(RT_SHIELD.after * 60) + 120, () => [noControls(), noControls()]);
    expect(me.shield).toBeGreaterThan(0);
    expect(me.qi).toBeGreaterThanOrEqual(me.qiMax * RT_SHIELD.keep - 1e-6);
  });

  it('gathers the Shield from qi as a rooted channel, and nothing refills it by itself', () => {
    const { fight, me } = pair(RT_FEEL_R2C, 30);
    me.shield = 0;
    const qi = me.qi;
    steps(fight, 10, () => [noControls(), noControls()]);
    expect(me.shield).toBe(0);
    stepFight(fight, [{ ...at(me, 10, 0), gather: true }, noControls()]);
    expect(me.gathering).toBeGreaterThan(0);
    expect(me.focus).toBeCloseTo(RT_GATHER.focus);
    // rooted: walking does nothing while it gathers
    const x = me.x;
    steps(fight, Math.ceil(RT_GATHER.seconds * 60) - 3, () => [
      { ...at(me, 10, 0), moveX: 1 },
      noControls(),
    ]);
    expect(me.x).toBeCloseTo(x);
    steps(fight, 5, () => [noControls(), noControls()]);
    expect(me.gathering).toBe(0);
    expect(me.shield / me.shieldMax).toBeCloseTo(RT_GATHER.shield, 2);
    expect(qi - me.qi).toBeGreaterThan(me.shield * RT_GATHER.qi * 0.9);
  });

  it('breaks off gathering on a hit, and ends it on a press', () => {
    const { fight, me, foe } = pair(RT_FEEL_R2C, 1.6);
    me.shield = 0;
    stepFight(fight, [{ ...at(me, 20, 0), gather: true }, at(foe, -20, 0)]);
    const seen = steps(fight, 20, (i) => [at(me, 20, 0), { ...at(foe, -20, 0), basic: i === 0 }]);
    expect(me.gathering).toBe(0);
    expect(seen.some((e) => e.kind === 'gather' && e.state === 'broken')).toBe(true);
    const { fight: f2, me: m2 } = pair(RT_FEEL_R2C, 30);
    m2.shield = 0;
    stepFight(f2, [{ ...at(m2, 10, 0), gather: true }, noControls()]);
    stepFight(f2, [{ ...at(m2, 10, 0), press: [0] }, noControls()]);
    expect(m2.gathering).toBe(0);
    expect(m2.cast?.art).toBe('crescent');
  });

  it('runs a lighter realm gap: ×1.75 a realm, the hitter’s size counted once', () => {
    expect(rtTempo('foundation-establishment', 1, RT_FEEL_R2C)).toBeCloseTo(1.75);
    expect(rtTempo('core-formation', 1, RT_FEEL_R2C)).toBeCloseTo(1.75 ** 2);
    const dealt = (feel: RtFeel) => {
      const { fight, me, foe } = pair(
        feel,
        2,
        ['foundation-establishment', 1],
        ['qi-condensation', 9],
      );
      foe.hp = foe.hpMax = foe.shield = foe.shieldMax = 1e9;
      steps(fight, 30, (i) => [{ ...at(me, 20, 0), press: i === 0 ? [0] : [] }, noControls()]);
      return me.dealt / me.size;
    };
    // R2 counted the ratio of sizes again (31 ÷ 17.6)
    expect(dealt(RT_FEEL_R2B) / dealt(RT_FEEL_R2C)).toBeCloseTo(31 / 17.6, 0);
  });
});

describe('R2c: duel records', () => {
  const setup: RtDuelSetup = {
    youRealm: 'qi-condensation',
    youStage: 5,
    foeRealm: 'qi-condensation',
    foeStage: 5,
    map: 'ground',
    mastery: 0.3,
    seed: 4,
    foeFights: true,
    skill: 0.75,
    clock: 'mine',
    feel: RT_FEEL_R2C,
  };

  /** A duel played by a seeded "player" the way the screen steps it, recorded as it goes. */
  function play() {
    const fight = createDuel(setup);
    const controls = controlsFor(fight);
    const rec = new RtRecorder(setup);
    const rng = new Rng(99);
    const me = fight.fighters[0]!;
    while (fight.winner === -1 && fight.steps < 60 * 90) {
      const foe = fight.fighters[1]!;
      const c = controls[0]!;
      const moveX = Math.sign(foe.x - me.x) * (rng.next() < 0.7 ? 1 : -1);
      const moveY = rng.next() < 0.5 ? 1 : -1;
      const aimX = foe.x + (rng.next() - 0.5);
      const aimY = foe.y + (rng.next() - 0.5);
      const basic = rng.next() < 0.2;
      // the default bar's slots: 1 the crescent, 2 Ice Shard, 3 the Kindling Ring
      const press = [0, 1, 2].filter((_, k) => rng.next() < [0.03, 0.03, 0.01][k]!);
      Object.assign(c, noControls(), {
        moveX,
        moveY,
        aimX,
        aimY,
        basic,
        press,
        dash: rng.next() < 0.02,
        dashAlong: true,
      });
      rtSettleHands(c);
      rec.note(fight.steps, c);
      const dt = duelWorldDt(fight, setup.clock);
      thinkAll(fight, controls, dt);
      stepFight(fight, controls, dt);
    }
    return { fight, record: rec.finish(fight, new Date('2026-12-01T12:00:00Z')) };
  }

  it('replays a recorded duel exactly, through its file', () => {
    const { fight, record } = play();
    expect(fight.fighters[0]!.casts).toBeGreaterThan(20);
    const back = parseRecord(JSON.stringify(record));
    const again = replayRecord(back);
    expect(replayMatches(back, again)).toBe(true);
    expect(rtSummary(again)).toEqual(record.summary);
  });

  it('writes a summary for a chat message and refuses what isn’t a record', () => {
    const { record } = play();
    const text = formatSummary(record);
    expect(text).toContain('R2c');
    expect(text.split('\n')).toHaveLength(4);
    expect(() => parseRecord('{"kind":"other"}')).toThrow('Not a duel record');
    expect(() => parseRecord('nope')).toThrow();
  });
});

describe('skirmishes and kits in the dev screen', () => {
  const base: RtDuelSetup = {
    youRealm: 'qi-condensation',
    youStage: 5,
    foeRealm: 'qi-condensation',
    foeStage: 3,
    map: 'ground',
    mastery: 0.3,
    seed: 9,
    foeFights: true,
    skill: 0.5,
    clock: 'mine',
    feel: RT_FEEL_R2C,
  };

  it('lines up as many a side as asked, the allies at their own realm', () => {
    const fight = createDuel({ ...base, foes: 4, allies: 2, allyRealm: 'foundation-establishment', allyStage: 2 });
    expect(fight.fighters.map((f) => f.side)).toEqual([0, 0, 0, 1, 1, 1, 1]);
    expect(fight.fighters[0]!.ai).toBe(false);
    expect(fight.fighters.slice(1).every((f) => f.ai)).toBe(true);
    expect(fight.fighters[1]!.realm).toBe('foundation-establishment');
    expect(fight.fighters[0]!.realm).toBe('qi-condensation');
    expect(fight.fighters[3]!.stage).toBe(3);
  });

  it('rolls each fighter a kit of its own, the same every time, and leaves yours alone', () => {
    const arts = (f: { bar: readonly ({ art: string } | null)[] }) => f.bar.map((x) => x?.art ?? '-').join(' ');
    const a = createDuel({ ...base, foes: 6, foeKit: 'random' });
    const b = createDuel({ ...base, foes: 6, foeKit: 'random' });
    expect(a.fighters.map(arts)).toEqual(b.fighters.map(arts));
    expect(new Set(a.fighters.slice(1).map(arts)).size).toBeGreaterThan(1);
    expect(arts(a.fighters[0]!)).toBe(arts(createDuel(base).fighters[0]!));
    const bar = rtRandomBar('x');
    expect(bar.filter(Boolean)).toHaveLength(5);
    expect(new Set(bar.filter(Boolean).map((x) => x!.art)).size).toBe(5);
  });

  it('hands your loadout to a side that carries yours', () => {
    const bar = [{ art: 'iron-fist', form: 0 }, null, null, null, null, null];
    const fight = createDuel({ ...base, bar, foes: 2, foeKit: 'yours' });
    expect(fight.fighters.map((f) => f.bar[0]?.art)).toEqual(['iron-fist', 'iron-fist', 'iron-fist']);
  });

  it('a skirmish plays to an end', () => {
    const fight = createDuel({ ...base, foes: 3, allies: 2, foeKit: 'random', allyKit: 'random' });
    const controls = controlsFor(fight);
    for (let i = 0; i < 60 * 600 && fight.winner === -1; i++) {
      thinkAll(fight, controls);
      stepFight(fight, controls);
    }
    expect(fight.winner).not.toBe(-1);
  });
});
