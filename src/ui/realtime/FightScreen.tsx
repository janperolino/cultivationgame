// The real-time fight prototype's screen (plan.md, R0): a launcher, then the PixiJS canvas with a
// thin HUD over it. Opened by ?rt in any build, or the dev console's `rt`. WASD moves, the mouse
// aims, and the hotbar's number keys cast (1 the crescent, 2 Ice Shard, 3 the Kindling Ring, 4 Mountain
// Leap to the cursor). Space uses the picked movement art the way you're moving, or to the cursor from a
// stand (the wheel or Q and E pick among Water Escape, Wind Step and Mountain Leap; a
// move breaks off a windup unless that art casts on the move). Alt toggles the slow-down, which spends
// focus. Esc leaves the fight. Ctrl and the wheel zoom.
//
// The loop steps the rules at a fixed 60 Hz and draws once a frame, and times each part: the
// readout shows the rules, the drawing (our updates plus Pixi's render call) and the whole frame.
import { useEffect, useRef, useState } from 'react';
import { Application } from 'pixi.js';
import { REALMS, type RealmId } from '../../content/realms.ts';
import {
  RT_ARENA_NAMES,
  RT_ARTS,
  RT_ART_IDS,
  RT_FEEL_R2B,
  RT_MOVES,
  type RtArtId,
  type RtFeel,
  type RtMap,
} from '../../content/realtime.ts';
import {
  RT_DT,
  arenaRealm,
  createFight,
  lineUp,
  rtTempo,
  stepFight,
  type RtControls,
  type RtFight,
} from '../../core/realtime/fight.ts';
import { controlsFor, thinkAll } from '../../core/realtime/run.ts';
import { RtScene } from './scene.ts';
import { LookViewer } from './LookViewer.tsx';
import { useRtOpen } from './open.ts';
import './realtime.css';

const REALM_CHOICES = REALMS.slice(0, 4);

interface Setup {
  youRealm: RealmId;
  youStage: number;
  foeRealm: RealmId;
  foeStage: number;
  map: RtMap;
  mastery: number;
  crowd: number;
  seed: number;
  /** Off: the foe stands still, a dummy to judge the looks on. */
  foeFights: boolean;
  /** The AI's skill, 0 to 1 (R2b's difficulty slider; 0.5 is R2's AI). */
  skill: number;
  /** How big the looks draw over the body's true scale. */
  lookScale: number;
  /** R2: the screen runs on your clock (a realm below crawls) or the world's (a realm above is a blur). */
  clock: 'mine' | 'world';
  /** R2b's switches (RtFeel): off is R2 as it was, so each can be felt on its own. */
  feel: RtFeel;
  /** R2b: a few frames' freeze and a shake on a hit you deal or take, by its weight. */
  impact: boolean;
}

const START: Setup = {
  youRealm: 'qi-condensation',
  youStage: 5,
  foeRealm: 'qi-condensation',
  foeStage: 5,
  map: 'ground',
  mastery: 0.3,
  crowd: 30,
  seed: 1,
  foeFights: true,
  skill: 0.5,
  lookScale: 1,
  clock: 'mine',
  feel: RT_FEEL_R2B,
  impact: true,
};

