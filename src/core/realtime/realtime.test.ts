import { describe, expect, it } from 'vitest';
import {
  createFight,
  lineUp,
  noControls,
  protectiveQi,
  rtArenaRadius,
  rtCooldownKey,
  rtSize,
  rtSoftTarget,
  rtTempo,
  stepFight,
  type RtFighter,
} from './fight.ts';
import { runHeadless } from './run.ts';
import { rtFormFor, rtFormRange } from './parts.ts';
import {
  RT_ARTS,
  RT_BUFFER,
  RT_FEEL_R2,
  RT_FOCUS,
  type RtOrbitPart,
} from '../../content/realtime.ts';

/** The default bar's slots (RT_BAR): 1 the crescent, 2 Ice Shard, 3 the Kindling Ring. */
const SLOT = { cut: 0, shard: 1, ring: 2 } as const;
/** The Kindling Ring's orbit. */
const ORBIT = RT_ARTS['kindling-ring'].forms[0]!.parts[0] as RtOrbitPart;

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
    expect(rtArenaRadius([rtSize('qi-condensation', 1)], 2)).toBeCloseTo(40);
    expect(core).toBeGreaterThan(qc * 4);
  });

  it('holds a lower realm off with protective qi', () => {
    expect(protectiveQi('qi-condensation', 10, 'foundation-establishment', 31)).toBe(0.01);
    expect(protectiveQi('foundation-establishment', 31, 'qi-condensation', 10)).toBe(1);
  });

  it('shortens cooldowns with mastery', () => {
    const art = RT_ARTS['ice-shard'];
    expect(rtFormFor(art, 0, 1).cooldown).toBeCloseTo(art.forms[0]!.cooldown * 0.6);
    expect(rtFormFor(art, 0, 0).cooldown).toBe(art.forms[0]!.cooldown);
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
      controls[0]!.press = [2];
      let rested = false;
      const hp = foe.hp + foe.shield;
      let pops = 0;
      let struck = 0;
      for (let i = 0; i < 60 * 4; i++) {
        stepFight(fight, controls);
        controls[0]!.press = [];
        for (const e of fight.events) {
          if (e.kind === 'pop') pops++;
          if (e.kind === 'hit' && e.art === 'kindling-ring') struck++;
        }
        const r = fight.bodies[0];
        if (r && !r.homing && r.t > 0.3) {
          rested =
            Math.abs(Math.hypot(r.x - me.x, r.y - me.y) - ORBIT.dist * me.reach) < ORBIT.dist * 0.15;
        }
      }
      expect(rested).toBe(true);
      expect(pops).toBe(ORBIT.count);
      // most of them strike it (a rune that cannot turn onto its foe burns out where it is)
      expect(struck).toBeGreaterThanOrEqual(ORBIT.count - 1);
      expect(foe.hp + foe.shield).toBeLessThan(hp);
      expect(fight.bodies.every((r) => !r.active)).toBe(true);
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
      const cut = { ...noControls(), press: [0], aimX: 10, aimY: 0 };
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
        const c = { ...none, press: i === 0 ? [SLOT[first]] : [], dash: i === 3 };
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
    stepFight(fight, [{ ...none, press: [2] }, none]);
    expect(me.cast).toBeNull();
    // an empty one takes it, and fills by the art's focus
    me.focus = 0;
    stepFight(fight, [{ ...none, press: [2] }, none]);
    expect(me.cast?.art).toBe('kindling-ring');
    expect(me.focus).toBeCloseTo(RT_ARTS['kindling-ring'].forms[0]!.focus, 1);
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
    // and while it lasts no other movement art starts: the press waits in the buffer (R2b)
    const hp = foe.hp + foe.shield;
    stepFight(fight, [{ ...none, dash: true, move: 'leap', dashAlong: false }, none]);
    expect(me.dash?.art).toBe('wind-step');
    for (let i = 0; i < 10 && me.dash?.art !== 'leap'; i++) stepFight(fight, [none, none]);
    // Wind Step ended where its range took it, and Mountain Leap follows on, onto the foe
    expect(me.dash?.art).toBe('leap');
    expect(me.dash!.x0).toBeCloseTo(rtFormRange(RT_ARTS['wind-step'].forms[0]!), 0);
    expect(me.dash!.y0).toBeCloseTo(0, 5);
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

  describe('R2b, the feel pass', () => {
    const pair = (seed: number, feel = RT_FEEL_R2) =>
      createFight(
        seed,
        lineUp([
          { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
          { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
        ]),
        'ground',
        feel,
      );

    it('buffers a press made mid-dodge and fires it when the hands are free', () => {
      const fight = pair(21);
      const me = fight.fighters[0]!;
      const none = { ...noControls(), aimX: 0, aimY: 30 };
      stepFight(fight, [{ ...none, dash: true, move: 'wind-step', dashAlong: false }, none]);
      expect(me.dash?.art).toBe('wind-step');
      // a cut pressed mid-dodge waits and follows the dodge
      stepFight(fight, [{ ...none, press: [0] }, none]);
      expect(me.buffer?.slot.art).toBe('crescent');
      let wound = false;
      for (let i = 0; i < 30 && !wound; i++) {
        stepFight(fight, [none, none]);
        wound = fight.events.some((e) => e.kind === 'windup' && e.fighter === 0);
      }
      expect(wound).toBe(true);
      expect(me.buffer).toBeNull();
    });

    it('drops a buffered press after its window', () => {
      const fight = pair(22);
      const me = fight.fighters[0]!;
      const none = noControls();
      me.cooldowns[rtCooldownKey('kindling-ring')] = 2;
      stepFight(fight, [{ ...none, press: [2] }, none]);
      expect(me.buffer?.slot.art).toBe('kindling-ring');
      for (let i = 0; i < Math.ceil(RT_BUFFER * 60) + 2; i++) stepFight(fight, [none, none]);
      expect(me.buffer).toBeNull();
      expect(me.cast).toBeNull();
    });

    it('holds a fighter in recovery after a cast, unless the art casts on the move', () => {
      const run = (art: 'cut' | 'shard', recovery: boolean) => {
        const fight = pair(23, { ...RT_FEEL_R2, recovery });
        const me = fight.fighters[0]!;
        const none = { ...noControls(), aimX: 0, aimY: 30 };
        stepFight(fight, [{ ...none, press: [SLOT[art]] }, none]);
        for (let i = 0; i < 60 && me.cast; i++) stepFight(fight, [none, none]);
        return me.recover;
      };
      expect(run('cut', true)).toBeGreaterThan(0.05);
      expect(run('shard', true)).toBe(0);
      // with the switch off, no recovery (R2)
      expect(run('cut', false)).toBe(0);
    });

    it('casts a second art beside a windup, paying more focus (simultaneous casting)', () => {
      const fight = pair(24);
      const me = fight.fighters[0]!;
      const none = { ...noControls(), aimX: 0, aimY: 30 };
      stepFight(fight, [{ ...none, press: [1] }, none]);
      const after1 = me.focus;
      stepFight(fight, [{ ...none, press: [0] }, none]);
      expect(me.cast?.art).toBe('ice-shard');
      expect(me.cast2?.art).toBe('crescent');
      expect(me.focus - after1).toBeGreaterThan(RT_ARTS.crescent.forms[0]!.focus + RT_FOCUS.simul - 0.02);
      // no third at once: it waits
      stepFight(fight, [{ ...none, press: [2] }, none]);
      expect(me.buffer?.slot.art).toBe('kindling-ring');
      const released: string[] = [];
      for (let i = 0; i < 60; i++) {
        stepFight(fight, [none, none]);
        for (const e of fight.events)
          if (e.kind === 'release' && e.fighter === 0) released.push(e.art);
      }
      expect(released).toEqual(expect.arrayContaining(['crescent', 'ice-shard']));
    });

    it('prices a dodge by its length on the switch', () => {
      const byLength = { ...RT_FEEL_R2, dodgeByDistance: true };
      const leap = rtFormFor(RT_ARTS.leap, 0, 0, byLength).focus;
      const step = rtFormFor(RT_ARTS['wind-step'], 0, 0, byLength).focus;
      expect(leap).toBeGreaterThan(step * 1.8);
      expect(rtFormFor(RT_ARTS['wind-step'], 0, 0).focus).toBe(RT_ARTS['wind-step'].forms[0]!.focus);
    });

    it('lets a dodge break the lock of the runes hunting you, and shows a tell first', () => {
      const run = (dodge: boolean) => {
        const fight = pair(25);
        const [me, foe] = fight.fighters as [RtFighter, RtFighter];
        me.x = -5;
        me.y = 0;
        foe.x = 5;
        foe.y = 0;
        const none = noControls();
        let tells = 0;
        let struck = 0;
        let dodged = false;
        stepFight(fight, [{ ...none, aimX: foe.x, press: [2] }, none]);
        for (let i = 0; i < 60 * 4; i++) {
          // the foe dodges once, as the first runes come home
          const close = fight.bodies.some(
            (r) => r.active && r.homing && Math.hypot(r.x - foe.x, r.y - foe.y) < 4,
          );
          const go = dodge && close && !dodged;
          if (go) dodged = true;
          const fc = go
            ? {
                ...none,
                aimX: foe.x,
                aimY: foe.y + 7,
                dash: true,
                move: 'water-escape' as const,
                dashAlong: false,
              }
            : none;
          stepFight(fight, [none, fc]);
          for (const e of fight.events) {
            if (e.kind === 'tell') tells++;
            if (e.kind === 'hit' && e.fighter === 1) struck++;
          }
        }
        return { tells, struck };
      };
      const still = run(false);
      expect(still.tells).toBe(ORBIT.count);
      expect(still.struck).toBeGreaterThanOrEqual(6);
      expect(run(true).struck).toBeLessThan(still.struck / 2);
    });

    it('clashes projectiles: the heavier flies on, weakened; equals shatter both', () => {
      const shoot = (a: 'cut' | 'shard', b: 'cut' | 'shard') => {
        const fight = pair(27);
        const [me, foe] = fight.fighters as [RtFighter, RtFighter];
        me.x = -5;
        me.y = 0;
        foe.x = 5;
        foe.y = 0;
        const clashes: { broke: string; both: boolean }[] = [];
        let hits = 0;
        // the foe throws first; you answer as its shot comes near (a cut) or at once (a shard)
        let mine = false;
        for (let i = 0; i < 90; i++) {
          const near = fight.bodies.some(
            (x) => x.active && x.owner === 1 && Math.hypot(x.x - me.x, x.y - me.y) < 8,
          );
          const go = !mine && (a === 'shard' ? i === 0 : near);
          if (go) mine = true;
          stepFight(fight, [
            { ...noControls(), aimX: 10, aimY: 0, press: go ? [SLOT[a]] : [] },
            { ...noControls(), aimX: -10, aimY: 0, press: i === 0 ? [SLOT[b]] : [] },
          ]);
          for (const e of fight.events) {
            if (e.kind === 'clash') clashes.push({ broke: e.broke, both: e.both });
            if (e.kind === 'hit') hits++;
          }
        }
        return { clashes, hits };
      };
      // the cut (1.9) outweighs the shard (1.2): the shard breaks
      const cutShard = shoot('cut', 'shard');
      expect(cutShard.clashes[0]).toEqual({ broke: 'ice-shard', both: false });
      // two shards of peers shatter each other and strike no one
      const shards = shoot('shard', 'shard');
      expect(shards.clashes[0]).toEqual({ broke: 'ice-shard', both: true });
      expect(shards.hits).toBe(0);
    });

    it('lets a skilled AI beat R2s AI more often than not', () => {
      let wins = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const f = runHeadless(
          createFight(
            seed,
            lineUp([
              { realm: 'qi-condensation', stage: 5, count: 1, ai: true, mastery: 0, skill: 1 },
              { realm: 'qi-condensation', stage: 5, count: 1, ai: true, mastery: 0, skill: 0.5 },
            ]),
          ),
          200,
        );
        if (f.winner === 0) wins++;
      }
      expect(wins).toBeGreaterThanOrEqual(6);
    });

    it('plays the held technique’s basic string on the left button, and a spell leaves it held', () => {
      const fight = pair(28);
      const me = fight.fighters[0]!;
      const none = { ...noControls(), aimX: 0, aimY: 30 };
      const swings = () => {
        const out: number[] = [];
        for (let k = 0; k < 3; k++) {
          stepFight(fight, [{ ...none, basic: true }, none]);
          out.push(me.cast?.basic ?? -1);
          for (let i = 0; i < 40 && (me.cast || me.recover > 0); i++) stepFight(fight, [none, none]);
        }
        return out;
      };
      // the sword string by default: cut, cut, thrust, at no qi and no focus
      const qi = me.qi;
      expect(swings()).toEqual([0, 1, 2]);
      expect(me.qi).toBeGreaterThanOrEqual(qi);
      expect(Object.values(me.cooldowns).every((c) => c === 0)).toBe(true);
      // pressing Ice Shard casts it and makes frost needles the basic
      stepFight(fight, [{ ...none, press: [1] }, none]);
      expect(me.stance).toBe('ice-shard');
      for (let i = 0; i < 60 && (me.cast || me.recover > 0); i++) stepFight(fight, [none, none]);
      // the Kindling Ring is a spell only: it leaves the needles held
      stepFight(fight, [{ ...none, press: [2] }, none]);
      expect(me.stance).toBe('ice-shard');
      // a pause past the window starts the string over
      for (let i = 0; i < 120; i++) stepFight(fight, [none, none]);
      expect(me.combo).toBe(0);
    });

    it('links a finisher pressed in time off the string’s last swing', () => {
      const run = (wait: number) => {
        const fight = pair(29);
        const me = fight.fighters[0]!;
        const none = { ...noControls(), aimX: 0, aimY: 30 };
        for (let k = 0; k < 3; k++) {
          stepFight(fight, [{ ...none, basic: true }, none]);
          for (let i = 0; i < 40 && (me.cast || me.recover > 0); i++) stepFight(fight, [none, none]);
        }
        for (let i = 0; i < wait; i++) stepFight(fight, [none, none]);
        stepFight(fight, [{ ...none, press: [0] }, none]);
        return { linked: fight.events.some((e) => e.kind === 'link'), windup: me.cast?.windup ?? 0 };
      };
      const inTime = run(2);
      const late = run(60);
      expect(inTime.linked).toBe(true);
      expect(late.linked).toBe(false);
      expect(inTime.windup).toBeLessThan(late.windup * 0.5);
    });

    it('sends the ring to the soft target, the foe nearest the aim', () => {
      const fight = createFight(
        26,
        lineUp([
          { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0 },
          { realm: 'qi-condensation', stage: 1, count: 2, ai: false, mastery: 0 },
        ]),
      );
      const [me, near, far] = fight.fighters as [RtFighter, RtFighter, RtFighter];
      me.x = 0;
      me.y = 0;
      near.x = 4;
      near.y = 0;
      far.x = 0;
      far.y = 9;
      const aim = { ...noControls(), aimX: 0, aimY: 8 };
      expect(rtSoftTarget(fight.fighters, me, 0, 8)).toBe(far);
      stepFight(fight, [{ ...aim, press: [2] }, noControls(), noControls()]);
      for (let i = 0; i < 30; i++) stepFight(fight, [aim, noControls(), noControls()]);
      expect(fight.bodies[0]!.target).toBe(far.index);
    });
  });
});
