// The busy-map spike's screen (plan.md, RS), at ?map-spike in dev builds. Throwaway, built to
// measure: the groups live in a SharedArrayBuffer ticked by a sim worker (and its helpers) and are
// drawn by PixiJS from a render worker's OffscreenCanvas, or on this thread to compare. Drag pans,
// the wheel zooms. The readout splits the sim's tick, the drawing and the whole frame.
import { useEffect, useRef, useState } from 'react';
import { C, F, Samples, createSpike, stopHelpers, type Spike } from './sim.ts';
import { SpikeRenderer, STAGE_H, STAGE_W, runFrames } from './render.ts';
import { KINDS } from './world.ts';
import type { SimOut } from './simWorker.ts';
import './mapspike.css';

interface Config {
  n: number;
  workers: number;
  drawIn: 'worker' | 'main';
  seed: number;
}

const AWAY_DAYS = 8 * 3600 * 0.1;
const MIN_N = 500;
const MAX_N = 100000;
const toN = (v: number) => {
  const raw = MIN_N * Math.pow(MAX_N / MIN_N, v / 1000);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)) - 1);
  return Math.round(raw / mag) * mag;
};
const fromN = (n: number) => (1000 * Math.log(n / MIN_N)) / Math.log(MAX_N / MIN_N);

/** ?map-spike&n=20000&workers=2&draw=main starts there, so a run can be repeated. */
function startConfig(): Config {
  const q = new URLSearchParams(location.search);
  const n = Number(q.get('n'));
  const w = Number(q.get('workers'));
  return {
    n: n >= MIN_N && n <= MAX_N ? n : 5000,
    workers: w >= 1 && w <= 4 ? w : 1,
    drawIn: q.get('draw') === 'main' ? 'main' : 'worker',
    seed: 1,
  };
}

export function MapSpike() {
  const [cfg, setCfg] = useState<Config>(startConfig);
  const isolated = typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated;
  return (
    <div className="ms-overlay">
      {isolated ? (
        <SpikeRun key={JSON.stringify(cfg)} cfg={cfg} onCfg={setCfg} />
      ) : (
        <div className="ms-panel ms-blocked">
          <h3>Busy-map spike</h3>
          <p>
            SharedArrayBuffer needs the page cross-origin isolated (COOP and COEP headers). The dev
            server sends them for any URL with <code>?map-spike</code>; open it through{' '}
            <code>npm run dev</code>, not a built copy.
          </p>
          <p>crossOriginIsolated: {String(self.crossOriginIsolated)}</p>
        </div>
      )}
    </div>
  );
}

interface Live {
  speed: number;
  paused: boolean;
  lod: boolean;
  cap: number;
}
const START_LIVE: Live = { speed: 8, paused: false, lod: true, cap: 20000 };

function applyLive(s: Spike, l: Live) {
  s.f[F.SPEED] = l.speed;
  s.f[F.PAUSED] = l.paused ? 1 : 0;
  s.f[F.LOD_ON] = l.lod ? 1 : 0;
  s.f[F.ZONE_CAP] = l.cap;
}

interface Readout {
  f: number[];
  main: { mean: number; p95: number };
  near: number;
}

