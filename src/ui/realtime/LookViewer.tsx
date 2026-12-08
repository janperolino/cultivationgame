// The look viewer (plan.md, R1; dev builds only): one art at a time, cast again and again at a foe standing still,
// as the mod's Technique Studio's Rotation panel plays a technique, so Jan can judge it beside the Studio. The
// sliders are the look's own, the Studio's names and ranges, starting at his saved values: the big sliders first
// (Forming size, Launch burst, Impact size, Impact lingers, Camera kick, Overall size), then the fine detail. A
// slider moves every caster's look in the fight too.
//
// Since RA2 it is our studio's first step (design § A studio of our own): it picks any art in the library (one with
// no look of its own is drawn plain), plays a series' string into its finisher, and on the dev server Save writes the
// look's sliders into the repo (ss/saved/<look>.json), where every fight's looks start from. The caster and the foe
// are the fight's 3D figures (fig3d/layer.ts).
import { useEffect, useRef, useState } from 'react';
import { Application } from 'pixi.js';
import {
  RT_DT,
  createFight,
  noControls,
  stepFight,
  type RtControls,
  type RtFight,
} from '../../core/realtime/fight.ts';
import { rtDodges } from '../../core/realtime/parts.ts';
import { RT_ARTS, RT_ART_IDS, type RtArtId } from '../../content/realtime.ts';
import { RtScene } from './scene.ts';
import type { Fig3dLayer } from './fig3d/layer.ts';
import {
  ART_LOOKS,
  knobsOf,
  knobsToSave,
  knobsVersion,
  markSaved,
  resetKnobs,
  setKnob,
  type KnobDef,
  type LookId,
} from './ss/look.ts';

/** What the viewer says about each art's look. */
const NOTES: Partial<Record<RtArtId, string>> = {
  crescent:
    'Iron Edge Sword: a windup, then the cut. Forehand and backhand by turns, no two alike; its string, cut, cut and the thrust.',
  'ice-shard': 'The circle pulls tight, the muzzle burst, the streak, the hit and its rime.',
  'ember-bolt':
    'A small red circle, a spark fed by motes, a fireball with a torn tail, a hit that splashes and keeps burning.',
  'blood-drop-needle':
    'Blood drawn out of the palm in an eddy into a wobbling sphere of blood, loosed as a sharp drop that bursts and leaves a dripping wound.',
  'kindling-ring':
    'Runes flung to the ring, then homing into the foe one after another, each erupting into a column of fire.',
  'water-escape':
    'Flows past the foe on a curve and back, the running water draining into each landing.',
  'iron-fist':
    'The strike: left, right and the palm, each punch carrying a little Qi past the knuckles, then the heavy blow that shoves a peer away.',
  'waxing-moon':
    'The wave: a thread of moonlight fattens along the blade; the sword chops down, and the next press up, each cut flying on as a thin crescent.',
  'mountain-ram':
    'Hitting along a dash: braced behind a wedge of stone, the charge, the blow on the first foe it meets and the rebound.',
};
const PLAIN = "No look of its own yet: drawn plain in its element's colour.";

const SPEEDS = [1, 0.5, 0.25, 0.1];

/** Seconds between the string's presses when the viewer plays a series' string into its form. */
const STRING_GAP = 0.25;

/** A rotation's length for an art: one cast and its aftermath, a string first when it plays one. */
function rotationOf(id: RtArtId, string: boolean): number {
  const art = RT_ARTS[id];
  const form = art.forms[0]!;
  const n = string && art.basic ? art.basic.forms.length : 0;
  const base =
    id === 'kindling-ring'
      ? 4.4
      : id === 'blood-drop-needle'
        ? 4
        : id === 'mountain-ram'
          ? 3
          : Math.max(2.4, form.windup + 2);
  return base + n * STRING_GAP;
}

