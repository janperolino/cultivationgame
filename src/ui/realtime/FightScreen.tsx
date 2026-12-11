// The real-time fight prototype's screen (plan.md, R0): a launcher, then the PixiJS canvas with a
// thin HUD over it. Opened by ?rt in any build, or the dev console's `rt`. WASD moves, the mouse
// aims, and the number keys 1 to 6 press the slots on your bar (RA1; by default 1 the crescent, 2 Ice Shard, 3 the
// Kindling Ring, 4 Mountain Leap to the cursor). Shift uses the picked movement art the way you're moving, or to the cursor from a
// stand (the wheel or Q and E pick among Water Escape, Wind Step and Mountain Leap; a
// move breaks off a windup unless that art casts on the move). Alt toggles the slow-down, which spends
// focus. Esc leaves the fight. Ctrl and the wheel zoom. R3's view test: V flips top-down and the 3/4 view, [ and ]
// tilt the camera. R5a: the launcher picks the ground. The fighters are the 3D figures (fig3d/layer.ts): O puts
// everyone in the next outfit along the wardrobe, H in the next hairstyle, L the figures in the next of the
// looks being tried (R5.10.7, fig3d/shade.ts), K the hour on by a double-hour (the light, world3d/light.ts).
//
// The loop steps the rules at a fixed 60 Hz and draws once a frame, and times each part: the
// readout shows the rules, the drawing (our updates plus Pixi's render call) and the whole frame.
import { BRANCHES, HOURS_PER_DAY } from '../../content/hours.ts';
import { dayAtClock } from '../../core/sun.ts';
import { useGame } from '../store.ts';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Application } from 'pixi.js';
import { REALMS, type RealmId } from '../../content/realms.ts';
import { RT_GROUNDS, type RtGroundKind } from '../../content/realtimeGround.ts';
import {
  RT_MODS,
  RT_TERRAIN,
  type RtArenaLook,
  type RtModId,
  type RtSeason,
  type RtWeather,
} from '../../content/realtimeHybrid.ts';
import {
  RT_ARENA_NAMES,
  RT_ARTS,
  RT_ART_IDS,
  RT_BAR,
  RT_BAR_SLOTS,
  RT_FEEL_R2B,
  RT_FEEL_NOW,
  RT_FEEL_R2C,
  RT_MOVES,
  type RtArtId,
  type RtClass,
  type RtFeel,
  type RtMap,
} from '../../content/realtime.ts';
import {
  RT_DT,
  arenaRealm,
  createFight,
  lineUp,
  rtCooldown,
  rtTempo,
  stepFight,
  type RtControls,
  type RtFight,
} from '../../core/realtime/fight.ts';
import { controlsFor, thinkAll } from '../../core/realtime/run.ts';
import {
  RtRecorder,
  RtReplayHands,
  createDuel,
  duelWorldDt,
  formatSummary,
  parseRecord,
  rtRandomBar,
  recordFileName,
  replayMatches,
  rtSettleHands,
  type RtDuelSetup,
  type RtKit,
  type RtRecord,
} from '../../core/realtime/record.ts';
import { rtFormRange, rtMoves } from '../../core/realtime/parts.ts';
import { RtScene } from './scene.ts';
import { DIRS, HEADING } from './figureBody.ts';
import { VIEW } from './view.ts';
import { AutoTilt } from './autoTilt.ts';
import { LookViewer } from './LookViewer.tsx';
import { VfxLab } from './vfx/VfxLab.tsx';
import type { Fig3dLayer } from './fig3d/layer.ts';
import type { World3d } from './world3d/world.ts';
import { groundTone } from './groundView.ts';
import { loadMark } from './loadMarks.ts';
const Fig3dGallery = lazy(() =>
  import('./fig3d/Fig3dGallery.tsx').then((m) => ({ default: m.Fig3dGallery })),
);
import { useRtOpen } from './open.ts';
import './realtime.css';

const REALM_CHOICES = REALMS.slice(0, 4);

/**
 * The launcher's settings: a duel's (RtDuelSetup, which a duel record keeps: the realms, the map, mastery, the seed,
 * whether the foe fights and its skill (R2b's slider; 0.5 is R2's AI), the clock (R2: yours, so a realm below
 * crawls, or the world's, so a realm above is a blur) and the feel switches (R2b's and R2c's; off is R2 as it was,
 * so each can be felt on its own)), and the screen's own.
 */
interface Setup extends RtDuelSetup {
  crowd: number;
  /** How big the looks draw over the body's true scale. */
  lookScale: number;
  /** R2b: a few frames' freeze and a shake on a hit you deal or take, by its weight. */
  impact: boolean;
  /** R3: degrees the camera tilts back from straight down (0 top-down; V flips it mid-fight). */
  tilt: number;
  /** R5a: the ground a duel is fought on. */
  ground: RtGroundKind;
  /** The Loadout tab's: the arts on your bar's keys 1 to 6 (RA1), and the movement arts Shift cycles, in order. */
  hotbar: (RtArtId | null)[];
  moves: RtArtId[];
  /** How many foes and allies, the allies' realm and stage, and each side's kit (RtDuelSetup's, always set here). */
  foes: number;
  allies: number;
  allyRealm: RealmId;
  allyStage: number;
  foeKit: RtKit;
  allyKit: RtKit;
}

const HOTBAR_KEYS = RT_BAR_SLOTS;

/** A library art by id (the dev screen knows only the library's). */
const artOf = (id: string) => RT_ARTS[id as RtArtId];
/** Whether an art is a movement art (Shift can use it). */
const isMove = (id: string) => rtMoves(artOf(id).forms[0]!);

/** Degrees of tilt a pixel of middle-button drag gives, and how fast the view eases to its tilt (per second). */
const TILT_DRAG = 0.25;
const TILT_EASE = 14;

const START: Setup = {
  youRealm: 'qi-condensation',
  youStage: 5,
  foeRealm: 'qi-condensation',
  foeStage: 5,
  map: 'ground',
  ground: 'canyon',
  mastery: 0.3,
  crowd: 30,
  seed: 1,
  foeFights: true,
  skill: 0.5,
  lookScale: 1,
  // R3's pick (Jan, 2026-12-02): top-down. R5a leaned it a little so a cliff shows its face. R5.10.34 (Jan,
  // 2026-12-09): the figures' own lean back from the eye is gone and the camera tilts instead, so a figure stands in
  // the world as the rock does: 55° (the old 20° and 35° together) was tried, then Jan's "Make the default 45 degrees
  // actually"; V flips to flat
  tilt: 45,
  clock: 'mine',
  feel: RT_FEEL_NOW,
  impact: true,
  hotbar: RT_BAR.map((slot) => (slot ? (slot.art as RtArtId) : null)),
  moves: [...RT_MOVES],
  foes: 1,
  allies: 0,
  allyRealm: 'qi-condensation',
  allyStage: 5,
  foeKit: 'default',
  allyKit: 'default',
};

const KITS: { id: RtKit; name: string }[] = [
  { id: 'default', name: 'The starting bar' },
  { id: 'random', name: 'Random, each their own' },
  { id: 'yours', name: 'Your loadout' },
];

type Mode =
  | { kind: 'duel' }
  | { kind: 'stress'; count: number }
  /** A duel record played back (R2c): its setup, your hands as they were, the foe's AI seeded the same. */
  | { kind: 'replay'; record: RtRecord };

/** A rolling window of frame samples: mean, 95th percentile and worst. */
class Samples {
  private readonly buf = new Float64Array(240);
  private readonly sorted = new Float64Array(240);
  private n = 0;
  private i = 0;
  push(v: number) {
    this.buf[this.i] = v;
    this.i = (this.i + 1) % this.buf.length;
    this.n = Math.min(this.n + 1, this.buf.length);
  }
  reset() {
    this.n = this.i = 0;
  }
  stats(): { mean: number; p95: number; max: number } {
    if (this.n === 0) return { mean: 0, p95: 0, max: 0 };
    let sum = 0;
    for (let k = 0; k < this.n; k++) {
      this.sorted[k] = this.buf[k]!;
      sum += this.buf[k]!;
    }
    const view = this.sorted.subarray(0, this.n).sort();
    return {
      mean: sum / this.n,
      p95: view[Math.floor(this.n * 0.95)] ?? 0,
      max: view[this.n - 1] ?? 0,
    };
  }
}

