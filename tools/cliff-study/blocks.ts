// R5.7, the cliff study, prototype A (docs/mockups/r5-7-cliff-study.md): real irregular geometry built from the
// layout's heights and drawn by three.js under the fight's camera (orthographic, 40° from straight down, fixed sun).
//
// The ground is cut into rock columns: a jittered grid of Voronoi cells about 2 m across, each a flat-topped prism at
// the layout's height under it, so a cliff is the walls between columns of different heights, broken along the
// cells' edges (the painting's vertical fractures and faceted corners), each facet lit by the way it turns. A wall is
// a stack of slabs, one per stratum (bands at absolute heights, so a layer runs along the whole canyon), each slab
// pushed out or in a little (jutting strata with a lit ledge on top and a shadow under). A lip is chamfered so it
// catches the light; rubble lies at the feet. `&tex` paints the walls with the painted face strip (its broad light
// taken out) and the tops with the painted ground. Exports a PNG through the study server.
//   http://localhost:5181/tools/cliff-study/blocks.html?tile=r2c2[&tex][&save=name]
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mulberry32 } from '../../src/core/rng.ts';

const DIR = '/docs/mockups/r5-7-cliff-study/';
const ART = '/art/terrain/To paint/canyon-190m/outputs/';
const q = new URLSearchParams(location.search);
const log = (s: string) => ((document.getElementById('log') as HTMLElement).textContent = s);

// ---- the layout ----------------------------------------------------------------------------------------------
const meta = (await (await fetch(`${DIR}field.json`)).json()) as { half: number; FN: number; print: string };
const field = new Float32Array(await (await fetch(`${DIR}field.bin`)).arrayBuffer());
const { half, FN } = meta;
const fc = (half * 2) / FN;
/** GroundView.height(): the softened heights the view draws. */
function height(x: number, y: number): number {
  const fx = (x + half) / fc - 0.5;
  const fy = (y + half) / fc - 0.5;
  const i = Math.max(0, Math.min(FN - 2, Math.floor(fx)));
  const j = Math.max(0, Math.min(FN - 2, Math.floor(fy)));
  const u = Math.max(0, Math.min(1, fx - i));
  const v = Math.max(0, Math.min(1, fy - j));
  const a = field[j * FN + i]!;
  const b = field[j * FN + i + 1]!;
  const c = field[(j + 1) * FN + i]!;
  const d = field[(j + 1) * FN + i + 1]!;
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// ---- the crop: a rect of the 4× painted sheet (the tiles' coordinates), and the camera that sees exactly it ------
const TILES: Record<string, [number, number]> = {};
for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) TILES[`r${r + 1}c${c + 1}`] = [[0, 1271, 2541, 3812][c]!, r * 768];
const [X0, Y0] = q.has('x') ? [Number(q.get('x')), Number(q.get('y'))] : TILES[q.get('tile') ?? 'r2c2']!;
const W = Number(q.get('w') ?? 1536);
const H = Number(q.get('h') ?? 1024);
const S = 5348 / (half * 2); // px a metre
const TILT = (40 * Math.PI) / 180;
const cos = Math.cos(TILT);
const sin = Math.sin(TILT);
const peak = field.reduce((a, b) => Math.max(a, b), 0);
const xMin = X0 / S - half - 4;
const xMax = (X0 + W) / S - half + 4;
const yMin = Y0 / (S * cos) - half - 4;
const yMax = Math.min(half, (Y0 + H) / (S * cos) - half + peak * Math.tan(TILT) + 4);

// ---- noise ---------------------------------------------------------------------------------------------------
const hash = (a: number, b: number, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vnoise = (x: number, y: number, s: number) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const f = (t: number) => t * t * (3 - 2 * t);
  const a = hash(i, j, s);
  const b = hash(i + 1, j, s);
  const c = hash(i, j + 1, s);
  const d = hash(i + 1, j + 1, s);
  return (a + (b - a) * f(u)) * (1 - f(v)) + (c + (d - c) * f(u)) * f(v);
};

