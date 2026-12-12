// How time passes (design § How the two halves connect, How time passes): the knobs of the live
// clock, its speeds and seclusion. Nothing passes while the game is closed; the map's clock runs
// until you pause it, the seat keeps its own pace, and seclusion is the clock's top speed.
import type { RealmId } from './realms.ts';

/** A map day at normal speed, by default: 30 real seconds, so a map year is three real hours. */
export const DEFAULT_DAY_MS = 30_000;

/** The day lengths Settings offers (Jan: "that should be the default only"). */
export const DAY_LENGTHS_MS: readonly number[] = [15_000, 30_000, 60_000];

/**
 * The map's speeds and the realm that opens each (Jan, 2026-12-11: some of the faster speeds open
 * ahead of time): 1×, 2× and 4× from the start, 8× at Foundation, 16× at Core Formation.
 */
export const SPEEDS: readonly { x: number; opens: RealmId }[] = [
  { x: 1, opens: 'qi-condensation' },
  { x: 2, opens: 'qi-condensation' },
  { x: 4, opens: 'qi-condensation' },
  { x: 8, opens: 'foundation-establishment' },
  { x: 16, opens: 'core-formation' },
];

/**
 * The seat's pace while you sit at Cultivate's figure: today's year an hour, whatever the map's
 * day length or speed (Claude's call in the design write-up).
 */
export const SEAT_YEAR_MS = 3_600_000;

/**
 * Seclusion is the clock's top speed (Jan, 2026-12-11: "seclusion should just be a faster speed
 * up actually. With less chance of encounters"): a year in about 30 real seconds, only while you
 * sit still.
 */
export const SECLUSION_YEAR_MS = 30_000;

/** The paced decks draw this share as often in seclusion: a quarter (Jan's call). */
export const SECLUSION_CARD_PACE = 0.25;

/**
 * A month in seclusion, or at the seat, drinks this share of an ordinary month's pay at your
 * realm (Jan's call: half), so ten years of seclusion to Foundation costs about five years' pay.
 */
export const SECLUSION_COST_SHARE = 0.5;

/** Seclusion stops this many days before your lifespan's edge: a year (Claude's call). */
export const SECLUSION_LIFESPAN_MARGIN_YEARS = 1;

/**
 * The real hours one realm's whole lifespan used to last on the old per-realm calendar. The clock
 * no longer runs on it; the paced decks still read it, so a game year holds as many cards as it
 * did (design § The cards: one every 3 to 5 real minutes at that old pace).
 */
export const PACE_HOURS_PER_LIFESPAN = 120;