/** One rotation's script: what the caster's hands do at seconds t into it. The art sits on key 1. */
function hands(id: RtArtId, t: number, c: RtControls, f: RtFight, flip: boolean, string: boolean) {
  const me = f.fighters[0]!;
  const foe = f.fighters[1]!;
  const art = RT_ARTS[id];
  c.aimX = foe.x;
  c.aimY = foe.y;
  c.press = [];
  c.dash = false;
  c.basic = false;
  c.move = id;
  const step = Math.round(t / RT_DT);
  if (rtDodges(art.forms[0]!)) {
    // past the foe to one side and back: a dodge there, the next one home
    if (step !== 0) return;
    const side = flip ? -1 : 1;
    c.dash = true;
    c.aimX = flip ? -Math.abs(foe.x - me.x) / 2 : foe.x + 1.5;
    c.aimY = side * 2.5;
    return;
  }
  const n = string && art.basic ? art.basic.forms.length : 0;
  const gap = Math.round(STRING_GAP / RT_DT);
  if (step % gap === 0 && step / gap < n) c.basic = true;
  else if (step === n * gap) c.press = [0];
}

export function LookViewer(props: { onBack(): void; map: 'ground' | 'sky' }) {
  const host = useRef<HTMLDivElement>(null);
  // a link can open it on an art (or a look) and a moment: ?rt&look=kindling-ring&dist=8&at=1.2 (paused there)
  const [url] = useState(() => new URLSearchParams(location.search));
  const num = (k: string, d: number) => (url.has(k) ? Number(url.get(k)) || d : d);
  const [pick, setPick] = useState<RtArtId>(() => {
    const q = url.get('look');
    return RT_ART_IDS.find((a) => a === q || ART_LOOKS[a] === q) ?? 'crescent';
  });
  // a series plays its string into its finisher, or only its form
  const [strings, setStrings] = useState(() => url.get('string') !== '0');
  const [saved, setSaved] = useState('');
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(() => url.has('at'));
  const [dist, setDist] = useState(() => num('dist', 6));
  const [, setTick] = useState(0);
  const live = useRef({ pick, strings, speed, paused, dist, step: 0, restart: 0 });
  useEffect(() => {
    live.current.pick = pick;
    live.current.strings = strings;
    live.current.speed = speed;
    live.current.paused = paused;
    live.current.dist = dist;
  });

  useEffect(() => {
    const el = host.current!;
    let disposed = false;
    let raf = 0;
    const app = new Application();
    let scene: RtScene | null = null;
    // the two fighters' 3D figures, as a fight draws them, loaded once the scene is
    let figs: Fig3dLayer | null = null;
    let figSize = 1;
    const fight = createFight(
      7,
      [
        {
          id: 'you',
          name: 'You',
          side: 0,
          realm: 'qi-condensation',
          stage: 5,
          mastery: 0,
          x: -3,
          y: 0,
          ai: false,
          // the art picked sits on key 1 (set as it is picked)
          bar: [{ art: live.current.pick, form: 0 }, null, null, null, null, null],
        },
        {
          id: 'foe',
          name: 'Foe',
          side: 1,
          realm: 'qi-condensation',
          stage: 5,
          mastery: 0,
          x: 3,
          y: 0,
          ai: false,
        },
      ],
      props.map,
    );
    const controls = [noControls(), noControls()];
    let t = 0;
    let rot = 0;
    let acc = 0;
    let lastPick = live.current.pick;
    let lastStrings = live.current.strings;
    let lastRestart = 0;

    const stepOnce = () => {
      const L = live.current;
      const me = fight.fighters[0]!;
      const foe = fight.fighters[1]!;
      if (L.pick !== lastPick || L.strings !== lastStrings || L.restart !== lastRestart) {
        lastPick = L.pick;
        lastStrings = L.strings;
        lastRestart = L.restart;
        t = 0;
        rot = 0;
        me.cast = me.cast2 = null;
        me.cooldowns = {};
        me.bar[0] = { art: L.pick, form: 0 };
        me.stance = RT_ARTS[L.pick].basic ? L.pick : null;
        me.combo = 0;
        me.link = null;
      }
      const rotation = rotationOf(L.pick, L.strings);
      // the dummy: always whole, always there; the caster's qi never runs out and it stands back at its mark
      foe.hp = foe.hpMax;
      foe.shield = foe.shieldMax;
      foe.alive = true;
      me.qi = me.qiMax;
      foe.x = L.dist / 2;
      foe.y = 0;
      foe.facing = Math.PI;
      if (!me.dash && !me.cast && t > rotation - 0.3 && !rtDodges(RT_ARTS[L.pick].forms[0]!)) {
        me.x = -L.dist / 2;
        me.y = 0;
      }
      for (const k in me.cooldowns)
        me.cooldowns[k] = Math.min(me.cooldowns[k]!, Math.max(0, rotation - t - 0.05));
      hands(L.pick, t, controls[0]!, fight, rot % 2 === 1, L.strings);
      stepFight(fight, controls);
      fight.winner = -1;
      scene!.onEvents(fight.events);
      t += RT_DT;
      if (t >= rotation) {
        t = 0;
        rot++;
      }
    };

    (async () => {
      await app.init({
        width: el.clientWidth,
        height: el.clientHeight,
        background: 0x07080b,
        antialias: true,
        autoStart: false,
        resolution: Math.min(2, window.devicePixelRatio || 1),
        autoDensity: true,
        preference: 'webgl',
      });
      if (disposed) {
        app.destroy(true);
        return;
      }
      el.appendChild(app.canvas);
      scene = new RtScene(app, 6000);
      await scene.init();
      if (disposed) return;
      scene.load(fight, 0);
      void import('./fig3d/layer.ts').then((m) => {
        if (disposed) return;
        figs = new m.Fig3dLayer(el);
        figSize = m.FIG_SIZE;
        void figs.load(
          fight.fighters.map((f, i) =>
            i === 0
              ? { shape: null, look: m.DEFAULT }
              : { shape: m.shapeOf(f.id), look: m.lookOf(f.id) },
          ),
        );
      });
      /** The 3D figures, moved on by `dt` and shown in the scene (as FightScreen's draw3d). */
      const draw3d = (dt: number) => {
        if (!figs || !scene) return;
        scene.figure3d = { lean: figs.lean, size: figSize };
        const tiles = figs.frame(dt, fight, scene);
        scene.showFigures3d(tiles ? figs.canvas : null, tiles);
      };
      const at = new URLSearchParams(location.search).get('at');
      if (at !== null) {
        const frames = Math.round(Number(at) / RT_DT);
        for (let i = 0; i < frames; i++) {
          stepOnce();
          scene.frame(RT_DT);
        }
        app.renderer.render(app.stage);
      }
      let last = performance.now();
      const frame = (dt: number) => {
        const L = live.current;
        scene!.fixedView = { x: 0, y: 0, half: Math.max(3.2, L.dist * 0.75) };
        acc += dt * L.speed;
        let stepped = 0;
        while (acc >= RT_DT) {
          acc -= RT_DT;
          stepOnce();
          scene!.frame(RT_DT);
          stepped++;
        }
        if (!stepped) scene!.frame(0);
        draw3d(stepped * RT_DT);
        app.renderer.render(app.stage);
      };
      const tick = (now: number) => {
        if (disposed) return;
        raf = requestAnimationFrame(tick);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const L = live.current;
        if (L.paused) {
          if (L.step > 0) {
            L.step--;
            acc = RT_DT;
            frame(0);
          }
          return;
        }
        frame(dt);
      };
      raf = requestAnimationFrame(tick);
      // hidden panes hold animation frames back: this steps the viewer by hand (n frames of 1/60 s)
      (window as unknown as { __rtScene?: unknown }).__rtScene = scene;
      (window as unknown as { __rtLooks?: unknown }).__rtLooks = (n: number) => {
        for (let i = 0; i < n; i++) {
          acc += RT_DT;
          frame(0);
        }
      };
    })();
    // the sliders appear as the look first reads them: refresh the panel a few times a second
    const poll = window.setInterval(() => setTick(knobsVersion()), 300);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearInterval(poll);
      figs?.destroy();
      scene?.destroy();
      if (app.renderer) app.destroy(true, { children: true });
    };
  }, [props.map]);

  const look: LookId | null = ART_LOOKS[pick] ?? null;
  const knobs = look ? knobsOf(look) : [];
  const art = RT_ARTS[pick];
  const save = async () => {
    if (!look) return;
    try {
      const res = await fetch('/__looks/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ look, values: knobsToSave(look) }),
      });
      if (!res.ok) throw new Error(await res.text());
      markSaved(look);
      setSaved(`Saved to ss/saved/${look}.json`);
    } catch (e) {
      setSaved(`Not saved: ${String(e)}`);
    }
  };
  return (
    <div className="rt-viewer">
      <div className="rt-viewer-canvas" ref={host} />
      <aside className="rt-viewer-panel">
        <h2>Look viewer</h2>
        <div className="rt-viewer-picks">
          {RT_ART_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={'button' + (id === pick ? ' is-on' : '')}
              onClick={() => (setPick(id), setSaved(''))}
            >
              {RT_ARTS[id].name}
            </button>
          ))}
        </div>
        <p className="rt-viewer-note">{NOTES[pick] ?? PLAIN}</p>
        {art.basic && (
          <div className="rt-viewer-row">
            <span>Plays</span>
            <button
              type="button"
              className={'button' + (strings ? ' is-on' : '')}
              onClick={() => setStrings(true)}
            >
              {art.basic.name}, then the form
            </button>
            <button
              type="button"
              className={'button' + (!strings ? ' is-on' : '')}
              onClick={() => setStrings(false)}
            >
              The form
            </button>
          </div>
        )}
        <div className="rt-viewer-row">
          <span>Speed</span>
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              className={'button' + (s === speed ? ' is-on' : '')}
              onClick={() => setSpeed(s)}
            >
              {s}×
            </button>
          ))}
        </div>
        <div className="rt-viewer-row">
          <button type="button" className="button" onClick={() => setPaused((v) => !v)}>
            {paused ? 'Play' : 'Pause'}
          </button>
          <button
            type="button"
            className="button"
            disabled={!paused}
            onClick={() => (live.current.step += 1)}
          >
            Step a frame
          </button>
          <button type="button" className="button" onClick={() => (live.current.restart += 1)}>
            From the start
          </button>
        </div>
        <Slider
          label="Foe at"
          unit="m"
          min={2}
          max={20}
          step={0.5}
          value={dist}
          onChange={setDist}
        />
        {look && (
          <>
            <h3>The big sliders</h3>
            {knobs
              .filter((k) => k.big)
              .map((k) => (
                <KnobSlider key={`${look}/${k.name}`} look={look} k={k} />
              ))}
            <h3>Fine detail</h3>
            {knobs
              .filter((k) => !k.big)
              .map((k) => (
                <KnobSlider key={`${look}/${k.name}`} look={look} k={k} />
              ))}
          </>
        )}
        {saved && <p className="rt-viewer-note">{saved}</p>}
        <div className="rt-viewer-row">
          {look && import.meta.env.DEV && (
            <button type="button" className="button" onClick={() => void save()}>
              Save
            </button>
          )}
          {look && (
            <button
              type="button"
              className="button"
              onClick={() => (resetKnobs(look), setTick((n) => n + 1))}
            >
              Back to the saved values
            </button>
          )}
          <button type="button" className="button" onClick={props.onBack}>
            Back
          </button>
        </div>
      </aside>
    </div>
  );
}

