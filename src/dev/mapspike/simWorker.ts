// The busy-map spike's sim worker, the leader (plan.md, RS): ticks the world at a fixed 60 Hz off
// the main thread, splitting each phase with the helper workers, and writes its readout into the
// shared arrays. A catch-up message runs time away and posts how long it took.
import {
  C,
  DAYS_PER_SECOND,
  F,
  SIM_HZ,
  Samples,
  attachSpike,
  catchUp,
  tick,
  type Spike,
  type TickTimes,
} from './sim.ts';

export type SimIn =
  | { type: 'init'; buffer: SharedArrayBuffer; n: number; seed: number }
  | { type: 'catchup'; days: number };
export type SimOut = {
  type: 'catchup';
  ms: number;
  legs: number;
  encounters: number;
  deaths: number;
};

const post = (m: SimOut) => (self as unknown as Worker).postMessage(m);
const clock = () => performance.now();
let s: Spike | null = null;
const out: TickTimes = { far: 0, lod: 0, move: 0, grid: 0, meet: 0, total: 0 };
const totals = new Samples(240);
const ema = { far: 0, lod: 0, move: 0, grid: 0, meet: 0 };
const STEP = 1000 / SIM_HZ;
let acc = 0;
let last = 0;
let ticks = 0;
let tickWindow = clock();

function loop() {
  const sp = s!;
  const t = clock();
  acc += Math.min(250, t - last);
  last = t;
  let steps = 0;
  while (acc >= STEP && steps < 4) {
    acc -= STEP;
    steps++;
    if (sp.f[F.PAUSED]) continue;
    tick(sp, (DAYS_PER_SECOND / SIM_HZ) * sp.f[F.SPEED]!, clock, out);
    ticks++;
    totals.push(out.total);
    for (const k of ['far', 'lod', 'move', 'grid', 'meet'] as const) {
      ema[k] += (out[k] - ema[k]) * 0.05;
    }
    if (sp.ctrl[C.TICK]! % 15 === 0) {
      const st = totals.stats();
      sp.f[F.TICK_MEAN] = st.mean;
      sp.f[F.TICK_P95] = st.p95;
      sp.f[F.TICK_MAX] = st.max;
      sp.f[F.FAR_MS] = ema.far;
      sp.f[F.LOD_MS] = ema.lod;
      sp.f[F.MOVE_MS] = ema.move;
      sp.f[F.GRID_MS] = ema.grid;
      sp.f[F.MEET_MS] = ema.meet;
    }
  }
  if (steps === 4) acc = 0;
  if (t - tickWindow >= 1000) {
    sp.f[F.TICKS_PER_S] = (ticks * 1000) / (t - tickWindow);
    ticks = 0;
    tickWindow = t;
  }
  setTimeout(loop, Math.max(0, STEP - acc - (clock() - t)));
}

self.onmessage = (e: MessageEvent<SimIn>) => {
  const m = e.data;
  if (m.type === 'init') {
    s = attachSpike(m.buffer, m.n, m.seed);
    last = clock();
    loop();
  } else if (m.type === 'catchup' && s) {
    post({ type: 'catchup', ...catchUp(s, m.days, clock) });
  }
};
