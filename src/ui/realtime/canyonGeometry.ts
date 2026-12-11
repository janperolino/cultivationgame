import type { RtGround } from '../../core/realtime/ground.ts';
import { cliffFaceOffset, cliffLip } from './canyonRock.ts';

type Point = [number, number, number];
type Sample = { p: Point; layer: number };

/** A continuous interior behind the fractured skin. Erode the height field
 * inward so this core stays behind both the projecting slabs and recessed
 * waists. Deep joints reveal rock rather than an open seam between modules. */
export function canyonBackingGeometry(g: RtGround): Float32Array {
  const { n, cell, half } = g;
  const inset = Math.max(1, Math.ceil(2.5 / cell));
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let h = Infinity;
      for (const [dx, dy] of [
        [0, 0],
        [inset, 0],
        [-inset, 0],
        [0, inset],
        [0, -inset],
        [inset, inset],
        [-inset, inset],
        [inset, -inset],
        [-inset, -inset],
      ]) {
        const q = Math.max(0, Math.min(n - 1, j + dy!)) * n + Math.max(0, Math.min(n - 1, i + dx!));
        h = Math.min(h, g.heights[q]!);
      }
      heights[j * n + i] = h - 0.08;
    }
  const out: number[] = [];
  const point = (i: number, j: number): Point => [
    i < 0 ? -half : i >= n ? half : -half + (i + 0.5) * cell,
    heights[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))]!,
    j < 0 ? -half : j >= n ? half : -half + (j + 0.5) * cell,
  ];
  for (let j = -1; j < n; j++)
    for (let i = -1; i < n; i++) {
      const a = point(i, j),
        b = point(i + 1, j),
        c = point(i + 1, j + 1),
        d = point(i, j + 1);
      out.push(...a, ...d, ...b, ...b, ...d, ...c);
    }
  return new Float32Array(out);
}

/** WebGL readback starts at the bottom; the game's sprite mask starts at the top. */
export function copyCanyonDepth(
  pixels: Uint8Array,
  px: number,
  half: number,
  depth: Float32Array,
  bytes: Uint8Array,
) {
  for (let y = 0; y < px; y++)
    for (let x = 0; x < px; x++) {
      const dst = y * px + x,
        src = ((px - 1 - y) * px + x) * 4;
      const encoded = pixels[src]! * 256 + pixels[src + 1]!;
      depth[dst] = (encoded / 65535) * half * 2 - half;
      bytes[dst * 4] = pixels[src]!;
      bytes[dst * 4 + 1] = pixels[src + 1]!;
    }
}

/** Extract continuous cliff contours from the same procedural layer functions
 * used by collision. Solve boundary intersections instead of extruding grid
 * cells, then split the walls into displaced sediment beds. */