function Slider(props: {
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange(v: number): void;
}) {
  return (
    <label className="rt-viewer-slider">
      <span>{props.label}</span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      <span className="rt-num">
        {props.value.toFixed(2)} {props.unit}
      </span>
    </label>
  );
}

function KnobSlider(props: { look: LookId; k: KnobDef }) {
  const { k } = props;
  // the knob lives outside React (the looks read it every frame); this only redraws the slider when it moves
  const [v, setV] = useState(k.value);
  if (v !== k.value && Math.abs(k.value - k.start) < 1e-9) setV(k.value);
  const moved = Math.abs(v - k.start) > 1e-9;
  return (
    <label
      className={'rt-viewer-slider' + (moved ? ' is-moved' : '')}
      title={`${k.name}: saved ${k.start}, the Studio code's own ${k.def}`}
    >
      <span>{k.label}</span>
      <input
        type="range"
        min={k.min}
        max={k.max}
        step={k.step}
        value={v}
        onChange={(e) => {
          const n = Number(e.target.value);
          setV(n);
          setKnob(props.look, k.name, n);
        }}
      />
      <span className="rt-num">
        {v.toFixed(k.step < 0.1 ? 2 : k.step < 1 ? 1 : 0)} {k.unit}
      </span>
    </label>
  );
}
