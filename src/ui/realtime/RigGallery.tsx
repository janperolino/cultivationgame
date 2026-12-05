// R4.2: the rig gallery, laid out as Jan's reference sheet (docs/mockups/r4-outfits-target.webp): a row an outfit,
// a column an action (rest, run, dash, punch, spell), each figure on its own spot so the sheet and the rig can be
// set side by side. F flips the finish against R4's flat rig; Z closes in on the first rows. Opens on ?rt&rigs, or
// from the dev screen's Tests tab. Dev only in spirit: it poses the rig with stand-in fighters and never fights.
import { Application, Container, Graphics, Text } from 'pixi.js';
import { useEffect, useRef, useState } from 'react';
import type { RtFighter } from '../../core/realtime/fight.ts';
import { OUTFITS } from './outfits.ts';
import { CLOTH, FINISH, Rig } from './rig.ts';
import { DECOR, FOLDS, PAINTED } from './rigFinish.ts';

const ALL_ACTIONS = ['Rest', 'Run', 'Back', 'Dash', 'Punch', 'Spell', 'Turn', 'Dart'] as const;
/** R4.3: the sudden moves (asked for by ?acts=Turn,Dart; not in the sheet's columns): Turn snaps the facing most of
 *  the way round every 0.9 s, Dart throws the figure side to side. */
const SUDDEN: readonly string[] = ['Turn', 'Dart'];
type Action = (typeof ALL_ACTIONS)[number];
/** The columns shown (?acts=Rest,Back for two, each at its biggest). */
const ACTIONS: readonly Action[] = (() => {
  const want = (new URLSearchParams(location.search).get('acts') ?? '').split(',');
  const got = ALL_ACTIONS.filter((a) => want.includes(a));
  return got.length > 0 ? got : ALL_ACTIONS.filter((a) => !SUDDEN.includes(a));
})();
/** The side's colour on the hems: the sheet's scholar's teal. */
const COLOURS = { robe: 0xd8dde6, trim: 0x4fa9a6, aura: 0x9fd8e8 };
const UP = -Math.PI / 2;
/** How many rows Z closes in on (?rows=1 for one, at its biggest). */
const closeRows = Math.max(1, Number(new URLSearchParams(location.search).get('rows')) || 2);
/** The first row shown (?from=8 starts at the ninth outfit), so a long list can be looked at in parts. */
const fromRow = Math.max(0, Number(new URLSearchParams(location.search).get('from')) || 0);
const DT = 1 / 60;
/** A column: an action, and how far round from the gallery's facing its figures stand (degrees). */
interface Column {
  action: Action;
  turn: number;
  label: string;
}
/** R5.3: ?faces lays the columns out as eight facings of one action (?acts=Run for another than Rest), to judge
 *  the figure's depth at the lean from all round; ?faces=0,90,180 as those, each bigger. */
const COLUMNS: readonly Column[] = new URLSearchParams(location.search).has('faces')
  ? (new URLSearchParams(location.search).get('faces') || '0,45,90,135,180,225,270,315')
      .split(',')
      .map(Number)
      .map((turn) => ({
      action: ACTIONS[0]!,
      turn,
      label: turn === 0 ? 'Away' : turn === 180 ? 'Toward the eye' : `${turn}°`,
    }))
  : ACTIONS.map((action) => ({ action, turn: 0, label: action }));
/** R5.3: the view's tilt the figures lean with, in degrees (?lean=0 for straight above), and which way they face
 *  (?face=180 toward the eye; 0 is away, up the screen). */
const startLean = Number(new URLSearchParams(location.search).get('lean') ?? 20) || 0;
const startFace = Number(new URLSearchParams(location.search).get('face')) || 0;

interface Cell {
  rig: Rig;
  f: RtFighter;
  action: Action;
  col: number;
  holder: Container;
  /** Where the stand-in is in its own world (it runs off up the screen; the holder follows it). */
  x: number;
  y: number;
  t: number;
}

/** A stand-in fighter with only what the rig reads. */
function standIn(index: number): RtFighter {
  return {
    index,
    realm: 'qi-condensation',
    stage: 5,
    facing: UP,
    alive: true,
    dash: null,
    cast: null,
    cast2: null,
    stance: null,
  } as unknown as RtFighter;
}