export function canyonGeometry(g: RtGround, sculpted = true): Float32Array {
  const out: number[] = [];
  const { n, cell, half } = g;
  const field = (x: number, y: number) => {
    const fx = (x + half) / cell - 0.5,
      fy = (y + half) / cell - 0.5;
    const i = Math.floor(fx),
      j = Math.floor(fy),
      u = fx - i,
      v = fy - j;
    const h = (a: number, b: number) =>
      g.heights[Math.max(0, Math.min(n - 1, b)) * n + Math.max(0, Math.min(n - 1, a))]!;
    return (
      (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) +
      (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v
    );
  };
  const triangle = (a: Point, b: Point, c: Point) => {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 1e-9)
      out.push(...a, ...b, ...c);
  };
  const polygon = (points: Point[]) => {
    for (let i = 1; i < points.length - 1; i++) triangle(points[0]!, points[i]!, points[i + 1]!);
  };
  const sample = (i: number, j: number): Sample => {
    const q = Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i));
    const id = g.top[q]!;
    return {
      p: [
        i < 0 ? -half : i >= n ? half : -half + (i + 0.5) * cell,
        g.heights[q]!,
        j < 0 ? -half : j >= n ? half : -half + (j + 0.5) * cell,
      ],
      layer: id < 0 ? -1 : g.chunks[id]!.layer,
    };
  };
  const height = (layer: number, x: number, y: number, fallback: number) => {
    const h = layer < 0 ? 0 : g.layers[layer]!.at(x, y);
    return Number.isFinite(h) ? h : fallback;
  };
  const wall = (a: Point, b: Point, lowA: Point, lowB: Point) => {
    const lower = Math.min(lowA[1], lowB[1]),
      upper = Math.max(a[1], b[1]);
    const levels = [lower];
    for (let z = (Math.floor(lower / 0.4) + 1) * 0.4; z < upper; z += 0.4) levels.push(z);
    levels.push(upper);
    const point = (top: Point, bottom: Point, z: number): Point => {
      z = Math.max(bottom[1], Math.min(top[1], z));
      const t = (z - bottom[1]) / Math.max(0.01, top[1] - bottom[1]);
      const dx = field(top[0] - cell * 2, top[2]) - field(top[0] + cell * 2, top[2]);
      const dy = field(top[0], top[2] - cell * 2) - field(top[0], top[2] + cell * 2);
      const len = Math.hypot(dx, dy) || 1;
      const x = bottom[0] * (1 - t) + top[0] * t,
        y = bottom[2] * (1 - t) + top[2] * t;
      const offset = sculpted ? cliffFaceOffset(x, y, z, t) : 0;
      return [x + (dx / len) * offset, z, y + (dy / len) * offset];
    };
    for (let i = 1; i < levels.length; i++) {
      const pa = point(a, lowA, levels[i - 1]!),
        pb = point(b, lowB, levels[i - 1]!);
      const qa = point(a, lowA, levels[i]!),
        qb = point(b, lowB, levels[i]!);
      triangle(pa, qa, qb);
      triangle(pa, qb, pb);
    }
  };
  // Return both elevations at one shared, analytically solved cliff edge.
  const boundary = (a: Sample, b: Sample, high: number): [Point, Point] => {
    const hp = a.layer === high ? a : b,
      lp = a.layer === high ? b : a;
    let inside = hp.p,
      outside = lp.p;
    // Broken cells use their new collision contour; intact rock keeps the exact
    // angled slab outline instead of quantising it to the simulation grid.
    for (let step = 0; step < 12; step++) {
      const x = (inside[0] + outside[0]) / 2,
        y = (inside[2] + outside[2]) / 2;
      const h = high < 0 ? 0 : g.layers[high]!.at(x, y);
      const q =
        Math.max(0, Math.min(n - 1, Math.floor((y + half) / cell))) * n +
        Math.max(0, Math.min(n - 1, Math.floor((x + half) / cell)));
      const chunk = high < 0 ? -1 : g.layers[high]!.chunk[q]!;
      const broken = chunk >= 0 && g.chunks[chunk]!.broken;
      if (!broken && Number.isFinite(h) && h > lp.p[1] + 0.6) inside = [x, h, y];
      else outside = [x, lp.p[1], y];
    }
    const x = inside[0],
      y = inside[2];
    const h = height(high, x, y, hp.p[1]);
    const dx = field(x - cell * 2, y) - field(x + cell * 2, y),
      dy = field(x, y - cell * 2) - field(x, y + cell * 2);
    const len = Math.hypot(dx, dy) || 1;
    const cap = sculpted ? cliffLip(x, y, h) : { projection: 0, drop: 0 };
    return [
      [x + (dx / len) * cap.projection, h - cap.drop, y + (dy / len) * cap.projection],
      [x, height(lp.layer, x, y, lp.p[1]), y],
    ];
  };
  const surface = (a: Sample, b: Sample, c: Sample, depth = 0) => {
    const samples = [a, b, c];
    const low = Math.min(a.p[1], b.p[1], c.p[1]),
      highZ = Math.max(a.p[1], b.p[1], c.p[1]);
    const layers = new Set(samples.map((s) => s.layer));
    if (layers.size === 1 || highZ - low < 1.1) {
      triangle(a.p, b.p, c.p);
      return;
    }
    if (layers.size === 3) {
      // Three formations meet at one junction. Share a centre and solve each
      // two-material wedge; recursion is bounded at the unusual tiny junctions.
      if (depth > 0) {
        triangle(a.p, b.p, c.p);
        return;
      }
      const x = (a.p[0] + b.p[0] + c.p[0]) / 3,
        y = (a.p[2] + b.p[2] + c.p[2]) / 3;
      let centre: Sample = { p: [x, 0, y], layer: -1 };
      for (const s of samples) {
        const h = height(s.layer, x, y, -Infinity);
        if (h > centre.p[1]) centre = { p: [x, h, y], layer: s.layer };
      }
      surface(a, b, centre, 1);
      surface(b, c, centre, 1);
      surface(c, a, centre, 1);
      return;
    }
    const high = samples.reduce((a, b) => (a.p[1] > b.p[1] ? a : b)).layer;
    const upper: Point[] = [],
      lower: Point[] = [],
      edges: [Point, Point][] = [];
    for (let i = 0; i < 3; i++) {
      const s = samples[i]!,
        next = samples[(i + 1) % 3]!;
      (s.layer === high ? upper : lower).push(s.p);
      if ((s.layer === high) !== (next.layer === high)) {
        const edge = boundary(s, next, high);
        upper.push(edge[0]);
        lower.push(edge[1]);
        edges.push(edge);
      }
    }
    polygon(upper);
    polygon(lower);
    if (edges.length === 2) wall(edges[0]![0], edges[1]![0], edges[0]![1], edges[1]![1]);
  };
  for (let j = -1; j < n; j++)
    for (let i = -1; i < n; i++) {
      const a = sample(i, j),
        b = sample(i + 1, j),
        c = sample(i + 1, j + 1),
        d = sample(i, j + 1);
      surface(a, d, b);
      surface(b, d, c);
    }
  return new Float32Array(out);
}
