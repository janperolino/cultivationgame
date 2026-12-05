// Settings (design § UI and screens, the Settings row): saves, the life's clock speed, colors and
// glass, text size and motion, and going in's keys, provider and model, and cost meter. The clock belongs to the life and saves with the slot; the rest
// are the player's and live in ui/settings.ts.
import { GUIDE_IDS, GUIDE_NAMES } from '../content/guides.ts';
import { replayGuide } from './guide.ts';
import { useRef, useState } from 'react';
import { RARITIES, type RarityId } from '../content/rarity.ts';
import { realm, stageName } from '../content/realms.ts';
import { clockChoices, clockRealm, OFFLINE_CAP_MS, realmYearsPerHour } from '../core/loop.ts';
import type { SlotId, SlotSummary } from '../core/save/slots.ts';
import {
  colorWarning,
  DEFAULT_ACCENT,
  DEFAULT_CRACK,
  DEFAULT_RARITY,
  PRESETS,
  type ColorJob,
} from './colors.ts';
import { formatAge, formatWhen } from './format.ts';
import {
  clearNotMeant,
  DEFAULT_SETTINGS,
  notMeantLog,
  rarityColor,
  saveSettings,
  TEXT_SCALES,
  useSettings,
  WEB_LEVELS,
  type MotionSetting,
} from './settings.ts';
import { realmOf } from '../core/state.ts';
import { useGame } from './store.ts';
import { meter } from './ai.ts';
import { ROLES } from '../ai/call.ts';
import { defaultModel, PROVIDER_IDS, PROVIDERS, type ProviderId } from '../ai/providers.ts';
import { FullscreenButton, Why } from './widgets.tsx';
import { SHIPPED } from './sound/engine.ts';

const WEEK_MS = 7 * 24 * 3_600_000;

/**
 * What a slot is asking before it acts. The browser's own confirm box is skipped silently in some
 * frames (the desktop app's browser pane answers no at once), so the question sits in the row.
 */
type Asking = { kind: 'erase' } | { kind: 'rewind' } | { kind: 'import'; file: File };