const t0 = performance.now();
// ---- the columns: Voronoi cells of a jittered grid -----------------------------------------------------------
const C = Number(q.get('cell') ?? 2.1);
/** Cells are stretched east-west, along most of the canyon's walls, so a wall is long facets, not pancakes. */
const CX = C * Number(q.get('stretch') ?? 1.7);
type Pt = { x: number; y: number; n: number }; // n: the neighbour across the edge from this point to the next (-1 none)
type Cell = { sx: number; sy: number; poly: Pt[]; top: number; base: number; id: number; soft: boolean };
const gi0 = Math.floor(xMin / CX) - 1;
const gi1 = Math.ceil(xMax / CX) + 1;
const gj0 = Math.floor(yMin / C) - 1;
const gj1 = Math.ceil(yMax / C) + 1;
const GW = gi1 - gi0 + 1;
const seedOf = (i: number, j: number) => ({
  x: (i + 0.12 + 0.76 * hash(i, j, 1)) * CX,
  y: (j + 0.12 + 0.76 * hash(i, j, 2)) * C,
});
function clip(poly: Pt[], mx: number, my: number, nx: number, ny: number, id: number): Pt[] {
  const out: Pt[] = [];
  const side = (p: Pt) => (p.x - mx) * nx + (p.y - my) * ny;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k]!;
    const b = poly[(k + 1) % poly.length]!;
    const da = side(a);
    const db = side(b);
    const cut = () => {
      const t = da / (da - db);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    };
    if (da <= 0 && db <= 0) out.push(a);
    else if (da <= 0 && db > 0) out.push(a, { ...cut(), n: id });
    else if (da > 0 && db <= 0) out.push({ ...cut(), n: a.n });
  }
  return out;
}
const cells: Cell[] = [];
const cellAt = new Map<number, Cell>();
for (let j = gj0; j <= gj1; j++)
  for (let i = gi0; i <= gi1; i++) {
    const s = seedOf(i, j);
    let poly: Pt[] = [
      { x: s.x - 2 * CX, y: s.y - 2 * C, n: -1 },
      { x: s.x + 2 * CX, y: s.y - 2 * C, n: -1 },
      { x: s.x + 2 * CX, y: s.y + 2 * C, n: -1 },
      { x: s.x - 2 * CX, y: s.y + 2 * C, n: -1 },
    ];
    // (clockwise in x-right, y-down, so counter-clockwise seen from above with y south... order fixed below)
    for (let dj = -2; dj <= 2; dj++)
      for (let di = -2; di <= 2; di++) {
        if (!di && !dj) continue;
        const o = seedOf(i + di, j + dj);
        poly = clip(poly, (s.x + o.x) / 2, (s.y + o.y) / 2, o.x - s.x, o.y - s.y, (j + dj - gj0) * GW + (i + di - gi0));
      }
    // the column's top: the median of the layout under it
    const hs = [height(s.x, s.y)];
    for (const p of poly) hs.push(height(s.x + (p.x - s.x) * 0.45, s.y + (p.y - s.y) * 0.45));
    hs.sort((a, b) => a - b);
    // a column astride a cliff takes the plateau its seed stands nearer (the top or the foot), not a height between,
    // so a cliff is one wall and not a staircase of columns
    const lo = hs[0]!;
    const hi = hs[hs.length - 1]!;
    const h0 = height(s.x, s.y);
    const top = hi - lo > 1.2 ? (h0 > (lo + hi) / 2 ? hi : lo) : hs[Math.floor(hs.length / 2)]!;
    // a column only where the layout is steep; on a gentle bank the cell's top is the layout itself
    let steep = 0;
    for (const p of [{ x: s.x, y: s.y }, ...poly]) {
      const x = s.x + (p.x - s.x) * 0.8, y = s.y + (p.y - s.y) * 0.8, e = 0.5;
      steep = Math.max(steep, Math.hypot(height(x + e, y) - height(x - e, y), height(x, y + e) - height(x, y - e)) / (2 * e));
    }
    // ... or where it drops away from the eye (to the north): such walls are never seen, and the painter rounds
    // that crest over rather than breaking it
    const e = 1.5;
    const gy = (height(s.x, s.y + e) - height(s.x, s.y - e)) / (2 * e);
    const gx = (height(s.x + e, s.y) - height(s.x - e, s.y)) / (2 * e);
    const soft = steep < 1.4 || gy > Math.abs(gx) * 0.7;
    const cell: Cell = { sx: s.x, sy: s.y, poly, top, base: 0, id: (j - gj0) * GW + (i - gi0), soft };
    cells.push(cell);
    cellAt.set(cell.id, cell);
  }
