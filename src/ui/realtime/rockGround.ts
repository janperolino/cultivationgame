// R5.7, the rock built from the layout (docs/mockups/r5-7-cliff-study.md, prototype A; Jan: "WE ARE ABSOLUTELY GOING
// PROCEDURAL"). Real geometry, the way shipped games with a fixed camera get irregular cliffs: the layout's heights
// are cut into rock columns, and the cliffs are the walls between columns of different heights, each facet lit by
// the way it turns. This file only builds the mesh (typed arrays, no three.js, no page), so it runs in a worker, in
// the tests and in the study; rockBake.ts draws it.
//
// The columns are Voronoi cells of a jittered grid fixed to the world (about 4.2 m east to west by 2.6 m), each a
// flat-topped prism at the layout's height under it. A cell astride a cliff takes the plateau its seed is nearer, so a
// cliff is one wall and not a staircase. Where the ground is gentle, or drops away from the eye, a cell's top is the
// layout itself (no walls: banks round over as the painter drew them). A wall is a stack of slabs, one per stratum at
// absolute heights (a layer runs the whole canyon), a few jutting or worn back; it is fluted by vertical ribs (each a
// lit left facet and a dark right one); its lip is chamfered and chipped; rubble lies at its feet.
//
// Built by sectors (SECTOR metres square, by where a column's seed lies), so a break rebuilds only its own.
//
// Each vertex carries the painter's cues for the light ramp (rockBake.ts), as the depth study measured them
// (depthStudy.ts): how near a wall's lip it is, how near its foot, how near a top's rim, and what it is.

/** Metres a sector is on a side. */
export const SECTOR = 24;
/** A column's size: CY metres north to south, stretched CX east to west, along most of the canyon's walls. */
const CY = 2.6;
const CX = CY * 1.6;
/** A neighbour this much lower makes an edge a lip (and a wall). */
const LIP = 0.5;
/** Metres of a stratum. */
const BAND = 0.75;
/** The lip's chamfer, and a chipped corner's extra. */
const CH = 0.18;
const CHIP = 0.4;
/** How far a rib stands out of its wall at most, and its width. */
const RIB = 0.6;
const RIB_W = 2;

/** What a vertex is, in the cue's w. */
export const ROCK_TOP = 0;
export const ROCK_WALL = 1;
export const ROCK_STONE = 2;

/** A built sector: three's axes (x east, y up, z south), flat normals, albedo tints, the cues (lip, foot, rim, kind). */
export type RockMesh = {
  position: Float32Array;
  normal: Float32Array;
  color: Float32Array;
  cue: Float32Array;
  /** Where dressing goes (painted sprites): x, y, z, kind (0 a tuft at a rim, 1 scrub at a foot, 2 a tuft on a top), size. */
  dress: Float32Array;
};

/** The view's heights, and where rock has broken (x, y, radius in metres, three to a chunk): rubble lies there. */
export type RockField = { field: Float32Array; n: number; half: number; rubble?: Float32Array };

