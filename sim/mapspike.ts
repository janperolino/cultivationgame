// `npm run sim -- mapspike`: the busy-map spike run headless (plan.md, RS). Times one tick of the
// map at levels of detail and with every group at full detail, what helper workers buy, and the
// catch-up for eight real hours away (2,880 days at Qi Condensation's clock). Node's numbers run
// close to Chrome's (both V8); the screen's readout is the real one.
import { Worker } from 'node:worker_threads';
import { cpus } from 'node:os';
import {
  C,
  DAYS_PER_SECOND,
  F,
  SIM_HZ,
  Samples,
  catchUp,
  createSpike,
  stopHelpers,
  tick,
  type Spike,
  type TickTimes,
} from '../src/dev/mapspike/sim.ts';

const clock = () => performance.now();
const SPEED = 8;
const DT = (DAYS_PER_SECOND / SIM_HZ) * SPEED;
const AWAY_DAYS = 8 * 3600 * DAYS_PER_SECOND;
const out: TickTimes = { far: 0, lod: 0, move: 0, grid: 0, meet: 0, total: 0 };

function run(s: Spike, ticks: number, warm = 60) {
  const total = new Samples(ticks);
  const parts = { far: 0, lod: 0, move: 0, grid: 0, meet: 0 };
  let near = 0;
  for (let k = 0; k < warm + ticks; k++) {
    tick(s, DT, clock, out);
    if (k < warm) continue;
    total.push(out.total);
    parts.far += out.far;
    parts.lod += out.lod;
    parts.move += out.move;
    parts.grid += out.grid;
    parts.meet += out.meet;
    near += s.ctrl[C.NEAR]!;
  }
  const st = total.stats();
  const per = (v: number) => (v / ticks).toFixed(3);
  return {
    mean: st.mean,
    p95: st.p95,
    max: st.max,
    near: Math.round(near / ticks),
    parts: `far ${per(parts.far)} lod ${per(parts.lod)} move ${per(parts.move)} grid ${per(parts.grid)} meet ${per(parts.meet)}`,
  };
}

async function withHelpers<T>(s: Spike, nw: number, body: () => T): Promise<T> {
  s.ctrl[C.NW] = nw;
  const gen = Atomics.load(s.ctrl, C.GEN);
  const workers: Worker[] = [];
  await Promise.all(
    Array.from({ length: nw - 1 }, (_, k) => {
      const w = new Worker(new URL('../src/dev/mapspike/nodeHelper.ts', import.meta.url), {
        workerData: { buffer: s.buffer, n: s.n, seed: s.seed, w: k + 1, gen },
        execArgv: ['--import', 'tsx'],
      });
      workers.push(w);
      return new Promise<void>((res, rej) => {
        w.once('message', () => res());
        w.once('error', rej);
      });
    }),
  );
  try {
    return body();
  } finally {
    stopHelpers(s);
    await Promise.all(workers.map((w) => new Promise((res) => w.once('exit', res))));
    s.ctrl[C.NW] = 1;
  }
}

const fmt = (v: number) => v.toFixed(3).padStart(7);
console.log(
  `Busy-map spike, headless (Node ${process.version}, ${cpus().length} threads: ${cpus()[0]?.model})`,
);
console.log(
  `A tick is 1/${SIM_HZ} s at x${SPEED} (${DT.toFixed(4)} days). The camera on Pacified Fort, 30,000 li across.`,
);
console.log('');
console.log(
  'Groups | LOD: near  tick mean   p95    max | all near: tick mean   p95 | catch-up 8 h: ms   legs',
);
const counts = [1000, 5000, 20000, 50000, 100000];
for (const n of counts) {
  const sl = createSpike(n, 1, true);
  const a = run(sl, 600);
  const sf = createSpike(n, 1, true);
  sf.f[F.LOD_ON] = 0;
  const b = run(sf, n > 20000 ? 120 : 300);
  const sc = createSpike(n, 1, true);
  const cu = catchUp(sc, AWAY_DAYS, clock);
  console.log(
    `${String(n).padStart(6)} | ${String(a.near).padStart(9)} ${fmt(a.mean)} ${fmt(a.p95)} ${fmt(a.max)} | ${fmt(b.mean).padStart(17)} ${fmt(b.p95)} | ${cu.ms.toFixed(0).padStart(16)} ${String(cu.legs).padStart(8)}`,
  );
  if (n === 5000 || n === 100000) {
    console.log(`         LOD parts (ms a tick): ${a.parts}`);
    console.log(`         all-near parts:        ${b.parts}`);
    console.log(
      `         catch-up: ${cu.encounters} far encounters, ${cu.deaths} deaths; ${((cu.legs / cu.ms) * 1000).toFixed(0)} legs a second`,
    );
  }
}

console.log('');
console.log('What helper workers buy, every group at full detail (tick mean ms, p95):');
for (const n of [5000, 20000, 100000]) {
  const row: string[] = [];
  for (const nw of [1, 2, 3, 4]) {
    const s = createSpike(n, 1, true);
    s.f[F.LOD_ON] = 0;
    const r = await withHelpers(s, nw, () => run(s, n > 20000 ? 120 : 300));
    row.push(`${nw} worker${nw > 1 ? 's' : ' '}: ${r.mean.toFixed(3)} (${r.p95.toFixed(3)})`);
  }
  console.log(`${String(n).padStart(6)}  ${row.join('   ')}`);
}
