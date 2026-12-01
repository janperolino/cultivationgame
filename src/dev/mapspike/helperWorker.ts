// A helper sim worker for the busy-map spike (plan.md, RS): waits on the shared control block and
// runs its share of each tick's phases (moving, then meetings) for the leader.
import { attachSpike, helperLoop } from './sim.ts';

self.onmessage = (
  e: MessageEvent<{ buffer: SharedArrayBuffer; n: number; seed: number; w: number; gen: number }>,
) => {
  const d = e.data;
  helperLoop(attachSpike(d.buffer, d.n, d.seed), d.w, d.gen);
};