/** The view's height under a point (GroundView.height: bilinear over its field). */
export function fieldHeight(f: RockField, x: number, y: number): number {
  const { field, n, half } = f;
  const fc = (half * 2) / n;
  const fx = (x + half) / fc - 0.5;
  const fy = (y + half) / fc - 0.5;
  const i = Math.max(0, Math.min(n - 2, Math.floor(fx)));
  const j = Math.max(0, Math.min(n - 2, Math.floor(fy)));
  const u = Math.max(0, Math.min(1, fx - i));
  const v = Math.max(0, Math.min(1, fy - j));
  const a = field[j * n + i]!;
  const b = field[j * n + i + 1]!;
  const c = field[(j + 1) * n + i]!;
  const d = field[(j + 1) * n + i + 1]!;
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// ---- noise, fixed to the world --------------------------------------------------------------------------------
function hash(a: number, b: number, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, y: number, s: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const fu = u * u * (3 - 2 * u);
  const fv = v * v * (3 - 2 * v);
  const a = hash(i, j, s);
  const b = hash(i + 1, j, s);
  const c = hash(i, j + 1, s);
  const d = hash(i + 1, j + 1, s);
  return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv;
}
/** A point's own hash, the same for every cell that shares it (to the centimetre). */
const pointHash = (x: number, y: number, s: number) => hash(Math.round(x * 100), Math.round(y * 100), s);

// ---- the columns -----------------------------------------------------------------------------------------------
type Pt = { x: number; y: number; n: number };
type Cell = { i: number; j: number; sx: number; sy: number; poly: Pt[]; top: number; soft: boolean };
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
const seedOf = (i: number, j: number) => ({
  x: (i + 0.12 + 0.76 * hash(i, j, 1)) * CX,
  y: (j + 0.12 + 0.76 * hash(i, j, 2)) * CY,
});

function clip(poly: Pt[], mx: number, my: number, nx: number, ny: number, id: number): Pt[] {
  const out: Pt[] = [];
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k]!;
    const b = poly[(k + 1) % poly.length]!;
    const da = (a.x - mx) * nx + (a.y - my) * ny;
    const db = (b.x - mx) * nx + (b.y - my) * ny;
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

/** The columns, made as they're asked for and kept (a sector's walls read its neighbours' tops). */
export class RockColumns {
  private readonly made = new Map<number, Cell>();
  constructor(private readonly h: (x: number, y: number) => number) {}

  at(i: number, j: number): Cell {
    const k = key(i, j);
    let c = this.made.get(k);
    if (!c) {
      c = this.make(i, j);
      this.made.set(k, c);
    }
    return c;
  }

  byKey(k: number): Cell | undefined {
    if (k < 0) return undefined;
    return this.at(Math.floor(k / 65536) - 32768, (k % 65536) - 32768);
  }

  private make(i: number, j: number): Cell {
    const h = this.h;
    const s = seedOf(i, j);
    let poly: Pt[] = [
      { x: s.x - 2 * CX, y: s.y - 2 * CY, n: -1 },
      { x: s.x + 2 * CX, y: s.y - 2 * CY, n: -1 },
      { x: s.x + 2 * CX, y: s.y + 2 * CY, n: -1 },
      { x: s.x - 2 * CX, y: s.y + 2 * CY, n: -1 },
    ];
    for (let dj = -2; dj <= 2; dj++)
      for (let di = -2; di <= 2; di++) {
        if (!di && !dj) continue;
        const o = seedOf(i + di, j + dj);
        poly = clip(poly, (s.x + o.x) / 2, (s.y + o.y) / 2, o.x - s.x, o.y - s.y, key(i + di, j + dj));
      }
    const hs = [h(s.x, s.y)];
    for (const p of poly) hs.push(h(s.x + (p.x - s.x) * 0.45, s.y + (p.y - s.y) * 0.45));
    hs.sort((a, b) => a - b);
    const lo = hs[0]!;
    const hi = hs[hs.length - 1]!;
    const h0 = h(s.x, s.y);
    const top = hi - lo > 1.2 ? (h0 > (lo + hi) / 2 ? hi : lo) : hs[Math.floor(hs.length / 2)]!;
    let steep = 0;
    const e = 0.5;
    for (const p of [{ x: s.x, y: s.y }, ...poly]) {
      const x = s.x + (p.x - s.x) * 0.8;
      const y = s.y + (p.y - s.y) * 0.8;
      steep = Math.max(steep, Math.hypot(h(x + e, y) - h(x - e, y), h(x, y + e) - h(x, y - e)) / (2 * e));
    }
    const E = 1.5;
    const gy = (h(s.x, s.y + E) - h(s.x, s.y - E)) / (2 * E);
    const gx = (h(s.x + E, s.y) - h(s.x - E, s.y)) / (2 * E);
    return { i, j, sx: s.x, sy: s.y, poly, top, soft: steep < 1.4 || gy > Math.abs(gx) * 0.7 };
  }
}

// ---- strata ----------------------------------------------------------------------------------------------------
const bandZ = (k: number) => k * BAND + (hash(k, 7, 3) - 0.5) * 0.45;
const jut = (k: number) => {
  const r = hash(k, 9, 4);
  return r < 0.1 ? -0.12 : r < 0.27 ? 0.14 + 0.24 * hash(k, 9, 5) : 0;
};
/** The strata's tints, mixed halfway to the painted strip's own colour (the paint carries the strata). */
const PALETTE: [number, number, number][] = [
  [0.63, 0.41, 0.26],
  [0.67, 0.47, 0.29],
  [0.69, 0.52, 0.36],
  [0.57, 0.41, 0.3],
  [0.65, 0.44, 0.28],
  [0.6, 0.45, 0.35],
];
const ribAt = (x: number, y: number) => {
  const u = x * 0.8 + y * 0.6 + (vnoise(x / 4, y / 4, 42) - 0.5) * 1.2;
  const v = -x * 0.6 + y * 0.8;
  const a = Math.floor(u / RIB_W);
  const b = Math.floor(v / RIB_W);
  return hash(a, b, 43) < 0.35 ? 0 : (0.3 + 0.7 * hash(a, b, 44)) * RIB;
};
/** A top's tint by height: the canyon floor a third darker and cooler (the depth study's measured band). */
function topTint(z: number, peak: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, z / Math.max(8, peak * 0.15)));
  return [0.6 + 0.4 * t, 0.63 + 0.37 * t, 0.74 + 0.26 * t];
}

