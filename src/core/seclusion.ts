// Seclusion (design § How the two halves connect, How time passes): the clock's top speed, a year
// in about 30 real seconds, taken only while you sit still. It runs your wheel as set at the plain
// rate, with minor breakthroughs on your auto setting, and drinks spirit stones a month. It stops by
// itself at a realm's gate, a year before your lifespan's edge, when the stones run out, and when
// something reaches your door (an urgent card: a raid on your abode, a summons). The busy map's
// groups will add their own stops through `addSeclusionStop`.
import { DAYS_PER_MONTH, DAYS_PER_YEAR } from '../content/calendar.ts';
import { AUTO_SETTINGS, BAR_CAP } from '../content/cultivation.ts';
import { monthWage } from '../content/bonds.ts';
import { card } from '../content/cards/index.ts';
import { SECLUSION_COST_SHARE, SECLUSION_LIFESPAN_MARGIN_YEARS } from '../content/time.ts';
import { barFill, LADDERS, nextStep } from './cultivation.ts';
import { canPay, spend, stonesOf, withStones } from './purse.ts';
import { lifespanEdgeDay, realmOf, withPlayer, type GameState } from './state.ts';

/** A month in seclusion, or at the seat, in low-grade stones: half a month's pay at your realm. */
export function seclusionMonthCost(s: GameState): number {
  return monthWage(realmOf(s.player)) * SECLUSION_COST_SHARE;
}

/** A day's share of the month's cost. */
export function seclusionDayCost(s: GameState): number {
  return seclusionMonthCost(s) / DAYS_PER_MONTH;
}

/** Whether the purse can pay the next day of seclusion or the seat. */
export function canPayUpkeep(s: GameState): boolean {
  return canPay(stonesOf(s.player), seclusionDayCost(s));
}

/** Pays `days` of seclusion's upkeep, as far as the purse reaches. */
export function payUpkeep(s: GameState, days: number): GameState {
  const price = seclusionDayCost(s) * days;
  if (price <= 0) return s;
  return withPlayer(s, withStones(s.player, spend(stonesOf(s.player), price)));
}

/** The day seclusion stops before the lifespan's edge. */
export function seclusionLastDay(s: GameState): number {
  return lifespanEdgeDay(s.player) - SECLUSION_LIFESPAN_MARGIN_YEARS * DAYS_PER_YEAR;
}

/** The qi ladder waits at its realm's gate: a major breakthrough next, its bar full to the cap. */
export function atRealmGate(s: GameState): boolean {
  const qi = s.player.qi;
  return nextStep(qi).kind === 'major' && barFill(qi) >= BAR_CAP - 1e-9;
}

/** A rule that ends seclusion: given the state before a step and after it, why it ends, or null. */
export interface SeclusionStop {
  id: string;
  check: (before: GameState, after: GameState) => string | null;
}

const STOPS: SeclusionStop[] = [
  { id: 'ended', check: (_, s) => (s.ended ? 'Your life has ended.' : null) },
  { id: 'fight', check: (_, s) => (s.fight ? 'A fight finds you.' : null) },
  { id: 'scene', check: (_, s) => (s.goin ? 'You went into a scene.' : null) },
  {
    id: 'course',
    check: (_, s) => (s.map?.course ? 'You set out on the road; seclusion needs you still.' : null),
  },
  {
    id: 'gate',
    check: (_, s) =>
      atRealmGate(s)
        ? 'Your qi stands full at the gate of the next realm. The major breakthrough needs you, and what the world holds for it.'
        : null,
  },
  {
    id: 'minor',
    check: (_, s) => {
      if (AUTO_SETTINGS[s.player.plan.auto].minOdds !== Infinity) return null;
      const which = LADDERS.find(
        (l) => nextStep(s.player[l]).kind === 'minor' && barFill(s.player[l]) >= 1,
      );
      return which
        ? 'A minor breakthrough waits for your word: your auto setting is "Only when I say".'
        : null;
    },
  },
  {
    id: 'lifespan',
    check: (_, s) =>
      s.calendar.day >= seclusionLastDay(s)
        ? 'A year is left of your lifespan; you open your eyes.'
        : null,
  },
  {
    id: 'stones',
    check: (_, s) => (canPayUpkeep(s) ? null : 'Your spirit stones have run out.'),
  },
  {
    // Something at your door: an urgent card that came in this step, a raid on your abode among
    // them. Cards that can wait queue for the seclusion's card instead.
    id: 'door',
    check: (before, after) => {
      const had = new Set(before.cards.pending.map((p) => p.uid));
      const come = after.cards.pending.find((p) => !had.has(p.uid) && card(p.card).urgent);
      return come ? 'Something reaches your door, and its card waits for you.' : null;
    },
  },
];

/**
 * Adds a stop: the busy map's groups (a visitor, a summons, hunters) end seclusion where they
 * arrive (design § How time passes). A rule with the same id replaces the old one.
 */
export function addSeclusionStop(rule: SeclusionStop): void {
  const i = STOPS.findIndex((r) => r.id === rule.id);
  if (i >= 0) STOPS[i] = rule;
  else STOPS.push(rule);
}

/** Why seclusion ends between two states, or null while it runs on. */
export function seclusionStop(before: GameState, after: GameState): string | null {
  for (const rule of STOPS) {
    const why = rule.check(before, after);
    if (why) return why;
  }
  return null;
}

/** Why seclusion can't begin now, or null when it can. */
export function whyNotSeclude(s: GameState): string | null {
  if (s.time.secluded) return 'You are already in seclusion.';
  if (s.cards.pending.some((p) => card(p.card).urgent))
    return 'Something waits at your door: meet its card first.';
  const why = seclusionStop(s, s);
  if (why === 'Your spirit stones have run out.')
    return `Seclusion drinks ${Math.ceil(seclusionMonthCost(s))} low-grade stones a month, and your pouch can't pay a day.`;
  return why;
}

/** Begins seclusion when it can; the state is unchanged otherwise. */
export function startSeclusion(s: GameState): GameState {
  if (whyNotSeclude(s)) return s;
  return { ...s, time: { ...s.time, secluded: { since: s.calendar.day } } };
}

/** Ends seclusion: the clock goes back to the map's speed. */
export function stopSeclusion(s: GameState): GameState {
  if (!s.time.secluded) return s;
  return { ...s, time: { ...s.time, secluded: null } };
}