function SlotRow({ info }: { info: SlotSummary }) {
  const active = useGame((s) => s.slot === info.slot && s.phase === 'playing');
  const { openSlot, beginCreation, exportSlot, importSlot, clearSlot, rewind } = useGame.getState();
  const fileInput = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const slot = info.slot as SlotId;

  const onImport = (file: File | undefined) => {
    if (!file) return;
    if (info.empty) void importSlot(slot, file);
    else setAsking({ kind: 'import', file });
  };

  const confirm = () => {
    if (!asking) return;
    if (asking.kind === 'erase') void clearSlot(slot);
    if (asking.kind === 'rewind') void rewind();
    if (asking.kind === 'import') void importSlot(slot, asking.file);
    setAsking(null);
  };
  const question = !asking
    ? null
    : asking.kind === 'erase'
      ? { text: `Erase slot ${slot}? This can't be undone unless you exported it.`, yes: 'Erase' }
      : asking.kind === 'rewind'
        ? { text: 'Use your one rewind? You return to your latest breakthrough.', yes: 'Rewind' }
        : {
            text: `Replace slot ${slot} with ${asking.file.name}? The life in it is lost unless exported.`,
            yes: 'Replace',
          };

  // Measured against the last save rather than the clock, so rendering stays pure.
  const exportStale =
    !info.empty && (!info.lastExportAt || (info.savedAt ?? 0) - info.lastExportAt > WEEK_MS);

  return (
    <li className={`slot ${active ? 'is-active' : ''}`}>
      <div className="slot-head">
        <span className="slot-number">Slot {slot}</span>
        {info.empty ? (
          <span className="muted">Empty</span>
        ) : info.broken ? (
          <span className="warn">Damaged: neither the save nor its backup can be read</span>
        ) : (
          <span>
            <strong>{info.name}</strong>
            {info.qiRealm &&
              ` · ${realm(info.qiRealm).name}, ${stageName(info.qiRealm, info.qiStage ?? 1)}`}
            {info.age !== undefined && ` · age ${formatAge(info.age)}`}
            {` · ${info.mode === 'gentle' ? 'gentle' : 'ironman'}`}
            {active && <span className="gold"> · playing</span>}
          </span>
        )}
      </div>
      {!info.empty && (
        <p className="muted slot-meta">
          Last saved {formatWhen(info.savedAt)} · last export{' '}
          <span className={exportStale ? 'warn' : undefined}>{formatWhen(info.lastExportAt)}</span>
        </p>
      )}
      {question ? (
        <div className="slot-confirm" role="alertdialog" aria-label={question.text}>
          <p className="warn">{question.text}</p>
          <div className="slot-actions">
            <button type="button" className="button button-danger" onClick={confirm}>
              {question.yes}
            </button>
            <button type="button" className="button" onClick={() => setAsking(null)}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="slot-actions">
          {info.empty ? (
            <button type="button" className="button" onClick={() => beginCreation(slot)}>
              New life
            </button>
          ) : (
            <>
              {!active && !info.broken && (
                <button type="button" className="button" onClick={() => void openSlot(slot)}>
                  Play
                </button>
              )}
              {!info.broken && (
                <button type="button" className="button" onClick={() => void exportSlot(slot)}>
                  Export
                </button>
              )}
              {active && info.canRewind && (
                <button
                  type="button"
                  className="button"
                  onClick={() => setAsking({ kind: 'rewind' })}
                >
                  Rewind
                </button>
              )}
            </>
          )}
          <button type="button" className="button" onClick={() => fileInput.current?.click()}>
            Import
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".gz,.json,application/gzip,application/json"
            hidden
            onChange={(e) => {
              onImport(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {!info.empty && (
            <button
              type="button"
              className="button button-danger"
              onClick={() => setAsking({ kind: 'erase' })}
            >
              Erase
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** "a year an hour", "1.7 years an hour". */
function yearsAnHour(years: number): string {
  if (Math.abs(years - 1) < 0.05) return 'a year an hour';
  const n = years < 10 ? String(Math.round(years * 10) / 10) : String(Math.round(years));
  return `${n} years an hour`;
}

/** The calendar speeds this life has reached (design § How the two halves connect). */
function ClockPanel() {
  const game = useGame((s) => s.game);
  const setClock = useGame((s) => s.setClock);
  if (!game || game.ended) return null;
  const choices = clockChoices(game);
  const current = clockRealm(game);
  const own = realmOf(game.player);
  const capYears = (OFFLINE_CAP_MS / 3_600_000) * realmYearsPerHour(current);
  return (
    <section className="panel" aria-labelledby="clock-heading">
      <h2 id="clock-heading" className="panel-heading">
        The clock
      </h2>
      <p className="muted">
        Each qi realm you reach unlocks its calendar speed. Gains, costs and lifespan all count
        in-game time, so a slower clock is never stronger, only slower. The choice is saved with
        this life.
      </p>
      <div className="seg spaced" role="group" aria-label="Clock speed">
        {choices.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={current === id}
            onClick={() => setClock(id === own ? null : id)}
          >
            {realm(id).name} · {yearsAnHour(realmYearsPerHour(id))}
          </button>
        ))}
      </div>
      <p className="caption spaced">
        {choices.length === 1
          ? 'Foundation unlocks the next speed.'
          : current === own
            ? 'Following your realm: the clock speeds up as you break through.'
            : `Held at the pace of ${realm(current).name}, even past it.`}{' '}
        Offline time covers up to {Math.round(capYears * 10) / 10} years at this speed.
      </p>
    </section>
  );
}

function ColorField({
  label,
  job,
  value,
  fallback,
  onChange,
}: {
  label: string;
  job: ColorJob;
  value: string;
  fallback: string;
  onChange: (hex: string) => void;
}) {
  const settings = useSettings();
  const palette = Object.fromEntries(
    RARITIES.map((r) => [r.id, rarityColor(settings, r.id)]),
  ) as Record<RarityId, string>;
  const warning = colorWarning(job, value, palette, settings.accent);
  return (
    <div className="color-field">
      <label className="color-pick">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        <span>{label}</span>
      </label>
      {value.toLowerCase() !== fallback.toLowerCase() && (
        <button type="button" className="button button-quiet" onClick={() => onChange(fallback)}>
          Reset
        </button>
      )}
      {warning && <p className="caption warn color-warning">{warning}</p>}
    </div>
  );
}

function Strength({
  label,
  value,
  steps,
  onChange,
}: {
  label: string;
  value: number;
  steps: [number, string][];
  onChange: (v: number) => void;
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="seg" role="group" aria-label={label}>
        {steps.map(([v, name]) => (
          <button
            key={name}
            type="button"
            aria-pressed={Math.abs(value - v) < 0.01}
            onClick={() => onChange(v)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function LookPanel() {
  const s = useSettings();
  const hasLife = useGame((g) => !!g.game);
  const reroll = useGame((g) => g.rerollGlass);
  const preset = PRESETS.find(
    (p) =>
      p.accent.toLowerCase() === s.accent.toLowerCase() &&
      p.crack.toLowerCase() === s.crack.toLowerCase(),
  );
  const setRarity = (id: RarityId, hex: string) => {
    const rest = Object.fromEntries(Object.entries(s.rarity).filter(([k]) => k !== id));
    saveSettings({
      rarity: hex.toLowerCase() === DEFAULT_RARITY[id] ? rest : { ...rest, [id]: hex },
    });
  };
  return (
    <section className="panel" aria-labelledby="look-heading">
      <h2 id="look-heading" className="panel-heading">
        Colors and glass
      </h2>
      <p className="muted">
        Each color keeps its job whatever it looks like: the accent marks what you can act on, and
        the crack light is qi.
      </p>
      <div className="field spaced">
        <span>Presets</span>
        <div className="presets" role="group" aria-label="Color presets">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="button preset"
              aria-pressed={preset?.id === p.id}
              onClick={() => saveSettings({ accent: p.accent, crack: p.crack })}
            >
              <span className="swatch" style={{ background: p.accent }} />
              <span className="swatch" style={{ background: p.crack }} />
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="color-grid spaced">
        <ColorField
          label="Accent"
          job="accent"
          value={s.accent}
          fallback={DEFAULT_ACCENT}
          onChange={(accent) => saveSettings({ accent })}
        />
        <ColorField
          label="Crack light"
          job="crack"
          value={s.crack}
          fallback={DEFAULT_CRACK}
          onChange={(crack) => saveSettings({ crack })}
        />
      </div>

      <h3 className="sub-heading spaced">
        Rarity{' '}
        <Why label="Why rarity has its own colors">
          A thing&apos;s name wears its rarity color. Rarity never borrows the accent or the warning
          color, so a gold name never looks like a button.
        </Why>
      </h3>
      <div className="color-grid">
        {RARITIES.map((r) => (
          <ColorField
            key={r.id}
            label={r.name}
            job={r.id}
            value={rarityColor(s, r.id)}
            fallback={DEFAULT_RARITY[r.id]}
            onChange={(hex) => setRarity(r.id, hex)}
          />
        ))}
      </div>
      <p className="rarity-sample spaced">
        {RARITIES.map((r) => (
          <span key={r.id} className={`rarity-${r.id}`}>
            {r.name}
          </span>
        ))}
      </p>

      <h3 className="sub-heading spaced">The glass</h3>
      <div className="look-grid">
        <div className="field">
          <span>Fine web</span>
          <div className="seg" role="group" aria-label="Fine web">
            {WEB_LEVELS.map((name, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={s.web === i}
                onClick={() => saveSettings({ web: i })}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <Strength
          label="Season and weather"
          value={s.weather}
          steps={[
            [0, 'Off'],
            [0.5, 'Faint'],
            [1, 'Full'],
          ]}
          onChange={(weather) => saveSettings({ weather })}
        />
        <Strength
          label="Panel rims"
          value={s.rim}
          steps={[
            [0.5, 'Faint'],
            [1, 'As made'],
            [1.4, 'Bright'],
          ]}
          onChange={(rim) => saveSettings({ rim })}
        />
        <div className="field">
          <span>Pattern</span>
          <div>
            <button type="button" className="button" disabled={!hasLife} onClick={reroll}>
              New glass
            </button>
          </div>
        </div>
      </div>
      <p className="caption spaced">
        {hasLife
          ? 'New glass cracks the pane afresh for this life, and the fractures your breakthroughs opened come along.'
          : 'New glass needs a life open.'}
      </p>
      <div className="actions spaced">
        <button
          type="button"
          className="button button-quiet"
          onClick={() =>
            saveSettings({
              accent: DEFAULT_SETTINGS.accent,
              crack: DEFAULT_SETTINGS.crack,
              rarity: {},
              web: DEFAULT_SETTINGS.web,
              weather: DEFAULT_SETTINGS.weather,
              rim: DEFAULT_SETTINGS.rim,
            })
          }
        >
          Back to the defaults
        </button>
      </div>
    </section>
  );
}

const MOTION: { id: MotionSetting; name: string }[] = [
  { id: 'system', name: 'Follow the system' },
  { id: 'reduced', name: 'Reduce' },
  { id: 'full', name: 'Full' },
];

function ReadingPanel() {
  const s = useSettings();
  return (
    <section className="panel" aria-labelledby="reading-heading">
      <h2 id="reading-heading" className="panel-heading">
        Text and motion
      </h2>
      <div className="look-grid">
        <div className="field">
          <span>Text size</span>
          <div className="seg" role="group" aria-label="Text size">
            {TEXT_SCALES.map((t) => (
              <button
                key={t.value}
                type="button"
                aria-pressed={s.textScale === t.value}
                onClick={() => saveSettings({ textScale: t.value })}
              >
                {t.name}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Motion</span>
          <div className="seg" role="group" aria-label="Motion">
            {MOTION.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={s.motion === m.id}
                onClick={() => saveSettings({ motion: m.id })}
              >
                {m.name}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Screen</span>
          <FullscreenButton />
        </div>
      </div>
      <p className="caption spaced">
        The game scales to fit your window, so F11 or Fullscreen gives it the whole monitor. Reduced
        motion stills the panel rims, the card tray, the weather and the breakthrough flare.
      </p>
    </section>
  );
}

const VOLUMES = [
  ['master', 'Master'],
  ['music', 'Music'],
  ['ambience', 'Ambience'],
  ['effects', 'Effects'],
] as const;

/**
 * Sound (S1): master over music, ambience and effects, 0 to 100, and quiet while the window isn't
 * focused; then the credits the sounds' licences ask for, from `npm run sound`'s list.
 */
function SoundPanel() {
  const s = useSettings();
  const credits = [...new Set(SHIPPED.map((x) => x.credit))].sort();
  return (
    <section className="panel" aria-labelledby="sound-heading">
      <h2 id="sound-heading" className="panel-heading">
        Sound
      </h2>
      <div className="look-grid">
        {VOLUMES.map(([key, name]) => (
          <label key={key} className="field">
            <span>
              {name} · {s[key]}
            </span>
            <input
              type="range"
              className="volume"
              min={0}
              max={100}
              step={1}
              value={s[key]}
              onChange={(e) => saveSettings({ [key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <label className="check spaced">
        <input
          type="checkbox"
          checked={s.muteUnfocused}
          onChange={(e) => saveSettings({ muteUnfocused: e.target.checked })}
        />
        Quiet while the window isn't focused
      </label>
      <h3 className="sub-heading spaced">Credits</h3>
      {credits.length === 0 ? (
        <p className="caption">No sounds yet.</p>
      ) : (
        <ul className="sound-credits caption">
          {credits.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Guides and hints (design § UI and screens, Introductions): the open life's switch for both,
 * the hints shown again, and any of the guides replayed at its control. Guides run once a
 * lineage; with them off the screen comes whole and the beacons still point the way.
 */
function GuidesPanel() {
  const replay = useGame((g) => g.replayHints);
  const setHints = useGame((g) => g.setHints);
  const on = useGame((g) => g.game?.hints.on ?? true);
  const hasLife = useGame((g) => !!g.game && !g.game.ended);
  const [replayed, setReplayed] = useState(false);
  return (
    <section className="panel" aria-labelledby="guides-heading">
      <h2 id="guides-heading" className="panel-heading">
        Guides
      </h2>
      <label className="check">
        <input
          type="checkbox"
          checked={on}
          disabled={!hasLife}
          onChange={(e) => setHints(e.target.checked)}
        />
        Show guides and hints
      </label>
      <p className="caption spaced">
        The first time you meet something you must use, a guide walks you through it, once a
        lineage; the rest get a hint, once a life, with a link to the codex. Each life keeps its own
        setting.
      </p>
      <div className="actions">
        <button
          type="button"
          className="button"
          disabled={!hasLife}
          onClick={() => {
            replay();
            setReplayed(true);
          }}
        >
          Show hints again
        </button>
        {replayed && <span className="caption">Hints will come again as their moments do.</span>}
      </div>
      <h3 className="sub-heading spaced">Replay a guide</h3>
      <ul className="guide-replays">
        {GUIDE_IDS.map((id) => (
          <li key={id}>
            <button
              type="button"
              className="link-button"
              disabled={!hasLife}
              onClick={() => replayGuide(id)}
            >
              {GUIDE_NAMES[id]}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SettingsScreen() {
  return (
    <>
      <SavesPanel />
      <ClockPanel />
      <LookPanel />
      <ReadingPanel />
      <SoundPanel />
      <GuidesPanel />
      <GoingInPanel />
    </>
  );
}

const ROLE_NAMES: Record<(typeof ROLES)[number], string> = {
  interpreter: 'Reading your words',
  fight: 'Reading a fight turn',
  narrator: 'Telling',
  tail: 'Scene notes',
  chronicler: 'Chronicle',
};

const dollars = (x: number) => `$${x < 1 ? x.toFixed(4) : x.toFixed(2)}`;

/** One provider's key: kept in this browser, never in a save or an export. */
function KeyRow({ provider }: { provider: ProviderId }) {
  const info = PROVIDERS[provider];
  const key = useSettings((s) => s.aiKeys[provider]);
  const [draft, setDraft] = useState(key);
  const put = (value: string) =>
    saveSettings({ aiKeys: { ...useSettings.getState().aiKeys, [provider]: value } });
  const save = () => put(draft);
  return (
    <div className="look-grid">
      <label className="field">
        <span>
          {info.name} key{key ? '' : ' (none)'}
        </span>
        <input
          type="password"
          className="wide"
          autoComplete="off"
          spellCheck={false}
          placeholder={info.placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
      </label>
      <div className="actions">
        <button type="button" className="button" disabled={draft === key} onClick={save}>
          Keep key
        </button>
        <button
          type="button"
          className="button button-quiet"
          disabled={!key}
          onClick={() => {
            setDraft('');
            put('');
          }}
        >
          Forget key
        </button>
      </div>
    </div>
  );
}

const OTHER_MODEL = '__other__';

/**
 * Who going in calls (ai/providers.ts): a provider with a key, and its model from a short list or
 * typed by its id. A provider with no key can't be picked; its key goes in above first.
 */
function AiChoice() {
  const provider = useSettings((s) => s.aiProvider);
  const keys = useSettings((s) => s.aiKeys);
  const chosen = useSettings((s) => s.aiModels[provider]);
  const info = PROVIDERS[provider];
  const listed = info.models.some((m) => m.id === chosen);
  const [typing, setTyping] = useState(false);
  const other = typing || (!!chosen && !listed);
  const model = chosen || defaultModel(provider);
  const priced = provider === 'openrouter' || info.models.some((m) => m.id === model && m.price);
  const setModel = (id: string) =>
    saveSettings({ aiModels: { ...useSettings.getState().aiModels, [provider]: id } });
  return (
    <>
      <h3 className="sub-heading spaced">Calls go to</h3>
      <div className="seg" role="group" aria-label="AI provider">
        {PROVIDER_IDS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={provider === p}
            disabled={!keys[p] && provider !== p}
            title={keys[p] ? undefined : `No ${PROVIDERS[p].name} key yet`}
            onClick={() => {
              setTyping(false);
              saveSettings({ aiProvider: p });
            }}
          >
            {PROVIDERS[p].name}
            {keys[p] ? '' : ' · no key'}
          </button>
        ))}
      </div>
      <div className="look-grid spaced">
        <label className="field">
          <span>Model</span>
          <select
            value={other ? OTHER_MODEL : model}
            onChange={(e) => {
              if (e.target.value === OTHER_MODEL) setTyping(true);
              else {
                setTyping(false);
                // The default is kept as empty, so it follows the list when the list moves on.
                setModel(e.target.value === defaultModel(provider) ? '' : e.target.value);
              }
            }}
          >
            {info.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            <option value={OTHER_MODEL}>Another, by id…</option>
          </select>
        </label>
        {other && (
          <ModelId key={provider} value={listed ? '' : chosen} onSave={(id) => setModel(id)} />
        )}
      </div>
      <p className="caption">
        {keys[provider]
          ? `Going in calls ${info.name}, ${model}.`
          : `No ${info.name} key: trips run on the engine, with nothing to go into.`}{' '}
        {provider === 'openrouter'
          ? 'The game was tuned on GLM 5.2; other models may read and tell less well.'
          : 'The game was tuned on GLM 5.2 through OpenRouter; this model may read and tell differently.'}
        {!priced && ' This model isn’t in the list, so its calls count on the meter at $0.'}
      </p>
    </>
  );
}

/** A model typed by its id, kept on Enter or leaving the field. */
function ModelId({ value, onSave }: { value: string; onSave: (id: string) => void }) {
  const [draft, setDraft] = useState(value);
  const save = () => onSave(draft.trim());
  return (
    <label className="field">
      <span>Model id</span>
      <input
        type="text"
        className="wide"
        autoComplete="off"
        spellCheck={false}
        placeholder="as the provider names it"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
    </label>
  );
}

/**
 * Going in (src/ai): the keys, one per provider, kept in this browser and never in a save; who the
 * calls go to and on which model; and what the calls have cost, every call by its role, until reset.
 */
function GoingInPanel() {
  const totals = useSettings((s) => s.aiMeter);
  return (
    <section className="panel" aria-labelledby="going-in-heading">
      <h2 id="going-in-heading" className="panel-heading">
        Going in
      </h2>
      <h3 className="sub-heading">AI keys</h3>
      {PROVIDER_IDS.map((p) => (
        <KeyRow key={p} provider={p} />
      ))}
      <p className="caption spaced">
        Keys stay in this browser and never go in a save or an export. Each call goes from this
        browser straight to the provider, on your key and your bill.
      </p>
      <AiChoice />
      <h3 className="sub-heading spaced">What the calls have cost</h3>
      <p>
        {totals.calls} calls · {dollars(totals.cost)}
      </p>
      <ul className="caption">
        {ROLES.filter((r) => totals.byRole[r]).map((r) => (
          <li key={r}>
            {ROLE_NAMES[r]}: {totals.byRole[r]!.calls} · {dollars(totals.byRole[r]!.cost)}
          </li>
        ))}
      </ul>
      <div className="actions">
        <button
          type="button"
          className="button"
          disabled={totals.calls === 0}
          onClick={() => meter.reset()}
        >
          Reset the meter
        </button>
      </div>
      <SceneSettings />
    </section>
  );
}

/**
 * Going in's own settings (P3.9): the scene's cost in a corner, a once-a-day warning past a sum
 * (off at 0, never stopping you), mature mode behind a confirmation of 18 or older, and the
 * "Not what I meant" log, kept in this browser and exported for tuning the interpreter.
 */
function SceneSettings() {
  const showCost = useSettings((s) => s.showSceneCost);
  const warnAt = useSettings((s) => s.warnAt);
  const mature = useSettings((s) => s.mature);
  const [asking, setAsking] = useState(false);
  const [logged, setLogged] = useState(() => notMeantLog().length);
  const exportLog = () => {
    const blob = new Blob([JSON.stringify(notMeantLog(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'not-what-i-meant.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <h3 className="sub-heading spaced">In a scene</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={showCost}
          onChange={(e) => saveSettings({ showSceneCost: e.target.checked })}
        />{' '}
        Show what the scene has cost, small in a corner
      </label>
      <label className="field">
        <span>Warn once a day past ($, 0 for never)</span>
        <input
          type="number"
          min={0}
          step={0.1}
          value={warnAt}
          onChange={(e) => saveSettings({ warnAt: Number(e.target.value) || 0 })}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={mature}
          onChange={(e) => {
            if (!e.target.checked) saveSettings({ mature: false });
            else setAsking(true);
          }}
        />{' '}
        Mature mode: the narrator may be explicit in intimacy and violence
      </label>
      {asking && (
        <div className="actions">
          <span className="caption">Only for players 18 or older.</span>
          <button
            type="button"
            className="button"
            onClick={() => {
              saveSettings({ mature: true });
              setAsking(false);
            }}
          >
            I am 18 or older
          </button>
          <button type="button" className="button button-quiet" onClick={() => setAsking(false)}>
            Keep it off
          </button>
        </div>
      )}
      <p className="caption">
        Off, intimacy fades to black and death keeps its edge without lingering. It stays in this
        browser, and goes out only while everyone in the scene is 18 or older.
      </p>
      <h3 className="sub-heading spaced">Not what I meant</h3>
      <p className="caption">
        {logged} flagged {logged === 1 ? 'turn' : 'turns'}: your words, what they were read as, and
        what you meant. They tune the interpreter.
      </p>
      <div className="actions">
        <button type="button" className="button" disabled={!logged} onClick={exportLog}>
          Export the log
        </button>
        <button
          type="button"
          className="button button-quiet"
          disabled={!logged}
          onClick={() => {
            clearNotMeant();
            setLogged(0);
          }}
        >
          Clear it
        </button>
      </div>
    </>
  );
}

function SavesPanel() {
  const slots = useGame((s) => s.slots);
  const persisted = useGame((s) => s.persisted);
  const speed = useGame((s) => s.speed);
  // Every slot that holds a life, and one empty one for a new life or an import.
  const firstEmpty = slots.find((x) => x.empty);
  const shown = slots.filter((x) => !x.empty || x === firstEmpty);
  const used = slots.filter((x) => !x.empty).length;

  return (
    <section className="panel">
      <h2 className="panel-heading">Saves</h2>
      <p className="muted">
        Each slot autosaves every 30 seconds and at each breakthrough, and keeps the previous
        autosave as a backup. Export is the only way to move a life to another device.
      </p>
      <ul className="slots">
        {shown.map((info) => (
          <SlotRow key={info.slot} info={info} />
        ))}
      </ul>
      <p className="caption">
        {used} of {slots.length} slots hold a life
        {used < slots.length ? '; the first empty one waits at the end.' : '.'}
      </p>
      <p className="muted">
        {persisted === true && 'The browser has agreed to keep this game’s storage.'}
        {persisted === false &&
          'The browser may clear this game’s storage if you stay away (Safari does after a week). Export now and then.'}
        {persisted === null && 'Export now and then: some browsers clear unvisited sites’ storage.'}
      </p>
      {speed !== 1 && <p className="gold">Debug clock: ×{speed}</p>}
    </section>
  );
}
