// R5.7: the rock built off the page's thread (rockGround.ts), so the fight keeps running while it is made.
import { buildRock, type RockMesh } from './rockGround.ts';

export type RockJob = {
  id: number;
  field: Float32Array;
  n: number;
  half: number;
  peak: number;
  rubble: Float32Array;
  sectors?: [number, number][];
};
export type RockDone = { id: number; built: { at: [number, number]; mesh: RockMesh }[]; ms: number };

self.onmessage = (e: MessageEvent<RockJob>) => {
  const t = performance.now();
  const { id, field, n, half, peak, rubble, sectors } = e.data;
  const built = buildRock({ field, n, half, rubble }, peak, sectors);
  const done: RockDone = { id, built, ms: Math.round(performance.now() - t) };
  const moved: ArrayBuffer[] = [];
  for (const b of built) for (const a of Object.values(b.mesh)) moved.push((a as Float32Array).buffer as ArrayBuffer);
  (self as unknown as Worker).postMessage(done, moved);
};