// ---- growable arrays -------------------------------------------------------------------------------------------
class Buf {
  a: Float32Array;
  n = 0;
  constructor(size: number) {
    this.a = new Float32Array(size);
  }
  push3(x: number, y: number, z: number) {
    if (this.n + 3 > this.a.length) this.grow();
    this.a[this.n++] = x;
    this.a[this.n++] = y;
    this.a[this.n++] = z;
  }
  push4(x: number, y: number, z: number, w: number) {
    if (this.n + 4 > this.a.length) this.grow();
    this.a[this.n++] = x;
    this.a[this.n++] = y;
    this.a[this.n++] = z;
    this.a[this.n++] = w;
  }
  push5(a: number, b: number, c: number, d: number, e: number) {
    this.push4(a, b, c, d);
    if (this.n + 1 > this.a.length) this.grow();
    this.a[this.n++] = e;
  }
  private grow() {
    const b = new Float32Array(this.a.length * 2);
    b.set(this.a);
    this.a = b;
  }
  done() {
    return this.a.slice(0, this.n);
  }
}

/** A stone's shape: an icosahedron's corners pushed in and out, one of five. */
const ICO = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((p) => {
    const l = Math.hypot(p[0]!, p[1]!, p[2]!);
    return p.map((c) => c / l);
  });
  const f = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  return { v, f };
})();

/**
 * Builds the rock of the sector whose south-west corner is (sx0, sy0) (metres; SECTOR on a side): every column whose
 * seed lies in it. `peak` is the map's highest ground (for the floor's tint).
 */
