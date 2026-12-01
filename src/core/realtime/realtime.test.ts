import { describe, expect, it } from 'vitest';
import {
  createFight,
  lineUp,
  noControls,
  protectiveQi,
  rtArenaRadius,
  rtArtFor,
  rtSize,
  rtTempo,
  stepFight,
  type RtFighter,
} from './fight.ts';
import { runHeadless } from './run.ts';
import { RT_ARTS, RT_FOCUS } from '../../content/realtime.ts';

const duel = (seed: number, a = 'qi-condensation' as const, b = 'qi-condensation' as const) =>
  createFight(
    seed,
    lineUp([
      { realm: a, stage: 5, count: 1, ai: true, mastery: 0 },
      { realm: b, stage: 5, count: 1, ai: true, mastery: 0 },
    ]),
  );

describe('the real-time fight', () => {
  it('replays the same fight from the same seed', () => {
    const a = runHeadless(duel(7));
    const b = runHeadless(duel(7));
    expect(a.steps).toBe(b.steps);
    expect(a.winner).toBe(b.winner);
    expect(a.fighters.map((f) => f.hp)).toEqual(b.fighters.map((f) => f.hp));
  });

  it('ends an equal duel in a sensible time', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const f = runHeadless(duel(seed), 300);
      expect(f.winner).not.toBe(-1);
      times.push(f.time);
    }
    const mean = times.reduce((s, t) => s + t, 0) / times.length;
    expect(mean).toBeGreaterThan(8);
    expect(mean).toBeLessThan(90);
  });

  it('lets the higher realm win across a realm gap', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const f = runHeadless(
        createFight(
          seed,
          lineUp([
            { realm: 'foundation-establishment', stage: 1, count: 1, ai: true, mastery: 0 },
            { realm: 'qi-condensation', stage: 9, count: 1, ai: true, mastery: 0 },
          ]),
        ),
        300,
      );
      expect(f.winner).toBe(0);
    }
  });

  it('grows the arena with the strongest realm', () => {
    const qc = rtArenaRadius([rtSize('qi-condensation', 1)]);
    const core = rtArenaRadius([rtSize('core-formation', 1)]);
    expect(qc).toBeCloseTo(20);
    expect(core).toBeGreaterThan(qc * 4);
  });

  it('holds a lower realm off with protective qi', () => {
    expect(protectiveQi('qi-condensation', 10, 'foundation-establishment', 31)).toBe(0.01);
    expect(protectiveQi('foundation-establishment', 31, 'qi-condensation', 10)).toBe(1);
  });

  it('shortens cooldowns with mastery', () => {
    const art = RT_ARTS['ice-shard'];
    expect(rtArtFor(art, 1).cooldown).toBeCloseTo(art.cooldown * 0.6);
    expect(rtArtFor(art, 0).cooldown).toBe(art.cooldown);
  });

  it('counts walking out of the arena as a retreat', () => {
    const fight = duel(3);
    const controls = fight.fighters.map(() => noControls());
    controls[0]!.moveX = -1;
    for (let i = 0; i < 60 * 30 && fight.winner === -1; i++) stepFight(fight, controls);
    expect(fight.fighters[0]!.fled).toBe(true);
    expect(fight.winner).toBe(1);
  });

  it.each([6, 12])(
    'flings the Kindling Ring runes out to the ring, then homes them into a foe %d m off',
    (apart) => {
      const fight = duel(5);
      const [me, foe] = fight.fighters as [RtFighter, RtFighter];
      me.x = -apart / 2;
      me.y = 0;
      foe.x = apart / 2;
      foe.y = 0;
      const controls = fight.fighters.map(() => noControls());
      controls[0]!.aimX = foe.x;
      controls[0]!.ring = true;
      const ring = RT_ARTS['kindling-ring'].ring!;
      let rested = false;
      const hp = foe.hp + foe.shield;
      let pops = 0;
      let struck = 0;
      for (let i = 0; i < 60 * 4; i++) {
        stepFight(fight, controls);
        controls[0]!.ring = false;
        for (const e of fight.events) {
          if (e.kind === 'pop') pops++;
          if (e.kind === 'hit' && e.art === 'kindling-ring') struck++;
        }
        const r = fight.runes[0];
        if (r && !r.homing && r.t > 0.3) {
          rested =
            Math.abs(Math.hypot(r.x - me.x, r.y - me.y) - ring.dist * me.reach) < ring.dist * 0.15;
        }
      }
      expect(rested).toBe(true);
      expect(pops).toBe(ring.runes);
      // most of them strike it (a rune that cannot turn onto its foe burns out where it is)
      expect(struck).toBeGreaterThanOrEqual(ring.runes - 1);
      expect(foe.hp + foe.shield).toBeLessThan(hp);
      expect(fight.runes.every((r) => !r.active)).toBe(true);
    },
  );

  it('runs thirty fighters without trouble', () => {
    const fight = createFight(
      11,
      lineUp([
        { realm: 'foundation-establishment', stage: 2, count: 15, ai: true, mastery: 0.5 },
        { realm: 'foundation-establishment', stage: 2, count: 15, ai: true, mastery: 0.5 },
      ]),
    );
    runHeadless(fight, 20);
    expect(fight.fighters.reduce((s, f) => s + f.casts, 0)).toBeGreaterThan(100);
  });

  it('runs each fighter on its realm clock (R2)', () => {
    expect(rtTempo('qi-condensation', 1)).toBe(1);
    expect(rtTempo('qi-condensation', 9)).toBeCloseTo(1.25);
    expect(rtTempo('foundation-establishment', 1)).toBe(2);
    expect(rtTempo('core-formation', 1)).toBe(4);
    // a realm up walks its tempo (×2) times its feet (√reach, ×1.4) as far in a world second
    const fight = createFight(
      3,
      lineUp([
        { realm: 'foundation-establishment', stage: 1, count: 1, ai: false, mastery: 0 },
        { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
      ]),
    );
    const [a, b] = fight.fighters as [RtFighter, RtFighter];
    const ya = a.y;
    const yb = b.y;
    const walk = { ...noControls(), moveY: 1 };
    for (let i = 0; i < 60; i++) stepFight(fight, [walk, walk]);
    // about 2.8 (its feet also gather speed twice as fast)
    const ratio = (a.y - ya) / (b.y - yb);
    expect(ratio).toBeGreaterThan(2.7);
    expect(ratio).toBeLessThan(3.2);
  });

  it('hurls a weaker fighter much further than a peer (R2 knockback)', () => {
    const slide = (realm: 'qi-condensation' | 'core-formation') => {
      const fight = createFight(
        5,
        lineUp([
          { realm, stage: 1, count: 1, ai: false, mastery: 0 },
          { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
        ]),
      );
      const [a, b] = fight.fighters as [RtFighter, RtFighter];
      // stand them close, then a bare cut
      a.x = -1;
      a.y = 0;
      b.x = 1.5;
      b.y = 0;
      // a dummy that can't fall, so only the shove is measured
      b.hp = b.hpMax = 1e12;
      const x0 = b.x;
      const cut = { ...noControls(), cut: true, aimX: 10, aimY: 0 };
      const none = noControls();
      for (let i = 0; i < 240; i++) {
        stepFight(fight, [i === 0 ? cut : { ...none, aimX: 10 }, none]);
        if (!b.alive) break;
      }
      return b.x - x0;
    };
    const peer = slide('qi-condensation');
    const core = slide('core-formation');
    expect(peer).toBeGreaterThan(0.3);
    expect(core).toBeGreaterThan(peer * 5);
  });

  it('breaks off a windup with a dodge, unless the art casts on the move (R2 playtest)', () => {
    const go = (first: 'cut' | 'shard') => {
      const fight = createFight(
        9,
        lineUp([
          { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
          { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
        ]),
      );
      const me = fight.fighters[0]!;
      const none = { ...noControls(), aimX: 0, aimY: 30 };
      const kinds: string[] = [];
      for (let i = 0; i < 90; i++) {
        const c = { ...none, [first]: i === 0, dash: i === 3 };
        stepFight(fight, [c, none]);
        for (const e of fight.events)
          if ('fighter' in e && e.fighter === me.index) kinds.push(e.kind);
      }
      return kinds;
    };
    // the crescent can't be cut mid-flow: the dodge breaks it off and it never lands
    expect(go('cut')).toEqual(['windup', 'cancel', 'dash']);
    // Ice Shard casts on the move: its windup runs on through the flow and it flies
    expect(go('shard')).toEqual(['windup', 'dash', 'release']);
  });

  it('spends focus on each cast and slows the world while focus lasts (R2 playtest)', () => {
    const fight = createFight(
      11,
      lineUp([
        { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
        { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
      ]),
    );
    const me = fight.fighters[0]!;
    const none = { ...noControls(), aimX: 30, aimY: 0 };
    // a full bar refuses a cast
    me.focus = 0.95;
    stepFight(fight, [{ ...none, ring: true }, none]);
    expect(me.cast).toBeNull();
    // an empty one takes it, and fills by the art's focus
    me.focus = 0;
    stepFight(fight, [{ ...none, ring: true }, none]);
    expect(me.cast?.art).toBe('kindling-ring');
    expect(me.focus).toBeCloseTo(RT_ARTS['kindling-ring'].focus, 1);
    // the slow-down quickens the clock until the bar is full, then ends
    me.focus = 0;
    stepFight(fight, [{ ...none, slow: true }, none]);
    expect(me.slowing).toBe(true);
    expect(me.tempo).toBeCloseTo(me.baseTempo * RT_FOCUS.slow);
    for (let i = 0; i < 600 && me.slowing; i++) stepFight(fight, [none, none]);
    expect(me.slowing).toBe(false);
    expect(me.tempo).toBe(me.baseTempo);
  });

  it('moves by the picked movement art, one at a time, and a leap lands a blow (R2 playtest)', () => {
    const fight = createFight(
      13,
      lineUp([
        { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
        { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
      ]),
    );
    const [me, foe] = fight.fighters as [RtFighter, RtFighter];
    me.x = 0;
    me.y = 0;
    foe.x = 8;
    foe.y = 0;
    const none = { ...noControls(), aimX: 8, aimY: 0 };
    // Wind Step: a straight blink of its range, done within a few steps
    stepFight(fight, [{ ...none, dash: true, move: 'wind-step' }, none]);
    expect(me.dash?.art).toBe('wind-step');
    // and while it lasts no other movement art starts
    stepFight(fight, [{ ...none, dash: true, move: 'leap' }, none]);
    expect(me.dash?.art).toBe('wind-step');
    for (let i = 0; i < 10; i++) stepFight(fight, [none, none]);
    expect(me.dash).toBeNull();
    expect(me.x).toBeCloseTo(RT_ARTS['wind-step'].range, 0);
    expect(me.y).toBeCloseTo(0, 5);
    // Mountain Leap onto the foe: it lands and strikes
    const hp = foe.hp + foe.shield;
    stepFight(fight, [{ ...none, dash: true, move: 'leap' }, none]);
    let landed = false;
    for (let i = 0; i < 60; i++) {
      stepFight(fight, [none, none]);
      for (const e of fight.events) if (e.kind === 'hit' && e.art === 'leap') landed = true;
    }
    expect(landed).toBe(true);
    expect(foe.hp + foe.shield).toBeLessThan(hp);
  });

  it('dashes along the feet for Space and to the aim from the hotbar (R2 playtest)', () => {
    const go = (dashAlong: boolean) => {
      const fight = createFight(
        17,
        lineUp([
          { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
          { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
        ]),
      );
      const me = fight.fighters[0]!;
      me.x = 0;
      me.y = 0;
      // moving up (−y) while aiming right (+x)
      const c = { ...noControls(), aimX: 3, aimY: 0, moveY: -1 };
      stepFight(fight, [{ ...c, dash: true, move: 'wind-step', dashAlong }, noControls()]);
      for (let i = 0; i < 10; i++) stepFight(fight, [{ ...c, moveY: 0 }, noControls()]);
      return { x: me.x, y: me.y };
    };
    const along = go(true);
    expect(along.y).toBeLessThan(-3);
    expect(Math.abs(along.x)).toBeLessThan(0.5);
    const aimed = go(false);
    expect(aimed.x).toBeGreaterThan(2.5);
    expect(Math.abs(aimed.y)).toBeLessThan(0.5);
  });
});
