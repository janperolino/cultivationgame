// Time (design § How the two halves connect, How time passes): real milliseconds become in-game
// days. The map's clock runs live while you play, at a day's length and a speed you pick; the
// seat keeps its own pace while you sit at Cultivate's figure; seclusion is the top speed. Nothing
// passes while the game is closed. `catchUp` runs a stretch of unattended time for the sims, the
// tests and the dev tools; the game itself never applies time away.
import { realm, realmIndex, type RealmId } from '../content/realms.ts';
import {
  PACE_HOURS_PER_LIFESPAN,
  SEAT_YEAR_MS,
  SECLUSION_YEAR_MS,
  SPEEDS,
} from '../content/time.ts';
import type { Seat } from './attention.ts';
import { payUpkeep, seclusionStop, stopSeclusion } from './seclusion.ts';
import { DAYS_PER_YEAR, lifespanEdgeDay, realmOf, type GameState } from './state.ts';

export const TICKS_PER_SECOND = 4;
export const TICK_MS = 1000 / TICKS_PER_SECOND;

const MS_PER_HOUR = 3_600_000;

/** Which clock a stretch of time runs on: the map's, the seat's or seclusion's. */
export type Pace = 'map' | 'seat' | 'secluded';

/** The speeds this life has opened: 1×, 2× and 4× from the start, more with the realms. */
export function speedsOpen(s: GameState): number[] {
  const at = realmIndex(realmOf(s.player));
  return SPEEDS.filter((v) => realmIndex(v.opens) <= at).map((v) => v.x);
}

/** Picks a speed this life has opened; any other leaves the state as it was. */
export function setSpeed(s: GameState, x: number): GameState {
  if (!speedsOpen(s).includes(x) || s.time.speed === x) return s;
  return { ...s, time: { ...s.time, speed: x } };
}

/** Sets a map day's real length at normal speed. */
export function setDayLength(s: GameState, ms: number): GameState {
  if (!(ms > 0) || s.time.dayMs === ms) return s;
  return { ...s, time: { ...s.time, dayMs: ms } };
}

/** The map's speed in force: the one picked, or the fastest opened when a save holds more. */
export function speedNow(s: GameState): number {
  const open = speedsOpen(s);
  return open.includes(s.time.speed) ? s.time.speed : Math.max(...open);
}

/**
 * In-game days per real millisecond on a clock. Seclusion, while it runs, is the clock whatever
 * is asked: the top speed.
 */
export function daysPerRealMs(s: GameState, pace: Pace = 'map'): number {
  const p: Pace = s.time.secluded ? 'secluded' : pace;
  if (p === 'secluded') return DAYS_PER_YEAR / SECLUSION_YEAR_MS;
  if (p === 'seat') return DAYS_PER_YEAR / SEAT_YEAR_MS;
  return speedNow(s) / s.time.dayMs;
}

/**
 * The old per-realm calendar's years per real hour (1 at Qi Condensation, about 1.7 at
 * Foundation). The clock no longer runs on it; the paced decks still do, so a game year holds the
 * cards it did.
 */
export function realmYearsPerHour(id: RealmId): number {
  return realm(id).lifespan / PACE_HOURS_PER_LIFESPAN;
}

/** In-game days per real millisecond at the decks' pace: the old calendar of your realm. */
export function paceDaysPerMs(s: GameState): number {
  return (realmYearsPerHour(realmOf(s.player)) * DAYS_PER_YEAR) / MS_PER_HOUR;
}

export interface StepContext {
  /** True for a stretch of unattended time (`catchUp`): at most three cards wait, the rest settle. */
  offline: boolean;
  /** The seat while you play (core/attention.ts); away when absent, unattended or secluded. */
  seat?: Seat;
  /** Seclusion runs: the plain rate, the paced decks at a quarter, the upkeep paid. */
  secluded?: boolean;
  /** The seat's months drink stones as seclusion's do: set while you sit at the figure. */
  upkeep?: boolean;
}

/**
 * What happens over a stretch of in-game days, at most one day at a time. The calendar has
 * already moved when it is called. core/life.ts's `cultivate` is the game's step.
 */
export type DayStep = (s: GameState, days: number, ctx: StepContext) => GameState;

const passTime: DayStep = (s) => s;

export interface AdvanceResult {
  state: GameState;
  /** In-game days that passed. */
  days: number;
  /** Real milliseconds that were used; less than asked when the life reached its edge. */
  usedMs: number;
  /** Time stopped at the lifespan edge. Death never comes from the clock alone. */
  atEdge: boolean;
  /** Seclusion ended in this stretch, and why (core/seclusion.ts). */
  stopped?: string;
}

export interface AdvanceOptions {
  step?: DayStep;
  /** A stretch of unattended time, run on the decks' old calendar (`catchUp`). */
  offline?: boolean;
  seat?: Seat;
  /** The clock this stretch runs on while you play; seclusion overrides it while it runs. */
  pace?: Pace;
  /** The seat's upkeep is paid this stretch (you sit at the figure). */
  upkeep?: boolean;
  maxSteps?: number;
}

/**
 * Runs `realMs` of real time through the calendar, one in-game day or less per step. With
 * `maxSteps` it stops early, and calling it again with the time left runs the same steps on.
 * Seclusion's stops are checked around every step, so it ends where it lands and the rest of the
 * stretch runs on the map's clock.
 */
