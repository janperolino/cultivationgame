// The terrace-band study (docs/mockups/r5-10-terraces.md): dumps a canyon's heights at a fine step for
// terraces-render.py to draw at the painting's 40° view, for today's layout (makeGround's canyon, snapped by the kit)
// and for the bands (core/realtime/terraces.ts, snapped by the same kit, the upland a slope from its cells' corners).
//   node node_modules/tsx/dist/cli.mjs tools/look-study/terraces-dump.ts <out dir> [seed ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RT_KIT, RT_TERRACES } from '../../src/content/realtimeGround.ts';
import { makeGround } from '../../src/core/realtime/ground.ts';
import { kitCell, kitSize, snapKit, type RtKit } from '../../src/core/realtime/kit.ts';
import { terraceLayout } from '../../src/core/realtime/terraces.ts';
import { hashSeed } from '../../src/core/rng.ts';

const out = process.argv[2] ?? 'docs/mockups/r5-10-terraces/dump';
const seeds = process.argv.slice(3).map(Number);
if (!seeds.length) seeds.push(1, 2, 3);
mkdirSync(out, { recursive: true });

const HALF = 95;
const R = HALF / 1.15;
const STEP = 0.25;
const starts = [
  [-0.35 * R, 0],
  [0.35 * R, 0],
] as const;
const N = Math.round((2 * HALF) / STEP);

/** Materials: 0 floor, 1 rock top, 2 upland, 3 stump (breakable). */
function dump(name: string, at: (x: number, y: number) => [number, number]) {
  const h = new Float32Array(N * N);
  const m = new Uint8Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const [a, b] = at(-HALF + (i + 0.5) * STEP, -HALF + (j + 0.5) * STEP);
      h[j * N + i] = a;
      m[j * N + i] = b;
    }
  writeFileSync(join(out, `${name}.h.bin`), Buffer.from(h.buffer));
  writeFileSync(join(out, `${name}.m.bin`), Buffer.from(m.buffer));
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ n: N, step: STEP, half: HALF, starts }));
}

function kitAt(kit: RtKit, x: number, y: number): [number, number] {
  const c = kitCell(kit, x, y);
  if (c < 0) return [0, 0];
  const b = kit.blockOf[c]!;
  if (b >= 0) return [kit.blocks[b]!.levels * kit.tier, 3];
  const t = kit.tiers[c]!;
  return [t * kit.tier, t > 0 ? 1 : 0];
}

for (const seed of seeds) {
  // today: the canyon as makeGround lays it out, snapped by the kit
  const g = makeGround('canyon', seed, R, 0, () => 1, starts);
  if (g?.kit) dump(`today-${seed}`, (x, y) => kitAt(g.kit!, x, y));

  for (const tier of [3, 4]) {
    const keep = RT_KIT.tier;
    RT_KIT.tier = tier;
    const lay = terraceLayout(seed, HALF, tier, RT_TERRACES, starts);
    const kit = snapKit(HALF, hashSeed(`realtime/kit/canyon/${seed}`), lay.solidAt, lay.mesas, [], starts);
    RT_KIT.tier = keep;
    // the upland as the rules would hold it: a height at each kit cell's corners, a slope between them
    const { n, half } = kitSize(HALF);
    const C = RT_KIT.cell;
    const corner = new Float32Array((n + 1) * (n + 1));
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) corner[j * (n + 1) + i] = lay.uplandAt(-half + i * C, -half + j * C);
    dump(`bands${tier}-${seed}`, (x, y) => {
      const k = kitAt(kit, x, y);
      if (k[0] > 0) return k;
      const fx = (x + half) / C;
      const fy = (y + half) / C;
      const i = Math.min(n - 1, Math.floor(fx));
      const j = Math.min(n - 1, Math.floor(fy));
      const tx = fx - i;
      const ty = fy - j;
      const q = (a: number, b: number) => corner[(j + b) * (n + 1) + i + a]!;
      const u = (q(0, 0) * (1 - tx) + q(1, 0) * tx) * (1 - ty) + (q(0, 1) * (1 - tx) + q(1, 1) * tx) * ty;
      return u > 0.05 ? [u, 2] : [0, 0];
    });
  }
  console.log(`seed ${seed}: dumped`);
}
