// The clock's bar at the top of every screen (design § How time passes): pause and play, and the
// map's speeds, 1×, 2× and 4× from the start and more as the realms open them. Space pauses too.
// The world runs only while you play: a menu, a hidden tab or a closed game holds it.
import { realm } from '../content/realms.ts';
import { SPEEDS } from '../content/time.ts';
import { speedNow, speedsOpen } from '../core/loop.ts';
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
  if (here === 'cultivate') return 'At the seat: a year an hour';
  return 'Running';
}

export function ClockBar({ game }: { game: GameState }) {
  const paused = useGame((s) => s.paused);
  const togglePause = useGame((s) => s.togglePause);
  const pickSpeed = useGame((s) => s.pickSpeed);
  const here = useNav((s) => s.here);
  const open = speedsOpen(game);
  const speed = speedNow(game);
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
              aria-pressed={!paused && speed === v.x}
              title={locked ? `${realm(v.opens).name} opens ${v.x}×` : `${v.x}× speed`}
              onClick={() => pickSpeed(v.x)}
            >
              {v.x}×
            </button>
          );
        })}
      </div>
      <small className="clock-words">{clockWords(game, paused, here)}</small>
    </div>
  );
}