export function buildSector(f: RockField, sx0: number, sy0: number, peak: number, cols?: RockColumns): RockMesh {
  const h = (x: number, y: number) => fieldHeight(f, x, y);
  const columns = cols ?? new RockColumns(h);
  const pos = new Buf(1 << 15);
  const nrm = new Buf(1 << 15);
  const col = new Buf(1 << 15);
  const cue = new Buf(1 << 16);
  const dress = new Buf(256);
  let seed = { x: 0, y: 0 };
  type V = [number, number, number];
  type Q = [number, number, number, number];
  /** One triangle (world: x east, y south, z up), turned to face up (tops) or away from its column (walls). */
  const tri = (a: V, b: V, c: V, ca: V, cb: V, cc: V, qa: Q, qb: Q, qc: Q, smooth: boolean) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l;
    ny /= l;
    nz /= l;
    const mx = (a[0] + b[0] + c[0]) / 3 - seed.x;
    const my = (a[1] + b[1] + c[1]) / 3 - seed.y;
    if (Math.abs(nz) > 0.3 ? nz < 0 : nx * mx + ny * my < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
      [b, c] = [c, b];
      [cb, cc] = [cc, cb];
      [qb, qc] = [qc, qb];
    }
    // (three's axes are the world's mirrored, x, z, y, so the winding turns: a, c, b)
    for (const [p, cl, q] of [[a, ca, qa], [c, cc, qc], [b, cb, qb]] as const) {
      pos.push3(p[0], p[2], p[1]);
      col.push3(cl[0], cl[1], cl[2]);
      cue.push4(q[0], q[1], q[2], q[3]);
      if (smooth) {
        // a top: the layout's own slope, so the flats shade smoothly
        const e = 0.6;
        const gx = (h(p[0] + e, p[1]) - h(p[0] - e, p[1])) / (2 * e);
        const gy = (h(p[0], p[1] + e) - h(p[0], p[1] - e)) / (2 * e);
        const g = Math.hypot(gx, gy);
        const s = g > 0 ? Math.min(0.35, g) / g : 0;
        const tl = Math.hypot(gx * s, 1, gy * s);
        nrm.push3((-gx * s) / tl, 1 / tl, (-gy * s) / tl);
      } else nrm.push3(nx, nz, ny);
    }
  };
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
  const stone = (x: number, y: number, z: number, s: number, r: number) => {
    const v = r * 5;
    const pts = ICO.v.map((p, i) => {
      const k = 0.7 + 0.5 * hash(i, Math.floor(v), 77);
      const yaw = r * 6.283;
      const px = p[0]! * Math.cos(yaw) - p[2]! * Math.sin(yaw);
      const pz = p[0]! * Math.sin(yaw) + p[2]! * Math.cos(yaw);
      return [x + px * s * k, y + pz * s * k, z + Math.max(-0.3, p[1]!) * s * k * 0.75 + s * 0.15] as V;
    });
    const t = 0.85 + 0.3 * hash(Math.round(x * 10), Math.round(y * 10), 5);
    const sc: V = [0.55 * t, 0.42 * t, 0.32 * t];
    const q: Q = [0, 0, 0, ROCK_STONE];
    const old = seed;
    seed = { x, y };
    for (const fa of ICO.f) {
      const a = pts[fa[0]!]!, b = pts[fa[1]!]!, c = pts[fa[2]!]!;
      // (a stone's facets face away from its middle: by the seed test with its centre lifted)
      tri(a, b, c, sc, sc, sc, q, q, q, false);
    }
    seed = old;
  };

  const i0 = Math.floor(sx0 / CX) - 1;
  const i1 = Math.ceil((sx0 + SECTOR) / CX) + 1;
  const j0 = Math.floor(sy0 / CY) - 1;
  const j1 = Math.ceil((sy0 + SECTOR) / CY) + 1;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const c = columns.at(i, j);
      if (c.sx < sx0 || c.sx >= sx0 + SECTOR || c.sy < sy0 || c.sy >= sy0 + SECTOR) continue;
      if (Math.abs(c.sx) > f.half + 4 || Math.abs(c.sy) > f.half + 4) continue;
      seed = { x: c.sx, y: c.sy };
      const poly = subdivide(c.poly);
      const N = poly.length;
      // (a gentle neighbour's top follows the layout, so at the shared edge it may dip below its own height)
      const lower = poly.map((p) => {
        const nb = columns.byKey(p.n);
        if (!nb || (c.soft && nb.soft)) return c.top;
        return nb.soft ? Math.min(nb.top, h(p.x, p.y)) : nb.top;
      });
      let base = c.top;
      for (const l of lower) base = Math.min(base, l);
      base -= 0.4;
      const isLip = lower.map((l) => l < c.top - LIP);
      const lipAt = (k: number) => isLip[k]! || isLip[(k + N - 1) % N]!;
      const radial = (p: { x: number; y: number }, d: number): [number, number] => {
        const dx = p.x - c.sx;
        const dy = p.y - c.sy;
        const l = Math.hypot(dx, dy) || 1;
        return [p.x + (dx / l) * d, p.y + (dy / l) * d];
      };
      // a lip's corner: chamfered, and now and then chipped deeper (the same for both cells sharing it)
      const chip = poly.map((p) => (pointHash(p.x, p.y, 21) > 0.62 ? CH + CHIP * pointHash(p.x, p.y, 22) : CH));
      const capIn = poly.map((p, k) => (lipAt(k) ? radial(p, -chip[k]!) : ([p.x, p.y] as [number, number])));
      const cz = c.top;
      const capZ = (x: number, y: number) => (c.soft ? h(x, y) : Math.max(cz - 0.25, Math.min(cz + 0.25, h(x, y))));
      const tint = topTint(cz, peak);
      const qTop: Q = [0, 0, 0, ROCK_TOP];
      const qRim: Q = [0, 0, 1, ROCK_TOP];
      const cTop: V = [c.sx, c.sy, capZ(c.sx, c.sy)];
      for (let k = 0; k < N; k++) {
        const a = capIn[k]!;
        const b = capIn[(k + 1) % N]!;
        tri(cTop, [b[0], b[1], capZ(b[0], b[1])], [a[0], a[1], capZ(a[0], a[1])], tint, tint, tint, qTop,
          lipAt((k + 1) % N) ? qRim : qTop, lipAt(k) ? qRim : qTop, true);
      }
      // a gentle cell beside a column lower than its edge: a skirt of rock down to it, so no gap shows between them
      if (c.soft)
        for (let k = 0; k < N; k++) {
          const nb = columns.byKey(poly[k]!.n);
          if (!nb || nb.soft) continue;
          const pa = poly[k]!, pb = poly[(k + 1) % N]!;
          const za = capZ(pa.x, pa.y), zb = capZ(pb.x, pb.y);
          const zf = nb.top - 0.3;
          if (Math.max(za, zb) < zf + 0.05) continue;
          const tone: V = [0.6, 0.44, 0.31];
          const qt: Q = [1, 0, 0, ROCK_WALL];
          const qf: Q = [0, 1, 0, ROCK_WALL];
          tri([pa.x, pa.y, zf], [pb.x, pb.y, zf], [pb.x, pb.y, zb], tone, tone, tone, qf, qf, qt, false);
          tri([pa.x, pa.y, zf], [pb.x, pb.y, zb], [pa.x, pa.y, za], tone, tone, tone, qf, qt, qt, false);
        }
      // dressing: a tuft at a lip's rim now and then, scrub at the foot below it, a few on the tops
      if (hash(c.i, c.j, 30) < 0.12) dress.push5(c.sx, c.sy, cz, 2, 0.5 + 0.5 * hash(c.i, c.j, 31));
      if (c.top - base < 0.5 || isLip.every((l) => !l)) continue;
      // the chamfer, lit warm
      const lipC: V = [0.78, 0.58, 0.4];
      const qLip: Q = [1, 0, 0, ROCK_WALL];
      for (let k = 0; k < N; k++) {
        if (!isLip[k]) continue;
        const k1 = (k + 1) % N;
        const zo = (q: number) => (lipAt(q) ? cz - chip[q]! : capZ(poly[q]!.x, poly[q]!.y));
        const ia = capIn[k]!, ib = capIn[k1]!;
        const za = capZ(ia[0], ia[1]), zb = capZ(ib[0], ib[1]);
        tri([ia[0], ia[1], za], [ib[0], ib[1], zb], [poly[k1]!.x, poly[k1]!.y, zo(k1)], lipC, lipC, lipC, qLip, qLip, qLip, false);
        tri([ia[0], ia[1], za], [poly[k1]!.x, poly[k1]!.y, zo(k1)], [poly[k]!.x, poly[k]!.y, zo(k)], lipC, lipC, lipC, qLip, qLip, qLip, false);
        if (hash(c.i * 31 + k, c.j, 32) < 0.18) {
          dress.push5(ia[0], ia[1], za, 0, 0.6 + 0.5 * hash(c.i, c.j + k, 33));
        }
      }
      // the slabs, from the base up to under the chamfer
      const top = cz - CH;
      const kLo = Math.floor(base / BAND) - 1;
      const kHi = Math.ceil(c.top / BAND) + 1;
      const drift = (k: number) => (vnoise(c.sx / 9, c.sy / 9, 60 + k) - 0.5) * 0.3;
      const own = 0.93 + 0.14 * hash(c.i, c.j, 12);
      for (let kb = kLo; kb <= kHi; kb++) {
        const z0 = Math.max(base, bandZ(kb) + drift(kb));
        const z1 = Math.min(top, bandZ(kb + 1) + drift(kb + 1));
        if (z1 - z0 < 0.05) continue;
        const isTop = z1 >= top - 1e-6;
        const out = isTop ? 0 : jut(kb) + (hash(c.i * 7 + c.j, kb, 10) - 0.5) * 0.08;
        const ring = poly.map((p, k) => {
          const wob = isTop ? 0 : (vnoise(p.x * 1.7, p.y * 1.7, kb) - 0.5) * 0.12;
          const rib = lipAt(k) ? ribAt(p.x, p.y) * Math.min(1, (top - z1) / 0.8 + 0.35) : 0;
          return radial(p, out + rib + wob);
        });
        const pc = PALETTE[Math.floor(hash(kb, 11, 6) * PALETTE.length)]!;
        const tone: V = [pc[0] * own, pc[1] * own, pc[2] * own];
        // the cues: near the lip (warm), near the foot (dark and cool)
        const qAt = (z: number, k: number): Q => [
          1 - Math.min(1, Math.max(0, (c.top - 1.7 - z) / 0.9)),
          1 - Math.min(1, Math.max(0, (z - lower[k]!) / 4.5)),
          0,
          ROCK_WALL,
        ];
        for (let k = 0; k < N; k++) {
          if (lower[k]! >= z1 + 0.05 && columns.byKey(poly[k]!.n)) continue;
          const k1 = (k + 1) % N;
          const a = ring[k]!, b = ring[k1]!;
          const q0 = qAt(z0, k), q1 = qAt(z1, k);
          tri([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], tone, tone, tone, q0, q0, q1, false);
          tri([a[0], a[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], tone, tone, tone, q0, q1, q1, false);
        }
        if (!isTop) {
          const lc: V = [tone[0] * 1.05, tone[1] * 1.04, tone[2]];
          const ql = qAt(z1, 0);
          for (let k = 0; k < N; k++) {
            const a = ring[k]!, b = ring[(k + 1) % N]!;
            tri([c.sx, c.sy, z1], [b[0], b[1], z1], [a[0], a[1], z1], lc, lc, lc, ql, ql, ql, false);
          }
        }
      }
      // rubble at the feet of the walls this column stands over, and scrub among it
      for (let k = 0; k < N; k++) {
        const drop = c.top - lower[k]!;
        if (drop < 1.5 || !columns.byKey(poly[k]!.n)) continue;
        const p = poly[k]!;
        const r0 = pointHash(p.x, p.y, 40);
        const count = Math.round(r0 * 1.6 * Math.min(1, drop / 6));
        for (let r = 0; r < count; r++) {
          const a = pointHash(p.x, p.y, 41 + r);
          const b = pointHash(p.x, p.y, 51 + r);
          const d = 0.15 + a ** 1.6 * 2.2;
          const dx = p.x - c.sx, dy = p.y - c.sy;
          const l = Math.hypot(dx, dy) || 1;
          const x = p.x + (dx / l) * d + (b - 0.5) * 0.6;
          const y = p.y + (dy / l) * d + (pointHash(p.x, p.y, 61 + r) - 0.5) * 0.6;
          stone(x, y, h(x, y), (0.14 + b * 0.42) * (1.25 - d / 3), a);
        }
        if (r0 > 0.86) {
          const dx = p.x - c.sx, dy = p.y - c.sy;
          const l = Math.hypot(dx, dy) || 1;
          const x = p.x + (dx / l) * 1.2, y = p.y + (dy / l) * 1.2;
          dress.push5(x, y, h(x, y), 1, 0.7 + 0.6 * pointHash(p.x, p.y, 70));
        }
      }
    }
  // rubble where rock has broken: a heap of stones over each broken chunk's footprint, the bigger ones at its middle
  const rb = f.rubble;
  if (rb)
    for (let q = 0; q + 2 < rb.length; q += 3) {
      const cx = rb[q]!, cy = rb[q + 1]!, cr = Math.min(8, rb[q + 2]!);
      if (cx + cr < sx0 || cx - cr >= sx0 + SECTOR || cy + cr < sy0 || cy - cr >= sy0 + SECTOR) continue;
      const n = Math.round(Math.min(60, cr * cr * 2.2));
      seed = { x: cx, y: cy };
      for (let s = 0; s < n; s++) {
        const a = hash(Math.round(cx * 10), s, 81) * Math.PI * 2;
        const d = Math.sqrt(hash(Math.round(cy * 10), s, 82)) * cr;
        const x = cx + Math.cos(a) * d;
        const y = cy + Math.sin(a) * d;
        if (x < sx0 || x >= sx0 + SECTOR || y < sy0 || y >= sy0 + SECTOR) continue;
        stone(x, y, h(x, y), (0.2 + 0.55 * hash(s, Math.round(cx * 10), 83)) * (1.1 - (d / cr) * 0.5), hash(s, 7, 84));
      }
    }
  return { position: pos.done(), normal: nrm.done(), color: col.done(), cue: cue.done(), dress: dress.done() };
}

/** The sectors covering a map `half` metres each side of its middle, as their south-west corners. */
export function sectorsOf(half: number): [number, number][] {
  const out: [number, number][] = [];
  const lo = Math.floor(-half / SECTOR) * SECTOR;
  for (let y = lo; y < half; y += SECTOR) for (let x = lo; x < half; x += SECTOR) out.push([x, y]);
  return out;
}

/** Builds the given sectors (all of them by default), sharing one set of columns. */
export function buildRock(f: RockField, peak: number, sectors = sectorsOf(f.half)): { at: [number, number]; mesh: RockMesh }[] {
  const columns = new RockColumns((x, y) => fieldHeight(f, x, y));
  return sectors.map((at) => ({ at, mesh: buildSector(f, at[0], at[1], peak, columns) }));
}