type Mode = { kind: 'duel' } | { kind: 'stress'; count: number };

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
  const [setup, setSetup] = useState<Setup>(START);
  const [mode, setMode] = useState<Mode | null>(null);
  const [run, setRun] = useState(0);
  // ?rt&look=ice-shard opens the look viewer straight away (with &at=seconds, paused there; &dist=metres)
  const [viewer, setViewer] = useState(() => new URLSearchParams(location.search).has('look'));
  return (
    <div className="rt-overlay">
      {viewer ? (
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

function Launcher(props: {
  setup: Setup;
  onChange(s: Setup): void;
  onDuel(): void;
  onStress(): void;
  onClose(): void;
  onViewer(): void;
}) {
  const s = props.setup;
  const set = (patch: Partial<Setup>) => props.onChange({ ...s, ...patch });
  return (
    <section className="rt-launcher panel" aria-label="Real-time fight prototype">
      <h2>Real-time fight (prototype)</h2>
      <p className="muted">
        WASD moves · mouse aims · hotbar: 1 crescent · 2 Ice Shard · 3 Kindling Ring · 4 Mountain
        Leap to the cursor · Space: the picked movement art, the way you're moving (wheel or Q/E
        pick) · Alt: slow-down (spends focus) · Ctrl+wheel zooms · Esc leaves. R2b: a press while
        busy waits a quarter second and fires when it can; left click plays the basic of the
        technique you last pressed (1 a sword string, 2 frost needles; 3 is a spell only), and
        its key pressed right as the string ends links the full form as a finisher (faster, harder); an art pressed while another winds up is
        cast beside it for extra focus; a dodge breaks the lock of runes homing on you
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
        <span>Map</span>
        <select value={s.map} onChange={(e) => set({ map: e.target.value as RtMap })}>
          <option value="ground">Ground</option>
          <option value="sky">Sky</option>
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
        <span>Foe skill</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.skill}
          onChange={(e) => set({ skill: Number(e.target.value) })}
        />
        <span className="rt-num">
          {Math.round(s.skill * 100)}%
          {s.skill < 0.5
            ? ' · slower to react, dodges less, aims loosely'
            : s.skill === 0.5
              ? ' · R2’s AI'
              : ` · reacts ${(1.6 - 1.2 * s.skill).toFixed(2)}× as slow, dodges ${Math.round((0.2 + 0.6 * s.skill) * 100)}% of the time${s.skill >= 0.6 ? ', casts a cut beside its shard, falls back on Wind Step' : ''}`}
        </span>
      </label>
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
          ×{s.lookScale.toFixed(1)} of the mod&apos;s own size (effects only; hit areas stay true)
        </span>
      </label>
      <label className="rt-field">
        <span>Clock</span>
        <select value={s.clock} onChange={(e) => set({ clock: e.target.value as Setup['clock'] })}>
          <option value="mine">Mine</option>
          <option value="world">The world&apos;s</option>
        </select>
        <span className="rt-num">
          {s.clock === 'mine'
            ? 'the screen runs at your realm’s speed'
            : 'the screen runs at one world second a second'}
          {' · you ×'}
          {rtTempo(s.youRealm, s.youStage).toFixed(2)}
          {', foe ×'}
          {rtTempo(s.foeRealm, s.foeStage).toFixed(2)}
        </span>
      </label>
      <FeelSwitches setup={s} onChange={props.onChange} />
      <div className="rt-actions">
        <button type="button" className="button" onClick={props.onDuel}>
          Fight
        </button>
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
        <span className="rt-num">{s.crowd}, two sides at your realm</span>
      </label>
      <div className="rt-actions">
        <button type="button" className="button" onClick={props.onStress}>
          Run stress test
        </button>
        <button type="button" className="button" onClick={props.onClose}>
          Close
        </button>
      </div>
    </section>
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
          reach ^ {s.feel.walkReach.toFixed(2)}: ×{(2 ** s.feel.walkReach).toFixed(1)} at Foundation, ×
          {(5 ** s.feel.walkReach).toFixed(1)} at Core (R2: ^0.50), on top of the clock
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
    </>
  );
}

function makeFight(setup: Setup, mode: Mode): RtFight {
  if (mode.kind === 'stress') {
    const half = Math.floor(mode.count / 2);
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
        },
        {
          realm: setup.youRealm,
          stage: setup.youStage,
          count: mode.count - half,
          ai: true,
          mastery: setup.mastery,
          skill: setup.skill,
        },
      ]),
      setup.map,
      setup.feel,
    );
  }
  return createFight(
    setup.seed,
    lineUp([
      { realm: setup.youRealm, stage: setup.youStage, count: 1, ai: false, mastery: setup.mastery },
      {
        realm: setup.foeRealm,
        stage: setup.foeStage,
        count: 1,
        ai: setup.foeFights,
        mastery: setup.mastery,
        skill: setup.skill,
      },
    ]),
    setup.map,
    setup.feel,
  );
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

const HOTBAR: RtArtId[] = ['crescent', 'ice-shard', 'kindling-ring', 'leap'];
const slotOf = (id: RtArtId) => String(HOTBAR.indexOf(id) + 1);