export function FightScreen() {
  const setOpen = useRtOpen((s) => s.setOpen);
  // (?rt&f3d opens a duel straight away; &tilt=40 sets the view's tilt,
  // &ground=village the ground; &crowd=16 opens the stress test with that many instead, for the figures' cost)
  const [setup, setSetup] = useState<Setup>(() => {
    const q = new URLSearchParams(location.search);
    return {
      ...START,
      tilt: q.has('tilt') ? Number(q.get('tilt')) : START.tilt,
      ground: (q.get('ground') as Setup['ground'] | null) ?? START.ground,
      // (R5.10.17: &variant=basin the ground's variant, else its seed's; &mods=burnt,flooded what lies over it;
      // &season=winter&weather=snow the shader session's hooks)
      ...lookOf(q),
      crowd: Number(q.get('crowd')) || START.crowd,
      // (R5.10.7: the fight begins at the open life's moment of the world day, or &hour=17 a clock hour; with neither,
      // the dev screen's morning, world3d/light.ts DEV_DAY)
      day: q.has('hour')
        ? dayAtClock(Number(q.get('hour')))
        : useGame.getState().game?.calendar.day,
      // (&realm=core-formation everyone's realm, at stage 5, for checking a realm's cost: the arena, the arts' size)
      ...(REALMS.some((r) => r.id === q.get('realm'))
        ? { youRealm: q.get('realm') as RealmId, foeRealm: q.get('realm') as RealmId, allyRealm: q.get('realm') as RealmId }
        : {}),
      // (&foes=4&allies=2 a skirmish; &kit=random the kits of everyone but you)
      foes: Math.max(1, Number(q.get('foes')) || START.foes),
      // the foes stand still, a dummy, unless &fight (Jan: "its annoying getting shot at")
      foeFights: q.has('fight'),
      allies: Math.max(0, Number(q.get('allies')) || START.allies),
      foeKit: (q.get('kit') as RtKit | null) ?? START.foeKit,
      allyKit: (q.get('kit') as RtKit | null) ?? START.allyKit,
      // (&bar=ember-bolt,ice-shard: the arts on your keys from 1, the rest as the launcher has them; a look's pilot
      // is tried on its own art)
      hotbar: q.get('bar')
        ? START.hotbar.map((was, i) => (q.get('bar')!.split(',')[i] as RtArtId | undefined) ?? was)
        : START.hotbar,
    };
  });
  const [mode, setMode] = useState<Mode | null>(() => {
    const q = new URLSearchParams(location.search);
    if (Number(q.get('crowd')) > 1) return { kind: 'stress', count: Number(q.get('crowd')) };
    return q.has('f3d') ? { kind: 'duel' } : null;
  });
  const [run, setRun] = useState(0);
  // ?rt&look=ice-shard opens the look viewer straight away (with &at=seconds, paused there; &dist=metres)
  const [viewer, setViewer] = useState(() => new URLSearchParams(location.search).has('look'));
  // ?rt&fig3d opens R5.6's stage (one figure in 3D, live, under the tilted camera); three.js loads only then
  const [fig3d, setFig3d] = useState(() => new URLSearchParams(location.search).has('fig3d'));
  return (
    <div className="rt-overlay">
      {fig3d ? (
        <Suspense fallback={null}>
          <Fig3dGallery onBack={() => setFig3d(false)} />
        </Suspense>
      ) : viewer ? (
        <LookViewer map={setup.map} onBack={() => setViewer(false)} />
      ) : mode ? (
        <FightCanvas
          key={run}
          setup={setup}
          mode={mode}
          onBack={() => setMode(null)}
          onAgain={() => {
            setSetup((s) => ({ ...s, seed: s.seed + 1 }));
            setRun((r) => r + 1);
          }}
        />
      ) : (
        <Launcher
          setup={setup}
          onChange={setSetup}
          onDuel={() => {
            setMode({ kind: 'duel' });
            setRun((r) => r + 1);
          }}
          onStress={() => {
            setMode({ kind: 'stress', count: setup.crowd });
            setRun((r) => r + 1);
          }}
          onReplay={(record) => {
            // the record's duel settings; the screen's own (look size, impact) stay yours
            setSetup((s) => ({
              ...s,
              ...record.setup,
              hotbar: (record.setup.bar ?? RT_BAR).map((x) => (x ? (x.art as RtArtId) : null)),
              foes: record.setup.foes ?? 1,
              allies: record.setup.allies ?? 0,
              allyRealm: record.setup.allyRealm ?? record.setup.youRealm,
              allyStage: record.setup.allyStage ?? record.setup.youStage,
              foeKit: record.setup.foeKit ?? 'default',
              allyKit: record.setup.allyKit ?? 'default',
            }));
            setMode({ kind: 'replay', record });
            setRun((r) => r + 1);
          }}
          onClose={() => setOpen(false)}
          onViewer={() => setViewer(true)}
        />
      )}
    </div>
  );
}

function RealmPick(props: {
  label: string;
  realm: RealmId;
  stage: number;
  onChange(realm: RealmId, stage: number): void;
}) {
  const r = REALMS.find((x) => x.id === props.realm)!;
  return (
    <label className="rt-field">
      <span>{props.label}</span>
      <select value={props.realm} onChange={(e) => props.onChange(e.target.value as RealmId, 1)}>
        {REALM_CHOICES.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <input
        type="range"
        min={1}
        max={r.stages}
        step={1}
        value={props.stage}
        onChange={(e) => props.onChange(props.realm, Number(e.target.value))}
      />
      <span className="rt-num">stage {props.stage}</span>
    </label>
  );
}

type Tab = 'fight' | 'loadout' | 'feel' | 'tests';
const TABS: { id: Tab; name: string }[] = [
  { id: 'fight', name: 'Fight' },
  { id: 'loadout', name: 'Loadout' },
  { id: 'feel', name: 'Feel switches' },
  { id: 'tests', name: 'Tests' },
];

/** The foe's battle IQ as words (R2c's wider slider; ai.ts reads the same number). */
function battleIq(skill: number): string {
  const slow = 2 ** ((0.5 - skill) * 3);
  const dodge = skill < 0.5 ? skill : 0.2 + 0.6 * skill;
  const who =
    skill < 0.2
      ? 'a pampered brat: slow, rarely dodges, aims wild'
      : skill < 0.45
        ? 'green: late to react, aims loosely'
        : skill <= 0.55
          ? 'R2’s AI'
          : skill < 0.7
            ? 'seasoned: a cut beside its shard, Wind Step when Water Escape cools'
            : 'a genius: reads your locked windups, punishes your recovery, holds its shard while you dodge';
  return `${Math.round(skill * 100)}% · ${who} · reacts ×${slow.toFixed(2)} as slow, dodges ${Math.round(dodge * 100)}%`;
}

function Launcher(props: {
  setup: Setup;
  onChange(s: Setup): void;
  onDuel(): void;
  onStress(): void;
  onReplay(record: RtRecord): void;
  onClose(): void;
  onViewer(): void;
}) {
  const s = props.setup;
  const set = (patch: Partial<Setup>) => props.onChange({ ...s, ...patch });
  const [tab, setTab] = useState<Tab>('fight');
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = async (file: File | undefined) => {
    if (!file) return;
    try {
      props.onReplay(parseRecord(await file.text()));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="rt-launcher panel" aria-label="Real-time fight prototype">
      <h2>Real-time fight (prototype)</h2>
      <nav className="rt-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`rt-tab${tab === t.id ? ' is-on' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.name}
          </button>
        ))}
      </nav>
      <div className="rt-tabbody">
        {tab === 'fight' && (
          <>
            <p className="muted">
              WASD moves · mouse aims · 1 to 6: your bar (Loadout) · left click: the basic of the
              technique you last pressed, and its key right as the string ends links a finisher ·
              Shift: the picked movement art, the way you&apos;re moving (wheel or Q/E pick) ·
              Space: qinggong, a jump to the cursor (again in the air to chain it, each costing more
              Focus) · F: gather your Shield (rooted, a hit breaks it) · Alt: slow-down · Ctrl+wheel
              zooms · Esc leaves. A heavy hit breaks a windup and staggers; a windup&apos;s aim
              locks 60% in (the red line); past halfway a dodge waits for it; a dodge is untouchable
              only in its middle. Every duel is recorded: the end screen copies a summary and saves
              the record.
            </p>
            <RealmPick
              label="You"
              realm={s.youRealm}
              stage={s.youStage}
              onChange={(realm, stage) => set({ youRealm: realm, youStage: stage })}
            />
            <RealmPick
              label="Foe"
              realm={s.foeRealm}
              stage={s.foeStage}
              onChange={(realm, stage) => set({ foeRealm: realm, foeStage: stage })}
            />
            <div className="rt-field is-kit">
              <label htmlFor="rt-foes">Foes</label>
              <input
                id="rt-foes"
                type="range"
                min={1}
                max={24}
                step={1}
                value={s.foes}
                onChange={(e) => set({ foes: Number(e.target.value) })}
              />
              <span className="rt-num">{s.foes}</span>
              <select
                className="rt-kit"
                aria-label="Foe loadout"
                value={s.foeKit}
                onChange={(e) => set({ foeKit: e.target.value as RtKit })}
              >
                {KITS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="rt-field is-kit">
              <label htmlFor="rt-allies">Allies</label>
              <input
                id="rt-allies"
                type="range"
                min={0}
                max={23}
                step={1}
                value={s.allies}
                onChange={(e) => set({ allies: Number(e.target.value) })}
              />
              <span className="rt-num">{s.allies === 0 ? 'none (you alone)' : s.allies}</span>
              {s.allies > 0 && (
                <select
                  className="rt-kit"
                  aria-label="Ally loadout"
                  value={s.allyKit}
                  onChange={(e) => set({ allyKit: e.target.value as RtKit })}
                >
                  {KITS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {s.allies > 0 && (
              <RealmPick
                label="Allies are"
                realm={s.allyRealm}
                stage={s.allyStage}
                onChange={(realm, stage) => set({ allyRealm: realm, allyStage: stage })}
              />
            )}
            <label className="rt-field">
              <span>Map</span>
              <select value={s.map} onChange={(e) => set({ map: e.target.value as RtMap })}>
                <option value="ground">Ground</option>
                <option value="sky">Sky</option>
              </select>
            </label>
            <label className="rt-field">
              <span>Ground</span>
              <select
                className="rt-wide"
                value={s.ground}
                onChange={(e) => {
                  const ground = e.target.value as RtGroundKind;
                  set({ ground, look: s.look ? { ...s.look, variant: undefined } : undefined });
                }}
              >
                {RT_GROUNDS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}: {g.blurb}
                  </option>
                ))}
              </select>
            </label>
            {s.ground !== 'none' && (
              <div className="rt-field">
                <span>Variant</span>
                <select
                  aria-label="Ground variant"
                  value={s.look?.variant ?? ''}
                  onChange={(e) =>
                    set({ look: { ...s.look, variant: e.target.value || undefined } })
                  }
                >
                  <option value="">By the seed</option>
                  {RT_TERRAIN[s.ground].variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.id}
                    </option>
                  ))}
                </select>
                <span className="rt-checks">
                  {(Object.keys(RT_MODS) as RtModId[]).map((m) => (
                    <label key={m} className="rt-check">
                      <input
                        type="checkbox"
                        checked={s.look?.mods?.includes(m) ?? false}
                        onChange={(e) => {
                          const mods = (s.look?.mods ?? []).filter((o) => o !== m);
                          set({
                            look: { ...s.look, mods: e.target.checked ? [...mods, m] : mods },
                          });
                        }}
                      />
                      <span>{m}</span>
                    </label>
                  ))}
                </span>
              </div>
            )}
            <label className="rt-field">
              <span>Mastery</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={s.mastery}
                onChange={(e) => set({ mastery: Number(e.target.value) })}
              />
              <span className="rt-num">
                {Math.round(s.mastery * 100)}% · cooldowns −{Math.round(s.mastery * 40)}%
              </span>
            </label>
            <label className="rt-field is-toggle">
              <span>Foe AI</span>
              <span className="rt-toggle">
                <input
                  type="checkbox"
                  checked={s.foeFights}
                  onChange={(e) => set({ foeFights: e.target.checked })}
                />
                <span>Fights back</span>
              </span>
              <span className="rt-num">
                {s.foeFights
                  ? 'active opponent using Battle IQ below'
                  : 'unchecked: stands still as a dummy for testing looks'}
              </span>
            </label>
            <label className="rt-field">
              <span>Foe battle IQ</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={s.skill}
                onChange={(e) => set({ skill: Number(e.target.value) })}
              />
              <span className="rt-num">{battleIq(s.skill)}</span>
            </label>
            <label className="rt-field">
              <span>Hour</span>
              <select
                value={
                  s.day === undefined
                    ? ''
                    : String(Math.floor((((s.day % 1) + 1) % 1) * HOURS_PER_DAY))
                }
                onChange={(e) =>
                  set({
                    day:
                      e.target.value === ''
                        ? undefined
                        : Math.floor(s.day ?? 0) + (Number(e.target.value) + 0.5) / HOURS_PER_DAY,
                  })
                }
              >
                <option value="">The morning (dev)</option>
                {BRANCHES.map((b, i) => (
                  <option key={b.id} value={i}>
                    {b.hanzi} {b.time} ({b.clock})
                  </option>
                ))}
              </select>
              <span className="rt-num">the light the fight is fought in (K moves it on)</span>
            </label>
            <label className="rt-field">
              <span>Clock</span>
              <select
                value={s.clock}
                onChange={(e) => set({ clock: e.target.value as Setup['clock'] })}
              >
                <option value="mine">Mine</option>
                <option value="world">The world&apos;s</option>
              </select>
              <span className="rt-num">
                {s.clock === 'mine'
                  ? 'the screen runs at your realm’s speed'
                  : 'the screen runs at one world second a second'}
                {' · you ×'}
                {rtTempo(s.youRealm, s.youStage, s.feel).toFixed(2)}
                {', foe ×'}
                {rtTempo(s.foeRealm, s.foeStage, s.feel).toFixed(2)}
              </span>
            </label>
          </>
        )}
        {tab === 'loadout' && <Loadout setup={s} onChange={props.onChange} />}
        {tab === 'feel' && <FeelSwitches setup={s} onChange={props.onChange} />}
        {tab === 'tests' && (
          <>
            <h3>Duel records</h3>
            <p className="muted">
              Load a record saved from a duel&apos;s end screen to watch it replayed. Records
              dropped in docs/playtests/realtime are replayed by{' '}
              <code>npm run sim -- realtime</code>.
            </p>
            <div className="rt-actions">
              <label className="button rt-load">
                Load record
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    setLoadError(null);
                    void load(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {loadError && <p className="rt-error">{loadError}</p>}
            <h3>Looks</h3>
            <label className="rt-field">
              <span>Look size</span>
              <input
                type="range"
                min={0.5}
                max={4}
                step={0.1}
                value={s.lookScale}
                onChange={(e) => set({ lookScale: Number(e.target.value) })}
              />
              <span className="rt-num">
                ×{s.lookScale.toFixed(1)} of the mod&apos;s own size (effects only; hit areas stay
                true)
              </span>
            </label>
            <label className="rt-field">
              <span>View</span>
              <input
                type="range"
                min={0}
                max={VIEW.max}
                step={VIEW.step}
                value={s.tilt}
                onChange={(e) => set({ tilt: Number(e.target.value) })}
              />
              <span className="rt-num">
                {s.tilt === 0 ? 'top-down' : `tilted ${s.tilt}° (3/4 at ${VIEW.preset}°)`} ·
                R3&apos;s test: in a fight V flips top-down and the tilt, [ and ] tilt
              </span>
            </label>
            <div className="rt-actions">
              <button type="button" className="button" onClick={props.onViewer}>
                Look viewer
              </button>
            </div>
            <h3>Stress test</h3>
            <label className="rt-field">
              <span>Fighters</span>
              <input
                type="range"
                min={10}
                max={100}
                step={2}
                value={s.crowd}
                onChange={(e) => set({ crowd: Number(e.target.value) })}
              />
              <span className="rt-num">
                {s.crowd}, half at your realm against half at the foe&apos;s, with the foes&apos;
                kit
              </span>
            </label>
            <div className="rt-actions">
              <button type="button" className="button" onClick={props.onStress}>
                Run stress test
              </button>
            </div>
          </>
        )}
      </div>
      <div className="rt-actions rt-foot">
        <button type="button" className="button" onClick={props.onDuel}>
          Fight
        </button>
        <button type="button" className="button" onClick={props.onClose}>
          Close
        </button>
      </div>
    </section>
  );
}

