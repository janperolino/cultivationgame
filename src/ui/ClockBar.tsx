// The clock's bar at the top of every screen (design § How time passes): pause and play, and the
// map's speeds, 1×, 2× and 4× from the start and more as the realms open them. Space pauses too.
// The world runs only while you play: a menu, a hidden tab or a closed game holds it. Seclusion is
// the top speed, a year in about half a minute, taken while you stand still.
import { realm } from '../content/realms.ts';
import { SPEEDS } from '../content/time.ts';
import { deckHeld } from '../core/cards.ts';
import { speedNow, speedsOpen } from '../core/loop.ts';
import { canPayUpkeep, seclusionMonthCost, whyNotSeclude } from '../core/seclusion.ts';
import type { GameState } from '../core/state.ts';
import { useNav } from './nav.ts';
import { CLOCK_SCREENS, useGame, type PauseWhy } from './store.ts';

/** What the clock is doing now, in a few words. */
function clockWords(game: GameState, paused: PauseWhy | null, here: string | null): string {
  if (game.ended) return 'The life has ended';
  if (paused === 'card') return 'Paused: a card came in';
  if (paused) return 'Paused';
  if (game.fight) return 'Held by the fight';
  if (game.goin) return 'Held by the scene';
  if (here && !CLOCK_SCREENS.has(here)) return 'Waits while this menu is open';
  if (game.time.secluded) return 'In seclusion: a year in half a minute';
  if (here === 'cultivate')
    return deckHeld(game) || canPayUpkeep(game)
      ? 'At the seat: a year an hour'
      : "At the seat: your pouch can't pay its stones";
  return 'Running';
}

export function ClockBar({ game }: { game: GameState }) {
  const paused = useGame((s) => s.paused);
  const togglePause = useGame((s) => s.togglePause);
  const pickSpeed = useGame((s) => s.pickSpeed);
  const seclude = useGame((s) => s.seclude);
  const openEyes = useGame((s) => s.openEyes);
  const ended = useGame((s) => (s.away?.secluded ? (s.away.stopped ?? null) : null));
  const here = useNav((s) => s.here);
  const open = speedsOpen(game);
  const speed = speedNow(game);
  const secluded = !!game.time.secluded;
  const whyNot = secluded ? null : whyNotSeclude(game);
  const cost = Math.ceil(seclusionMonthCost(game));
  return (
    <div className="clock-bar">
      <button
        type="button"
        className={`clock-play${paused ? ' is-paused' : ''}`}
        onClick={togglePause}
        aria-label={paused ? 'Play the clock (Space)' : 'Pause the clock (Space)'}
        title={paused ? 'Play (Space)' : 'Pause (Space)'}
      >
        {paused ? '▶' : '❚❚'}
      </button>
      <div className="seg clock-speeds" role="group" aria-label="Map speed">
        {SPEEDS.map((v) => {
          const locked = !open.includes(v.x);
          return (
            <button
              key={v.x}
              type="button"
              disabled={locked}
              aria-pressed={!paused && !secluded && speed === v.x}
              title={locked ? `${realm(v.opens).name} opens ${v.x}×` : `${v.x}× speed`}
              onClick={() => pickSpeed(v.x)}
            >
              {v.x}×
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className={`clock-seclude${secluded ? ' is-on' : ''}`}
        disabled={!secluded && !!whyNot}
        aria-pressed={secluded}
        title={
          secluded
            ? "Open your eyes: back to the map's clock"
            : (whyNot ??
              `Seclusion: a year in half a minute, ${cost} low-grade stones a month. It stops at your realm's gate, a year before your lifespan's edge, when the stones run out or something reaches your door.`)
        }
        onClick={secluded ? openEyes : seclude}
      >
        {secluded ? 'Open your eyes' : 'Seclude'}
      </button>
      <small className="clock-words">
        {ended && !secluded ? `Out of seclusion: ${ended}` : clockWords(game, paused, here)}
      </small>
    </div>
  );
}
