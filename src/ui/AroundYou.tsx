// Around you 周遭 (People and ties' design, Street time and Around you; P3.9b, the street's own
// column since N3, Jan's pick from docs/mockups/cast-seen-study.html). Under the banner on the
// right, the same slot on every place screen: a line every 15 to 30 seconds from its crowd, its
// hours, the cast here now, the place's word and what your deeds stirred (core/aroundYou.ts), the
// newest at the foot and older ones fading up; one in four is a small place card, taken up by its
// choices or by Go in with a key. A gathering on today at the place heads the column with Watch and
// Go in (N3). The column is the place's pulse: nothing waits on you. No popups, no GLM, and no
// looping paint: each line is static text on a still, ruled ground.
import { useEffect, useRef, useState } from 'react';
import type { AroundCard } from '../content/aroundYou.ts';
import { GATHERING_WORDS } from '../content/castSeen.ts';
import { aroundFindings, aroundGap, aroundLine, playCard } from '../core/aroundYou.ts';
import {
  gatheringsToday,
  gatheringTitle,
  gatheringWhere,
  watchGathering,
} from '../core/gatherings.ts';
import { branchOf } from '../core/crowd.ts';
import { BRANCHES } from '../content/hours.ts';
import type { MapPlace, RegionMap } from '../core/map/region.ts';
import type { GameState } from '../core/state.ts';
import { goInAt } from './goin.ts';
import { useSettings } from './settings.ts';
import { useGame } from './store.ts';
import { GoInHour } from './GoInHour.tsx';

interface Line {
  n: number;
  text: string;
  card: AroundCard | null;
  /** The hour it came, as its branch's glyph. */
  hour: string;
  /** What came of the card, once taken up. */
  done?: string;
}

/** Lines kept in the column; older ones fade up and off. */
const KEPT = 9;
/** Lines the column opens with: the street as you came into it. */
const OPENING = 4;

const hourGlyph = (day: number) => BRANCHES[branchOf(day)]?.hanzi ?? '';

function Gathered({ game, map, place }: { game: GameState; map: RegionMap; place: MapPlace }) {
  const keyed = useSettings((s) => !!s.openRouterKey);
  const [why, setWhy] = useState<string | null>(null);
  const today = gatheringsToday(game, place.id);
  if (!today.length) return null;
  return (
    <>
      {today.map((g) => {
        const words = GATHERING_WORDS[g.kind];
        const watch = () => {
          const s = useGame.getState().game;
          if (!s) return;
          const r = watchGathering(s, g.id);
          if (typeof r === 'string') return setWhy(r);
          useGame.getState().applyLife(() => r.state);
          setWhy(null);
        };
        return (
          <div key={g.id} className="street-gathering">
            <div className="street-gathering-head">
              <span className="hanzi">{words.hanzi}</span>
              <span>
                <strong>{gatheringTitle(game, g)}</strong>
                <small>{gatheringWhere(g)} · today</small>
              </span>
            </div>
            {g.watched && g.done ? (
              g.done.lines.map((l) => <p key={l}>{l}</p>)
            ) : g.done ? (
              <p className="muted">It is over; people are still talking about it.</p>
            ) : null}
            <div className="street-acts">
              {!g.watched && (
                <button type="button" className="goin-chip" onClick={watch}>
                  {g.done ? 'Hear how it went' : 'Watch'}
                </button>
              )}
              {keyed && !g.done && (
                <button
                  type="button"
                  className="goin-chip"
                  title="Go in: back a side, bet with the crowd, step in"
                  onClick={() =>
                    goInAt(
                      map,
                      place,
                      null,
                      undefined,
                      `${gatheringTitle(game, g)}, ${gatheringWhere(g)}, today.`,
                    )
                  }
                >
                  Go in 入 <GoInHour />
                </button>
              )}
            </div>
            {why && <p className="muted">{why}</p>}
          </div>
        );
      })}
    </>
  );
}

