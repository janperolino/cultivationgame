// The look viewer (plan.md, R1; dev builds only): one look at a time, cast again and again at a foe standing still,
// as the mod's Technique Studio's Rotation panel plays a technique, so Jan can judge it beside the Studio. The
// sliders are the look's own, the Studio's names and ranges, starting at his saved values: the big sliders first
// (Forming size, Launch burst, Impact size, Impact lingers, Camera kick, Overall size), then the fine detail. A
// slider moves every caster's look in the fight too, until the page is reloaded.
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
import { RT_BAR } from '../../content/realtime.ts';
import { RtScene } from './scene.ts';
import {
  knobsOf,
  knobsVersion,
  resetKnobs,
  setKnob,
  type KnobDef,
  type LookId,
} from './ss/look.ts';

interface Pick {
  look: LookId;
  name: string;
  note: string;
}
const PICKS: Pick[] = [
  {
    look: 'iron-edge',
    name: 'Iron Edge Sword',
    note: 'The crescent: a windup, then the cut. Forehand and backhand by turns, no two alike.',
  },
  {
    look: 'ice-shard',
    name: 'Ice Shard',
    note: 'The circle pulls tight, the muzzle burst, the streak, the hit and its rime.',
  },
  {
    look: 'ember-bolt',
    name: 'Ember Bolt',
    note: 'A small red circle, a spark fed by motes, a fireball with a torn tail, a hit that splashes and keeps burning.',
  },
  {
    look: 'blood-drop-needle',
    name: 'Blood Drop Needle',
    note: 'Blood drawn out of the palm in an eddy into a wobbling sphere of blood, loosed as a sharp drop that bursts and leaves a dripping wound.',
  },
  {
    look: 'kindling-ring',
    name: 'Kindling Ring',
    note: 'Runes flung to the ring, then homing into the foe one after another, each erupting into a column of fire.',
  },
  {
    look: 'water-escape',
    name: 'Water Escape',
    note: 'Flows past the foe on a curve and back, the running water draining into each landing.',
  },
];
const SPEEDS = [1, 0.5, 0.25, 0.1];

/** One rotation's script: what the caster's hands do at seconds t into it, and how long a rotation lasts. */
function hands(look: LookId, t: number, c: RtControls, f: RtFight, flip: boolean) {
  const me = f.fighters[0]!;
  const foe = f.fighters[1]!;
  c.aimX = foe.x;
  c.aimY = foe.y;
  c.press = [];
  c.dash = false;
  // the default bar: 1 the crescent, 2 Ice Shard, 3 the Kindling Ring
  const now = t < RT_DT * 1.5;
  if (look === 'iron-edge' && now) c.press = [0];
  else if (look === 'ice-shard' && now) c.press = [1];
  else if (look === 'kindling-ring' && now) c.press = [2];
  else if (look === 'ember-bolt' && now) c.press = [4];
  else if (look === 'blood-drop-needle' && now) c.press = [5];
  else if (look === 'water-escape' && t < RT_DT * 1.5) {
    // past the foe to one side and back: a flow there, the next one home
    const side = flip ? -1 : 1;
    c.dash = true;
    c.aimX = flip ? -Math.abs(foe.x - me.x) / 2 : foe.x + 1.5;
    c.aimY = side * 2.5;
  }
}
const ROTATION: Record<LookId, number> = {
  'iron-edge': 2.4,
  'ice-shard': 2.6,
  'kindling-ring': 4.4,
  'ember-bolt': 2.6,
  'blood-drop-needle': 4,
  'water-escape': 2.4,
};

export function LookViewer(props: { onBack(): void; map: 'ground' | 'sky' }) {
  const host = useRef<HTMLDivElement>(null);
  // a link can open it on a look and a moment: ?rt&look=kindling-ring&dist=8&at=1.2 (paused there)
  const [url] = useState(() => new URLSearchParams(location.search));
  const num = (k: string, d: number) => (url.has(k) ? Number(url.get(k)) || d : d);
  const [pick, setPick] = useState<LookId>(
    () => PICKS.find((x) => x.look === url.get('look'))?.look ?? 'iron-edge',
  );
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(() => url.has('at'));
  const [dist, setDist] = useState(() => num('dist', 6));
  const [, setTick] = useState(0);
  const live = useRef({ pick, speed, paused, dist, step: 0, restart: 0 });
  useEffect(() => {
    live.current.pick = pick;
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
          // the default bar, with Ember Bolt on key 5 and Blood Drop Needle on key 6 for their looks
          bar: [
            ...RT_BAR.slice(0, 4),
            { art: 'ember-bolt', form: 0 },
            { art: 'blood-drop-needle', form: 0 },
          ],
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
    let lastRestart = 0;

    const stepOnce = () => {
      const L = live.current;
      const me = fight.fighters[0]!;
      const foe = fight.fighters[1]!;
      if (L.pick !== lastPick || L.restart !== lastRestart) {
        lastPick = L.pick;
        lastRestart = L.restart;
        t = 0;
        rot = 0;
        me.cast = null;
        me.cooldowns = {};
      }
      // the dummy: always whole, always there; the caster's qi never runs out and it stands back at its mark
      foe.hp = foe.hpMax;
      foe.shield = foe.shieldMax;
      foe.alive = true;
      me.qi = me.qiMax;
      foe.x = L.dist / 2;
      foe.y = 0;
      foe.facing = Math.PI;
      if (!me.dash && !me.cast && t > ROTATION[L.pick] - 0.3 && L.pick !== 'water-escape') {
        me.x = -L.dist / 2;
        me.y = 0;
      }
      for (const k in me.cooldowns)
        me.cooldowns[k] = Math.min(me.cooldowns[k]!, Math.max(0, ROTATION[L.pick] - t - 0.05));
      hands(L.pick, t, controls[0]!, fight, rot % 2 === 1);
      stepFight(fight, controls);
      fight.winner = -1;
      scene!.onEvents(fight.events);
      t += RT_DT;
      if (t >= ROTATION[L.pick]) {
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
      scene?.destroy();
      if (app.renderer) app.destroy(true, { children: true });
    };
  }, [props.map]);

  const knobs = knobsOf(pick);
  const p = PICKS.find((x) => x.look === pick)!;
  return (
    <div className="rt-viewer">
      <div className="rt-viewer-canvas" ref={host} />
      <aside className="rt-viewer-panel">
        <h2>Look viewer</h2>
        <div className="rt-viewer-picks">
          {PICKS.map((x) => (
            <button
              key={x.look}
              type="button"
              className={'button' + (x.look === pick ? ' is-on' : '')}
              onClick={() => setPick(x.look)}
            >
              {x.name}
            </button>
          ))}
        </div>
        <p className="rt-viewer-note">{p.note}</p>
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
        <h3>The big sliders</h3>
        {knobs
          .filter((k) => k.big)
          .map((k) => (
            <KnobSlider key={k.name} look={pick} k={k} />
          ))}
        <h3>Fine detail</h3>
        {knobs
          .filter((k) => !k.big)
          .map((k) => (
            <KnobSlider key={k.name} look={pick} k={k} />
          ))}
        <div className="rt-viewer-row">
          <button
            type="button"
            className="button"
            onClick={() => (resetKnobs(pick), setTick((n) => n + 1))}
          >
            Back to the saved values
          </button>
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