const CLASS_NAMES: Record<RtClass, string> = {
  series: 'Series 式',
  'spell-light': 'Spell with a light basic',
  spell: 'Spell 法术',
  summon: 'Summon',
  'flying-swords': 'Flying swords',
  passive: 'Passive',
  movement: 'Movement art',
};

/** Which loadout slot the library's next pick goes to: a hotbar key, or the movement list. */
type LoadoutSlot = { bar: 'hotbar'; i: number } | { bar: 'moves' };

/**
 * A mock of the loadout (Jan after R2c's play: "a mock UI for equipping techniques and movement arts"): the
 * hotbar's four keys and the movement arts Shift cycles, filled from the arts you know. It is the launcher's
 * (the screen's) and drives the keys only; the real inventory, with pills and talismans and more bars, is R6's.
 */
function Loadout(props: { setup: Setup; onChange(s: Setup): void }) {
  const s = props.setup;
  const [slot, setSlot] = useState<LoadoutSlot>({ bar: 'hotbar', i: 0 });
  const setBar = (hotbar: (RtArtId | null)[]) => props.onChange({ ...s, hotbar });
  const setMoves = (moves: RtArtId[]) => props.onChange({ ...s, moves });
  const pick = (id: RtArtId) => {
    if (slot.bar === 'hotbar') {
      // an art already on the bar moves to the picked key (the two keys swap)
      const bar = [...s.hotbar];
      const was = bar.indexOf(id);
      if (was >= 0) bar[was] = bar[slot.i] ?? null;
      bar[slot.i] = id;
      setBar(bar);
      setSlot({ bar: 'hotbar', i: Math.min(HOTBAR_KEYS - 1, slot.i + 1) });
    } else if (isMove(id) && !s.moves.includes(id)) setMoves([...s.moves, id]);
  };
  const shift = (i: number, by: number) => {
    const m = [...s.moves];
    const j = i + by;
    if (j < 0 || j >= m.length) return;
    [m[i], m[j]] = [m[j]!, m[i]!];
    setMoves(m);
  };
  return (
    <div className="rt-loadout">
      <p className="muted">
        Pick a slot, then an art from what you know. A movement art can sit on the hotbar too (cast
        to the cursor). Shift uses the movement arts in this order; Q, E or the wheel pick.
      </p>
      <div className="rt-actions">
        <button
          type="button"
          className="button"
          onClick={() => {
            // (a roll kept as your bar: the fight and its record carry the bar, not the roll)
            const bar = rtRandomBar(`yours/${s.seed}/${Date.now()}`);
            setBar(bar.map((x) => (x ? (x.art as RtArtId) : null)));
          }}
        >
          Random bar
        </button>
        <button
          type="button"
          className="button"
          onClick={() => setBar(RT_BAR.map((x) => (x ? (x.art as RtArtId) : null)))}
        >
          The starting bar
        </button>
      </div>
      <h3>Hotbar</h3>
      <div className="rt-lo-row is-hotbar">
        {s.hotbar.map((id, i) => (
          <div
            key={i}
            role="button"
            tabIndex={0}
            className={`rt-lo-slot${slot.bar === 'hotbar' && slot.i === i ? ' is-on' : ''}`}
            onClick={() => setSlot({ bar: 'hotbar', i })}
          >
            <b>{i + 1}</b>
            <span>{id ? artOf(id).name : 'empty'}</span>
            {id && (
              <span className="rt-lo-tools">
                <button
                  type="button"
                  aria-label="Clear"
                  onClick={(e) => {
                    e.stopPropagation();
                    const bar = [...s.hotbar];
                    bar[i] = null;
                    setBar(bar);
                  }}
                >
                  ×
                </button>
              </span>
            )}
          </div>
        ))}
      </div>
      <h3>Movement arts (Shift)</h3>
      <div className="rt-lo-row">
        {s.moves.map((id, i) => (
          <div key={id} className="rt-lo-slot">
            <b>{i === 0 ? 'first' : i + 1}</b>
            <span>{artOf(id).name}</span>
            <span className="rt-lo-tools">
              <button type="button" onClick={() => shift(i, -1)} aria-label="Earlier">
                ‹
              </button>
              <button type="button" onClick={() => shift(i, 1)} aria-label="Later">
                ›
              </button>
              <button
                type="button"
                onClick={() => setMoves(s.moves.filter((m) => m !== id))}
                aria-label="Remove"
              >
                ×
              </button>
            </span>
          </div>
        ))}
        <div
          role="button"
          tabIndex={0}
          className={`rt-lo-slot is-add${slot.bar === 'moves' ? ' is-on' : ''}`}
          onClick={() => setSlot({ bar: 'moves' })}
        >
          <b>+</b>
          <span>add a movement art</span>
        </div>
      </div>
      <h3>Arts you know</h3>
      <div className="rt-lo-library">
        {RT_ART_IDS.map((id) => {
          const a = RT_ARTS[id];
          const form = a.forms[0]!;
          const range = rtFormRange(form);
          const fits = slot.bar === 'hotbar' || (isMove(id) && !s.moves.includes(id));
          const where = [
            s.hotbar.includes(id) ? `key ${s.hotbar.indexOf(id) + 1}` : '',
            s.moves.includes(id) ? 'Shift' : '',
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <button
              key={id}
              type="button"
              className={`rt-lo-art${fits ? '' : ' is-off'}`}
              disabled={!fits}
              onClick={() => pick(id)}
            >
              <b>{a.name}</b>
              <span className="rt-lo-kind">
                {CLASS_NAMES[a.class]} · {a.element} ·{' '}
                {form.parts.map((p) => p.delivery).join(' → ')}
                {where && ` · on ${where}`}
              </span>
              <span className="rt-lo-stats">
                qi {Math.round(form.qi * 100)}% · Focus {form.focus.toFixed(2)} · cooldown{' '}
                {form.cooldown}&#8239;s · windup {form.windup}&#8239;s
                {range ? ` · ${range}\u202fm` : ''}
              </span>
              <span className="rt-lo-tags">
                {a.basic && <i>basic string + finisher</i>}
                {form.onTheMove && <i>casts on the move</i>}
                {form.parts[1]?.delivery === 'blast' && <i>lands a blow</i>}
                {form.parts[0]?.delivery === 'dash' && form.parts[0].charge && (
                  <i>hits on the way</i>
                )}
                {form.parts[1]?.delivery === 'wave' && <i>throws a wave</i>}
              </span>
            </button>
          );
        })}
        <div className="rt-lo-art is-off">
          <b>Pills, talismans, treasures</b>
          <span className="rt-lo-kind">the real hotbar&apos;s, with more bars to flip (R6)</span>
        </div>
      </div>
    </div>
  );
}

