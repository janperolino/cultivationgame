// Here now 此刻 (People and ties' N3; design § The regional cast, Six ways you see them; the look in
// docs/mockups/cast-seen-study.html). Along the banner's foot, the cast at this place this season as
// seals, people you know first: a name once you know them or their renown has reached you, else a
// face with a read. A door's room narrows the row to who sits at that door. Hovering a seal shows
// who they are and why they're here; "+N more" opens everyone. The row holds no acts of its own:
// a click opens their page on the People screen, where N4's row of acts lives.
import { useState } from 'react';
import { LISTS, SURNAME_HANZI } from '../content/castSeen.ts';
import type { DoorKindId } from '../content/doorKinds.ts';
import { realm } from '../content/realms.ts';
import {
  hasMet,
  hereNowRow,
  rankWords,
  realmWords,
  whereaboutsLine,
  type Present,
} from '../core/castSeen.ts';
import { opinion } from '../core/resolver/opinion.ts';
import { hasPerson } from '../content/people.ts';
import { theName, isOrganization } from '../core/orgs/identity.ts';
import type { GameState } from '../core/state.ts';
import { go } from './nav.ts';

/** A seal's face: a known person's surname, a face's realm in brush (筑 Foundation, 气 below). */
/** The word under a face's seal. */
const FACE_WORD: Record<string, string> = {
  'qi-condensation': 'Qi Cond.',
  'foundation-establishment': 'Foundation',
  'core-formation': 'Core',
  'nascent-soul': 'Nascent',
};

const REALM_GLYPH: Record<string, string> = {
  'qi-condensation': '气',
  'foundation-establishment': '筑',
  'core-formation': '丹',
  'nascent-soul': '婴',
};

/** A named seal's glyph: their surname in brush ("Elder Mo" 莫, "Chen Gang" 陈), else its first letter. */
function surnameGlyph(label: string): string {
  const words = label.split(/\s+/);
  for (const w of words) if (SURNAME_HANZI[w]) return SURNAME_HANZI[w]!;
  return label.slice(0, 1);
}

/** The name under a seal: the surname, or the title and surname ("Elder Mo"). */
function shortName(label: string): string {
  const words = label.split(/\s+/);
  const i = words.findIndex((w) => SURNAME_HANZI[w]);
  return i > 0 ? words.slice(0, i + 1).join(' ') : (words[0] ?? label);
}

function tone(game: GameState, id: string): string {
  if (!hasMet(game, id)) return '';
  const o = opinion(game.world, id, game.player.id, game.calendar.day);
  return o.total >= 20 ? ' is-warm' : o.total <= -20 ? ' is-cold' : '';
}

function Seal({ game, p, onPick }: { game: GameState; p: Present; onPick: () => void }) {
  const face = !p.named;
  const short = face ? (FACE_WORD[p.realm.realm] ?? realm(p.realm.realm).name) : shortName(p.label);
  return (
    <button
      type="button"
      className={`here-seal${face ? ' is-face' : ''}${tone(game, p.id)}`}
      onClick={onPick}
      aria-label={p.named ? p.label : p.read}
    >
      <span className="here-seal-glyph">
        {face ? (REALM_GLYPH[p.realm.realm] ?? '修') : surnameGlyph(p.label)}
      </span>
      {p.rank && <span className="here-seal-rank">{p.rank.n}</span>}
      <span className="here-seal-name">{short}</span>
      <HereCard game={game} p={p} />
    </button>
  );
}

/** Who they are, as you read them, and what brought them here this season. */
function HereCard({ game, p }: { game: GameState; p: Present }) {
  const where = whereaboutsLine(game, p.id);
  const power = p.power && isOrganization(p.power) ? theName(p.power) : null;
  return (
    <span className="here-card panel" role="tooltip">
      <strong>{p.named ? p.label : p.read.charAt(0).toUpperCase() + p.read.slice(1)}</strong>
      <span className="here-card-facts">
        {realmWords(p.realm)}
        {power ? ` · ${power}` : ''}
        {p.rank ? ` · ${rankWords(p.rank)}` : ''}
      </span>
      <span className="here-card-doing">{p.doing}</span>
      {p.passing && (
        <span className="here-card-facts">Above anything the place seats: here on business.</span>
      )}
      {where && (
        <span className="here-card-facts">{where.charAt(0).toUpperCase() + where.slice(1)}.</span>
      )}
      {!hasMet(game, p.id) && <span className="here-card-hint">You haven’t met them.</span>}
      {hasPerson(p.id) && <span className="here-card-hint">Click: their page.</span>}
    </span>
  );
}

export function HereNow({
  game,
  place,
  door = null,
}: {
  game: GameState;
  place: string;
  door?: DoorKindId | null;
}) {
  const [all, setAll] = useState(false);
  const row = hereNowRow(game, place, door);
  if (!row.all.length) return null;
  const pick = (p: Present) => {
    // Only the written people have a page yet; the cast's own comes with the person's page.
    if (hasPerson(p.id) && game.player.people[p.id]) go('people', undefined, p.id);
  };
  return (
    <div className="here-now" aria-label="Here now">
      <span className="here-now-label">
        Here now<span className="hanzi">此刻</span>
      </span>
      {row.shown.map((p) => (
        <Seal key={p.id} game={game} p={p} onPick={() => pick(p)} />
      ))}
      {row.more > 0 && (
        <button
          type="button"
          className={`here-more${all ? ' is-open' : ''}`}
          onClick={() => setAll((x) => !x)}
        >
          +{row.more} more
        </button>
      )}
      {all && (
        <div className="here-all panel">
          <div className="map-label">
            Here now <span className="hanzi">此刻</span> · {row.all.length} this season
          </div>
          {row.all.map((p) => (
            <button key={p.id} type="button" className="here-all-row" onClick={() => pick(p)}>
              <span className={`here-seal is-small${p.named ? '' : ' is-face'}${tone(game, p.id)}`}>
                <span className="here-seal-glyph">
                  {p.named ? surnameGlyph(p.label) : (REALM_GLYPH[p.realm.realm] ?? '修')}
                </span>
              </span>
              <span>
                {p.named ? p.label : p.read.charAt(0).toUpperCase() + p.read.slice(1)}
                <small>
                  {realmWords(p.realm)}
                  {p.rank ? ` · ${p.rank.n}, ${LISTS[p.rank.list].name.replace(' list', '')}` : ''}
                </small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