for (const c of cells) {
  let lo = c.top;
  for (const p of c.poly) {
    const n = cellAt.get(p.n);
    if (n && !(c.soft && n.soft)) lo = Math.min(lo, n.top);
  }
  c.base = lo - 0.4;
}

// ---- strata: bands at absolute heights, shared by every column ----------------------------------------------
const BAND = 0.75;
const bandZ = (k: number) => k * BAND + (hash(k, 7, 3) - 0.5) * 0.45;
/** How far a stratum juts (+) or is worn back (−), metres, for the whole canyon, and a column's own share. */
const jut = (k: number) => {
  const r = hash(k, 9, 4);
  return r < 0.1 ? -0.12 : r < 0.27 ? 0.14 + 0.24 * hash(k, 9, 5) : 0;
};
const PALETTE: [number, number, number][] = [
  [0.62, 0.36, 0.2], // rust
  [0.7, 0.47, 0.27], // ochre
  [0.74, 0.58, 0.4], // pale sand
  [0.5, 0.36, 0.28], // umber
  [0.66, 0.42, 0.25],
  [0.56, 0.44, 0.38], // grey-violet
];
const bandColour = (k: number) => PALETTE[Math.floor(hash(k, 11, 6) * PALETTE.length)]!;

// ---- the mesh --------------------------------------------------------------------------------------------------
const pos: number[] = [];
const col: number[] = [];
const kind: number[] = []; // 0 top, 1 wall
/** World (x east, y south, z up) to three's (x, y up, z south). */
const push = (x: number, y: number, z: number, c: [number, number, number], k: number) => {
  pos.push(x, z, y);
  col.push(c[0], c[1], c[2]);
  kind.push(k);
};
const nrm: number[] = [];
/** The column whose triangles are being made (walls face away from its seed). */
let seed = { x: 0, y: 0 };
const tri = (a: number[], b: number[], c: number[], ca: [number, number, number], cb: [number, number, number], cc: [number, number, number], k: number) => {
  // the normal in world coordinates (x east, y south, z up), turned to face up (caps) or away from the column (walls)
  const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!;
  const vx = c[0]! - a[0]!, vy = c[1]! - a[1]!, vz = c[2]! - a[2]!;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  const mx = (a[0]! + b[0]! + c[0]!) / 3 - seed.x;
  const my = (a[1]! + b[1]! + c[1]!) / 3 - seed.y;
  const flip = Math.abs(nz) > 0.3 ? nz < 0 : nx * mx + ny * my < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; [b, c] = [c, b]; [cb, cc] = [cc, cb]; }
  // (three's axes are world's mirrored, x, z, y, so the winding turns: a, c, b)
  for (const [p, cl] of [[a, ca], [c, cc], [b, cb]] as const) {
    push(p[0]!, p[1]!, p[2]!, cl, k);
    if (k === 0) {
      // a top: the layout's own slope, so the flats shade smoothly
      const e = 0.6;
      const gx = (height(p[0]! + e, p[1]!) - height(p[0]! - e, p[1]!)) / (2 * e);
      const gy = (height(p[0]!, p[1]! + e) - height(p[0]!, p[1]! - e)) / (2 * e);
      const g = Math.min(0.35, Math.hypot(gx, gy)) / (Math.hypot(gx, gy) || 1);
      const n = new THREE.Vector3(-gx * g, 1, -gy * g).normalize();
      nrm.push(n.x, n.y, n.z);
    } else nrm.push(nx, nz, ny);
  }
};
const TOPC: [number, number, number] = [0.66, 0.54, 0.37];
/** A top's tint by height: the canyon floor a third darker and cooler (the depth study's measured band). */
const topTint = (z: number): [number, number, number] => {
  const t = Math.min(1, Math.max(0, z / 10));
  return [0.52 + 0.48 * t, 0.56 + 0.44 * t, 0.68 + 0.32 * t];
};
const CH = 0.16;
/** The ribs: steps of noise about 1.4 m apart, 0 to 0.55 m out. */
const RIB = Number(q.get('rib') ?? 0.55);
const ribAt = (x: number, y: number) => {
  // piecewise flat on a rotated, warped grid, so a rib's sides are sharp steps and its front a flat facet
  const u = x * 0.8 + y * 0.6 + (vnoise(x / 4, y / 4, 42) - 0.5) * 1.2;
  const v = -x * 0.6 + y * 0.8;
  const r = hash(Math.floor(u / 1.3), Math.floor(v / 1.3), 43);
  return r < 0.35 ? 0 : (0.3 + 0.7 * hash(Math.floor(u / 1.3), Math.floor(v / 1.3), 44)) * RIB;
}; // the lip's chamfer
const LIP = 0.5; // a neighbour this much lower makes an edge a lip
const subdivide = (poly: Pt[]) => {
  const out: Pt[] = [];
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k]!;
    const b = poly[(k + 1) % poly.length]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.55));
    for (let s = 0; s < n; s++) out.push({ x: a.x + ((b.x - a.x) * s) / n, y: a.y + ((b.y - a.y) * s) / n, n: a.n });
  }
  return out;
};
const rnd = mulberry32(1234);
const rubble: { x: number; y: number; z: number; s: number; lip: boolean }[] = [];
let walls = 0;
for (const c of cells) {
  seed = { x: c.sx, y: c.sy };
  const poly = subdivide(c.poly);
  const N = poly.length;
  // (between two gentle cells there is no wall: both follow the layout)
  const lower = poly.map((p) => {
    const n = cellAt.get(p.n);
    return !n || (c.soft && n.soft) ? c.top : n.top;
  });
  const isLip = lower.map((h) => h < c.top - LIP);
  const radial = (p: Pt, d: number) => {
    const dx = p.x - c.sx;
    const dy = p.y - c.sy;
    const l = Math.hypot(dx, dy) || 1;
    return [p.x + (dx / l) * d, p.y + (dy / l) * d];
  };
  // the cap: lip corners pulled in by the chamfer
  const capIn = poly.map((p, k) => {
    const lip = isLip[k] || isLip[(k + N - 1) % N];
    return lip ? radial(p, -CH) : [p.x, p.y];
  });
  const cz = c.top;
  // the cap follows the layout's gentle rises, held near the column's top, so the flats have no seams
  const capZ = (x: number, y: number) => (c.soft ? height(x, y) : Math.max(cz - 0.25, Math.min(cz + 0.25, height(x, y))));
  for (let k = 0; k < N; k++) {
    const a = capIn[k]!;
    const b = capIn[(k + 1) % N]!;
    const tc = topTint(cz);
    const top3 = (q.has('tex') ? tc : TOPC.map((v, i) => v * tc[i]!)) as [number, number, number];
    tri([c.sx, c.sy, capZ(c.sx, c.sy)], [b[0]!, b[1]!, capZ(b[0]!, b[1]!)], [a[0]!, a[1]!, capZ(a[0]!, a[1]!)], top3, top3, top3, 0);
  }
  if (c.top - c.base < 0.5 || lower.every((h) => h > c.top - LIP)) continue;
  // the chamfer ring, lit warm
  const lipC: [number, number, number] = [0.8, 0.57, 0.37];
  for (let k = 0; k < N; k++) {
    const k1 = (k + 1) % N;
    const zo = (i: number) => (isLip[i] || isLip[(i + N - 1) % N] ? cz - CH : capZ(poly[i]!.x, poly[i]!.y));
    const ia = capIn[k]!;
    const ib = capIn[k1]!;
    const oa = [poly[k]!.x, poly[k]!.y];
    const ob = [poly[k1]!.x, poly[k1]!.y];
    if (!isLip[k]) continue;
    const za = capZ(ia[0]!, ia[1]!);
    const zb = capZ(ib[0]!, ib[1]!);
    tri([ia[0]!, ia[1]!, za], [ib[0]!, ib[1]!, zb], [ob[0]!, ob[1]!, zo(k1)], lipC, lipC, lipC, 1);
    tri([ia[0]!, ia[1]!, za], [ob[0]!, ob[1]!, zo(k1)], [oa[0]!, oa[1]!, zo(k)], lipC, lipC, lipC, 1);
  }
  // the slabs, from the base up to under the chamfer
  const kLo = Math.floor(c.base / BAND) - 1;
  const kHi = Math.ceil(c.top / BAND) + 1;
  const top = cz - CH;
  for (let kb = kLo; kb <= kHi; kb++) {
    // (a stratum's height drifts slowly across the canyon, never per column, so layers run on unbroken)
    const drift = (k: number) => (vnoise(c.sx / 9, c.sy / 9, 60 + k) - 0.5) * 0.3;
    const z0 = Math.max(c.base, bandZ(kb) + drift(kb));
    const z1 = Math.min(top, bandZ(kb + 1) + drift(kb + 1));
    if (z1 - z0 < 0.05) continue;
    const isTop = z1 >= top - 1e-6;
    const out = isTop ? 0 : jut(kb) + (hash(c.id, kb, 10) - 0.5) * 0.08;
    const ring = poly.map((p, k) => {
      const wob = (vnoise(p.x * 1.7, p.y * 1.7, kb) - 0.5) * 0.12;
      // vertical ribs: an offset by where the point is, the same in every band, so the wall is fluted top to bottom
      // (each rib a lit left facet and a dark right one), worn back at the lip so the lip stays on its line
      const lipWall = isLip[k] || isLip[(k + N - 1) % N];
      const rib = lipWall ? ribAt(p.x, p.y) * Math.min(1, (top - z1) / 0.8 + 0.35) : 0;
      return radial(p, out + rib + (isTop ? 0 : wob));
    });
    const raw = bandColour(kb);
    // (with the painted strip the strata are in the paint, so the bands only tint)
    const base = (q.has('tex') ? raw.map((v, i) => v * 0.5 + [0.64, 0.46, 0.31][i]! * 0.5) : raw) as [number, number, number];
    const shadeAt = (z: number, k: number) => {
      // dark at a wall's foot (the neighbour's top), warm in the top metre and a half
      const foot = lower[k]!;
      const f = 0.42 + 0.58 * Math.min(1, Math.max(0, (z - foot) / 5)) ** 0.8;
      const w = z > c.top - 1.7 ? 1.38 : z > c.top - 2.6 ? 1.12 : 1;
      const t = 0.93 + 0.14 * hash(c.id, 0, 12);
      return [base[0] * f * w * t, base[1] * f * t * (w > 1 ? 1.06 : 1), base[2] * f * t] as [number, number, number];
    };
    for (let k = 0; k < N; k++) {
      if (lower[k]! >= z1 + 0.05 && cellAt.get(poly[k]!.n)) continue; // buried in its neighbour
      const k1 = (k + 1) % N;
      const a = ring[k]!;
      const b = ring[k1]!;
      const c0 = shadeAt(z0, k);
      const c1 = shadeAt(z1, k);
      tri([a[0]!, a[1]!, z0], [b[0]!, b[1]!, z0], [b[0]!, b[1]!, z1], c0, c0, c1, 1);
      tri([a[0]!, a[1]!, z0], [b[0]!, b[1]!, z1], [a[0]!, a[1]!, z1], c0, c1, c1, 1);
      walls++;
    }
    // the slab's ledge: a cap at its top, seen where it juts past the one above
    if (!isTop) {
      const lc: [number, number, number] = [base[0] * 1.05, base[1] * 1.04, base[2]];
      const [mx, my] = [c.sx, c.sy];
      for (let k = 0; k < N; k++) {
        const a = ring[k]!;
        const b = ring[(k + 1) % N]!;
        tri([mx, my, z1], [b[0]!, b[1]!, z1], [a[0]!, a[1]!, z1], lc, lc, lc, 1);
      }
    }
  }
  // rubble at the feet of the walls this column stands over
  for (let k = 0; k < N; k++) {
    const drop = c.top - lower[k]!;
    if (drop < 1.5) continue;
    const p = poly[k]!;
    const n = cellAt.get(p.n);
    if (!n) continue;
    const count = Math.round(rnd() * 1.4 * Math.min(1, drop / 6));
    for (let r = 0; r < count; r++) {
      const t = rnd();
      const d = 0.15 + rnd() ** 1.6 * 2.2;
      const dx = p.x - c.sx;
      const dy = p.y - c.sy;
      const l = Math.hypot(dx, dy) || 1;
      const x = p.x + (dx / l) * d + (rnd() - 0.5) * 0.6;
      const y = p.y + (dy / l) * d + (rnd() - 0.5) * 0.6;
      void t;
      rubble.push({ x, y, z: height(x, y), s: (0.12 + rnd() * 0.38) * (1.25 - d / 3), lip: false });
    }
  }
}
const buildMs = performance.now() - t0;
log(`${cells.length} columns, ${walls} wall quads, ${rubble.length} rocks, ${pos.length / 9} triangles, built in ${buildMs.toFixed(0)} ms`);

