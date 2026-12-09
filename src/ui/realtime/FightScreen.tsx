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
import { CANYON_SHAPE } from '../../core/realtime/ground.ts';
import { Application } from 'pixi.js';
import { REALMS, type RealmId } from '../../content/realms.ts';
import { RT_GROUNDS, RT_KIT, type RtGroundKind } from '../../content/realtimeGround.ts';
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
  rtRelayArena,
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
import { PAINT_TILT, VIEW } from './view.ts';
import { KIT_VIEW, PAINT } from './groundView.ts';
import { LookViewer } from './LookViewer.tsx';
import type { Fig3dLayer } from './fig3d/layer.ts';
import type { World3d } from './world3d/world.ts';
import { groundTone } from './groundView.ts';
const Fig3dGallery = lazy(() =>
  import('./fig3d/Fig3dGallery.tsx').then((m) => ({ default: m.Fig3dGallery })),
);
import { useRtOpen } from './open.ts';
import { ArenaEditor } from './arenaEditor.ts';
import { ArenaPanel } from './ArenaPanel.tsx';
import { loadArena, saveArena } from './arenas.ts';
import type { RtArenaKind } from '../../core/realtime/arena.ts';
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
  // R3's pick (Jan, 2026-12-02): top-down. R5a leans it a little so a cliff shows its face (the figures stay drawn
  // from straight above); V flips to flat
  tilt: 20,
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
    // R5.7: &smooth=1 lays a canyon's cliff lines out smoothed into longer runs (CANYON_SHAPE, 0 to 1)
    CANYON_SHAPE.smooth = Number(q.get('smooth')) || 0;
    // R5.10.1: the canyon is built from the kit (its cliffs on the rules' snapped grid); &cliffs=r57 lays it out and
    // draws it as R5.7 did, for the two side by side; &kitgrid draws where the rules stop a body
    CANYON_SHAPE.kit = q.get('cliffs') !== 'r57';
    // R5.10.13 (Jan: "abandoning the layered heights and just using the hybrid properly"): rolling ground with models
    // set into it; &kit lays the tier kit as before, &cliffs=r57 R5.7's layout
    CANYON_SHAPE.hybrid = !q.has('kit') && q.get('cliffs') !== 'r57';
    KIT_VIEW.grid = q.has('kitgrid');
    // (Jan, 2026-12-08: "remove all the textures of the terrain for now and leave it as blank ... we need the shape to
    // look first": the ground is plain lit clay by default, its textures to come back one by one; &painted shows the
    // old textured look)
    KIT_VIEW.clay = !q.has('painted');
    // R5.10.12: the rock dressed along the cliffs by rule; &nodress leaves the kit bare, for the side by side
    KIT_VIEW.dress = !q.has('nodress');
    // R5.10.1 look study (docs/mockups/r5-10-1-kit-look.md): &kitlook=a paints by the kit's tiers, b adds the column pieces
    KIT_VIEW.look = q.get('kitlook') ?? '';
    // (model sheets: &tripo stands Jan's Tripo set pieces in the canyon, solid in the rules)
    CANYON_SHAPE.sets = q.has('tripo')
      ? [
          { name: 'butte_step', near: [-2, -18] },
          { name: 'terrace_l', near: [-30, 4] },
          { name: 'butte_peak', near: [8, 4] },
        ]
      : [];
    return {
      ...START,
      // (the arena editor opens at the painted tilt, the fight's fixed 40°)
      tilt: q.has('tilt') ? Number(q.get('tilt')) : q.has('edit') || q.has('level') ? PAINT_TILT : START.tilt,
      ground: (q.get('ground') as Setup['ground'] | null) ?? START.ground,
      crowd: Number(q.get('crowd')) || START.crowd,
      // (R5.10.7: the fight begins at the open life's moment of the world day, or &hour=17 a clock hour; with neither,
      // the dev screen's morning, world3d/light.ts DEV_DAY)
      day: q.has('hour') ? dayAtClock(Number(q.get('hour'))) : useGame.getState().game?.calendar.day,
      // (&foes=4&allies=2 a skirmish; &kit=random the kits of everyone but you)
      foes: Math.max(1, Number(q.get('foes')) || START.foes),
      // the foes stand still, a dummy, unless &fight (Jan: "its annoying getting shot at")
      foeFights: q.has('fight'),
      allies: Math.max(0, Number(q.get('allies')) || START.allies),
      foeKit: (q.get('kit') as RtKit | null) ?? START.foeKit,
      allyKit: (q.get('kit') as RtKit | null) ?? START.allyKit,
    };
  });
  const [mode, setMode] = useState<Mode | null>(() => {
    const q = new URLSearchParams(location.search);
    if (Number(q.get('crowd')) > 1) return { kind: 'stress', count: Number(q.get('crowd')) };
    // (&level=<name> waits for its arena to load, below)
    if (q.get('level')) return null;
    return q.has('f3d') || q.has('edit') ? { kind: 'duel' } : null;
  });
  const [run, setRun] = useState(0);
  // R5.10.6, the arena editor: ?rt&edit opens it on the seeded canyon, &level=<name> on a saved arena (and without
  // &edit, a duel on it). The editor outlives the fights made on its arena, so its undo does too.
  const [editor] = useState(() => new ArenaEditor());
  const [editing, setEditing] = useState(() => new URLSearchParams(location.search).has('edit'));
  useEffect(() => {
    const level = new URLSearchParams(location.search).get('level');
    if (!level) return;
    let gone = false;
    loadArena(level).then(
      (a) => {
        if (gone) return;
        editor.load(a);
        setSetup((s) => ({ ...s, arena: a, ground: a.kind, map: 'ground' }));
        setMode({ kind: 'duel' });
        setRun((r) => r + 1);
      },
      (e) => {
        if (gone) return;
        editor.setStatus(`No arena ${level}: ${String(e)}`);
        setMode({ kind: 'duel' });
      },
    );
    return () => {
      gone = true;
    };
  }, [editor]);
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
          editor={editing && mode.kind === 'duel' ? editor : null}
          onPlay={() => {
            const a = editor.arena();
            if (a) setSetup((s) => ({ ...s, arena: a, ground: a.kind, map: 'ground' }));
            setEditing(false);
            setRun((r) => r + 1);
          }}
          onEdit={
            editor.kit
              ? () => {
                  setEditing(true);
                  setMode({ kind: 'duel' });
                  setRun((r) => r + 1);
                }
              : undefined
          }
          onSeed={(kind: RtArenaKind, seed: number) => {
            // (a new seeded layout: the fight is made again on it, and the editor takes its grid)
            editor.clear();
            setSetup((s) => ({ ...s, ground: kind, seed, arena: undefined, map: 'ground' }));
            setRun((r) => r + 1);
          }}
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
              Focus) · F:
              gather your Shield (rooted, a hit breaks it) · Alt: slow-down · Ctrl+wheel zooms · Esc
              leaves. A heavy hit breaks a windup and staggers; a windup&apos;s aim locks 60% in
              (the red line); past halfway a dodge waits for it; a dodge is untouchable only in its
              middle. Every duel is recorded: the end screen copies a summary and saves the record.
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
            <label className="rt-field">
              <span>Foes</span>
              <input
                type="range"
                min={1}
                max={24}
                step={1}
                value={s.foes}
                onChange={(e) => set({ foes: Number(e.target.value) })}
              />
              <span className="rt-num">{s.foes}</span>
              <select value={s.foeKit} onChange={(e) => set({ foeKit: e.target.value as RtKit })}>
                {KITS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="rt-field">
              <span>Allies</span>
              <input
                type="range"
                min={0}
                max={23}
                step={1}
                value={s.allies}
                onChange={(e) => set({ allies: Number(e.target.value) })}
              />
              <span className="rt-num">{s.allies === 0 ? 'none: you alone' : s.allies}</span>
              {s.allies > 0 && (
                <select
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
            </label>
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
                value={s.ground}
                onChange={(e) => set({ ground: e.target.value as RtGroundKind })}
              >
                {RT_GROUNDS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}: {g.blurb}
                  </option>
                ))}
              </select>
            </label>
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
            <label className="rt-field">
              <span>Foe</span>
              <input
                type="checkbox"
                checked={s.foeFights}
                onChange={(e) => set({ foeFights: e.target.checked })}
              />
              <span className="rt-num">
                {s.foeFights ? 'fights back' : 'stands still (a dummy for judging looks)'}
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
                value={s.day === undefined ? '' : String(Math.floor((((s.day % 1) + 1) % 1) * HOURS_PER_DAY))}
                onChange={(e) =>
                  set({
                    day: e.target.value === '' ? undefined : Math.floor(s.day ?? 0) + (Number(e.target.value) + 0.5) / HOURS_PER_DAY,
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
                {s.crowd}, half at your realm against half at the foe&apos;s, with the foes&apos; kit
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
      <div className="rt-lo-row">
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
                {form.cooldown} s · windup {form.windup} s{range ? ` · ${range} m` : ''}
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
    <label className="rt-field">
      <span>{label}</span>
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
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
  return createDuel(mode.kind === 'replay' ? mode.record.setup : duelSetup(setup));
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
  // (R5.10.6: an arena made by hand, whole, so the record replays on it)
  ...(s.arena ? { arena: s.arena } : {}),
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

function FightCanvas(props: {
  setup: Setup;
  mode: Mode;
  onBack(): void;
  onAgain(): void;
  /** R5.10.6: the arena editor, while editing: the fight holds still and the canvas paints the kit's grid. */
  editor?: ArenaEditor | null;
  /** R5.10.6: a fight on the arena as it stands (from the editor), and back to the editor (from that fight). */
  onPlay?(): void;
  onEdit?(): void;
  onSeed?(kind: RtArenaKind, seed: number): void;
}) {
  const editor = props.editor ?? null;
  // (the panel's changes the scene must show: undo, a new floor, an arena opened)
  const relayAsked = useRef(false);
  const toPlay = useRef(props.onPlay);
  const toEdit = useRef(props.onEdit);
  useEffect(() => {
    toPlay.current = props.onPlay;
    toEdit.current = props.onEdit;
  });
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
  // R3: the view's tilt, changed mid-fight by V, [ and ] (the scene reads it; the fight never does)
  const tilt = useRef({ now: setup.tilt, last: setup.tilt || VIEW.preset });
  // the loadout as the fight began (it can't change mid-fight)
  const [{ hotbar, moves }] = useState(() => ({ hotbar: setup.hotbar, moves: setup.moves }));
  const [fight] = useState(() => makeFight(setup, mode));
  // the duel's settings as it began, for its record
  const [atStart] = useState(() => duelSetup(setup));
  const back = useRef(props.onBack);
  useEffect(() => {
    back.current = props.onBack;
  });
  const onBack = () => back.current();
  const realmName = (id: RealmId) => REALMS.find((r) => r.id === id)!.name;
  const arenaName = RT_ARENA_NAMES[arenaRealm(fight)] ?? RT_ARENA_NAMES.default;
  const title =
    mode.kind !== 'stress'
      ? `${mode.kind === 'replay' ? 'Replay · ' : ''}${arenaName} · ${Math.round(fight.radius * 2)} m across · you ${realmName(setup.youRealm)} ${setup.youStage} (×${fight.fighters[0]!.tempo.toFixed(2)}) vs ${setup.foes > 1 ? `${setup.foes} × ` : ''}${realmName(setup.foeRealm)} ${setup.foeStage} (×${(fight.fighters.find((x) => x.side === 1) ?? fight.fighters[0]!).tempo.toFixed(2)})${setup.allies > 0 ? ` · ${setup.allies} beside you` : ''} · ${setup.clock === 'mine' ? 'your clock' : 'the world’s clock'}`
      : `Stress test · ${fight.fighters.length} fighters · ${arenaName}, ${Math.round(fight.radius * 2)} m across`;

  useEffect(() => {
    const el = host.current!;
    const hudEl = hud.current!;
    let disposed = false;
    let raf = 0;
    const app = new Application();
    // R5.6: the figures in 3D (fig3d/layer.ts), loaded as the fight starts; until they are in, none are drawn
    let fig3d: Fig3dLayer | null = null;
    let fig3dSize = 1;
    // R5.10: the fight drawn in 3D (world3d/world.ts): a canyon's ground, rock and figures in one three.js scene on
    // the canvas, Pixi's layer (effects, marks, the UI) over it on the same WebGL context. &no3d draws it as R5.7 did.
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
        if (disposed || fig3d) return;
        fig3dSize = m.FIG_SIZE;
        fig3d = new m.Fig3dLayer(el, fight.ground ? groundTone(fight.ground.kind) : undefined, world3d?.figures ?? null);
        (window as unknown as { __rtFigs?: unknown }).__rtFigs = fig3d;
        figLook = { next: () => m.setFigLook(m.FIG_SHADE.at + 1), name: () => m.FIG_SHADE.look.name };
        // (you stand as the model is; the rest are their own height, build and colours, and with &kids every
        // third a child)
        const kids = new URLSearchParams(location.search).has('kids');
        const buildQ = new URLSearchParams(location.search).get('build');
        const build = buildQ
          ? Object.fromEntries(buildQ.split(',').map((kv) => [kv.split(':')[0]!, Number(kv.split(':')[1] ?? 1)]))
          : null;
        dress = () => {
          const other = (b: 'male' | 'female' | undefined): 'male' | 'female' => (b === 'male' ? 'female' : 'male');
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
    // (the editor has no one to follow: its camera moves free, as the stress test's does)
    const me = mode.kind === 'stress' || editor ? -1 : 0;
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
      // (typing in the editor's panel is the panel's)
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (down && k === 'tab' && !editor && toEdit.current) {
        e.preventDefault();
        toEdit.current();
        return;
      }
      if (editor && down && editorKey(e, k)) {
        e.preventDefault();
        return;
      }
      const slot = /^\d$/.test(k) ? hotbar[Number(k) - 1] : undefined;
      if (['w', 'a', 's', 'd', 'q', 'e', 'f', 'c', ' ', 'alt', 'shift'].includes(k) || slot) e.preventDefault();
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
          if (k === 'v') v.now = v.now > 0 ? 0 : v.last;
          else
            v.now = Math.min(VIEW.max, Math.max(0, v.now + (k === ']' ? VIEW.step : -VIEW.step)));
          if (v.now > 0) v.last = v.now;
          if (scene) scene.tiltDeg = v.now;
        }
        // (Jan: the leap is off your keys; a movement art aimed at other ground, or flight on X, takes you there.
        // The rule stays, for the foes that leap by themselves)
        // X takes off, and X again comes down (flight)
        if (k === 'x' && !keys.has(k)) pressed.fly = true;
        // B saves the ground's blockout (its shape in plain greys at the painted tilt), for a painter to paint over
        if (k === 'b' && !keys.has(k)) {
          const b = scene?.blockout(PAINT_TILT);
          b?.canvas.toBlob((blob) => {
            if (!blob) return;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `blockout-${b.kind}-${PAINT_TILT}deg-${b.rect.x}-${b.rect.y}-${b.rect.w}x${b.rect.h}-${b.print}.png`;
            a.click();
            URL.revokeObjectURL(a.href);
          });
        }
        // R5.7: P steps the ground through the rock built from the layout (rockBake.ts), a painted arena's painting,
        // the depth study (its depth alone, in flat colour from the layout) and the code's ground, to compare
        if (k === 'p' && !keys.has(k)) {
          if (PAINT.rock) PAINT.rock = false;
          else if (!PAINT.on) PAINT.on = PAINT.rock = true;
          else if (!PAINT.study) PAINT.study = true;
          else PAINT.on = PAINT.study = false;
        }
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
    /** R5.10.6: the editor's keys (its tools, brush size, undo, save, and Tab to fight); true when it took the key. */
    const editorKey = (e: KeyboardEvent, k: string): boolean => {
      if (!editor) return false;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && k === 'z') {
        if (e.shiftKey ? editor.redo() : editor.undo()) relayAsked.current = true;
        return true;
      }
      if (ctrl && k === 'y') {
        if (editor.redo()) relayAsked.current = true;
        return true;
      }
      if (ctrl && k === 's') {
        const a = editor.arena();
        if (a)
          saveArena(a).then(
            () => {
              editor.dirty = false;
              editor.setStatus(`Saved content/arenas/${a.name}.json`);
            },
            (err) => editor.setStatus(`Not saved: ${String(err)}`),
          );
        return true;
      }
      if (ctrl) return false;
      if (k === 'tab') {
        toPlay.current?.();
        return true;
      }
      const tools: Record<string, ArenaEditor['tool']> = { r: 'raise', f: 'lower', p: 'plateau', m: 'mesa', x: 'erase' };
      const tool = tools[k];
      if (tool) {
        editor.tool = tool;
        editor.emit();
        return true;
      }
      if (k === '[' || k === ']') {
        editor.size = Math.max(1, Math.min(9, editor.size + (k === ']' ? 2 : -2)));
        editor.emit();
        return true;
      }
      return false;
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
    /** R5.10.6: the kit cell under the cursor (the nearest ground showing there, walls' tops included). */
    const cellAt = (): [number, number] | null => {
      const k = fight.ground?.kit;
      if (!k || !scene) return null;
      const at = scene.toWorld(mouseX, mouseY);
      return [Math.floor((at.x + k.half) / k.cell), Math.floor((at.y + k.half) / k.cell)];
    };
    let relayDue = false;
    const onMove = (e: MouseEvent) => {
      if (editor) {
        // (the middle button moves the view; a stroke goes on under the cursor)
        if (scene && e.buttons & 4) {
          const rect = app.canvas.getBoundingClientRect();
          const k = app.screen.width / rect.width;
          scene.pan(-e.movementX * k, -e.movementY * k);
        }
        toCanvas(e);
        const c = editor.stroking ? cellAt() : null;
        if (c && editor.drag(c[0], c[1])) relayDue = true;
        return;
      }
      // (with no one to play, the stress test, a drag moves the view)
      if (me < 0 && scene && e.buttons & 1) {
        const rect = app.canvas.getBoundingClientRect();
        const k = app.screen.width / rect.width;
        scene.pan(-e.movementX * k, -e.movementY * k);
      }
      toCanvas(e);
    };
    // The left button plays the basic of the technique you hold (R2b).
    const onDown = (e: MouseEvent) => {
      toCanvas(e);
      if (editor) {
        if (e.button === 1) e.preventDefault();
        const c = e.button === 0 || e.button === 2 ? cellAt() : null;
        if (c && editor.begin(c[0], c[1], e.button === 2)) relayDue = true;
        return;
      }
      if (e.button === 0) pressed.basic = true;
    };
    const onUp = () => {
      if (!editor?.stroking) return;
      editor.end();
      relayDue = true;
    };
    window.addEventListener('mouseup', onUp);
    // The wheel cycles the movement arts (R2 playtest); Ctrl and the wheel zoom.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // (the stress test has no arts to pick: its wheel zooms with or without Ctrl, as far in as a duel's view)
      if (!e.ctrlKey && me >= 0) cycle(e.deltaY > 0 ? 1 : -1);
      else if (scene)
        scene.zoom = Math.min(me < 0 ? 60 : 4, Math.max(0.1, scene.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    };
    const noMenu = (e: Event) => e.preventDefault();

    const stepT = new Samples();
    const drawT = new Samples();
    const fig3dT = new Samples();
    const draw3d = (dt: number) => {
      if (!scene) return;
      if (fig3d) scene.figure3d = { lean: fig3d.lean, size: fig3dSize };
      const tiles = fig3d ? fig3d.frame(dt, fight, scene) : null;
      scene.showFigures3d(tiles ? fig3d!.canvas : null, tiles);
    };
    /** R5.10: the 3D scene first (under the camera the Pixi world has this frame), then Pixi's layer over it. */
    const drawAll = (dt: number) => {
      if (world3d && scene) {
        world3d.view(scene.worldView());
        world3d.render(dt);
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
      const q3 = new URLSearchParams(location.search);
      if (
        mode.kind !== 'stress' &&
        fight.ground?.kind === 'canyon' &&
        (q3.get('paint') ?? 'rock') === 'rock' &&
        !q3.has('no3d')
      ) {
        const m = await import('./world3d/world.ts');
        if (disposed) return;
        world3d = new m.World3d(0x07080b);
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
      el.appendChild(app.canvas);
      app.canvas.addEventListener('mousemove', onMove);
      app.canvas.addEventListener('mousedown', onDown);
      app.canvas.addEventListener('wheel', onWheel, { passive: false });
      app.canvas.addEventListener('contextmenu', noMenu);
      scene = new RtScene(app, mode.kind === 'stress' ? 12000 : 6000);
      scene.world3d = world3d;
      await scene.init();
      if (disposed) return;
      scene.lookScale = lookScale;
      scene.withTerrain = mode.kind !== 'stress';
      scene.tiltDeg = tilt.current.now;
      // (&zoom=3 opens closer in, for a still)
      scene.zoom = Number(new URLSearchParams(location.search).get('zoom')) || scene.zoom;
      // R5.7: &paint=grey wears a painted arena's blockout until its paintings are made (the line-up's check)
      PAINT.grey = new URLSearchParams(location.search).get('paint') === 'grey';
      PAINT.study = new URLSearchParams(location.search).get('paint') === 'study';
      // R5.7: the rock built from the layout is the canyon's ground; any other &paint= opens on that view instead
      PAINT.rock = (new URLSearchParams(location.search).get('paint') ?? 'rock') === 'rock';
      // R5.10.6: the editor draws the stop lines when it asks, and takes the ground's grid if it has none yet
      if (editor) KIT_VIEW.grid = editor.grid;
      scene.load(fight, me);
      if (editor && fight.ground?.kit) {
        if (!editor.kit) editor.adopt(fight.ground.kit, fight.ground.kind as RtArenaKind, setup.seed);
        else if (editor.kit.n !== fight.ground.kit.n) editor.setStatus('The arena and this fight’s ground differ in size.');
      } else if (editor) editor.setStatus('This ground has no kit to edit: open it with &ground=canyon.');
      // R5.7: a painted arena opens at the tilt it was painted at, once its painting has loaded (unless &tilt= says)
      let tiltChosen = new URLSearchParams(location.search).has('tilt');
      const toPainted = () => {
        const t = tiltChosen ? null : (scene?.paintedTilt ?? null);
        if (t === null || !scene) return;
        tiltChosen = true;
        tilt.current.now = tilt.current.last = t;
        scene.tiltDeg = t;
      };
      // A first camera pass, so the first mouse position maps to the arena.
      scene.frame(0);
      // (with the 3D scene the figures are its own, drawn live in it)
      load3d();

      /** R5.10.6: the editor's frame: the ground laid again after a stroke (at most every 120 ms mid-stroke), the brush drawn. */
      let relayAt = 0;
      let building = false;
      const editFrame = (now: number) => {
        if (!editor) return;
        if (relayAsked.current) {
          relayAsked.current = false;
          relayDue = true;
        }
        if (relayDue && !building && (!editor.stroking || now - relayAt > 120)) {
          relayDue = false;
          relayAt = now;
          const a = editor.arena();
          const t0 = performance.now();
          if (a && rtRelayArena(fight, a)) {
            const t1 = performance.now();
            building = true;
            KIT_VIEW.grid = editor.grid;
            void (world3d?.rebuildKit(fight.ground!, editor.grid) ?? Promise.resolve()).then(() => {
              building = false;
              editor.status = `laid ${(t1 - t0).toFixed(0)} ms, built ${(performance.now() - t1).toFixed(0)} ms`;
              editor.emit();
            });
          }
        }
        const c = cellAt();
        const k = fight.ground?.kit;
        if (!world3d) return;
        if (!c || !k) {
          world3d.cursor(null);
          return;
        }
        const f = editor.footprint(c[0], c[1]);
        const x0 = -k.half + f.i0 * k.cell;
        const y0 = -k.half + f.j0 * k.cell;
        const tier = Math.max(0, editor.tierOf(c[0], c[1]));
        const colour = { raise: 0xffd27a, lower: 0x8ab8ff, plateau: 0x9be08a, mesa: 0xff9a5a, erase: 0xff6a5a }[editor.tool];
        world3d.cursor([x0, y0, x0 + f.size * k.cell, y0 + f.size * k.cell], tier * RT_KIT.tier, colour);
      };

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
      /** True once __rtStep has taken the loop over: the frames are then stepped by hand only. */
      let manual = false;
      // Nothing starts before it is all loaded (Jan): the fight's clock holds and presses are dropped until the ground
      // is built and every figure is in, under a loading screen. (If it never comes, after LOAD_GIVE_UP s the fight
      // goes on as it is, rather than hang.)
      const loadFrom = performance.now();
      let loaded = false;
      let warmed = false;
      let said = '';
      const stillLoading = (): string | null => {
        if (loaded) return null;
        const ground = scene!.groundReady;
        const of = fig3d?.figuresOf ?? -1;
        const figs = of >= 0 && fig3d!.figuresIn >= of;
        if ((ground && figs) || performance.now() - loadFrom > LOAD_GIVE_UP * 1000) {
          // (R5.10.8: one frame more under the loading screen, every figure drawn once: fig3d/layer.ts warm)
          if (ground && figs && !warmed && world3d && fig3d) {
            warmed = true;
            const w3 = world3d;
            fig3d.warm(() => w3.render(0));
            return 'Readying the fight';
          }
          loaded = true;
          return null;
        }
        return !ground ? 'Building the arena' : of < 0 ? 'Loading the figures' : `Dressing the figures ${fig3d!.figuresIn} of ${of}`;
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
        if (editor) {
          // R5.10.6: the fight holds still while its arena is edited; WASD moves the view
          acc = 0;
          const px = 900 * frameDt;
          const dx = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
          const dy = (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0);
          if (dx || dy) scene.pan(dx * px, dy * px);
          editFrame(now);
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
        scene.mark = me >= 0 ? controls[me]! : null;
        toPainted();
        scene.frame(stop > 0 ? 0 : frameDt * (worldDt / RT_DT), frameDt);
        // R5.6: the figures in 3D are drawn on their own canvas first, then shown in the scene from it
        const t2 = performance.now();
        draw3d(stop > 0 ? 0 : frameDt * (worldDt / RT_DT));
        const t3 = performance.now();
        drawAll(frameDt);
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
              `frame ${f.mean.toFixed(1)} ms (${Math.round(1000 / Math.max(1, f.mean))} fps) · p95 ${f.p95.toFixed(1)} · worst ${f.max.toFixed(1)}\n` +
              `rules ${s.mean.toFixed(2)} ms · p95 ${s.p95.toFixed(2)}   draw ${d.mean.toFixed(2)} ms · p95 ${d.p95.toFixed(2)}${fig3d ? `   3D ${fig3dT.stats().mean.toFixed(2)} ms` : ''}${world3d ? `   world ${world3d.lastMs.toFixed(2)} ms` : ''}${world3d?.kitStats ? `   kit ${world3d.kitStats.placed} pieces ${Math.round(world3d.kitStats.tris / 1000)}k tris` : ''}\n` +
              `${fight.fighters.filter((x) => x.alive && !x.fled).length} standing · ${scene.liveParticles} particles · ${fight.bodies.filter((x) => x.active).length} in flight
` +
              `view ${scene.tiltDeg === 0 ? 'top-down' : `${scene.tiltDeg}°`} · V flips · [ ] tilt · X fly · J body · O outfit · H hair: ${wearing}${figLook ? ` · L look: ${figLook.name()}` : ''}${world3d ? ` · K hour: ${world3d.light.name} · I style: ${world3d.styleName}` : ''}`;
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
          toPainted();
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
      window.removeEventListener('keyup', up);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', letGo);
      document.removeEventListener('visibilitychange', letGo);
      fig3d?.destroy();
      scene?.destroy();
      if (app.renderer) app.destroy(true, { children: true });
      world3d?.dispose();
    };
  }, [fight, mode, lookScale, setup.clock, setup.day, setup.impact, setup.seed, atStart, hotbar, moves, editor]);

  return (
    <div className="rt-fight">
      <div className="rt-canvas" ref={host} />
      {editor && props.onPlay && props.onSeed && (
        <ArenaPanel
          editor={editor}
          onChanged={() => (relayAsked.current = true)}
          onPlay={props.onPlay}
          onSeed={props.onSeed}
        />
      )}
      {!editor && props.onEdit && (
        <button type="button" className="button rt-arena-back" onClick={props.onEdit}>
          Back to the editor <kbd>Tab</kbd>
        </button>
      )}
      <div className="rt-hud" ref={hud}>
        <div className="rt-title">{title}</div>
        <pre className="rt-perf" />
        <div className="rt-foe">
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
              <div className="rt-bar rt-hp">
                <i />
              </div>
              <div className="rt-bar rt-shield">
                <i />
              </div>
              <div className="rt-bar rt-qi">
                <i />
              </div>
              <div className="rt-bar rt-focus">
                <i />
              </div>
            </div>
            <div className="rt-slots">
              {hotbar.map((id, i) =>
                id ? (
                  <div key={i} className="rt-slot" data-art={id}>
                    <i />
                    <b>{i + 1}</b>
                    <span>{artOf(id).name}</span>
                  </div>
                ) : (
                  <div key={i} className="rt-slot is-empty">
                    <b>{i + 1}</b>
                  </div>
                ),
              )}
            </div>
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
                </div>
              ))}
            </div>
          </div>
        )}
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
  const foe =
    fight.fighters.find((f) => f.side === 1 && f.alive) ?? fight.fighters.find((f) => f.side === 1);
  if (foe) {
    setBar('.rt-foe .rt-hp i', foe.hp / foe.hpMax);
    setBar('.rt-foe .rt-shield i', foe.shield / foe.shieldMax);
  }
  const f = fight.fighters[me];
  if (!f) return;
  setBar('.rt-me .rt-hp i', f.hp / f.hpMax);
  setBar('.rt-me .rt-shield i', f.shield / f.shieldMax);
  setBar('.rt-me .rt-qi i', f.qi / f.qiMax);
  setBar('.rt-me .rt-focus i', f.focus);
  el.querySelector('.rt-me .rt-focus')?.classList.toggle('is-slowing', f.slowing);
  // the technique whose basic the left button plays
  el.querySelectorAll<HTMLElement>('.rt-slots:not(.rt-moves) .rt-slot').forEach((slot) =>
    slot.classList.toggle('is-stance', slot.dataset.art === f.stance),
  );
  RT_ART_IDS.forEach((id) => {
    // an art can sit in more than one place (Mountain Leap on the bar and among the movement arts)
    const cd = rtCooldown(f, id);
    const full = RT_ARTS[id].forms[0]!.cooldown;
    el.querySelectorAll<HTMLElement>(`.rt-slot[data-art="${id}"] i`).forEach((slot) => {
      slot.style.transform = `scaleY(${Math.min(1, cd / full)})`;
    });
  });
}