export function advance(s: GameState, realMs: number, opts: AdvanceOptions = {}): AdvanceResult {
  const step = opts.step ?? passTime;
  // Unattended time is away by definition: going in or closing the tab never counts as attending.
  const offline = opts.offline ?? false;
  let state = s;
  let remaining = Math.max(0, realMs);
  let days = 0;
  let steps = 0;
  let stopped: string | undefined;

  while (remaining > 0 && steps < (opts.maxSteps ?? Infinity)) {
    // A life that has ended stands still until a new one begins, and a fight holds the clock
    // until it ends (Fights you play).
    if (state.ended || state.fight) break;
    // A scene holds the clock too (P3.9): unattended time banks while it is open and lands when
    // you leave it; the time you spend in it typing costs nothing.
    if (state.goin) {
      if (offline) {
        state = { ...state, goin: { ...state.goin, banked: state.goin.banked + remaining } };
        remaining = 0;
      }
      break;
    }
    // Seclusion ends before a step it can't take: no stones, a course set, the gate reached.
    if (!offline && state.time.secluded) {
      const why = seclusionStop(state, state);
      if (why) {
        state = stopSeclusion(state);
        stopped = why;
      }
    }
    const edge = lifespanEdgeDay(state.player);
    const room = edge - state.calendar.day;
    if (room <= 0) break;
    const secluded = !offline && !!state.time.secluded;
    // Speed is read each step, so a breakthrough or a stop mid-run changes the clock from then on.
    const rate = offline ? paceDaysPerMs(state) : daysPerRealMs(state, opts.pace);
    const chunkDays = Math.min(1, room, remaining * rate);
    const chunkMs = Math.min(remaining, chunkDays / rate);
    if (chunkDays <= 0 || chunkMs <= 0) break;
    const day = Math.min(edge, state.calendar.day + chunkDays);
    const ctx: StepContext = offline
      ? { offline }
      : secluded
        ? { offline, secluded, upkeep: true }
        : { offline, seat: opts.seat, upkeep: opts.upkeep ?? false };
    const before = state;
    state = step({ ...state, calendar: { ...state.calendar, day } }, chunkDays, ctx);
    // A month in seclusion, or at the seat, drinks its stones a day at a time.
    if (ctx.upkeep) state = payUpkeep(state, chunkDays);
    if (secluded && state.time.secluded) {
      const why = seclusionStop(before, state);
      if (why) {
        state = stopSeclusion(state);
        stopped = why;
      }
    }
    days += chunkDays;
    steps += 1;
    remaining -= chunkMs;
    // Float dust left by the division would otherwise run a whole extra step for nothing.
    if (remaining < 1e-6) remaining = 0;
  }

  return {
    state,
    days,
    usedMs: Math.max(0, realMs) - remaining,
    atEdge: state.calendar.day >= lifespanEdgeDay(state.player),
    ...(stopped ? { stopped } : {}),
  };
}

export interface OfflineResult extends AdvanceResult {
  /** Real time since the last save. */
  awayMs: number;
  /** The part of it that counted, after the cap. */
  countedMs: number;
}

/** Real time away that counts: never negative (clock changes), at most the cap when one is given. */
export function offlineMs(savedAt: number, now: number, capMs = Infinity): number {
  return Math.min(Math.max(0, now - savedAt), capMs);
}

/** Runs the time since `savedAt` as unattended time, for the sims, the tests and the dev tools. */
export function catchUp(
  s: GameState,
  savedAt: number,
  now: number,
  opts: { step?: DayStep; capMs?: number } = {},
): OfflineResult {
  const countedMs = offlineMs(savedAt, now, opts.capMs);
  const result = advance(s, countedMs, { step: opts.step, offline: true });
  return { ...result, awayMs: Math.max(0, now - savedAt), countedMs };
}

/** Day steps a slice of a long catch-up runs before the page may draw: about a tenth of a second. */
const CATCH_UP_SLICE = 1_000;

/**
 * `catchUp` in slices, `pause` awaited between them, so a long time away never freezes the page
 * (12 hours at Nascent Soul is about 36,000 day steps). The slices run the steps one call would.
 * The caller supplies the pause (a timer in the browser), so core keeps no clock of its own.
 */
export async function catchUpInSlices(
  s: GameState,
  savedAt: number,
  now: number,
  opts: {
    step?: DayStep;
    capMs?: number;
    pause: () => Promise<void>;
    onProgress?: (share: number) => void;
  },
): Promise<OfflineResult> {
  const countedMs = offlineMs(savedAt, now, opts.capMs);
  let state = s;
  let remaining = countedMs;
  let days = 0;
  for (;;) {
    const r = advance(state, remaining, {
      step: opts.step,
      offline: true,
      maxSteps: CATCH_UP_SLICE,
    });
    state = r.state;
    days += r.days;
    remaining = Math.max(0, remaining - r.usedMs);
    if (remaining < 1e-6 || r.usedMs <= 0 || r.atEdge || state.ended) break;
    opts.onProgress?.(1 - remaining / countedMs);
    await opts.pause();
  }
  return {
    state,
    days,
    usedMs: countedMs - remaining,
    atEdge: state.calendar.day >= lifespanEdgeDay(state.player),
    awayMs: Math.max(0, now - savedAt),
    countedMs,
  };
}
