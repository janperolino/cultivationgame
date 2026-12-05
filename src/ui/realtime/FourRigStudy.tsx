import { useEffect, useRef, useState } from 'react';
import { SideRig, type RigView } from './sideRig.ts';
import { AuthoredRigPaint } from './authoredRigPaint.ts';
import atlasUrl from './four-rig/standing-views.png';
import trousersUrl from './four-rig/trouser-views.png';
import './four-rig/study.css';

const VIEWS: RigView[] = ['south', 'west', 'north', 'east'];
export function FourRigStudy({ onBack }: { onBack(): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [demo, setDemo] = useState(false),
    [bones, setBones] = useState(false),
    [zoom, setZoom] = useState(1.5),
    [slow, setSlow] = useState(false);
  const [hideRobe, setHideRobe] = useState(false);
  const [reference, setReference] = useState(false);
  const [status, setStatus] = useState('Loading painted parts…');
  const settings = useRef({ demo, bones, zoom, slow, hideRobe, reference });
  const controls = useRef({
    attack: false,
    dash: false,
    view: null as RigView | null,
    reset: false,
  });
  useEffect(() => {
    settings.current = { demo, bones, zoom, slow, hideRobe, reference };
  }, [demo, bones, zoom, slow, hideRobe, reference]);
  useEffect(() => {
    const el = canvas.current!,
      c = el.getContext('2d')!;
    let stopped = false,
      raf = 0,
      last = 0,
      acc = 0,
      clock = 0,
      report = 0,
      held = false,
      repeat = 0;
    const keys = new Set<string>();
    const aim = { x: 250, y: 0 };
    const rig = new SideRig();
    rig.view = 'south';
    let paint: AuthoredRigPaint | null = null;
    let width = 1200,
      height = 850;
    const image = new Image(),
      trousers = new Image();
    const loaded = () => {
      if (
        !stopped &&
        image.complete &&
        image.naturalWidth &&
        trousers.complete &&
        trousers.naturalWidth
      ) {
        paint = new AuthoredRigPaint(image, trousers);
        setStatus('Ready');
      }
    };
    image.onload = trousers.onload = loaded;
    image.onerror = trousers.onerror = () => {
      if (!stopped) setStatus('Could not load the painted parts. Reload to try again.');
    };
    image.src = atlasUrl;
    trousers.src = trousersUrl;
    const resize = () => {
      const rect = el.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input,button,select,textarea')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
        e.preventDefault();
      keys.add(e.code);
      if (!e.repeat && e.code === 'Space') controls.current.dash = true;
      if (!e.repeat && e.code === 'KeyJ') controls.current.attack = true;
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const blur = () => {
      keys.clear();
      held = false;
    };
    const pointer = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      aim.x = (e.clientX - rect.left - width / 2) / settings.current.zoom - rig.x;
      aim.y = (e.clientY - rect.top - height * 0.61) / settings.current.zoom - rig.y;
    };
    const press = (e: PointerEvent) => {
      if (e.button === 0) {
        pointer(e);
        held = true;
        controls.current.attack = true;
        el.focus();
      }
    };
    const release = () => {
      held = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    el.addEventListener('pointermove', pointer);
    el.addEventListener('pointerdown', press);
    window.addEventListener('pointerup', release);
    const ground = () => {
      const bg = c.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, '#171f24');
      bg.addColorStop(0.5, '#30352f');
      bg.addColorStop(1, '#171e20');
      c.fillStyle = bg;
      c.fillRect(0, 0, width, height);
      c.strokeStyle = '#c4c5ac0b';
      c.lineWidth = 1;
      for (let y = height * 0.2; y < height; y += 65) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(width, y);
        c.stroke();
      }
      for (let x = -height; x < width; x += 100) {
        c.beginPath();
        c.moveTo(x + height * 0.25, 0);
        c.lineTo(x, height);
        c.stroke();
      }
      for (let i = 0; i < 90; i++) {
        const x = ((i * 173.71) % 1) * width,
          y = ((i * 57.37) % 1) * height;
        c.strokeStyle = i % 3 ? '#d8ccaa0a' : '#00000021';
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 13 + (i % 18), y + 3);
        c.lineTo(x + 20, y - 2);
        c.stroke();
      }
      c.fillStyle = '#e4d8b5';
      c.font = '13px Georgia';
      c.fillText('SEVERED HEAVEN  /  MOTION STUDY 01', 28, 34);
      c.fillStyle = '#9aa7a4';
      c.font = '12px sans-serif';
      c.fillText('FOUR PAINTED VIEWS · ARTICULATED BONES · DEFORMING CLOTH', 28, 56);
    };
    const step = () => {
      const cfg = settings.current;
      clock += 1 / 60;
      let x =
        Number(keys.has('KeyD') || keys.has('ArrowRight')) -
        Number(keys.has('KeyA') || keys.has('ArrowLeft'));
      let y =
        Number(keys.has('KeyS') || keys.has('ArrowDown')) -
        Number(keys.has('KeyW') || keys.has('ArrowUp'));
      let ax = aim.x,
        ay = aim.y;
      let attack = controls.current.attack,
        dash = controls.current.dash;
      let selectedView: RigView | undefined;
      if (controls.current.reset) {
        rig.x = rig.y = 0;
        controls.current.reset = false;
      }
      if (cfg.demo) {
        const t = clock % 16,
          view = VIEWS[Math.floor(t / 4)]!;
        const local = t % 4;
        selectedView = view;
        const v =
          view === 'east'
            ? [1, 0]
            : view === 'west'
              ? [-1, 0]
              : view === 'south'
                ? [0, 1]
                : [0, -1];
        ax = v[0]! * 250;
        ay = v[1]! * 250;
        x = local < 1.2 ? v[0]! : local > 3.5 ? -v[0]! : 0;
        y = local < 1.2 ? v[1]! : local > 3.5 ? -v[1]! : 0;
        attack ||= local > 1.45 && local < 3.2 && Math.floor(local * 12) % 2 === 0;
        dash ||= local > 3.25 && local < 3.28;
      }
      if (controls.current.view) {
        const v = controls.current.view;
        selectedView = v;
        ax = v === 'east' ? 250 : v === 'west' ? -250 : 0;
        ay = v === 'south' ? 250 : v === 'north' ? -250 : 0;
        aim.x = ax;
        aim.y = ay;
        controls.current.view = null;
      }
      repeat -= 1 / 60;
      if ((held || keys.has('KeyJ')) && repeat <= 0) {
        attack = true;
        repeat = 0.18;
      }
      rig.update(1 / 60, {
        x,
        y,
        aimX: ax,
        aimY: ay,
        attack,
        dash,
        view: selectedView,
        walk: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      });
      const bx = Math.max(100, width / (2 * cfg.zoom) - 100),
        by = Math.max(70, height / (2 * cfg.zoom) - 120);
      rig.x = Math.max(-bx, Math.min(bx, rig.x));
      rig.y = Math.max(-by, Math.min(by, rig.y));
      paint?.step(rig, 1 / 60);
      controls.current.attack = false;
      controls.current.dash = false;
      if (paint && clock - report > 0.2) {
        report = clock;
        setStatus(
          `${rig.view.toUpperCase()} · ${rig.dashTime > 0 ? 'Dash' : rig.combo >= 0 ? `Sword ${rig.combo + 1}` : Math.hypot(rig.vx, rig.vy) > 1 ? 'Moving' : 'Idle'}`,
        );
      }
    };
    const tick = (now: number) => {
      if (stopped) return;
      acc += Math.min(0.05, last ? (now - last) / 1000 : 0) * (settings.current.slow ? 0.3 : 1);
      last = now;
      while (acc >= 1 / 60) {
        step();
        acc -= 1 / 60;
      }
      ground();
      c.save();
      c.translate(width / 2, height * 0.61);
      c.scale(settings.current.zoom, settings.current.zoom);
      c.translate(rig.x, rig.y);
      paint?.draw(
        c,
        rig,
        1,
        settings.current.bones,
        settings.current.hideRobe,
        settings.current.reference,
      );
      c.restore();
      c.fillStyle = '#c2cbc6';
      c.font = '12px sans-serif';
      c.fillText('1 m', width - 90, height - 35);
      c.fillRect(width - 100, height - 25, (100 * settings.current.zoom) / 2, 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      el.removeEventListener('pointermove', pointer);
      el.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerup', release);
      image.onload = null;
      image.onerror = null;
      trousers.onload = trousers.onerror = null;
    };
  }, []);
  return (
    <div className="four-rig-study">
      <canvas ref={canvas} tabIndex={0} aria-label="Interactive four-facing cultivator rig" />
      <aside>
        <p className="four-rig-kicker">CHARACTER LAB</p>
        <h2>Painted in four directions.</h2>
        <p>
          Joints fitted to the standing painting. Legs underneath; a separate robe that follows
          their motion.
        </p>
        <output aria-live="off">{status}</output>
        <button
          className="button"
          onClick={() => {
            setDemo((v) => !v);
            canvas.current?.focus();
          }}
        >
          {demo ? 'Take control' : 'Play choreography'}
        </button>
        <p className="four-rig-keys">
          WASD / arrows · move
          <br />
          Mouse · aim when attacking
          <br />
          Hold click / J · sword combo
          <br />
          Space · dash · Shift · walk
        </p>
        <div className="four-rig-views">
          {VIEWS.map((v) => (
            <button
              className="button"
              key={v}
              onClick={() => {
                setDemo(false);
                controls.current.view = v;
                canvas.current?.focus();
              }}
            >
              {v === 'south' ? 'Front' : v === 'north' ? 'Back' : v === 'west' ? 'Left' : 'Right'}
            </button>
          ))}
        </div>
        <div className="four-rig-views">
          <button
            className="button"
            onClick={() => {
              setDemo(false);
              controls.current.attack = true;
              canvas.current?.focus();
            }}
          >
            Strike
          </button>
          <button
            className="button"
            onClick={() => {
              setDemo(false);
              controls.current.dash = true;
              canvas.current?.focus();
            }}
          >
            Dash
          </button>
        </div>
        <label>
          <input type="checkbox" checked={bones} onChange={(e) => setBones(e.target.checked)} />{' '}
          Show bones
        </label>
        <label>
          <input
            type="checkbox"
            checked={hideRobe}
            onChange={(e) => setHideRobe(e.target.checked)}
          />{' '}
          Hide robe
        </label>
        <label>
          <input
            type="checkbox"
            checked={reference}
            onChange={(e) => setReference(e.target.checked)}
          />{' '}
          Source drawing
        </label>
        <label>
          <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> Slow
          motion
        </label>
        <label>
          Figure scale{' '}
          <input
            type="range"
            min="0.6"
            max="3"
            step="0.1"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
        </label>
        <button
          className="button"
          onClick={() => {
            controls.current.reset = true;
          }}
        >
          Recenter
        </button>
        <p className="four-rig-footnote">
          A movement and art study. The arena’s combat rules are unchanged.
        </p>
        <button className="button" onClick={onBack}>
          ← Back to fight tests
        </button>
      </aside>
    </div>
  );
}
