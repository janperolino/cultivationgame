import { describe, expect, it } from 'vitest';
import { BAR_CAP } from '../content/cultivation.ts';
import { DAYS_PER_YEAR } from '../content/calendar.ts';
import { barSize } from './cultivation.ts';
import { playDay, pushCard } from './cards.ts';
import { advance, daysPerRealMs, type DayStep } from './loop.ts';
import { cultivate } from './life.ts';
import { stonesOf, withStones, worthOf } from './purse.ts';
import {
  addSeclusionStop,
  atRealmGate,
  canPayUpkeep,
  seclusionLastDay,
  seclusionMonthCost,
  seclusionStop,
  startSeclusion,
  stopSeclusion,
  whyNotSeclude,
} from './seclusion.ts';
import { lifespanEdgeDay, newLife, withPlayer, type GameState } from './state.ts';

function rich(n = 10_000): GameState {
  const s = newLife({ name: 'A' });
  return withPlayer(s, withStones(s.player, [n, 0, 0, 0]));
}

describe('seclusion, the top speed', () => {
  it('runs a year in half a minute, whatever the map speed', () => {
    const s = startSeclusion(rich());
    expect(s.time.secluded).not.toBeNull();
    expect(daysPerRealMs(s, 'map')).toBeCloseTo(DAYS_PER_YEAR / 30_000, 12);
    const r = advance(s, 30_000, { pace: 'map' });
    expect(r.days).toBeCloseTo(DAYS_PER_YEAR, 6);
    expect(r.stopped).toBeUndefined();
  });

  it('costs half a month of pay a month, paid a day at a time', () => {
    const s = startSeclusion(rich(1_000));
    const month = seclusionMonthCost(s);
    expect(month).toBe(15);
    const r = advance(s, 30_000 / 12);
    expect(worthOf(stonesOf(r.state.player))).toBeCloseTo(1_000 - month, 6);
  });

  it('ends when the stones run out, and needs a day of them to begin', () => {
    const none = newLife({ name: 'A' });
    const broke = withPlayer(none, withStones(none.player, [0, 0, 0, 0]));
    expect(canPayUpkeep(broke)).toBe(false);
    expect(whyNotSeclude(broke)).toMatch(/stones a month/);
    expect(startSeclusion(broke)).toBe(broke);
    const s = startSeclusion(rich(20));
    const r = advance(s, 30_000);
    expect(r.stopped).toBe('Your spirit stones have run out.');
    expect(r.state.time.secluded).toBeNull();
    // The rest of the stretch ran on the map's clock: far less than a year passed.
    expect(r.days).toBeLessThan(60);
  });

  it("stops at the realm's gate, the bar full to the cap", () => {
    const s = rich();
    const stage9 = { ...s.player.qi, stage: 9 };
    const qi = { ...stage9, bar: barSize(stage9) * BAR_CAP };
    const atGate = withPlayer(s, { ...s.player, qi });
    expect(atRealmGate(atGate)).toBe(true);
    expect(whyNotSeclude(atGate)).toMatch(/gate of the next realm/);
  });

  it("stops a year before the lifespan's edge", () => {
    const s = startSeclusion(rich(1e9));
    const near = { ...s, calendar: { ...s.calendar, day: seclusionLastDay(s) - 10 } };
    const r = advance(near, 30_000);
    expect(r.stopped).toMatch(/A year is left/);
    expect(lifespanEdgeDay(r.state.player) - r.state.calendar.day).toBeGreaterThan(
      DAYS_PER_YEAR - 20,
    );
  });

  it('needs you still: a course set stops it', () => {
    const s = startSeclusion(rich());
    const moving = { ...s, map: { ...s.map!, course: {} as never } };
    expect(seclusionStop(moving, moving)).toMatch(/set out on the road/);
  });

  it('stops at a minor when the auto setting is "Only when I say"', () => {
    const s = rich();
    const off = withPlayer(s, {
      ...s.player,
      plan: { ...s.player.plan, auto: 'off' },
      qi: { ...s.player.qi, bar: barSize(s.player.qi) },
    });
    expect(seclusionStop(off, off)).toMatch(/minor breakthrough waits/);
  });

  it('runs the wheel at the plain rate and opens its eyes on your word', () => {
    const s = startSeclusion(rich());
    const r = advance(s, 3_000, { step: cultivate });
    expect(r.state.player.qi.bar).toBeGreaterThan(s.player.qi.bar);
    expect(stopSeclusion(r.state).time.secluded).toBeNull();
  });

  it('runs the game day step, queueing what can wait', () => {
    const s = startSeclusion(rich());
    const r = advance(s, 30_000, { step: playDay });
    expect(r.days).toBeGreaterThan(0);
    expect(r.state.cards.pending.length).toBeLessThanOrEqual(3);
  });

  it('takes more stops from later systems', () => {
    addSeclusionStop({ id: 'test-never', check: (_, s) => (s.calendar.day > 1e12 ? 'x' : null) });
    expect(seclusionStop(rich(), rich())).toBeNull();
  });

  it('stops when something reaches the door: a raid on the abode', () => {
    const raid: DayStep = (s) => (s.calendar.day > 40 ? pushCard(s, 'raid-thieves') : s);
    const r = advance(startSeclusion(rich()), 30_000, { step: raid });
    expect(r.stopped).toMatch(/reaches your door/);
    expect(r.state.time.secluded).toBeNull();
    expect(r.state.cards.pending.some((p) => p.card === 'raid-thieves')).toBe(true);
  });

  it('lets a card that can wait queue, and waits for one at the door before it begins', () => {
    const s = startSeclusion(rich());
    const waiting = pushCard(rich(), 'raid-beast');
    expect(whyNotSeclude(waiting)).toMatch(/waits at your door/);
    expect(seclusionStop(s, s)).toBeNull();
  });
});