/**
 * R2b's switches (Jan was on the fence about the recovery, the faster windups and how dodges pay focus): each
 * off is R2 as it was, so they can be felt one at a time (the first three on by default since Jan's playtest,
 * RT_FEEL_R2B). Buffering, fair homing, the soft target and
 * simultaneous casting are always on.
 */
function FeelSwitches(props: { setup: Setup; onChange(s: Setup): void }) {
  const s = props.setup;
  const feel = (patch: Partial<RtFeel>) => props.onChange({ ...s, feel: { ...s.feel, ...patch } });
  const box = (label: string, on: boolean, set: (v: boolean) => void, says: string) => (
    <label className="rt-field is-toggle">
      <span>{label}</span>
      <span className="rt-toggle">
        <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
        <span>{on ? 'On' : 'Off'}</span>
      </span>
      <span className="rt-num">{says}</span>
    </label>
  );
  return (
    <>
      <h3>Feel (R2b)</h3>
      {box(
        'Recovery',
        s.feel.recovery,
        (v) => feel({ recovery: v }),
        s.feel.recovery
          ? 'a beat after a cast (cut 0.12 s, Ring 0.3 s): no casting or dodging; Ice Shard casts on the move and skips it'
          : 'off: free again the moment an art releases (R2)',
      )}
      {box(
        'Faster',
        s.feel.fast,
        (v) => feel({ fast: v }),
        s.feel.fast
          ? 'windups about 30% shorter, feet 7.5 m/s and quicker off the mark'
          : 'off: R2’s windups and feet (6 m/s)',
      )}
      {box(
        'Dodge cost',
        s.feel.dodgeByDistance,
        (v) => feel({ dodgeByDistance: v }),
        s.feel.dodgeByDistance
          ? 'by length: Wind Step 0.17 of the bar, Water Escape 0.26, Mountain Leap 0.35, the same at every realm'
          : 'off: R2’s light costs (Wind Step 0.05, Water Escape 0.1, Mountain Leap 0.12)',
      )}
      <label className="rt-field">
        <span>Feet by realm</span>
        <input
          type="range"
          min={0.3}
          max={1}
          step={0.05}
          value={s.feel.walkReach}
          onChange={(e) => feel({ walkReach: Number(e.target.value) })}
        />
        <span className="rt-num">
          reach ^ {s.feel.walkReach.toFixed(2)}: ×{(2 ** s.feel.walkReach).toFixed(1)} at
          Foundation, ×{(5 ** s.feel.walkReach).toFixed(1)} at Core (R2: ^0.50), on top of the clock
        </span>
      </label>
      {box(
        'Impact',
        s.impact,
        (v) => props.onChange({ ...s, impact: v }),
        s.impact
          ? 'hit-stop (3 to 8 frames) and a shake, by the hit’s weight, on hits you deal or take'
          : 'off: no freeze, only the looks’ own kicks',
      )}
      <h3>
        Feel (R2c){' '}
        <button
          type="button"
          className="button rt-small"
          onClick={() =>
            props.onChange({ ...s, feel: { ...RT_FEEL_R2C, walkReach: s.feel.walkReach } })
          }
        >
          all on
        </button>{' '}
        <button
          type="button"
          className="button rt-small"
          onClick={() =>
            props.onChange({ ...s, feel: { ...RT_FEEL_R2B, walkReach: s.feel.walkReach } })
          }
        >
          R2b as it was
        </button>
      </h3>
      {box(
        'Commitment',
        s.feel.commit,
        (v) => feel({ commit: v }),
        s.feel.commit
          ? 'a hit over 8% of Vitality breaks a windup (not one cast on the move) and staggers 0.2 s; aim locks 60% into a windup; past halfway a dodge waits for it; a dodge is untouchable only in its middle, Mountain Leap not as it lands'
          : 'off: windups re-aim to the end, any dodge cancels them, nothing interrupts, a whole dash is untouchable',
      )}
      {box(
        'Homing',
        !s.feel.dodgeBreaksLock,
        (v) => feel({ dodgeBreaksLock: !v }),
        !s.feel.dodgeBreaksLock
          ? 'runes keep their lock through a dodge: beat them with speed, a sidestep as one commits, or cut them far out'
          : 'off: a dodge breaks the lock of runes homing on you (R2b)',
      )}
      {box(
        'Clashes',
        s.feel.clashes,
        (v) => feel({ clashes: v }),
        s.feel.clashes
          ? 'a sword’s edge weighs ×4 (a basic cut breaks a peer’s shard or rune); hits within 25% both break, and two cuts stagger both swingers 0.2 s'
          : 'off: a cut weighs as its power; only exactly even clashes break both (R2b)',
      )}
      {box(
        'Lunge',
        s.feel.lunge,
        (v) => feel({ lunge: v }),
        s.feel.lunge
          ? 'each swing of the sword string steps you in 0.5 m, the thrust 1.4 m (× reach)'
          : 'off: the string swings in place',
      )}
      {box(
        'Focus loop',
        s.feel.focusLoop,
        (v) => feel({ focusLoop: v }),
        s.feel.focusLoop
          ? 'Focus holds 0.4 s after a spend before it empties; each hit taken fills it up to 0.03, by its weight (slows the pace: turn off to compare)'
          : 'off: Focus empties at once and hits don’t touch it (R2b)',
      )}
      {box(
        'Gather Shield',
        s.feel.gather,
        (v) => feel({ gather: v }),
        s.feel.gather
          ? 'F: rooted for 1 s, the Shield fills 20% of its size from qi (0.5 qi a point) for 0.15 Focus; any hit breaks it, a heavy one staggers; an art or a dodge ends it early'
          : 'off: F does nothing',
      )}
      {box(
        'Shield refill',
        s.feel.shieldRefill,
        (v) => feel({ shieldRefill: v }),
        s.feel.shieldRefill
          ? 'after 2 s unhurt the Shield refills 3% a second by itself, from the qi above half your pool (less qi to cast with)'
          : 'off (since your play: unnoticed, and it drained the qi you cast with)',
      )}
      {box(
        'Hit areas',
        s.feel.trueAreas,
        (v) => feel({ trueAreas: v }),
        s.feel.trueAreas
          ? 'shards and needles hit as wide as they look at every realm (× reach)'
          : 'off: a bolt’s hit area grows with √reach while its look grows with reach (R2b)',
      )}
      {box(
        'Lighter gap',
        s.feel.lighterGap,
        (v) => feel({ lighterGap: v }),
        s.feel.lighterGap
          ? 'a hit counts the hitter’s size once, and each realm’s clock is ×1.75 (protective qi as ever)'
          : 'off: size counted twice, ×2 a realm (R2)',
      )}
      {box(
        'Aim snap',
        s.feel.aimSnap,
        (v) => feel({ aimSnap: v }),
        s.feel.aimSnap
          ? 'your cuts and bolts turn onto a foe within 12° of your aim as they leave your hand'
          : 'off: they go exactly where you aim',
      )}
      {box(
        'Aim bend',
        s.feel.aimBend,
        (v) => feel({ aimBend: v }),
        s.feel.aimBend
          ? 'your bolts bend very slightly (15°/s) toward a foe just ahead of them'
          : 'off: your bolts fly dead straight',
      )}
    </>
  );
}

/**
 * The fight for a screen's first render, built once. React's strict mode (the dev build's) asks for a state's first
 * value twice in the one render and keeps one of them, and a fight's ground is the slow part of opening it (a second
 * or more at Core Formation): the second asking is given the first's. The note of it is dropped as the render ends,
 * so a screen opened later with the same settings builds its own.
 */
let justMade: { setup: Setup; mode: Mode; fight: RtFight } | null = null;
function makeFightOnce(setup: Setup, mode: Mode): RtFight {
  if (justMade?.setup === setup && justMade.mode === mode) return justMade.fight;
  const fight = makeFight(setup, mode);
  justMade = { setup, mode, fight };
  queueMicrotask(() => (justMade = null));
  return fight;
}

function makeFight(setup: Setup, mode: Mode): RtFight {
  if (mode.kind === 'stress') {
    const half = Math.floor(mode.count / 2);
    const yours = setup.hotbar.map((id) => (id ? { art: id, form: 0 } : null));
    const kit =
      setup.foeKit === 'random'
        ? (id: string) => rtRandomBar(`${setup.seed}/${id}`)
        : setup.foeKit === 'yours'
          ? () => yours
          : undefined;
    return createFight(
      setup.seed,
      lineUp([
        {
          realm: setup.youRealm,
          stage: setup.youStage,
          count: half,
          ai: true,
          mastery: setup.mastery,
          skill: setup.skill,
          ...(kit ? { barOf: kit } : {}),
        },
        {
          realm: setup.foeRealm,
          stage: setup.foeStage,
          count: mode.count - half,
          ai: true,
          mastery: setup.mastery,
          skill: setup.skill,
          ...(kit ? { barOf: kit } : {}),
        },
      ]),
      setup.map,
      setup.feel,
    );
  }
  // the duel's settings as a record keeps them, your Loadout's bar among them
  loadMark('duel');
  const fight = createDuel(mode.kind === 'replay' ? mode.record.setup : duelSetup(setup));
  loadMark('duel-built');
  return fight;
}