function FightCanvas(props: { setup: Setup; mode: Mode; onBack(): void; onAgain(): void }) {
  const host = useRef<HTMLDivElement>(null);
  const hud = useRef<HTMLDivElement>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const { setup, mode } = props;
  const lookScale = setup.lookScale;
  const [fight] = useState(() => makeFight(setup, mode));
  const back = useRef(props.onBack);
  useEffect(() => {
    back.current = props.onBack;
  });
  const onBack = () => back.current();
  const realmName = (id: RealmId) => REALMS.find((r) => r.id === id)!.name;
  const arenaName = RT_ARENA_NAMES[arenaRealm(fight)] ?? RT_ARENA_NAMES.default;
  const title =
    mode.kind === 'duel'
      ? `${arenaName} · ${Math.round(fight.radius * 2)} m across · you ${realmName(setup.youRealm)} ${setup.youStage} (×${fight.fighters[0]!.tempo.toFixed(2)}) vs ${realmName(setup.foeRealm)} ${setup.foeStage} (×${fight.fighters[1]!.tempo.toFixed(2)}) · ${setup.clock === 'mine' ? 'your clock' : 'the world’s clock'}`
      : `Stress test · ${fight.fighters.length} fighters · ${arenaName}, ${Math.round(fight.radius * 2)} m across`;

  useEffect(() => {
    const el = host.current!;
    const hudEl = hud.current!;
    let disposed = false;
    let raf = 0;
    const app = new Application();
    const controls = controlsFor(fight);
    const me = mode.kind === 'duel' ? 0 : -1;
    // R2: on your clock the world advances 1 ÷ your tempo of a second for each of yours, so you move as
    // ever and a realm below you crawls; still a fixed step a frame, so a seed replays. Your tempo is read
    // each step, as the slow-down (Alt, RT_FOCUS) quickens it.
    const worldDtNow = () =>
      RT_DT / (me >= 0 && setup.clock === 'mine' ? fight.fighters[me]!.tempo : 1);
    let worldDt = worldDtNow();

    // Input: keys held, presses waiting for the next step, the mouse on the canvas.
    const keys = new Set<string>();
    const pressed = {
      cut: false,
      shard: false,
      ring: false,
      dash: false,
      basic: false,
      slow: false,
      // a movement art from the hotbar: to the cursor (Space's goes along your feet)
      hotMove: null as RtArtId | null,
    };
    // The movement art Space uses: Q and E or the wheel cycle them; the player orders them, no chaining.
    let move = 0;
    const cycle = (by: number) => {
      move = (move + by + RT_MOVES.length) % RT_MOVES.length;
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
      const slot = HOTBAR[Number(k) - 1];
      if (['w', 'a', 's', 'd', 'q', 'e', ' ', 'alt'].includes(k) || slot) e.preventDefault();
      if (down) {
        if (k === 'alt' && !keys.has(k)) pressed.slow = true;
        if (k === ' ' && !keys.has(k)) pressed.dash = true;
        if (k === 'q' && !keys.has(k)) cycle(-1);
        if (k === 'e' && !keys.has(k)) cycle(1);
        if (slot && !keys.has(k)) {
          if (slot === 'crescent') pressed.cut = true;
          if (slot === 'ice-shard') pressed.shard = true;
          if (slot === 'kindling-ring') pressed.ring = true;
          if (RT_ARTS[slot].kind === 'dash') pressed.hotMove = slot;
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
    };
    const onMove = (e: MouseEvent) => toCanvas(e);
    // The left button plays the basic of the technique you hold (R2b).
    const onDown = (e: MouseEvent) => {
      toCanvas(e);
      if (e.button === 0) pressed.basic = true;
    };
    // The wheel cycles the movement arts (R2 playtest); Ctrl and the wheel zoom.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!e.ctrlKey) cycle(e.deltaY > 0 ? 1 : -1);
      else if (scene)
        scene.zoom = Math.min(4, Math.max(0.1, scene.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    };
    const noMenu = (e: Event) => e.preventDefault();

    const stepT = new Samples();
    const drawT = new Samples();
    const frameT = new Samples();
    let readoutAt = 0;
    let endedShown = false;

    (async () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const rect = el.getBoundingClientRect();
      const resolution = Math.min(2, (rect.width / w) * (window.devicePixelRatio || 1));
      await app.init({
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
      await scene.init();
      if (disposed) return;
      scene.lookScale = lookScale;
      scene.load(fight, me);
      // A first camera pass, so the first mouse position maps to the arena.
      scene.frame(0);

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
      const tick = (now: number) => {
        if (disposed || !scene || manual) return;
        raf = requestAnimationFrame(tick);
        const frameDt = Math.min(0.1, (now - last) / 1000);
        frameT.push(now - last);
        last = now;
        acc += frameDt;
        const t0 = performance.now();
        if (stop > 0) {
          // Frozen: the fight and its looks hold; the camera's shake runs on, and presses wait.
          stop -= frameDt;
          acc = 0;
        }
        while (acc >= RT_DT) {
          acc -= RT_DT;
          if (me >= 0) {
            const c = controls[me]!;
            c.moveX = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
            c.moveY = (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0);
            const aim = scene.toWorld(mouseX, mouseY);
            c.aimX = aim.x;
            c.aimY = aim.y;
            c.cut = pressed.cut;
            c.shard = pressed.shard;
            c.ring = pressed.ring;
            c.dash = pressed.dash || !!pressed.hotMove;
            c.move = pressed.hotMove ?? RT_MOVES[move]!;
            c.dashAlong = !pressed.hotMove;
            pressed.hotMove = null;
            c.slow = pressed.slow;
            c.basic = pressed.basic;
            pressed.cut = pressed.shard = pressed.ring = pressed.dash = pressed.slow = false;
            pressed.basic = false;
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
        scene.frame(stop > 0 ? 0 : frameDt * (worldDt / RT_DT), frameDt);
        app.renderer.render(app.stage);
        const t2 = performance.now();
        stepT.push(t1 - t0);
        drawT.push(t2 - t1);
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
              `rules ${s.mean.toFixed(2)} ms · p95 ${s.p95.toFixed(2)}   draw ${d.mean.toFixed(2)} ms · p95 ${d.p95.toFixed(2)}\n` +
              `${fight.fighters.filter((x) => x.alive && !x.fled).length} standing · ${scene.liveParticles} particles · ${fight.shots.filter((x) => x.active).length} shots`;
        }
        if (fight.winner !== -1 && !endedShown) {
          endedShown = true;
          const won = fight.winner === 0;
          const fled = fight.fighters[0]?.fled;
          setEnded(
            mode.kind === 'stress'
              ? `Side ${(fight.winner ?? 0) + 1} holds the field after ${fight.time.toFixed(0)} s`
              : fled
                ? 'You retreated'
                : won
                  ? `Victory in ${fight.time.toFixed(1)} s`
                  : 'You fell',
          );
        }
      };
      raf = requestAnimationFrame(tick);
      // A hand on the loop for checking the looks where animation frames are held back (a hidden pane):
      // steps the fight and draws n frames of 1/60 s, with your hands set to `hands` for them.
      (window as unknown as { __rtScene?: unknown }).__rtScene = scene;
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
        }
        app.renderer.render(app.stage);
        return { time: fight.time, me: fight.fighters[0], foe: fight.fighters[1] };
      };
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', letGo);
      document.removeEventListener('visibilitychange', letGo);
      scene?.destroy();
      if (app.renderer) app.destroy(true, { children: true });
    };
  }, [fight, mode, lookScale, setup.clock, setup.impact]);

  return (
    <div className="rt-fight">
      <div className="rt-canvas" ref={host} />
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
        {mode.kind === 'duel' && (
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
              {HOTBAR.map((id) => (
                <div key={id} className="rt-slot" data-art={id}>
                  <i />
                  <b>{slotOf(id)}</b>
                  <span>{RT_ARTS[id].name}</span>
                </div>
              ))}
            </div>
            <div className="rt-slots rt-moves">
              {RT_MOVES.map((id, i) => (
                <div
                  key={id}
                  className={`rt-slot rt-move${i === 0 ? ' is-picked' : ''}`}
                  data-art={id}
                >
                  <i />
                  <b />
                  <span>{RT_ARTS[id].name}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {ended && (
        <div className="rt-end panel">
          <p>{ended}</p>
          <button type="button" className="button" onClick={props.onAgain}>
            Again
          </button>
          <button type="button" className="button" onClick={onBack}>
            Back
          </button>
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
  RT_ART_IDS.forEach((id, i) => {
    // an art can sit in more than one place (Mountain Leap on the hotbar and among the movement arts)
    const cd = f.cooldowns[i]!;
    const full = RT_ARTS[id].cooldown;
    el.querySelectorAll<HTMLElement>(`.rt-slot[data-art="${id}"] i`).forEach((slot) => {
      slot.style.transform = `scaleY(${Math.min(1, cd / full)})`;
    });
  });
}