export function RigGallery(props: { onBack(): void }) {
  const host = useRef<HTMLDivElement>(null);
  const [finish, setFinish] = useState(FINISH.on);
  const [close, setClose] = useState(() => new URLSearchParams(location.search).has('close'));
  const [ground, setGround] = useState(false);
  const [lean, setLean] = useState(startLean);
  const [face, setFace] = useState(startFace);
  const [spin, setSpin] = useState(false);
  const live = useRef({ close, ground, lean, face, spin });
  useEffect(() => {
    live.current.close = close;
    live.current.ground = ground;
    live.current.lean = lean;
    live.current.face = face;
    live.current.spin = spin;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyF') setFinish((v) => !v);
      if (e.code === 'KeyZ') setClose((v) => !v);
      if (e.code === 'KeyB') setGround((v) => !v);
      if (e.code === 'KeyE') DECOR.on = !DECOR.on;
      if (e.code === 'KeyP') PAINTED.on = !PAINTED.on;
      if (e.code === 'KeyO') FOLDS.on = !FOLDS.on;
      if (e.code === 'KeyJ') CLOTH.on = !CLOTH.on;
      if (e.code === 'Comma') setFace((v) => (v + 315) % 360);
      if (e.code === 'Period') setFace((v) => (v + 45) % 360);
      if (e.code === 'KeyL') setLean((v) => (v > 0 ? 0 : 20));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    FINISH.on = finish;
  }, [finish]);

  useEffect(() => {
    const el = host.current!;
    let disposed = false;
    let raf = 0;
    const app = new Application();
    const cells: Cell[] = [];
    const labels: Text[] = [];
    const bg = new Graphics();
    const world = new Container();
    let laidOut = '';

    const layout = () => {
      const L = live.current;
      const key = `${L.close}|${L.ground}|${app.screen.width}x${app.screen.height}`;
      if (key === laidOut) return;
      laidOut = key;
      const W = app.screen.width;
      const H = app.screen.height;
      const rows = L.close ? closeRows : OUTFITS.length - fromRow;
      const left = 120;
      const top = 40;
      const cw = (W - left - 20) / COLUMNS.length;
      const ch = (H - top - 10) / rows;
      const ppm = Math.min(cw / 1.6, ch / 1.45);
      bg.clear()
        .rect(0, 0, W, H)
        .fill({ color: L.ground ? 0x3a3a2e : 0x1d1d21 });
      for (const t of labels) t.destroy();
      labels.length = 0;
      COLUMNS.forEach((a, i) => {
        const t = new Text({
          text: a.label,
          style: { fill: 0xcfc6b0, fontFamily: 'Georgia, serif', fontSize: 16 },
        });
        t.anchor.set(0.5, 0);
        t.position.set(left + cw * (i + 0.5), 10);
        world.addChild(t);
        labels.push(t);
      });
      for (const c of cells) {
        const row = OUTFITS.findIndex((o) => o.id === c.rig.outfit.id) - fromRow;
        const col = c.col;
        c.holder.visible = row >= 0 && row < rows;
        c.holder.scale.set(ppm);
        (c.holder as Container & { cx?: number; cy?: number }).cx = left + cw * (col + 0.5);
        (c.holder as Container & { cx?: number; cy?: number }).cy = top + ch * (row + 0.5);
      }
      OUTFITS.slice(fromRow, fromRow + rows).forEach((o, r) => {
        const t = new Text({
          text: o.name.replace(' ', '\n'),
          style: { fill: 0xcfc6b0, fontFamily: 'Georgia, serif', fontSize: 15, align: 'center' },
        });
        t.anchor.set(0.5);
        t.position.set(left / 2, top + ch * (r + 0.5));
        world.addChild(t);
        labels.push(t);
      });
    };

    let spun = 0;
    const step = (dt: number) => {
      const L = live.current;
      if (L.spin) spun += dt * 0.7;
      const base0 = UP + (L.face / 180) * Math.PI + spun;
      const leanK = Math.tan((L.lean / 180) * Math.PI);
      for (const c of cells) {
        // (a row out of sight stands still: the gallery steps by hand when its pane is hidden)
        if (!c.holder.visible) continue;
        const f = c.f;
        const base = base0 + (COLUMNS[c.col]!.turn / 180) * Math.PI;
        c.t += dt;
        let speed = 0;
        f.cast = null;
        if (c.action === 'Run') speed = 5;
        if (c.action === 'Back') speed = -3.5;
        if (c.action === 'Dash') {
          speed = 14;
          f.dash ??= {
            art: 'wind-step',
            form: 0,
            t: 0,
            seconds: 1e9,
            x0: 0,
            y0: 0,
            cx: 0,
            cy: 0,
            x1: 0,
            y1: 0,
            struck: [],
            z0: 0,
            lift: 0,
            climb: 0,
          };
        }
        if (c.action === 'Punch') {
          // a jab every 0.7 s: the windup chambers the fist, the release throws it
          f.stance = 'iron-fist';
          const ph = c.t % 0.7;
          if (ph < 0.22)
            f.cast = { art: 'iron-fist', form: 0, t: ph, windup: 0.22, aimX: 0, aimY: -1 };
          else if (ph - dt < 0.22) c.rig.released('iron-fist');
        }
        if (c.action === 'Spell')
          f.cast = { art: 'ice-shard', form: 0, t: c.t % 2, windup: 2, aimX: 0, aimY: -1 };
        f.facing = base;
        if (c.action === 'Turn') f.facing = base + (Math.floor(c.t / 0.9) % 2 === 1 ? 2.6 : 0);
        if (c.action === 'Dart') {
          const d = (Math.floor(c.t / 0.5) % 2 === 1 ? -9 : 9) * dt;
          c.x += -Math.sin(base) * d;
          c.y += Math.cos(base) * d;
        }
        if (f.cast) {
          f.cast.aimX = Math.cos(base);
          f.cast.aimY = Math.sin(base);
        }
        c.x += Math.cos(base) * speed * dt;
        c.y += Math.sin(base) * speed * dt;
        c.rig.lean = leanK;
        c.rig.root.position.set(c.x, c.y);
        c.rig.root.rotation = c.rig.face(f, dt, false);
        c.rig.step(f, dt, dt, c.x, c.y, 0);
        c.rig.draw('full', f.index);
        const h = c.holder as Container & { cx?: number; cy?: number };
        c.holder.position.set(
          (h.cx ?? 0) - c.x * c.holder.scale.x,
          (h.cy ?? 0) - c.y * c.holder.scale.y,
        );
      }
    };

    (async () => {
      await app.init({
        width: el.clientWidth,
        height: el.clientHeight,
        background: 0x1d1d21,
        antialias: true,
        autoStart: false,
        resolution: 2,
        autoDensity: true,
        preference: 'webgl',
      });
      if (disposed) {
        app.destroy(true);
        return;
      }
      el.appendChild(app.canvas);
      app.stage.addChild(bg, world);
      let i = 0;
      for (const o of OUTFITS)
        for (const [col, { action }] of COLUMNS.entries()) {
          const f = standIn(i++);
          const rig = new Rig(f, COLOURS, o);
          const holder = new Container();
          holder.addChild(rig.root);
          world.addChild(holder);
          cells.push({
            rig,
            f,
            action,
            col,
            holder,
            x: 0,
            y: 0,
            t: SUDDEN.includes(action) ? 0 : (i % 5) * 0.13,
          });
        }
      // settle the cloth before the first look
      layout();
      for (let k = 0; k < 90; k++) step(DT);
      let last = performance.now();
      let acc = 0;
      const tick = (now: number) => {
        if (disposed) return;
        raf = requestAnimationFrame(tick);
        acc += Math.min(0.1, (now - last) / 1000);
        last = now;
        layout();
        while (acc >= DT) {
          acc -= DT;
          step(DT);
        }
        app.renderer.render(app.stage);
      };
      raf = requestAnimationFrame(tick);
      // a hidden pane holds animation frames back: this steps the gallery by hand
      (window as unknown as { __rigGallery?: unknown }).__rigGallery = (
        n: number,
        set?: { lean?: number; face?: number },
      ) => {
        if (set?.lean !== undefined) setLean(set.lean);
        if (set?.face !== undefined) setFace(set.face);
        Object.assign(live.current, set);
        layout();
        for (let k = 0; k < n; k++) step(DT);
        app.renderer.render(app.stage);
      };
    })();
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      if (app.renderer) app.destroy(true, { children: true });
    };
  }, []);

  return (
    <div className="rt-viewer">
      <div className="rt-viewer-canvas" ref={host} />
      <aside className="rt-viewer-panel">
        <h2>Rig gallery</h2>
        <p className="rt-viewer-note">
          The outfits in the sheet&apos;s poses (docs/mockups/r4-outfits-target.webp), to judge the
          finish side by side with it. F flips the finish, Z closes in on the scholar and the
          swordsman, B puts them on the ground. O flips the coded folds, P the painted sheet, J the
          robe's cloth against its old springs.
        </p>
        <div className="rt-viewer-row">
          <button
            type="button"
            className={finish ? 'button is-on' : 'button'}
            onClick={() => setFinish((v) => !v)}
          >
            {finish ? 'Finish (R4.2)' : 'Flat (R4)'}
          </button>
          <button
            type="button"
            className={close ? 'button is-on' : 'button'}
            onClick={() => setClose((v) => !v)}
          >
            {close ? 'Close in' : 'All outfits'}
          </button>
          <button
            type="button"
            className={ground ? 'button is-on' : 'button'}
            onClick={() => setGround((v) => !v)}
          >
            {ground ? 'On the ground' : 'Dark'}
          </button>
        </div>
        <label className="rt-viewer-note">
          Lean {lean}° (L flips it with straight above)
          <input
            type="range"
            min={0}
            max={40}
            step={1}
            value={lean}
            onChange={(e) => setLean(Number(e.target.value))}
          />
        </label>
        <label className="rt-viewer-note">
          Facing {face}° (0 away from the eye, 180 toward it; , and . turn)
          <input
            type="range"
            min={0}
            max={315}
            step={45}
            value={face}
            onChange={(e) => setFace(Number(e.target.value))}
          />
        </label>
        <div className="rt-viewer-row">
          <button
            type="button"
            className={spin ? 'button is-on' : 'button'}
            onClick={() => setSpin((v) => !v)}
          >
            {spin ? 'Turning' : 'Turn slowly'}
          </button>
        </div>
        <div className="rt-viewer-row">
          <button type="button" className="button" onClick={props.onBack}>
            Back
          </button>
        </div>
      </aside>
    </div>
  );
}