/** The ground's look the dev screen's address asks for (R5.10.17), or nothing when it asks for none. */
function lookOf(q: URLSearchParams): { look?: RtArenaLook } {
  const look: RtArenaLook = {
    ...(q.get('variant') ? { variant: q.get('variant')! } : {}),
    ...(q.get('mods')
      ? {
          mods: q
            .get('mods')!
            .split(',')
            .filter((m): m is RtModId => m in RT_MODS),
        }
      : {}),
    ...(q.get('season') ? { season: q.get('season') as RtSeason } : {}),
    ...(q.get('weather') ? { weather: q.get('weather') as RtWeather } : {}),
  };
  return Object.keys(look).length ? { look } : {};
}

/** The duel settings a record keeps, out of the launcher's. */
const duelSetup = (s: Setup): RtDuelSetup => ({
  youRealm: s.youRealm,
  youStage: s.youStage,
  foeRealm: s.foeRealm,
  foeStage: s.foeStage,
  map: s.map,
  mastery: s.mastery,
  seed: s.seed,
  foeFights: s.foeFights,
  skill: s.skill,
  clock: s.clock,
  feel: { ...s.feel },
  bar: s.hotbar.map((id) => (id ? { art: id, form: 0 } : null)),
  // (a plain duel keeps the record a duel's has always been)
  ...(s.foes > 1 ? { foes: s.foes } : {}),
  ...(s.foeKit !== 'default' ? { foeKit: s.foeKit } : {}),
  ...(s.allies > 0
    ? {
        allies: s.allies,
        allyRealm: s.allyRealm,
        allyStage: s.allyStage,
        ...(s.allyKit !== 'default' ? { allyKit: s.allyKit } : {}),
      }
    : {}),
  ...(s.map === 'ground' && s.ground !== 'none' ? { ground: s.ground } : {}),
  ...(s.map === 'ground' && s.ground !== 'none' && s.look ? { look: s.look } : {}),
  // (R5.10.7: the moment it began, which the scene is lit by)
  ...(s.day !== undefined ? { day: s.day } : {}),
});

/** Hands a file to the player to keep (a duel record). */
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The hotbar (R2 playtest, Jan: no binds, a bar of techniques, pills and the like on the number keys; two or
 * three bars to flip between come with the real hotbar, R6). A press casts; nothing is held.
 */
/**
 * Hit-stop by weight (R2b, Jan's pick: subtle). A hit's weight is its share of the target's Vitality and
 * Shield; at `heavy` and over it freezes `heavyFrames` frames, the lightest `light`, straight between.
 */
const IMPACT = { light: 3, heavyFrames: 8, heavy: 0.08 };
/** Seconds the fight waits for its ground and figures before it goes on without them (a load that never comes). */
const LOAD_GIVE_UP = 90;

