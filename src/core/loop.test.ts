import { describe, expect, it } from 'vitest';
import {
  advance,
  catchUp,
  catchUpInSlices,
  daysPerRealMs,
  offlineMs,
  paceDaysPerMs,
  realmYearsPerHour,
  setDayLength,
  setSpeed,
  speedsOpen,
  type DayStep,
} from './loop.ts';
import { cultivate } from './life.ts';
import { ageYears, DAYS_PER_YEAR, lifespanEdgeDay, newLife, START_AGE } from './state.ts';

const HOUR = 3_600_000;

describe('the live clock', () => {
  it('runs a map day in 30 real seconds at normal speed, a year in three hours', () => {
    const r = advance(newLife({ name: 'A' }), 30_000);
    expect(r.days).toBeCloseTo(1, 6);
    const year = advance(newLife({ name: 'A' }), 3 * HOUR);
    expect(year.days).toBeCloseTo(DAYS_PER_YEAR, 6);
    expect(ageYears(year.state.player, year.state.calendar.day)).toBeCloseTo(START_AGE + 1, 6);
    expect(year.usedMs).toBe(3 * HOUR);
    expect(year.atEdge).toBe(false);
  });

  it('takes the day length and the speed from the life', () => {
    const s = setDayLength(newLife({ name: 'A' }), 15_000);
    expect(advance(s, 30_000).days).toBeCloseTo(2, 6);
    expect(advance(setSpeed(s, 4), 30_000).days).toBeCloseTo(8, 6);
  });

  it('keeps the seat at a year an hour whatever the map does', () => {
    const s = setSpeed(newLife({ name: 'A' }), 4);
    expect(advance(s, HOUR, { pace: 'seat' }).days).toBeCloseTo(DAYS_PER_YEAR, 6);
    expect(daysPerRealMs(s, 'seat')).toBeCloseTo(DAYS_PER_YEAR / HOUR, 12);
  });

  it('opens 1×, 2× and 4× from the start and the rest with the realms', () => {
    const s = newLife({ name: 'A' });
    expect(speedsOpen(s)).toEqual([1, 2, 4]);
    expect(setSpeed(s, 8)).toBe(s);
    const at = (realm: typeof s.player.qi.realm) => ({
      ...s,
      player: { ...s.player, qi: { ...s.player.qi, realm } },
    });
    expect(speedsOpen(at('foundation-establishment'))).toEqual([1, 2, 4, 8]);
    expect(speedsOpen(at('core-formation'))).toEqual([1, 2, 4, 8, 16]);
  });

  it('keeps the decks on the old calendar, about 120 real hours a lifespan', () => {
    expect(realmYearsPerHour('qi-condensation')).toBe(1);
    expect(realmYearsPerHour('foundation-establishment')).toBeCloseTo(1.67, 2);
    expect(paceDaysPerMs(newLife({ name: 'A' }))).toBeCloseTo(DAYS_PER_YEAR / HOUR, 12);
  });

  it('steps at most a day at a time', () => {
    const sizes: number[] = [];
    const step: DayStep = (s, days) => (sizes.push(days), s);
    const r = advance(setSpeed(newLife({ name: 'A' }), 4), HOUR, { step });
    expect(Math.max(...sizes)).toBeLessThanOrEqual(1);
    expect(r.days).toBeCloseTo(480, 6);
  });
});

describe('unattended time (the sims and the dev tools)', () => {
  it('counts time away, never negative, with no cap unless one is given', () => {
    expect(offlineMs(0, 5 * HOUR)).toBe(5 * HOUR);
    expect(offlineMs(0, 20 * HOUR)).toBe(20 * HOUR);
    expect(offlineMs(0, 20 * HOUR, 12 * HOUR)).toBe(12 * HOUR);
    expect(offlineMs(10 * HOUR, 0)).toBe(0);
  });

  it('runs unattended time as offline days on the old calendar', () => {
    const offlineFlags = new Set<boolean>();
    const step: DayStep = (s, _d, ctx) => (offlineFlags.add(ctx.offline), s);
    const r = catchUp(newLife({ name: 'A' }), 1000, 1000 + 12 * HOUR, { step });
    expect(r.awayMs).toBe(12 * HOUR);
    expect(r.countedMs).toBe(12 * HOUR);
    expect(r.days).toBeCloseTo(12 * DAYS_PER_YEAR, 6);
    expect([...offlineFlags]).toEqual([true]);
  });

  it('stops time at the lifespan edge instead of killing you', () => {
    const s = newLife({ name: 'A' });
    const edge = lifespanEdgeDay(s.player);
    const nearEnd = { ...s, calendar: { day: edge - 90 } }; // three months left
    const r = catchUp(nearEnd, 0, 12 * HOUR);
    expect(r.atEdge).toBe(true);
    expect(r.state.calendar.day).toBe(edge);
    expect(r.days).toBeCloseTo(90, 6);
    expect(r.usedMs).toBeCloseTo(HOUR / 4, 0);
    // Nothing more passes once at the edge.
    expect(advance(r.state, HOUR).days).toBe(0);
  });
});

describe('a long time away in slices', () => {
  it('lands where one catch-up does, pausing between slices', async () => {
    const s = newLife({ name: 'A', seed: 'slices' });
    const whole = catchUp(s, 0, 12 * HOUR, { step: cultivate });
    let pauses = 0;
    const sliced = await catchUpInSlices(s, 0, 12 * HOUR, {
      step: cultivate,
      pause: async () => {
        pauses += 1;
      },
    });
    expect(pauses).toBeGreaterThan(0);
    expect(sliced.days).toBeCloseTo(whole.days, 6);
    expect(sliced.state.calendar.day).toBeCloseTo(whole.state.calendar.day, 6);
    expect(sliced.state.player.qi).toEqual(whole.state.player.qi);
    expect(sliced.state.chronicle.length).toBe(whole.state.chronicle.length);
    // Twelve hours away twice over, the Border Wilds' cast living each season of it (N2).
  }, 90_000);
});
