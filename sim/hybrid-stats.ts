// How well the hybrid ground's models are laid (R5.10.13): per layer how many and their triangles, how much of each
// model's top is buried under another's (drawn for nothing), how many stand mostly buried, and how much of the floor
// they leave bare. `npx tsx sim/hybrid-stats.ts [kind] [seeds]` (the canyon by default).
import { readFileSync } from 'node:fs';
import { makeGround } from '../src/core/realtime/ground.ts';
import type { RtGroundKind } from '../src/content/realtimeGround.ts';
import { footOf, propHeight, type RtProp } from '../src/core/realtime/hybrid.ts';
import { RT_FOOT, RT_FOOTPRINTS } from '../src/content/realtimeFootprints.ts';

const tris = new Map<string, number>();
function trisOf(name: string): number {
  let t = tris.get(name);
  if (t !== undefined) return t;
  const fp = RT_FOOTPRINTS[name]!;
  const g = JSON.parse(readFileSync(`public/${fp.dir}/${name}.gltf`, 'utf8'));
  t = g.accessors[g.meshes[0].primitives[0].indices].count / 3;
  tris.set(name, t);
  return t;
}

/** The map points a model's top covers, from its footprint (cell middles), each with its own height there. */
function topOf(p: RtProp): [number, number, number][] {
  const f = footOf(p.name)!;
  const out: [number, number, number][] = [];
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  for (let j = 0; j < RT_FOOT; j += 2)
    for (let i = 0; i < RT_FOOT; i += 2) {
      const t = f.top[j * RT_FOOT + i]!;
      if (Number.isNaN(t)) continue;
      const lx = (f.x0 + ((i + 0.5) / RT_FOOT) * (f.x1 - f.x0)) * p.sx;
      const lz = (f.z0 + ((j + 0.5) / RT_FOOT) * (f.z1 - f.z0)) * p.sz;
      out.push([p.x + lx * c + lz * s, p.y + lz * c - lx * s, p.z + t * p.s]);
    }
  return out;
}

const args = process.argv.slice(2);
const kind = (args[0] && Number.isNaN(Number(args[0])) ? args.shift()! : 'canyon') as RtGroundKind;
const seeds = args.map(Number);
for (const seed of seeds.length ? seeds : [1, 2, 3]) {
  const g = makeGround(kind, seed, 95, 0, () => 10)!;
  const props = g.props;
  // what stands where, by 8 m bucket
  const B = 8;
  const near = new Map<string, RtProp[]>();
  for (const p of props)
    for (let by = Math.floor((p.y - p.r) / B); by <= Math.floor((p.y + p.r) / B); by++)
      for (let bx = Math.floor((p.x - p.r) / B); bx <= Math.floor((p.x + p.r) / B); bx++) {
        const k = `${bx},${by}`;
        near.set(k, [...(near.get(k) ?? []), p]);
      }
  const rows = new Map<string, { n: number; tris: number; buried: number; hidden: number }>();
  let allTris = 0;
  let wasted = 0;
  for (const p of props) {
    const pts = topOf(p);
    let under = 0;
    for (const [x, y, h] of pts) {
      const others = near.get(`${Math.floor(x / B)},${Math.floor(y / B)}`) ?? [];
      if (others.some((o) => o !== p && propHeight(o, x, y) > h + 0.3)) under++;
    }
    const share = pts.length ? under / pts.length : 0;
    const r = rows.get(p.layer) ?? { n: 0, tris: 0, buried: 0, hidden: 0 };
    const t = trisOf(p.name);
    r.n++;
    r.tris += t;
    r.hidden += share * t;
    if (share > 0.7) r.buried++;
    rows.set(p.layer, r);
    allTris += t;
    wasted += share * t;
  }
  // the ground's cover: of the walkable floor inside the first step, how much is under rock; of all, how much
  let floorN = 0;
  let floorCovered = 0;
  let stack3 = 0;
  let cells = 0;
  for (let y = -95; y < 95; y += 2)
    for (let x = -95; x < 95; x += 2) {
      cells++;
      const here = (near.get(`${Math.floor(x / B)},${Math.floor(y / B)}`) ?? []).filter(
        (o) => !Number.isNaN(propHeight(o, x, y)),
      );
      if (here.length >= 3) stack3++;
      if (Math.abs(y) < 0.3 * 95 - 4) {
        floorN++;
        if (here.length) floorCovered++;
      }
    }
  console.log(
    `seed ${seed}: ${props.length} models, ${(allTris / 1000).toFixed(0)}k tris, ${((wasted / allTris) * 100).toFixed(0)}% of them buried; floor ${((floorCovered / floorN) * 100).toFixed(0)}% under rock; ${((stack3 / cells) * 100).toFixed(0)}% of the map under 3+ models`,
  );
  // underfoot: of the rock's top cells (what stands over the rolling ground), how many a body walks on from each
  // neighbour without a rise past a step (0.55 m), and past the step-up (1.3 m)
  let tops = 0;
  let smooth = 0;
  let steppable = 0;
  const n = g.n;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (g.heights[k]! < g.roll![k]! + 0.5) continue;
      tops++;
      let most = 0;
      for (const o of [k - 1, k + 1, k - n, k + n])
        if (g.heights[o]! > g.roll![o]! + 0.5)
          most = Math.max(most, Math.abs(g.heights[o]! - g.heights[k]!));
      if (most <= 0.55) smooth++;
      if (most <= 1.3) steppable++;
    }
  console.log(
    `  underfoot: ${((smooth / tops) * 100).toFixed(0)}% of rock top cells within a step of their neighbours, ${((steppable / tops) * 100).toFixed(0)}% within 1.3 m`,
  );
  for (const [id, r] of rows)
    console.log(
      `  ${id.padEnd(9)} ${String(r.n).padStart(4)} models ${String(Math.round(r.tris / 1000)).padStart(4)}k tris  ${String(Math.round((r.hidden / r.tris) * 100)).padStart(3)}% buried  ${r.buried} mostly buried`,
    );
}
