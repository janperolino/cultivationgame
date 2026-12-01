// The busy-map spike's render worker (plan.md, RS): PixiJS 8 drawing on an OffscreenCanvas the
// screen handed over, reading the groups straight from the shared arrays.
import { DOMAdapter, WebWorkerAdapter } from 'pixi.js';
import { attachSpike } from './sim.ts';
import { SpikeRenderer, runFrames } from './render.ts';

DOMAdapter.set(WebWorkerAdapter);

let stop: (() => void) | null = null;
self.onmessage = async (
  e: MessageEvent<{ canvas: OffscreenCanvas; buffer: SharedArrayBuffer; n: number; seed: number }>,
) => {
  const d = e.data;
  const r = new SpikeRenderer(attachSpike(d.buffer, d.n, d.seed));
  try {
    await r.init(d.canvas);
  } catch (err) {
    (self as unknown as Worker).postMessage({ type: 'error', message: String(err) });
    return;
  }
  stop?.();
  stop = runFrames(r);
  (self as unknown as Worker).postMessage({ type: 'ready' });
};