export function AroundYou({ map, place }: { map: RegionMap; place: MapPlace }) {
  const keyed = useSettings((s) => !!s.openRouterKey);
  const game = useGame((s) => s.game);
  const [lines, setLines] = useState<Line[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const n = useRef(0);
  useEffect(() => {
    let timer: number;
    let first = true;
    const next = () => {
      const g = useGame.getState().game;
      // What the place's kept frames turned up since you were here: told first.
      const opening = first;
      const f = first && g ? aroundFindings(g, place.id) : null;
      first = false;
      if (f?.lines.length) {
        useGame.getState().applyLife(() => f.state);
        const at = hourGlyph(g!.calendar.day);
        setLines(
          f.lines.slice(-KEPT).map((text, i) => ({ n: -1 - i, text, card: null, hour: at })),
        );
      } else if (g && opening) {
        // The street as you came into it: its last few lines at once, then one at a time.
        const at = hourGlyph(g.calendar.day);
        const lines = Array.from({ length: OPENING }, (_, i) => {
          const l = aroundLine(g, place.id, i);
          return { n: i, text: l.text, card: l.card, hour: at };
        }).filter((l, i, all) => i === 0 || all[i - 1]!.text !== l.text);
        n.current = OPENING;
        setLines(lines);
      } else if (g) {
        const i = n.current++;
        const l = aroundLine(g, place.id, i);
        const at = hourGlyph(g.calendar.day);
        // The street doesn't say the same thing twice running.
        setLines((ls) =>
          ls[ls.length - 1]?.text === l.text
            ? ls
            : [...ls, { n: i, text: l.text, card: l.card, hour: at }].slice(-KEPT),
        );
      }
      timer = window.setTimeout(next, aroundGap(place.id, n.current) * 1000);
    };
    timer = window.setTimeout(next, 1500);
    return () => window.clearTimeout(timer);
  }, [place.id]);
  const take = (l: Line, i: number) => {
    const g = useGame.getState().game;
    if (!g || !l.card) return;
    const r = playCard(g, l.card, i);
    if (typeof r === 'string') return;
    useGame.getState().applyLife(() => r.state);
    setLines((ls) => ls.map((x) => (x.n === l.n ? { ...x, done: r.text } : x)));
    setOpen(null);
  };
  if (!game) return null;
  return (
    <aside className="place-street" aria-live="polite">
      <div className="place-street-spine" aria-hidden="true">
        周遭
      </div>
      <div className="place-street-head">
        <strong>Around you</strong>
        <small>
          {place.name} · {hourGlyph(game.calendar.day)}
        </small>
        <Gathered game={game} map={map} place={place} />
      </div>
      <div className="place-street-lines">
        {lines.map((l, i) => (
          <div
            key={l.n}
            className={`place-street-line${l.card ? ' is-card' : ''}`}
            style={{ opacity: 0.4 + (0.6 * (i + 1)) / lines.length }}
          >
            <span className="place-street-hour" aria-hidden="true">
              {l.hour}
            </span>
            <p>{l.text}</p>
            {l.done ? (
              <p className="muted">{l.done}</p>
            ) : (
              l.card && (
                <div className="place-around-acts">
                  {open === l.n ? (
                    l.card.choices.map((c, ci) => (
                      <button
                        type="button"
                        key={c.label}
                        className="goin-chip"
                        onClick={() => take(l, ci)}
                      >
                        {c.label}
                      </button>
                    ))
                  ) : (
                    <button type="button" className="goin-chip" onClick={() => setOpen(l.n)}>
                      Step in
                    </button>
                  )}
                  {keyed && (
                    <button
                      type="button"
                      className="goin-chip"
                      title="Go into the street with the narrator"
                      onClick={() => goInAt(map, place, null, undefined, l.text)}
                    >
                      Go in 入 <GoInHour />
                    </button>
                  )}
                </div>
              )
            )}
          </div>
        ))}
      </div>
    </aside>
  );
}