// ---- the scene -------------------------------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2c2c2c);

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
geo.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));

const tex = q.has('tex');
const loader = new THREE.TextureLoader();
/** The face strip with its broad light taken out (divided by itself blurred), so the light comes from the planes. */
async function detail(url: string, blur: number): Promise<THREE.Texture> {
  const img = await loader.loadAsync(url);
  const im = img.image as HTMLImageElement;
  const cv = document.createElement('canvas');
  cv.width = im.width;
  cv.height = im.height;
  const x = cv.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(im, 0, 0);
  const src = x.getImageData(0, 0, cv.width, cv.height);
  x.filter = `blur(${blur}px)`;
  x.drawImage(im, 0, 0);
  const bl = x.getImageData(0, 0, cv.width, cv.height);
  for (let i = 0; i < src.data.length; i += 4) {
    const l = (bl.data[i]! + bl.data[i + 1]! + bl.data[i + 2]!) / 3 + 1;
    for (let k = 0; k < 3; k++) src.data[i + k] = Math.min(255, (src.data[i + k]! / l) * 0.5 * 255 * 0.9);
  }
  x.filter = 'none';
  x.putImageData(src, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}
const faceTex = tex ? await detail(`${ART}face-body.png`, 18) : null;
const topTex = tex ? await loader.loadAsync(`${ART}top-ground.png`) : null;
if (topTex) {
  topTex.wrapS = topTex.wrapT = THREE.RepeatWrapping;
  topTex.colorSpace = THREE.SRGBColorSpace;
  topTex.anisotropy = 8;
}

/**
 * The strata's relief, per pixel (a procedural normal map): each stratum a rounded ledge that juts at its top and is
 * undercut below (so a lit line along its top and a shadow under it), its thickness varying by layer and drifting
 * along the wall, and vertical cracks as grooves. Returns the bent world normal and a darkening for the recesses.
 */
const RELIEF = `
float rh(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float rn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rh(i.x + i.y * 57.0), rh(i.x + 1.0 + i.y * 57.0), f.x), mix(rh(i.x + (i.y + 1.0) * 57.0), rh(i.x + 1.0 + (i.y + 1.0) * 57.0), f.x), f.y);
}
vec4 relief(vec3 wp, vec3 n) {
  // along the wall: the horizontal axis the wall faces across
  vec2 t = normalize(vec2(-n.z, n.x) + 1e-5);
  float u = dot(wp.xz, t);
  // blocks between the cracks, 1.2 to 3 m wide, each with its layers stepped a little up or down (the painting's
  // masonry of broken blocks), the layers drifting slowly along the wall
  float cu = u / 2.1 + (rn(vec2(wp.y / 3.0, 5.0)) - 0.5) * 0.5;
  float ci = floor(cu);
  float cf = fract(cu) - 0.5;
  float drift = (rn(vec2(u / 7.0, 3.0)) - 0.5) * 0.6 + (rh(ci + 31.0) - 0.5) * 0.3;
  float y = wp.y + drift;
  // layers of uneven thickness, 0.55 to 1.5 m
  float k = floor(y / 1.0);
  float th = 0.55 + 0.95 * rh(k + 3.0);
  float s = fract((y - k * 1.0) / th);
  // the profile: undercut (offset growing up the layer), then a rounded lip falling back at its top
  float A = 0.16 + 0.14 * rh(k + 11.0);
  float slope = A * (2.0 * s * (1.0 - smoothstep(0.8, 1.0, s)) - s * s * 6.0 * smoothstep(0.8, 1.0, s)) / th;
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 nb = normalize(n - up * slope * 1.8);
  // the crack between blocks: a groove, on most block edges, broken every few metres of height
  float on = step(0.3, rh(ci + 17.0 + floor(y / 2.5) * 3.0));
  float e = 0.5 - abs(cf);
  float g = on * exp(-e * e * 220.0);
  vec3 side = vec3(t.x, 0.0, t.y);
  nb = normalize(nb + side * sign(cf) * g * 0.9);
  float dark = (0.68 + 0.32 * smoothstep(0.0, 0.55, s)) * (1.0 - 0.6 * g);
  return vec4(nb, dark);
}
`;
const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
if (tex) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tFace = { value: faceTex };
    sh.uniforms.tTop = { value: topTex };
    sh.uniforms.uRelief = { value: Number(q.get('relief') ?? 0) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float kind;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normal;\nvKind = kind;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tFace;\nuniform sampler2D tTop;\nuniform float uRelief;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vKind;\n' + RELIEF)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 nn = normalize(vWN);
        if (vKind < 0.5 && nn.y > 0.7) {
          diffuseColor.rgb *= texture2D(tTop, vWP.xz / 16.0).rgb * 1.3;
        } else {
          // triplanar along the two horizontal axes, so the strip runs on across the ribs' facets
          vec2 w2 = pow(abs(nn.xz) + 0.05, vec2(4.0));
          w2 /= (w2.x + w2.y);
          vec3 dx = texture2D(tFace, vec2(vWP.z / 30.0, vWP.y / 6.5)).rgb;
          vec3 dz = texture2D(tFace, vec2(vWP.x / 30.0, vWP.y / 6.5)).rgb;
          vec3 d = pow((dx * w2.x + dz * w2.y) * 2.2, vec3(1.6));
          diffuseColor.rgb *= mix(vec3(1.0), d, 0.6);
          // the relief's own shading: recessed undercuts and crack grooves darker
          vec4 rl = relief(vWP, nn);
          diffuseColor.rgb *= mix(1.0, rl.w, uRelief);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 nw = normalize(vWN);
          if (!(vKind < 0.5 && nw.y > 0.7) && uRelief > 0.0) {
            vec4 rl = relief(vWP, nw);
            normal = normalize(mix(normal, normalize((viewMatrix * vec4(rl.xyz, 0.0)).xyz), uRelief));
          }
        }`,
      );
  };
}
const mesh = new THREE.Mesh(geo, mat);
mesh.castShadow = mesh.receiveShadow = true;
scene.add(mesh);

// rubble: a few lumpy rocks, flat-shaded
{
  const variants = Array.from({ length: 5 }, (_, v) => {
    const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const r = mulberry32(77 + v);
    const off = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!off.has(key)) off.set(key, 0.7 + r() * 0.5);
      const s = off.get(key)!;
      p.setXYZ(i, p.getX(i) * s, Math.max(-0.3, p.getY(i)) * s * 0.75, p.getZ(i) * s);
    }
    g.computeVertexNormals();
    return g;
  });
  const rockMat = new THREE.MeshLambertMaterial({ flatShading: true, vertexColors: false, side: THREE.DoubleSide });
  const per = variants.map(() => [] as typeof rubble);
  rubble.forEach((r, i) => per[i % variants.length]!.push(r));
  per.forEach((list, v) => {
    const im = new THREE.InstancedMesh(variants[v]!, rockMat, list.length);
    const m = new THREE.Matrix4();
    const r = mulberry32(99 + v);
    list.forEach((rk, i) => {
      const e = new THREE.Euler(0, r() * Math.PI * 2, (r() - 0.5) * 0.4);
      m.compose(
        new THREE.Vector3(rk.x, rk.z + rk.s * 0.15, rk.y),
        new THREE.Quaternion().setFromEuler(e),
        new THREE.Vector3(rk.s * (0.8 + r() * 0.5), rk.s, rk.s * (0.8 + r() * 0.5)),
      );
      im.setMatrixAt(i, m);
      const t = 0.85 + r() * 0.3;
      im.setColorAt(i, new THREE.Color(0.5 * t, 0.34 * t, 0.24 * t));
    });
    im.castShadow = im.receiveShadow = true;
    scene.add(im);
  });
}

// the light: a warm low sun from the left and a little in front (the painting lights west and south faces), a cool sky
const L = new THREE.Vector3(-0.62, 0.74, 0.28).normalize(); // three: x east, y up, z south
const cx = X0 / S - half + W / S / 2;
const cyGround = (Y0 + H / 2) / (S * cos) - half;
const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.8, 0.58), Number(q.get('sun') ?? 3.4));
sun.position.set(cx + L.x * 150, L.y * 150, cyGround + L.z * 150);
sun.target.position.set(cx, 0, cyGround);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -130;
sc.right = sc.top = 130;
sc.near = 1;
sc.far = 400;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.intensity = Number(q.get('shadow') ?? 0.6);
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(new THREE.Color(0.55, 0.6, 0.95), new THREE.Color(0.38, 0.3, 0.26), Number(q.get('sky') ?? 0.75)));

// the fight's camera: orthographic, 40° from straight down, framing exactly the sheet's rect
const cam = new THREE.OrthographicCamera(-W / S / 2, W / S / 2, H / S / 2, -H / S / 2, 0.1, 1000);
const target = new THREE.Vector3(cx, 0, cyGround);
cam.position.copy(target).add(new THREE.Vector3(0, cos * 300, sin * 300));
cam.up.set(0, sin, -cos);
cam.lookAt(target);
if (q.has('ao')) {
  // ambient occlusion in screen space: the crevices, the corners and under the ledges
  const composer = new EffectComposer(renderer);
  composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, cam));
  const ao = new GTAOPass(scene, cam, W, H);
  ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 2, scale: 1.4, samples: 16 });
  ao.blendIntensity = Number(q.get('ao') || 0.85);
  composer.addPass(ao);
  composer.addPass(new OutputPass());
  composer.render();
} else renderer.render(scene, cam);
// (a second frame, timed: the cost of drawing it again once compiled)
const t1 = performance.now();
renderer.render(scene, cam);
renderer.getContext().finish();
const frameMs = performance.now() - t1;
console.log(`study: build ${buildMs.toFixed(0)} ms, frame ${frameMs.toFixed(1)} ms, ${pos.length / 9} triangles`);

const name = q.get('save');
if (name) {
  const blob = await new Promise<Blob>((r) => renderer.domElement.toBlob((b) => r(b!), 'image/png'));
  await fetch(`/__study/save?name=${name}.png`, { method: 'POST', body: blob });
  log(`saved ${name}.png`);
}
(window as unknown as { studyDone?: boolean; study?: unknown }).study = { cells, col, kind };
(window as unknown as { studyDone?: boolean }).studyDone = true;