function FightCanvas(props: { setup: Setup; mode: Mode; onBack(): void; onAgain(): void }) {
  const host = useRef<HTMLDivElement>(null);
  const hud = useRef<HTMLDivElement>(null);
  const [ended, setEnded] = useState<string | null>(null);
  /** What is still loading as the fight opens (its ground, its figures), or null once all is in: the fight waits. */
  const [loading, setLoading] = useState<string | null>('Loading the arena');
  /** O, H or J is putting the figures in new clothes: shown until they are in. */
  const [dressing, setDressing] = useState(false);
  // the duel's record once it ends (R2c), and what the copy button last did
  const [record, setRecord] = useState<RtRecord | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const { setup, mode } = props;
  const lookScale = setup.lookScale;
  // R3: the view's tilt, changed mid-fight by V, [ and ] and a drag with the middle button (the scene reads it; the
  // fight never does). `goal` is where they put it, and the view eases there each frame (Jan: "make it smooth").
  const tilt = useRef({ now: setup.tilt, goal: setup.tilt, last: setup.tilt || VIEW.preset });
  // the auto tilt: the view eases steeper by itself while rock hides you or the foe nearest you, the tilt set above
  // the most it shows (autoTilt.ts; Jan: "this might just be it"). `&autotilt=0` turns it off.
  const [autoTilt] = useState(() =>
    new URLSearchParams(location.search).get('autotilt') === '0' ? null : new AutoTilt(),
  );
  // the loadout as the fight began (it can't change mid-fight)
  const [{ hotbar, moves }] = useState(() => ({ hotbar: setup.hotbar, moves: setup.moves }));
  const [fight] = useState(() => makeFightOnce(setup, mode));
  // the VFX library's lab over the fight (&vfx; vfx/VfxLab.tsx), and the 3D scene it plays in once it is made
  const [vfxLab] = useState(() => new URLSearchParams(location.search).has('vfx'));
  const world3dRef = useRef<World3d | null>(null);
  // the duel's settings as it began, for its record
  const [atStart] = useState(() => duelSetup(setup));
  const back = useRef(props.onBack);
  useEffect(() => {
    back.current = props.onBack;
  });
  const onBack = () => back.current();
  const realmName = (id: RealmId) => REALMS.find((r) => r.id === id)!.name;
  const arenaName = RT_ARENA_NAMES[arenaRealm(fight)] ?? RT_ARENA_NAMES.default;
  const groundName = fight.ground
    ? RT_GROUNDS.find((g) => g.id === fight.ground!.kind)?.name
    : undefined;
  const placeTitle = groundName ? `${groundName} · ${arenaName}` : arenaName;
  const titleHead = `${mode.kind === 'replay' ? 'Replay · ' : mode.kind === 'stress' ? `Stress test (${fight.fighters.length}) · ` : ''}${placeTitle} · ${Math.round(fight.radius * 2)} m`;
  const titleSub =
    mode.kind !== 'stress'
      ? `You ${realmName(setup.youRealm)} ${setup.youStage} (×${fight.fighters[0]!.tempo.toFixed(2)}) vs ${setup.foes > 1 ? `${setup.foes}× ` : ''}${realmName(setup.foeRealm)} ${setup.foeStage} (×${(fight.fighters.find((x) => x.side === 1) ?? fight.fighters[0]!).tempo.toFixed(2)})${setup.allies > 0 ? ` · +${setup.allies}` : ''} · ${setup.clock === 'mine' ? 'your clock' : 'world clock'}`
      : 'Half at your realm vs half at foe’s';
  const foeLabel = `${setup.foes > 1 ? `Foe (1/${setup.foes}) · ` : 'Foe · '}${realmName(setup.foeRealm)} ${setup.foeStage}${setup.foeFights ? '' : ' · dummy'}`;

  useEffect(() => {
    const el = host.current!;
    const hudEl = hud.current!;
    let disposed = false;
    let raf = 0;
    const app = new Application();
    // R5.6: the figures in 3D (fig3d/layer.ts), loaded as the fight starts; until they are in, none are drawn
    let fig3d: Fig3dLayer | null = null;
    let fig3dSize = 1;
    // R5.10: the fight drawn in 3D (world3d/world.ts): its ground and figures in one three.js scene on the canvas,
    // Pixi's layer (effects, marks, the UI) over it on the same WebGL context (R5.10.16: every ground, the 2D gone).
    let world3d: World3d | null = null;
    // O and H: everyone a gown or outfit, and a hairstyle, further along the wardrobe's lists (fig3d/look.ts shiftLook)
    let wearShift = 0;
    let hairShift = 0;
    // J: everyone the other body (male for female, female for male), dressed from that body's own lists
    let swapped = false;
    let dress: (() => void) | null = null;
    // L: the figures' next look (R5.10.7, fig3d/shade.ts), and the one they have, for the dev line
    let figLook: { next(): void; name(): string } | null = null;
    /** How many times the figures have been dressed (the first is the fight's own load). */
    let dressed = 0;
    /** What the first fighter wears now, for the dev line. */
    let wearing = '';
    const load3d = () =>
      void import('./fig3d/layer.ts').then((m) => {
        loadMark('figures-module');
        if (disposed || fig3d) return;
        fig3dSize = m.FIG_SIZE;
        fig3d = new m.Fig3dLayer(
          el,
          fight.ground ? groundTone(fight.ground.kind) : undefined,
          world3d?.figures ?? null,
        );
        (window as unknown as { __rtFigs?: unknown }).__rtFigs = fig3d;
        figLook = {
          next: () => m.setFigLook(m.FIG_SHADE.at + 1),
          name: () => m.FIG_SHADE.look.name,
        };
        // (you stand as the model is; the rest are their own height, build and colours, and with &kids every
        // third a child)
        const kids = new URLSearchParams(location.search).has('kids');
        const buildQ = new URLSearchParams(location.search).get('build');
        const build = buildQ
          ? Object.fromEntries(
              buildQ.split(',').map((kv) => [kv.split(':')[0]!, Number(kv.split(':')[1] ?? 1)]),
            )
          : null;
        dress = () => {
          const other = (b: 'male' | 'female' | undefined): 'male' | 'female' =>
            b === 'male' ? 'female' : 'male';
          const looks = fight.fighters.map((f, i) =>
            i === me
              ? swapped
                ? { ...m.DEFAULT, body: other(m.DEFAULT.body), wear: [...m.OUTFITS_M[0]!] }
                : m.DEFAULT
              : {
                  ...(swapped ? m.lookOf(f.id, other(m.lookOf(f.id).body)) : m.lookOf(f.id)),
                  ...(build ? { build } : {}),
                },
          );
          const shifted = looks.map((l) => m.shiftLook(l, wearShift, hairShift));
          wearing = (shifted[0]?.wear ?? []).join(' + ');
          // (a switch: the whole wardrobe fetched the first time, so the next are quick, and a note until it is in)
          const n = ++dressed;
          if (n === 2) fig3d?.prefetchWardrobe();
          if (n > 1) setDressing(true);
          void fig3d
            ?.load(
              fight.fighters.map((f, i) =>
                i === me
                  ? // (you stand as the model is, in what O and H put you in)
                    { shape: null, look: shifted[i]! }
                  : {
                      shape: kids && i % 3 === 1 ? m.KID : m.shapeOf(f.id),
                      // (&build=muscle:1,bust:1 sets everyone's build, to check the builds and the fit)
                      look: shifted[i]!,
                    },
              ),
            )
            .finally(() => {
              if (n === dressed) setDressing(false);
            });
        };
        dress();
      });
    const controls = controlsFor(fight);
    const me = mode.kind === 'stress' ? -1 : 0;
    // R2: on your clock the world advances 1 ÷ your tempo of a second for each of yours, so you move as
    // ever and a realm below you crawls; still a fixed step a frame, so a seed replays. Your tempo is read
    // each step, as the slow-down (Alt, RT_FOCUS) quickens it.
    const clock = mode.kind === 'replay' ? mode.record.setup.clock : setup.clock;
    const worldDtNow = () => (me >= 0 ? duelWorldDt(fight, clock) : RT_DT);
    let worldDt = worldDtNow();
    // R2c: a duel writes down your hands as it goes; a replay plays a record's back.
    const recorder = mode.kind === 'duel' ? new RtRecorder(atStart) : null;
    const replay = mode.kind === 'replay' ? new RtReplayHands(mode.record) : null;
    const replaySteps = mode.kind === 'replay' ? mode.record.steps : Infinity;

    // Input: keys held, presses waiting for the next step, the mouse on the canvas.
    const keys = new Set<string>();
    const pressed = {
      // the bar's slots pressed since the last step, in order (a movement art there goes to the cursor; Shift's
      // goes along your feet)
      slots: [] as number[],
      dash: false,
      basic: false,
      slow: false,
      gather: false,
      leap: false,
      fly: false,
      qinggong: false,
    };
    // The movement art Shift uses: Q and E or the wheel cycle them; the player orders them, no chaining.
    let move = 0;
    const cycle = (by: number) => {
      if (moves.length === 0) return;
      move = (move + by + moves.length) % moves.length;
      hudEl
        .querySelectorAll('.rt-move')
        .forEach((m, i) => m.classList.toggle('is-picked', i === move));
    };
    let mouseX = 0;
    let mouseY = 0;
    // Read by the physical key (e.code), so Alt or a layout can't change what a key is between its press
    // and its release (a release that doesn't match left you walking on, Jan's playtest).
    const keyName = (e: KeyboardEvent) => {
      const code = e.code;
      if (code.startsWith('Key')) return code.slice(3).toLowerCase();
      if (code.startsWith('Digit')) return code.slice(5);
      if (code.startsWith('Numpad') && /\d$/.test(code)) return code.slice(6);
      if (code === 'AltLeft' || code === 'AltRight') return 'alt';
      if (code === 'Space') return ' ';
      return e.key.toLowerCase();
    };
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const k = keyName(e);
      if (down && k === 'escape') {
        back.current();
        return;
      }
      // (typing in a panel is the panel's)
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const slot = /^\d$/.test(k) ? hotbar[Number(k) - 1] : undefined;
      if (['w', 'a', 's', 'd', 'q', 'e', 'f', 'c', ' ', 'alt', 'shift'].includes(k) || slot)
        e.preventDefault();
      if (down) {
        if (k === 'alt' && !keys.has(k)) pressed.slow = true;
        // (R5.10.13: Shift the picked movement art along the feet, Space qinggong to the cursor)
        if (k === 'shift' && !keys.has(k) && moves.length > 0) pressed.dash = true;
        if (k === ' ' && !keys.has(k)) pressed.qinggong = true;
        if (k === 'f' && !keys.has(k)) pressed.gather = true;
        if (k === 'q' && !keys.has(k)) cycle(-1);
        if (k === 'e' && !keys.has(k)) cycle(1);
        if (slot && !keys.has(k)) pressed.slots.push(Number(k) - 1);
        if (!keys.has(k) && (k === 'v' || k === '[' || k === ']')) {
          const v = tilt.current;
          if (k === 'v') v.goal = v.goal > 0 ? 0 : v.last;
          else
            v.goal = Math.min(VIEW.max, Math.max(0, v.goal + (k === ']' ? VIEW.step : -VIEW.step)));
          if (v.goal > 0) v.last = v.goal;
        }
        // (Jan: the leap is off your keys; a movement art aimed at other ground, or flight on X, takes you there.
        // The rule stays, for the foes that leap by themselves)
        // X takes off, and X again comes down (flight)
        if (k === 'x' && !keys.has(k)) pressed.fly = true;
        // N holds the figures to four facings, and lets them go again (figureBody.ts, DIRS)
        if (k === 'n' && !keys.has(k)) DIRS.four = !DIRS.four;
        // M: the body faces the way it moves and turns to the aim to strike, or always faces the aim (figureBody.ts,
        // HEADING)
        if (k === 'm' && !keys.has(k)) HEADING.on = !HEADING.on;
        // O puts everyone in the next gown or outfit along the wardrobe, and H in the next hairstyle (fig3d/look.ts
        // shiftLook)
        if (k === 'o' && !keys.has(k) && dress) {
          wearShift++;
          dress();
        }
        if (k === 'h' && !keys.has(k) && dress) {
          hairShift++;
          dress();
        }
        // L: the figures in the next of the looks being tried (fig3d/shade.ts FIG_LOOKS)
        if (k === 'l' && !keys.has(k)) figLook?.next();
        // K: the hour moved on by a double-hour, to look through the day's light (world3d/light.ts)
        if (k === 'k' && !keys.has(k)) world3d?.nextHour();
        // I: the world in the next painting style being tried, dramatic or soft, or off (world3d/style.ts)
        if (k === 'i' && !keys.has(k)) world3d?.nextStyle();
        // J: everyone the other body, the male model for the female and back, in that body's clothes and hair
        if (k === 'j' && !keys.has(k) && dress) {
          swapped = !swapped;
          dress();
        }
        keys.add(k);
      } else keys.delete(k);
    };
    const down = onKey(true);
    const up = onKey(false);
    // A page that loses the keyboard (Alt can hand it to the browser's or app's menu) never hears the
    // releases: let go of everything then.
    const letGo = () => keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', letGo);

    let scene: RtScene | null = null;
    const toCanvas = (e: MouseEvent) => {
      const rect = app.canvas.getBoundingClientRect();
      mouseX = ((e.clientX - rect.left) * app.screen.width) / rect.width;
      mouseY = ((e.clientY - rect.top) * app.screen.height) / rect.height;
      if (scene) scene.pointer = { x: mouseX, y: mouseY };
    };
    const onMove = (e: MouseEvent) => {
      // (with no one to play, the stress test, a drag moves the view)
      if (me < 0 && scene && e.buttons & 1) {
        const rect = app.canvas.getBoundingClientRect();
        const k = app.screen.width / rect.width;
        scene.pan(-e.movementX * k, -e.movementY * k);
      }
      toCanvas(e);
    };
    // The left button plays the basic of the technique you hold (R2b); the middle button held and dragged tilts the
    // view (Jan, 2026-12-09: "make it so the camera angle is draggable with middle mouse"): up tilts it back toward
    // the horizon, down toward straight down, `TILT_DRAG` degrees a pixel.
    let tiltDrag = false;
    const onDown = (e: MouseEvent) => {
      toCanvas(e);
      if (e.button === 0) pressed.basic = true;
      if (e.button === 1) {
        // (no browser autoscroll)
        e.preventDefault();
        tiltDrag = true;
      }
    };
    const onDrag = (e: MouseEvent) => {
      if (!tiltDrag) return;
      if (!(e.buttons & 4)) {
        tiltDrag = false;
        return;
      }
      const v = tilt.current;
      v.goal = Math.min(VIEW.max, Math.max(0, v.goal - e.movementY * TILT_DRAG));
      if (v.goal > 0) v.last = v.goal;
    };
    const onUp = (e: MouseEvent) => {
      if (e.button === 1) tiltDrag = false;
    };
    // The wheel cycles the movement arts (R2 playtest); Ctrl and the wheel zoom.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // (the stress test has no arts to pick: its wheel zooms with or without Ctrl, as far in as a duel's view)
      if (!e.ctrlKey && me >= 0) cycle(e.deltaY > 0 ? 1 : -1);
      else if (scene)
        scene.zoom = Math.min(
          me < 0 ? 60 : 4,
          Math.max(0.1, scene.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)),
        );
    };
    const noMenu = (e: Event) => e.preventDefault();

    const stepT = new Samples();
    const drawT = new Samples();
    const fig3dT = new Samples();
    const draw3d = (dt: number) => {
      if (!scene) return;
      if (fig3d) scene.figure3d = { size: fig3dSize };
      const tiles = fig3d ? fig3d.frame(dt, fight, scene) : null;
      scene.showFigures3d(tiles ? fig3d!.canvas : null, tiles);
    };
    /** R5.10: the 3D scene first (under the camera the Pixi world has this frame), then Pixi's layer over it. */
    const drawAll = (dt: number, hold = false) => {
      if (world3d && scene) {
        world3d.view(scene.worldView());
        // (held under the loading screen: a draw before the scene's shaders are compiled hangs the page on them,
        // world3d/world.ts warm)
        if (!hold) world3d.render(dt);
        app.renderer.resetState();
      }
      app.renderer.render(app.stage);
      // (the dev fight's still: the canvas read right after it is drawn, while its picture is still there)
      if (shot) {
        const take = shot;
        shot = null;
        app.canvas.toBlob((blob) => take(blob));
      }
    };
    let shot: ((b: Blob | null) => void) | null = null;
    (window as unknown as { __rtShot?: () => Promise<Blob | null> }).__rtShot = () =>
      new Promise((res) => (shot = res));
    const frameT = new Samples();
    let readoutAt = 0;
    let endedShown = false;

    (async () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const rect = el.getBoundingClientRect();
      const resolution = Math.min(2, (rect.width / w) * (window.devicePixelRatio || 1));
      if (mode.kind !== 'stress' && fight.ground) {
        loadMark('view');
        const m = await import('./world3d/world.ts');
        loadMark('world3d-module');
        if (disposed) return;
        world3d = new m.World3d(0x07080b);
        world3dRef.current = world3d;
        // (lit by the hour the fight began at)
        world3d.setDay((mode.kind === 'replay' ? mode.record.setup.day : setup.day) ?? m.DEV_DAY);
        world3d.setSize(w, h, resolution);
      }
      await app.init({
        ...(world3d
          ? {
              canvas: world3d.canvas,
              context: world3d.renderer.getContext() as WebGL2RenderingContext,
              clearBeforeRender: false,
            }
          : {}),
        width: w,
        height: h,
        background: 0x07080b,
        antialias: true,
        autoStart: false,
        resolution,
        autoDensity: true,
        preference: 'webgl',
      });
      if (disposed) {
        app.destroy(true);
        return;
      }
      loadMark('pixi-init');
      el.appendChild(app.canvas);
      app.canvas.addEventListener('mousemove', onMove);
      app.canvas.addEventListener('mousedown', onDown);
      // (on the window, so a drag that leaves the canvas keeps tilting till the button is let go)
      window.addEventListener('mousemove', onDrag);
      window.addEventListener('mouseup', onUp);
      app.canvas.addEventListener('wheel', onWheel, { passive: false });
      app.canvas.addEventListener('contextmenu', noMenu);
      scene = new RtScene(app, mode.kind === 'stress' ? 12000 : 6000);
      scene.world3d = world3d;
      await scene.init();
      loadMark('scene-init');
      if (disposed) return;
      scene.lookScale = lookScale;
      scene.withTerrain = mode.kind !== 'stress';
      scene.tiltDeg = tilt.current.now;
      // (&zoom=3 opens closer in, for a still)
      scene.zoom = Number(new URLSearchParams(location.search).get('zoom')) || scene.zoom;
      scene.load(fight, me);
      // A first camera pass, so the first mouse position maps to the arena.
      scene.frame(0);
      loadMark('scene-load');
      // (with the 3D scene the figures are its own, drawn live in it)
      load3d();

      let acc = 0;
      let last = performance.now();
      // Hit-stop (R2b): real seconds the fight stays frozen after a hit you deal or take, by its weight.
      let stop = 0;
      const impacts = (events: RtFight['events']) => {
        if (me < 0 || !setup.impact) return;
        for (const e of events) {
          if (e.kind !== 'hit' || (e.fighter !== me && e.by !== me)) continue;
          const t = fight.fighters[e.fighter]!;
          const k = Math.min(1, e.damage / (t.hpMax + t.shieldMax) / IMPACT.heavy);
          stop = Math.max(stop, (IMPACT.light + (IMPACT.heavyFrames - IMPACT.light) * k) / 60);
          scene!.impact(k);
        }
      };
      // A beat in a VFX library effect (vfx3d.ts): the camera kicks and the figures near it flash by its weight, and
      // with hit-stop on the fight holds as a hit's would.
      if (world3d)
        world3d.onBeat = (w, at, reach) => {
          if (setup.impact)
            stop = Math.max(stop, (IMPACT.light + (IMPACT.heavyFrames - IMPACT.light) * w) / 60);
          scene!.impact(w);
          if (reach > 0) scene!.flashNear(at.x, at.y, reach, w);
        };
      /** True once __rtStep has taken the loop over: the frames are then stepped by hand only. */
      let manual = false;
      // Nothing starts before it is all loaded (Jan): the fight's clock holds and presses are dropped until the ground
      // is built and every figure is in, under a loading screen. (If it never comes, after LOAD_GIVE_UP s the fight
      // goes on as it is, rather than hang.)
      const loadFrom = performance.now();
      let loaded = false;
      /** The last of the load: the figures' shaders compiling, then every figure drawn once. */
      let warmed: 'no' | 'compiling' | 'compiled' | 'drawn' = 'no';
      let builtAhead = false;
      let said = '';
      const stillLoading = (): string | null => {
        if (loaded) return null;
        const ground = scene!.groundReady;
        const of = fig3d?.figuresOf ?? -1;
        const figs = of >= 0 && fig3d!.figuresIn >= of;
        // (2026-12-11: the ground built out as far as the wheel zooms, once, so zooming out in the fight builds none)
        if (ground && !builtAhead && world3d) {
          builtAhead = true;
          const v = scene!.widestView(world3d.aheadReach);
          if (v) world3d.buildAhead(v);
          loadMark('ground-ahead');
        }
        // (the figures' shaders compiled off the page's thread as the ground's are, from the moment the last figure
        // is in, whether or not the ground is)
        if (figs && warmed === 'no' && world3d) {
          warmed = 'compiling';
          loadMark('figures-in');
          void world3d.warm().then(() => (warmed = 'compiled'));
        }
        if ((ground && figs) || performance.now() - loadFrom > LOAD_GIVE_UP * 1000) {
          // (then, R5.10.8, one frame more under the loading screen, every figure drawn once: fig3d/layer.ts warm)
          if (ground && figs && warmed !== 'drawn' && world3d && fig3d) {
            const w3 = world3d;
            if (warmed === 'compiled') {
              warmed = 'drawn';
              loadMark('figures-compiled');
              fig3d.warm(() => w3.render(0));
              loadMark('figures-warm');
            }
            return 'Readying the fight';
          }
          loaded = true;
          world3d?.begin();
          loadMark('ready');
          // (the capture tool waits on this, tools/capture.mjs)
          (window as unknown as { rtReady?: boolean }).rtReady = true;
          return null;
        }
        return !ground
          ? 'Building the arena'
          : of < 0
            ? 'Loading the figures'
            : `Dressing the figures ${fig3d!.figuresIn} of ${of}`;
      };
      const tick = (now: number) => {
        if (disposed || !scene || manual) return;
        raf = requestAnimationFrame(tick);
        const frameDt = Math.min(0.1, (now - last) / 1000);
        frameT.push(now - last);
        last = now;
        acc += frameDt;
        const t0 = performance.now();
        const wait = stillLoading();
        if ((wait ?? '') !== said) {
          said = wait ?? '';
          setLoading(wait);
          // (R5.10.8: the counter starts as the fight does: the loading screen's long frames read as the fight's)
          if (wait === null) for (const t of [frameT, stepT, drawT, fig3dT]) t.reset();
        }
        if (wait !== null) {
          // (held: no step, and what was pressed is let go)
          acc = 0;
          pressed.slots = [];
          pressed.dash = pressed.slow = pressed.basic = false;
          pressed.gather = pressed.leap = pressed.fly = pressed.qinggong = false;
        }
        if (stop > 0) {
          // Frozen: the fight and its looks hold; the camera's shake runs on, and presses wait.
          stop -= frameDt;
          acc = 0;
        }
        while (acc >= RT_DT) {
          acc -= RT_DT;
          if (replay) {
            replay.apply(fight.steps, controls[me]!);
            // a record ends where its fight ended, or where it was left
            if (fight.steps >= replaySteps && fight.winner === -1) break;
          } else if (me >= 0) {
            const c = controls[me]!;
            c.moveX = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
            c.moveY = (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0);
            const aim = scene.toWorld(mouseX, mouseY);
            c.aimX = aim.x;
            c.aimY = aim.y;
            c.press = pressed.slots;
            pressed.slots = [];
            c.dash = pressed.dash;
            c.move = moves[move] ?? RT_MOVES[0]!;
            c.dashAlong = true;
            c.slow = pressed.slow;
            c.basic = pressed.basic;
            c.gather = pressed.gather;
            c.leap = pressed.leap;
            c.fly = pressed.fly;
            c.qinggong = pressed.qinggong;
            c.leapAlong = false;
            pressed.dash = pressed.slow = false;
            pressed.gather = pressed.leap = pressed.fly = pressed.qinggong = false;
            pressed.basic = false;
            rtSettleHands(c);
            recorder?.note(fight.steps, c);
          }
          worldDt = worldDtNow();
          thinkAll(fight, controls, worldDt);
          stepFight(fight, controls, worldDt);
          scene.onEvents(fight.events);
          impacts(fight.events);
          if (stop > 0) {
            acc = 0;
            break;
          }
        }
        const t1 = performance.now();
        // (the tilt eased to where the keys or the drag put it, a quick follow with no lag felt)
        const v = tilt.current;
        if (v.now !== v.goal) {
          v.now += (v.goal - v.now) * (1 - Math.exp(-frameDt * TILT_EASE));
          if (Math.abs(v.goal - v.now) < 0.01) v.now = v.goal;
          scene.tiltDeg = v.now;
        }
        if (autoTilt)
          scene.tiltDeg = autoTilt.step(scene.clearTilt(v.now), v.now, frameDt, scene.movingToward());
        scene.mark = me >= 0 ? controls[me]! : null;
        scene.frame(stop > 0 ? 0 : frameDt * (worldDt / RT_DT), frameDt);
        // R5.6: the figures in 3D are drawn on their own canvas first, then shown in the scene from it
        const t2 = performance.now();
        draw3d(stop > 0 ? 0 : frameDt * (worldDt / RT_DT));
        const t3 = performance.now();
        drawAll(frameDt, wait !== null);
        // (R5.6: the figures in 3D are timed apart from the fight's own drawing)
        fig3dT.push(fig3d ? t3 - t2 : 0);
        stepT.push(t1 - t0);
        drawT.push(t2 - t1 + (performance.now() - t3));
        updateHud(hudEl, fight, me);
        if (now - readoutAt > 250) {
          readoutAt = now;
          const s = stepT.stats();
          const d = drawT.stats();
          const f = frameT.stats();
          const perf = hudEl.querySelector<HTMLElement>('.rt-perf');
          if (perf)
            perf.textContent =
              `frame ${f.mean.toFixed(1)} ms (${Math.round(1000 / Math.max(1, f.mean))} fps) · p95 ${f.p95.toFixed(1)} · max ${f.max.toFixed(1)}\n` +
              `rules ${s.mean.toFixed(2)} · draw ${d.mean.toFixed(2)}${fig3d ? ` · 3D ${fig3dT.stats().mean.toFixed(2)}` : ''}${world3d ? ` · world ${world3d.lastMs.toFixed(2)}` : ''} ms${world3d ? ` · ${world3d.lastDraws} draws${world3d.far ? ' (far)' : ''}` : ''}\n` +
              `${fight.fighters.filter((x) => x.alive && !x.fled).length} standing · ${scene.liveParticles} particles · ${fight.bodies.filter((x) => x.active).length} in flight${world3d?.groundStats ? ` · ${world3d.groundStats.placed} props ${Math.round(world3d.groundStats.tris / 1000)}k tris` : ''}`;
          const devbar = hudEl.querySelector<HTMLElement>('.rt-devbar');
          if (devbar)
            devbar.textContent =
              `view ${scene.tiltDeg === 0 ? 'top-down' : `${Math.round(scene.tiltDeg)}°`}${autoTilt ? ` (auto, set ${Math.round(tilt.current.now)}°)` : ''} · V flip · [ ] or middle-drag tilt · X fly · J body · O outfit · H hair: ${wearing}${figLook ? ` · L look: ${figLook.name()}` : ''}${world3d ? ` · K hour: ${world3d.light.name} · I style: ${world3d.styleName}` : ''}`;
        }
        const replayDone = fight.steps >= replaySteps;
        if ((fight.winner !== -1 || replayDone) && !endedShown) {
          endedShown = true;
          const won = fight.winner === 0;
          const fled = fight.fighters[0]?.fled;
          const how =
            mode.kind === 'stress'
              ? `Side ${(fight.winner ?? 0) + 1} holds the field after ${fight.time.toFixed(0)} s`
              : fight.winner === -1
                ? `Stopped at ${fight.time.toFixed(1)} s`
                : fled
                  ? 'You retreated'
                  : won
                    ? `Victory in ${fight.time.toFixed(1)} s`
                    : `You fell after ${fight.time.toFixed(1)} s`;
          if (mode.kind === 'replay') {
            setEnded(
              `${how} · ${replayMatches(mode.record, fight) ? 'replayed as recorded' : 'the replay drifted from the record (another browser’s maths, or a newer build)'}`,
            );
            setRecord(mode.record);
          } else {
            setEnded(how);
            if (recorder) setRecord(recorder.finish(fight, new Date()));
          }
        }
      };
      raf = requestAnimationFrame(tick);
      // A hand on the loop for checking the looks where animation frames are held back (a hidden pane):
      // steps the fight and draws n frames of 1/60 s, with your hands set to `hands` for them.
      (window as unknown as { __rtScene?: unknown }).__rtScene = scene;
      (window as unknown as { __rtWorld?: unknown }).__rtWorld = world3d;
      (window as unknown as { __rtStep?: unknown }).__rtStep = (
        n: number,
        hands: Partial<RtControls> = {},
      ) => {
        if (disposed || !scene) return;
        manual = true;
        for (let i = 0; i < n; i++) {
          if (me >= 0) Object.assign(controls[me]!, hands);
          worldDt = worldDtNow();
          thinkAll(fight, controls, worldDt);
          stepFight(fight, controls, worldDt);
          scene.onEvents(fight.events);
          if (me >= 0)
            Object.assign(controls[me]!, {
              cut: false,
              shard: false,
              ring: false,
              dash: false,
              slow: false,
            });
          scene.frame(worldDt, RT_DT);
          draw3d(worldDt);
        }
        drawAll(RT_DT);
        return { time: fight.time, me: fight.fighters[0], foe: fight.fighters[1] };
      };
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down);
      window.removeEventListener('mousemove', onDrag);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', letGo);
      document.removeEventListener('visibilitychange', letGo);
      fig3d?.destroy();
      scene?.destroy();
      if (app.renderer) app.destroy(true, { children: true });
      world3d?.dispose();
    };
  }, [
    fight,
    mode,
    lookScale,
    setup.clock,
    setup.day,
    setup.impact,
    setup.seed,
    atStart,
    hotbar,
    moves,
    autoTilt,
  ]);

  return (
    <div className="rt-fight">
      <div className="rt-canvas" ref={host} />
      {vfxLab && !loading && <VfxLab fight={fight} world={world3dRef} />}
      <div className="rt-hud" ref={hud}>
        <div className="rt-title">
          <strong>{titleHead}</strong>
          <span>{titleSub}</span>
        </div>
        <pre className="rt-perf" />
        <div className="rt-foe">
          <div className="rt-foe-head">
            <span className="rt-foe-name">{foeLabel}</span>
            <span className="rt-foe-val" />
          </div>
          <div className="rt-bar rt-shield">
            <i />
          </div>
          <div className="rt-bar rt-hp is-foe">
            <i />
          </div>
        </div>
        {mode.kind !== 'stress' && (
          <div className="rt-me">
            <div className="rt-bars">
              <div className="rt-bar-row">
                <span className="rt-bar-lbl">HP</span>
                <div className="rt-bar rt-hp">
                  <i />
                </div>
                <span className="rt-bar-val" data-val="hp" />
              </div>
              <div className="rt-bar-row">
                <span className="rt-bar-lbl">Shield</span>
                <div className="rt-bar rt-shield">
                  <i />
                </div>
                <span className="rt-bar-val" data-val="shield" />
              </div>
              <div className="rt-bar-row">
                <span className="rt-bar-lbl">Qi</span>
                <div className="rt-bar rt-qi">
                  <i />
                </div>
                <span className="rt-bar-val" data-val="qi" />
              </div>
              <div className="rt-bar-row">
                <span className="rt-bar-lbl">Focus</span>
                <div className="rt-bar rt-focus">
                  <i />
                </div>
                <span className="rt-bar-val" data-val="focus" />
              </div>
            </div>
            <div className="rt-slots">
              {hotbar.map((id, i) =>
                id ? (
                  <div key={i} className="rt-slot" data-art={id}>
                    <i />
                    <b>{i + 1}</b>
                    <span>{artOf(id).name}</span>
                    <em className="rt-cd" />
                  </div>
                ) : (
                  <div key={i} className="rt-slot is-empty">
                    <b>{i + 1}</b>
                  </div>
                ),
              )}
            </div>
            <div className="rt-moves-wrap">
              <div className="rt-moves-hint">Shift · Q/E or wheel</div>
              <div className="rt-slots rt-moves">
                {moves.map((id, i) => (
                  <div
                    key={id}
                    className={`rt-slot rt-move${i === 0 ? ' is-picked' : ''}`}
                    data-art={id}
                  >
                    <i />
                    <b />
                    <span>{artOf(id).name}</span>
                    <em className="rt-cd" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
        <div className="rt-devbar" />
      </div>
      {loading && (
        <div className="rt-loading" role="status" aria-live="polite">
          <p>{loading}</p>
          <span className="rt-loading-bar" />
        </div>
      )}
      {dressing && !loading && (
        <div className="rt-dressing" role="status">
          Changing clothes…
        </div>
      )}
      {ended && (
        <div className="rt-end panel">
          <p>{ended}</p>
          {record && (
            <>
              <pre className="rt-summary">{formatSummary(record)}</pre>
              <div className="rt-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    navigator.clipboard.writeText(formatSummary(record)).then(
                      () => setCopied('Copied: paste it in Discord with the saved file.'),
                      () =>
                        setCopied('The clipboard said no: select the summary above and copy it.'),
                    );
                  }}
                >
                  Copy summary
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => download(recordFileName(record), JSON.stringify(record))}
                >
                  Save record
                </button>
              </div>
              {copied && <p className="muted">{copied}</p>}
            </>
          )}
          <div className="rt-actions">
            {mode.kind !== 'replay' && (
              <button type="button" className="button" onClick={props.onAgain}>
                Again
              </button>
            )}
            <button type="button" className="button" onClick={onBack}>
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Writes the bars and cooldowns straight to the DOM each frame, so React never re-renders mid-fight. */
function updateHud(el: HTMLElement, fight: RtFight, me: number) {
  const setBar = (sel: string, v: number) => {
    const bar = el.querySelector<HTMLElement>(sel);
    if (bar) bar.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`;
  };
  const setText = (sel: string, text: string) => {
    const node = el.querySelector<HTMLElement>(sel);
    if (node && node.textContent !== text) node.textContent = text;
  };
  const pct = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
  const foe =
    fight.fighters.find((f) => f.side === 1 && f.alive) ?? fight.fighters.find((f) => f.side === 1);
  if (foe) {
    const fHp = foe.hp / Math.max(1, foe.hpMax);
    const fSh = foe.shieldMax > 0 ? foe.shield / foe.shieldMax : 0;
    setBar('.rt-foe .rt-hp i', fHp);
    setBar('.rt-foe .rt-shield i', fSh);
    setText('.rt-foe-val', `HP ${pct(fHp)} · Sh ${pct(fSh)}`);
  }
  const f = fight.fighters[me];
  if (!f) return;
  const hp = f.hp / Math.max(1, f.hpMax);
  const sh = f.shieldMax > 0 ? f.shield / f.shieldMax : 0;
  const qi = f.qi / Math.max(1, f.qiMax);
  setBar('.rt-me .rt-hp i', hp);
  setBar('.rt-me .rt-shield i', sh);
  setBar('.rt-me .rt-qi i', qi);
  setBar('.rt-me .rt-focus i', f.focus);
  setText('[data-val="hp"]', pct(hp));
  setText('[data-val="shield"]', pct(sh));
  setText('[data-val="qi"]', pct(qi));
  setText('[data-val="focus"]', f.slowing ? `SLOW ${pct(f.focus)}` : pct(f.focus));
  el.querySelector('.rt-me .rt-focus')?.classList.toggle('is-slowing', f.slowing);
  // the technique whose basic the left button plays
  el.querySelectorAll<HTMLElement>('.rt-slots:not(.rt-moves) .rt-slot').forEach((slot) =>
    slot.classList.toggle('is-stance', slot.dataset.art === f.stance),
  );
  RT_ART_IDS.forEach((id) => {
    // an art can sit in more than one place (Mountain Leap on the bar and among the movement arts)
    const cd = rtCooldown(f, id);
    const form = RT_ARTS[id].forms[0]!;
    const full = form.cooldown;
    const cooling = cd > 0.04;
    const noQi = form.qi > 0 && f.qi < form.qi * f.qiMax;
    const cdText = cooling ? (cd >= 10 ? `${Math.ceil(cd)}` : cd.toFixed(1)) : '';
    el.querySelectorAll<HTMLElement>(`.rt-slot[data-art="${id}"]`).forEach((slot) => {
      slot.classList.toggle('is-cooling', cooling);
      slot.classList.toggle('is-no-qi', !cooling && noQi);
      const curtain = slot.querySelector<HTMLElement>('i');
      if (curtain) curtain.style.transform = `scaleY(${full > 0 ? Math.min(1, cd / full) : 0})`;
      const label = slot.querySelector<HTMLElement>('.rt-cd');
      if (label && label.textContent !== cdText) label.textContent = cdText;
    });
  });
}
