// A helper worker for the headless busy-map spike (`npm run sim -- mapspike`): Node's
// worker_threads, sharing the leader's SharedArrayBuffer.
import { parentPort, workerData } from 'node:worker_threads';
import { attachSpike, helperLoop } from './sim.ts';

const d = workerData as {
  buffer: SharedArrayBuffer;
  n: number;
  seed: number;
  w: number;
  gen: number;
};
const s = attachSpike(d.buffer, d.n, d.seed);
parentPort!.postMessage('ready');
helperLoop(s, d.w, d.gen);
process.exit(0);