function SpikeRun({ cfg, onCfg }: { cfg: Config; onCfg(c: Config): void }) {
  const host = useRef<HTMLDivElement>(null);
  const spikeRef = useRef<Spike | null>(null);
  const leaderRef = useRef<Worker | null>(null);
  const [read, setRead] = useState<Readout | null>(null);
  const [catchRes, setCatchRes] = useState<SimOut | 'running' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingN, setPendingN] = useState(cfg.n);
  const [live, setLiveState] = useState<Live>(START_LIVE);
  const liveRef = useRef<Live>(START_LIVE);
  const setLive = (l: Live) => {
    setLiveState(l);
    liveRef.current = l;
    if (spikeRef.current) applyLive(spikeRef.current, l);
  };

  useEffect(() => {
    let cancelled = false;
    const el = host.current!;
    const canvas = document.createElement('canvas');
    canvas.width = STAGE_W;
    canvas.height = STAGE_H;
    canvas.className = 'ms-canvas';
    el.prepend(canvas);

    const s = createSpike(cfg.n, cfg.seed, true);
    s.ctrl[C.NW] = cfg.workers;
    applyLive(s, liveRef.current);
    spikeRef.current = s;
    const gen = Atomics.load(s.ctrl, C.GEN);
    const workers: Worker[] = [];
    for (let w = 1; w < cfg.workers; w++) {
      const h = new Worker(new URL('./helperWorker.ts', import.meta.url), { type: 'module' });
      h.postMessage({ buffer: s.buffer, n: s.n, seed: s.seed, w, gen });
      workers.push(h);
    }
    const leader = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' });
    leader.onmessage = (e: MessageEvent<SimOut>) => setCatchRes(e.data);
    leader.postMessage({ type: 'init', buffer: s.buffer, n: s.n, seed: s.seed });
    leaderRef.current = leader;

    let stopFrames: (() => void) | null = null;
    let renderer: SpikeRenderer | null = null;
    if (cfg.drawIn === 'worker') {
      const off = canvas.transferControlToOffscreen();
      const rw = new Worker(new URL('./renderWorker.ts', import.meta.url), { type: 'module' });
      rw.onmessage = (e: MessageEvent<{ type: string; message?: string }>) => {
        if (e.data.type === 'error') setError(`Render worker: ${e.data.message}`);
      };
      rw.postMessage({ canvas: off, buffer: s.buffer, n: s.n, seed: s.seed }, [off]);
      workers.push(rw);
    } else {
      const r = new SpikeRenderer(s);
      renderer = r;
      r.init(canvas).then(
        () => {
          if (!cancelled) stopFrames = runFrames(r);
        },
        (err) => setError(String(err)),
      );
    }

    // The main thread's own frames, apart from the drawing's.
    const main = new Samples(120);
    let lastT = 0;
    let raf = 0;
    let frames = 0;
    const tickMain = (t: number) => {
      // The first frames carry the world's making and the workers' start; leave them out.
      if (lastT && ++frames > 60) main.push(t - lastT);
      lastT = t;
      raf = requestAnimationFrame(tickMain);
    };
    raf = requestAnimationFrame(tickMain);
    const hud = setInterval(() => {
      const m = main.stats();
      setRead({ f: Array.from(s.f), main: { mean: m.mean, p95: m.p95 }, near: s.ctrl[C.NEAR]! });
    }, 250);

    // Drag pans, the wheel zooms about the pointer.
    let drag: { x: number; y: number } | null = null;
    const scaleOf = () => el.getBoundingClientRect().width / STAGE_W;
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const k = scaleOf() * (STAGE_W / 2 / s.f[F.CAM_HX]!);
      s.f[F.CAM_X] = s.f[F.CAM_X]! - (e.clientX - drag.x) / k;
      s.f[F.CAM_Y] = s.f[F.CAM_Y]! - (e.clientY - drag.y) / k;
      drag = { x: e.clientX, y: e.clientY };
    };
    const up = () => (drag = null);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const sc = scaleOf();
      const px = (e.clientX - rect.left) / sc - STAGE_W / 2;
      const py = (e.clientY - rect.top) / sc - STAGE_H / 2;
      const hx = s.f[F.CAM_HX]!;
      const nx = Math.min(80000, Math.max(1500, hx * Math.exp(e.deltaY * 0.0015)));
      const before = hx / (STAGE_W / 2);
      const after = nx / (STAGE_W / 2);
      s.f[F.CAM_X] = s.f[F.CAM_X]! + px * (before - after);
      s.f[F.CAM_Y] = s.f[F.CAM_Y]! + py * (before - after);
      s.f[F.CAM_HX] = nx;
      s.f[F.CAM_HY] = nx * (STAGE_H / STAGE_W);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('wheel', wheel, { passive: false });

    return () => {
      cancelled = true;
      clearInterval(hud);
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('wheel', wheel);
      stopHelpers(s);
      leader.terminate();
      workers.forEach((w) => w.terminate());
      stopFrames?.();
      renderer?.destroy();
      canvas.remove();
    };
  }, [cfg]);

  const f = read?.f ?? [];
  const g = (k: number) => f[k] ?? 0;
  const ms = (v: number) => v.toFixed(2);
  const frameP95 = g(F.FRAME_P95);
  const steady = frameP95 > 0 && frameP95 < 18.5;
  const headroom = g(F.TICK_P95) <= 8 && g(F.DRAW_P95) <= 8;
  const drawIn = cfg.drawIn === 'worker' ? 'render worker (OffscreenCanvas)' : 'main thread';

  return (
    <div className="ms-run" ref={host}>
      <div className="ms-panel" onPointerDown={(e) => e.stopPropagation()}>
        <h3>Busy-map spike</h3>
        <label className="ms-row">
          <span>Groups</span>
          <input
            type="range"
            min={0}
            max={1000}
            value={fromN(pendingN)}
            onChange={(e) => setPendingN(toN(Number(e.target.value)))}
            onPointerUp={() => pendingN !== cfg.n && onCfg({ ...cfg, n: pendingN })}
            onKeyUp={() => pendingN !== cfg.n && onCfg({ ...cfg, n: pendingN })}
          />
          <b>{pendingN.toLocaleString()}</b>
        </label>
        <div className="ms-row">
          <span>Sim workers</span>
          {[1, 2, 3, 4].map((w) => (
            <button
              key={w}
              className={cfg.workers === w ? 'on' : ''}
              onClick={() => onCfg({ ...cfg, workers: w })}
            >
              {w}
            </button>
          ))}
        </div>
        <div className="ms-row">
          <span>Draw on</span>
          <button
            className={cfg.drawIn === 'worker' ? 'on' : ''}
            onClick={() => onCfg({ ...cfg, drawIn: 'worker' })}
          >
            worker
          </button>
          <button
            className={cfg.drawIn === 'main' ? 'on' : ''}
            onClick={() => onCfg({ ...cfg, drawIn: 'main' })}
          >
            main
          </button>
        </div>
        <div className="ms-row">
          <span>Speed</span>
          {[1, 4, 8, 16, 64].map((v) => (
            <button
              key={v}
              className={live.speed === v ? 'on' : ''}
              onClick={() => setLive({ ...live, speed: v })}
            >
              ×{v}
            </button>
          ))}
          <button
            className={live.paused ? 'on' : ''}
            onClick={() => setLive({ ...live, paused: !live.paused })}
          >
            pause
          </button>
        </div>
        <label className="ms-row">
          <span>Levels of detail</span>
          <input
            type="checkbox"
            checked={live.lod}
            onChange={(e) => setLive({ ...live, lod: e.target.checked })}
          />
          <em>{live.lod ? 'full ticks in the zone only' : 'every group at full detail'}</em>
        </label>
        <label className="ms-row">
          <span>Zone cap</span>
          <input
            type="range"
            min={2000}
            max={60000}
            step={1000}
            value={live.cap}
            onChange={(e) => setLive({ ...live, cap: Number(e.target.value) })}
          />
          <b>±{live.cap.toLocaleString()} li</b>
        </label>

        <h4>
          Sim tick ({cfg.workers} worker{cfg.workers > 1 ? 's' : ''})
        </h4>
        <p className="ms-num">
          mean {ms(g(F.TICK_MEAN))} · p95 {ms(g(F.TICK_P95))} · max {ms(g(F.TICK_MAX))} ms ·{' '}
          {g(F.TICKS_PER_S).toFixed(0)} ticks/s
        </p>
        <p className="ms-num ms-dim">
          far {ms(g(F.FAR_MS))} · lod {ms(g(F.LOD_MS))} · move {ms(g(F.MOVE_MS))} · grid{' '}
          {ms(g(F.GRID_MS))} · meet {ms(g(F.MEET_MS))}
        </p>
        <p className="ms-num ms-dim">
          near {g(F.NEAR).toLocaleString()} of {g(F.ALIVE).toLocaleString()} alive · day{' '}
          {g(F.NOW).toFixed(1)}
        </p>
        <h4>Drawing ({drawIn})</h4>
        <p className="ms-num">
          draw mean {ms(g(F.DRAW_MEAN))} · p95 {ms(g(F.DRAW_P95))} ms ·{' '}
          {g(F.VISIBLE).toLocaleString()} in view
        </p>
        <p className="ms-num">
          frame mean {ms(g(F.FRAME_MEAN))} · p95 {ms(frameP95)} · max {ms(g(F.FRAME_MAX))} ms ·{' '}
          {g(F.FRAME_MEAN) ? (1000 / g(F.FRAME_MEAN)).toFixed(0) : '–'} fps
        </p>
        <p className="ms-num ms-dim">
          main thread frame mean {ms(read?.main.mean ?? 0)} · p95 {ms(read?.main.p95 ?? 0)} ms
        </p>
        <p className={`ms-verdict ${steady && headroom ? 'ok' : 'bad'}`}>
          {steady ? 'Steady 60' : 'Not a steady 60'} ·{' '}
          {headroom ? 'headroom: tick and draw ≤ 8 ms' : 'no headroom: tick or draw over 8 ms'}
        </p>
        <h4>Meetings</h4>
        <p className="ms-num ms-dim">
          {g(F.MEETINGS).toLocaleString()} met ({g(F.FAR_ENCOUNTERS).toLocaleString()} far, rolled)
          · {g(F.DEATHS).toLocaleString()} broken
        </p>
        <div className="ms-row">
          <button
            disabled={catchRes === 'running'}
            onClick={() => {
              setCatchRes('running');
              leaderRef.current?.postMessage({ type: 'catchup', days: AWAY_DAYS });
            }}
          >
            Catch up 8 hours away
          </button>
          <span className="ms-num">
            {catchRes === 'running'
              ? 'running…'
              : catchRes
                ? `${catchRes.ms.toFixed(0)} ms · ${catchRes.legs.toLocaleString()} legs · ${catchRes.encounters.toLocaleString()} encounters`
                : '2,880 days'}
          </span>
        </div>
        <p className="ms-legend">
          {KINDS.map((k) => (
            <span key={k.id} style={{ color: `#${k.color.toString(16).padStart(6, '0')}` }}>
              ▲ {k.name}
            </span>
          ))}
        </p>
        <p className="ms-dim">
          {navigator.hardwareConcurrency} threads · isolated {String(self.crossOriginIsolated)}
        </p>
        {error && <p className="ms-verdict bad">{error}</p>}
        <div className="ms-row">
          <button
            onClick={(e) => {
              const panel = (e.currentTarget as HTMLElement).closest('.ms-panel') as HTMLElement;
              const head = `${cfg.n} groups, ${cfg.workers} sim worker(s), drawn on ${cfg.drawIn}, x${live.speed}, LOD ${live.lod ? 'on' : 'off'}, zone ±${live.cap} li, view ±${Math.round(g(F.CAM_HX))} li`;
              void navigator.clipboard.writeText(`${head}\n${panel.innerText}`);
            }}
          >
            Copy readout
          </button>
          <button onClick={() => (location.search = '')}>Close (back to the game)</button>
        </div>
      </div>
    </div>
  );
}
