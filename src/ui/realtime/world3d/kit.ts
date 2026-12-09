// R5.10.1, the canyon kit drawn (plan.md; docs/mockups/r5-10-1-kit-study.md): the canyon's cliffs built from a small
// kit of authored pieces set by rules along the layout the rules snapped to the kit's grid (core/realtime/kit.ts), as
// Torchlight, Path of Exile and Diablo IV build theirs. Since the rules' heights come from the same grid, a wall is
// drawn on the cell edge a body stops at.
//
// The rules, per edge between two tiers: the edge is walked in runs; each run takes wall modules two cells wide,
// stacked to the drop (a two-tier piece for a deep drop now and then), stones at their feet; at a run's end a chunk
// for an outer corner or a buttress for an inner one; a stub one cell wide takes an end cap instead. Each kit cell's
// top is a flat quad at its tier, and a mesa's blocks props whole, cracked or rubble as the
// rules' chunks stand. Every roll is the layout's own (the kit's salt and the cell), so a layout is always dressed
// the same. All of it goes through the look's rock material (look.ts), merged a sector a mesh.
import * as THREE from 'three';
import { markEdges } from './edges.ts';
import { rtWear, type RtGround } from '../../../core/realtime/ground.ts';
import type { RtKit } from '../../../core/realtime/kit.ts';
import { dressKit, type RtDressPut } from '../../../core/realtime/dress.ts';
import type { RtDressLayer } from '../../../content/realtimeDress.ts';
import { CANYON_KIT, type RtKitPieces } from '../../../content/realtimeKit.ts';
import { RT_KIT } from '../../../content/realtimeGround.ts';
import { CARDS } from './world.ts';

/**
 * A piece of the kit: its corners (flat, three a triangle), their normals, its size (x across, y up, z deep), how far
 * its face comes forward of its pivot (+z, toward the low side), and how far it reaches to each side (x).
 */
export interface Piece {
  pos: Float32Array;
  nor: Float32Array;
  w: number;
  h: number;
  d: number;
  front: number;
  left: number;
  right: number;
}

/** Loads a kit's pieces (glTF geometry, the look paints them), once. */
const loaded = new Map<string, Promise<Map<string, Piece>>>();
export function loadKit(kit: RtKitPieces = CANYON_KIT): Promise<Map<string, Piece>> {
  let got = loaded.get(kit.dir);
  if (!got) {
    const names = new Set([
      ...kit.wall,
      ...kit.tall,
      ...kit.outer,
      ...kit.inner,
      ...kit.cap,
      ...kit.lip,
      ...kit.boulder,
      ...kit.mesa,
      ...kit.cracked,
      ...kit.rubble,
    ]);
    got = Promise.all(
      [...names].map(async (n) => [n, await loadPiece(`${import.meta.env.BASE_URL}${kit.dir}${n}.gltf`)] as const),
    ).then((list) => new Map(list));
    loaded.set(kit.dir, got);
  }
  return got;
}

/** Loads named pieces from a folder under the site's base (the look study's Tripo set pieces, `&tripo`). */
export async function loadPieces(dir: string, names: readonly string[]): Promise<Map<string, Piece>> {
  const list = await Promise.all(names.map(async (n) => [n, await loadPiece(`${import.meta.env.BASE_URL}${dir}${n}.gltf`)] as const));
  return new Map(list);
}

async function loadPiece(url: string): Promise<Piece> {
  type Gltf = {
    buffers: { uri: string }[];
    bufferViews: { byteOffset?: number }[];
    accessors: { bufferView: number; byteOffset?: number; count: number; componentType: number }[];
    meshes: { primitives: { attributes: { POSITION: number; NORMAL?: number }; indices: number }[] }[];
  };
  const g = (await (await fetch(url)).json()) as Gltf;
  const bin = await (await fetch(new URL(g.buffers[0]!.uri, new URL(url, location.href)))).arrayBuffer();
  const prim = g.meshes[0]!.primitives[0]!;
  const view = (i: number) => {
    const a = g.accessors[i]!;
    return { at: (g.bufferViews[a.bufferView]!.byteOffset ?? 0) + (a.byteOffset ?? 0), a };
  };
  const pv = view(prim.attributes.POSITION);
  const pos = new Float32Array(bin, pv.at, pv.a.count * 3).slice();
  const iv = view(prim.indices);
  const src =
    iv.a.componentType === 5125 ? new Uint32Array(bin, iv.at, iv.a.count) : new Uint16Array(bin, iv.at, iv.a.count);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(src), 1));
  // (a piece that brings its own normals keeps them: the look study's rounded columns, smooth with sharp crowns)
  if (prim.attributes.NORMAL !== undefined) {
    const nv = view(prim.attributes.NORMAL);
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bin, nv.at, nv.a.count * 3).slice(), 3));
  }
  // one vertex per corner and flat normals: the chiselled facets are the point
  const flat = geo.toNonIndexed();
  if (prim.attributes.NORMAL === undefined) flat.computeVertexNormals();
  const box = new THREE.Box3().setFromArray(pos);
  const size = box.getSize(new THREE.Vector3());
  return {
    front: box.max.z,
    left: -box.min.x,
    right: box.max.x,
    pos: flat.getAttribute('position').array as Float32Array,
    nor: flat.getAttribute('normal').array as Float32Array,
    w: size.x,
    h: size.y,
    d: size.z,
  };
}

/** A seeded number in 0 to 1 for the layout's salt and a few integers. */
function hash(salt: number, a: number, b: number, c = 0): number {
  let h = Math.imul(a ^ salt, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const pick = <T,>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;

/** The strata's tints (rockGround.ts's palette): what stands takes a stratum's by its absolute height. */
const STRATA: [number, number, number][] = [
  [0.63, 0.41, 0.26],
  [0.67, 0.47, 0.29],
  [0.69, 0.52, 0.36],
  [0.57, 0.41, 0.3],
  [0.65, 0.44, 0.28],
  [0.6, 0.45, 0.35],
];
/** The tops' tint by height: the low ground cooler, the raised warmer. */
export const topTone = (h: number): [number, number, number] => {
  const t = Math.min(1, Math.max(0, h / 12));
  return [0.6 + 0.4 * t, 0.63 + 0.37 * t, 0.74 + 0.26 * t];
};

/**
 * Where the most forward rock of a piece stands against its wall line, toward the low side (metres; negative is behind
 * it). The rules stop a body's edge on the line, so no rock comes forward of it (Jan: "also clipping"): a piece is set
 * back by its own `front`, and its random jut only ever goes back. The figure leans into its way (its stance, up to
 * 0.4 m at a sprint) and holds its sword out (Jan: "it can clip when its UP against some rocks"), so the faces stand
 * a little behind the line, the foot stones in the strip between.
 */
const FACE = -0.3;
/** The most a wall module is set back at random (metres). */
const SETBACK = 0.25;
/** Cells a wall module covers. */
const MODULE = 2;
/** How far a piece reaches from its pivot on any side (a block turned any quarter stays inside its square). */
const reach = (p: Piece | undefined) => (p ? Math.max(p.left, p.right, p.front, p.d - p.front, 0.5) : 2);
/**
 * The tops' roll, for the eye only (the rules keep them flat): quads a cell is cut into on a side, the noise's size
 * (metres), how low and high it goes (metres, mostly dips), and how far from a wall or block it fades in.
 */
const RELIEF = { sub: 2, size: 5, low: -0.3, high: 0.1, fade: 1.6 };
/** The most a piece of dressing is stretched off its own proportions (R5.10.12). */
const STRETCH = 1.4;
/** Metres a sector of merged geometry is on a side (culled whole). */
const SECTOR = 32;

/** Geometry being gathered: corners, normals, tints and the look's cues. */
export class Buf {
  p: number[] = [];
  n: number[] = [];
  c: number[] = [];
  q: number[] = [];
  mesh(material: THREE.Material): THREE.Mesh | null {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('cue', new THREE.Float32BufferAttribute(this.q, 4));
    g.computeBoundingSphere();
    // (the clay's lines along the sharp edges, R5.10.7's styles: edges.ts)
    if (material.userData.edges) markEdges(g);
    const m = new THREE.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  }
}

/**
 * Sets a piece into a buffer turned to face `yaw` (0 faces south, +y), scaled by s (across, up, deep), its pivot at
 * (x, y, base), with the painter's cues: what faces up takes the ground's tint by height, what stands the strata's,
 * a cool foot, and a warm lip on a topmost piece (`lip`). The kit's and the hybrid's (hybrid.ts) pieces alike.
 */
export function putPiece(b: Buf, p: Piece, x: number, y: number, base: number, yaw: number, s: [number, number, number], lip: boolean) {
  const m = new THREE.Matrix4()
    .makeTranslation(x, base, y)
    .multiply(new THREE.Matrix4().makeRotationY(yaw))
    .multiply(new THREE.Matrix4().makeScale(...s));
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const v = new THREE.Vector3();
  const top = base + p.h * s[1];
  // (a mirrored piece's triangles wound the other way, so their fronts still face out)
  const mirrored = s[0] * s[1] * s[2] < 0;
  for (let o = 0; o < p.pos.length; o += 3) {
    const corner = (o / 3) % 3;
    const i = mirrored && corner ? o + (corner === 1 ? 3 : -3) : o;
    v.set(p.pos[i]!, p.pos[i + 1]!, p.pos[i + 2]!).applyMatrix4(m);
    b.p.push(v.x, v.y, v.z);
    const wy = v.y;
    v.set(p.nor[i]!, p.nor[i + 1]!, p.nor[i + 2]!).applyMatrix3(nm).normalize();
    b.n.push(v.x, v.y, v.z);
    // the painter's cues: a cool foot, a warm lip on the topmost piece; what faces up takes the painted ground
    const t = (wy - base) / Math.max(0.1, top - base);
    const foot = 1 - THREE.MathUtils.smoothstep(t, 0, 0.3);
    const lp = lip ? THREE.MathUtils.smoothstep(t, 0.75, 1) : 0;
    const up = v.y > 0.6;
    const tone = up ? topTone(wy) : STRATA[Math.floor(hash(11, Math.floor(wy / 1.1), 6) * STRATA.length)]!;
    b.c.push(tone[0] * (1 - 0.3 * foot + 0.08 * lp), tone[1] * (1 - 0.28 * foot + 0.04 * lp), tone[2] * (1 - 0.16 * foot - 0.02 * lp));
    if (up) b.q.push(0, 0, lp * 0.4, 0);
    else b.q.push(lp * 0.5, foot, 0, 1);
  }
}

export class Kit3d {
  readonly group = new THREE.Group();
  private readonly statics = new THREE.Group();
  private readonly props = new THREE.Group();
  private readonly kit: RtKit;
  /** How many of the rules' changed chunks the props are drawn up to. */
  private seen = -1;
  /** The dressing for the scene's painted cards, as R5.7's rock has it (x, y, z, kind, size, five a card): tufts on
   *  the lips (kind 0), scrub at the walls' feet (1), and a few on the tops (2). */
  dress = new Float32Array(0);
  /** Pieces set, and triangles drawn (for the readout). */
  placed = 0;
  /** Pieces of dressing set (R5.10.12), of `placed`. */
  dressed = 0;
  tris = 0;

  constructor(
    private readonly g: RtGround,
    private readonly material: THREE.Material,
    private readonly pieces: Map<string, Piece>,
    private readonly set: RtKitPieces = CANYON_KIT,
    grid = false,
    /** R5.10.12: the terrain kind's dressing layers (content/realtimeDress.ts), placed by core/realtime/dress.ts. */
    private readonly dressing: readonly RtDressLayer[] = [],
  ) {
    this.kit = g.kit!;
    this.group.add(this.statics, this.props);
    this.build();
    this.sync();
    if (grid) this.group.add(this.gridBand());
  }

  // ── placing ───────────────────────────────────────────────────────────────────────────────────────────────────

  private bufs = new Map<string, Buf>();
  private buf(x: number, y: number): Buf {
    const id = `${Math.floor(x / SECTOR)},${Math.floor(y / SECTOR)}`;
    let b = this.bufs.get(id);
    if (!b) this.bufs.set(id, (b = new Buf()));
    return b;
  }

  /** Sets a piece turned to face `yaw` (0 faces south, +y), scaled by s (across, up, deep), its pivot at (x, y, base). */
  private put(b: Buf, name: string, x: number, y: number, base: number, yaw: number, s: [number, number, number], lip: boolean) {
    const p = this.pieces.get(name);
    if (!p) return;
    putPiece(b, p, x, y, base, yaw, s, lip);
    this.placed++;
  }

  /** A piece of dressing (core/realtime/dress.ts): stretched to its rolled size, its own middle on its (x, y). */
  private putDress(d: RtDressPut) {
    const p = this.pieces.get(d.piece);
    if (!p) return;
    // (stretched to its rolled size, but never more than STRETCH off its own shape: a stack pulled tall reads as a pole)
    // (the view's own blocks are a unit box, made to be stretched)
    const k = d.piece.startsWith('block:') ? Infinity : STRETCH;
    const sy = d.h / Math.max(0.05, p.h);
    const sx = THREE.MathUtils.clamp(d.w / Math.max(0.05, p.w), sy / k, sy * k);
    const sz = THREE.MathUtils.clamp(d.d / Math.max(0.05, p.d), sy / k, sy * k);
    // (its middle's offset from its pivot, turned with it: a turn by yaw takes (x, z) to (x c + z s, z c - x s))
    const mx = ((p.right - p.left) / 2) * sx;
    const mz = (p.front - p.d / 2) * sz;
    const c = Math.cos(d.yaw);
    const s = Math.sin(d.yaw);
    this.put(this.buf(d.x, d.y), d.piece, d.x - (mx * c + mz * s), d.y - (mz * c - mx * s), d.z, d.yaw, [sx, sy, sz], true);
    this.dressed++;
  }

  /**
   * How a top rolls at (x, y), for the eye only: a broad value noise, mostly dips (so feet rarely sink into it), fading
   * to nothing within RELIEF.fade of any cell of another height or a block (so walls, lips and blocks meet it clean).
   */
  private relief(x: number, y: number, tier: number): number {
    const k = this.kit;
    const { n, cell: C } = k;
    const own = (c: number) => (k.blockOf[c]! >= 0 ? -1 : k.tiers[c]!);
    const ci = Math.floor((x + k.half) / C);
    const cj = Math.floor((y + k.half) / C);
    let near = RELIEF.fade;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const i = ci + a;
        const j = cj + b;
        if (i < 0 || j < 0 || i >= n || j >= n || own(j * n + i) === tier) continue;
        const x0 = -k.half + i * C;
        const y0 = -k.half + j * C;
        const dx = Math.max(x0 - x, 0, x - x0 - C);
        const dy = Math.max(y0 - y, 0, y - y0 - C);
        near = Math.min(near, Math.hypot(dx, dy));
      }
    if (near <= 0) return 0;
    const fx = x / RELIEF.size;
    const fy = y / RELIEF.size;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const sx = (fx - ix) * (fx - ix) * (3 - 2 * (fx - ix));
    const sy = (fy - iy) * (fy - iy) * (3 - 2 * (fy - iy));
    const v = (a: number, b: number) => hash(k.salt, ix + a, iy + b, 300);
    const noise = (v(0, 0) * (1 - sx) + v(1, 0) * sx) * (1 - sy) + (v(0, 1) * (1 - sx) + v(1, 1) * sx) * sy;
    const t = Math.min(1, near / RELIEF.fade);
    return (RELIEF.low + (RELIEF.high - RELIEF.low) * noise) * t * t * (3 - 2 * t);
  }

  /** A cell's top: a small patch of RELIEF.sub × RELIEF.sub quads at its tier, rolling by relief(). */
  private top(i: number, j: number) {
    const k = this.kit;
    const { n, cell: C, tier: T } = k;
    const c = j * n + i;
    const tier = k.blockOf[c]! >= 0 ? -1 : k.tiers[c]!;
    const h = k.tiers[c]! * T;
    const x0 = -k.half + i * C;
    const y0 = -k.half + j * C;
    const b = this.buf(x0, y0);
    const N = RELIEF.sub;
    // (take B: a top stops short of each drop by the set's inset, so the pieces' crowns make the edge)
    const inset = this.set.topInset ?? 0;
    const lowAt = (a: number, b: number) => {
      const ii = i + a;
      const jj = j + b;
      return inset > 0 && ii >= 0 && jj >= 0 && ii < n && jj < n && k.tiers[jj * n + ii]! < k.tiers[c]! && k.blockOf[c]! < 0;
    };
    const xa = x0 + (lowAt(-1, 0) ? inset : 0);
    const xb = x0 + C - (lowAt(1, 0) ? inset : 0);
    const ya = y0 + (lowAt(0, -1) ? inset : 0);
    const yb = y0 + C - (lowAt(0, 1) ? inset : 0);
    const tone = topTone(h);
    const e = 0.2;
    const at = (x: number, y: number) => h + this.relief(x, y, tier);
    const corner = (x: number, y: number) => {
      const z = at(x, y);
      const nx = at(x - e, y) - at(x + e, y);
      const ny = at(x, y - e) - at(x, y + e);
      const l = Math.hypot(nx, 2 * e, ny);
      b.p.push(x, z, y);
      b.n.push(nx / l, (2 * e) / l, ny / l);
      b.c.push(...tone);
      b.q.push(0, 0, 0, 0);
    };
    const sx = (xb - xa) / N;
    const sy = (yb - ya) / N;
    for (let v = 0; v < N; v++)
      for (let u = 0; u < N; u++) {
        const ax = xa + u * sx;
        const ay = ya + v * sy;
        corner(ax, ay);
        corner(ax, ay + sy);
        corner(ax + sx, ay);
        corner(ax + sx, ay);
        corner(ax, ay + sy);
        corner(ax + sx, ay + sy);
      }
  }

  /** A flat quad of top, x0..x1 by y0..y1 at height h. */
  private quad(b: Buf, x0: number, y0: number, x1: number, y1: number, h: number) {
    const tone = topTone(h);
    for (const [x, y] of [
      [x0, y0],
      [x0, y1],
      [x1, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ] as const) {
      b.p.push(x, h, y);
      b.n.push(0, 1, 0);
      b.c.push(...tone);
      b.q.push(0, 0, 0, 0);
    }
  }

  private build() {
    const k = this.kit;
    const { n, cell: C, tier: T, salt } = k;
    const S = this.set;
    const X0 = -k.half;
    const tierAt = (i: number, j: number) => k.tiers[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))]!;
    const inGrid = (i: number, j: number) => i >= 0 && j >= 0 && i < n && j < n;
    const corners = new Set<string>();
    const STEPS: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [di, dj] of STEPS) {
      const yaw = Math.atan2(di, dj);
      const [ax, ay] = dj !== 0 ? [1, 0] : [0, 1];
      const dir = (di + 1) * 3 + dj + 1;
      for (let L = 0; L < n; L++) {
        const cellOf = (q: number) => (dj !== 0 ? [q, L] : [L, q]) as [number, number];
        const drop = (q: number) => {
          if (q < 0 || q >= n) return 0;
          const [i, j] = cellOf(q);
          if (!inGrid(i + di, j + dj)) return 0;
          // (a set piece's cells are its own rock: no kit walls on them)
          if (k.setOf[j * n + i]! >= 0) return 0;
          return tierAt(i, j) - tierAt(i + di, j + dj);
        };
        let s = 0;
        while (s < n) {
          if (drop(s) <= 0) {
            s++;
            continue;
          }
          let e = s;
          while (e < n && drop(e) > 0) e++;
          // the run's wall line in metres, on the cells' edge toward the low side
          const [ia, ja] = cellOf(s);
          const lx = X0 + (ia + 0.5 + di * 0.5) * C - ax * C * 0.5;
          const ly = X0 + (ja + 0.5 + dj * 0.5) * C - ay * C * 0.5;
          const at = (u: number): [number, number] => [lx + ax * u * C, ly + ay * u * C];
          /** How far back of the line a piece's pivot goes, so its face stands at FACE. */
          const fit = (p: Piece | undefined, depth = 1) => FACE - (p?.front ?? 0) * depth;
          const b = this.buf(lx, ly);
          // what each end of the run is: an outer corner where the high ground ends, an inner one where it turns
          const end = (q: number, beyond: number) => {
            const [ci, cj] = cellOf(q);
            const [bi, bj] = cellOf(Math.max(0, Math.min(n - 1, beyond)));
            return beyond < 0 || beyond >= n || tierAt(bi, bj) < tierAt(ci, cj) ? 'outer' : 'inner';
          };
          const ends = [end(s, s - 1), end(e - 1, e)] as const;
          if (e - s === 1 && ends[0] === 'outer' && ends[1] === 'outer') {
            // a stub one cell wide: an end cap, stacked to the drop
            const [ci, cj] = cellOf(s);
            const lo = tierAt(ci + di, cj + dj) * T;
            const d = drop(s);
            const name = pick(S.cap, hash(salt, dir, L * n + s, 3));
            const cap = this.pieces.get(name);
            // (as wide as its cell, never past it onto the open ground either side)
            const across = Math.min(1, C / Math.max(0.1, 2 * Math.max(cap?.left ?? 1, cap?.right ?? 1)));
            const back = fit(cap);
            const [px, py] = at(0.5);
            for (let t = 0; t < d; t++)
              this.put(b, name, px + di * back, py + dj * back, lo + t * T, yaw, [across, (T - 0.04) / (cap?.h ?? T), 1], t === d - 1);
            corners.add(`${dir}:${L}:${s}`);
            s = e;
            continue;
          }
          // wall modules of MODULE cells; the last pulled back to end with the run
          for (let u = 0; u < e - s; u += MODULE) {
            const mid = e - s < MODULE ? (e - s) / 2 : Math.min(u + MODULE / 2, e - s - MODULE / 2);
            const q = s + Math.min(e - s - 1, Math.floor(mid));
            // the module spans the whole drop under it: from the lowest foot to the highest top of its cells
            let loT = Infinity;
            let hiT = -Infinity;
            for (let c = Math.floor(mid - MODULE / 2); c < Math.ceil(mid + MODULE / 2); c++) {
              const cq = s + Math.max(0, Math.min(e - s - 1, c));
              const [ci, cj] = cellOf(cq);
              loT = Math.min(loT, tierAt(ci + di, cj + dj));
              hiT = Math.max(hiT, tierAt(ci, cj));
            }
            const lo = loT * T;
            const d = hiT - loT;
            const [px, py] = at(mid);
            const key = (L * n + q) * 16 + dir;
            // (a module at a run's end ends with it; one inside may run a little wider over its neighbours)
            const slot = Math.min(MODULE, e - s) * C;
            const inner = u > 0 && u + MODULE < e - s;
            const sxOf = (p: Piece | undefined) => (slot / (p?.w ?? slot)) * (inner ? 1 + 0.12 * hash(salt, key, 30) : 1);
            for (let t = 0; t < d; ) {
              const twoTiers = d - t >= 2 && S.tall.length > 0 && hash(salt, key, t + 50) < S.tallOdds;
              const name = twoTiers ? pick(S.tall, hash(salt, key, t + 51)) : pick(S.wall, hash(salt, key, t * 7 + 1));
              const piece = this.pieces.get(name);
              const high = (twoTiers ? 2 : 1) * T;
              const jut = fit(piece) - hash(salt, key, t + 20) * SETBACK;
              const flip = hash(salt, key, t + 35) < 0.5 ? 1 : -1;
              const sy = (high - 0.06 - 0.1 * hash(salt, key, t + 45)) / (piece?.h ?? high);
              const last = t + (twoTiers ? 2 : 1) >= d;
              this.put(b, name, px + di * jut, py + dj * jut, lo + t * T, yaw, [sxOf(piece) * flip, sy, 1], last);
              t += twoTiers ? 2 : 1;
            }
            // its crown: low worn slabs along the top edge, lapping back over the top
            if (S.lip.length && d > 0) {
              const name = pick(S.lip, hash(salt, key, 80));
              const lip = this.pieces.get(name);
              const back = fit(lip) - hash(salt, key, 81) * 0.1;
              const flip = hash(salt, key, 82) < 0.5 ? 1 : -1;
              this.put(b, name, px + di * back, py + dj * back, lo + d * T - 0.04, yaw, [sxOf(lip) * flip, 1, 1], true);
            }
            // stones at its foot, small and close in, so a body standing at the wall stands among them, not in them
            for (let r = 0; r < 2; r++) {
              if (hash(salt, key, 60 + r) > S.rubbleOdds) continue;
              const sz = 0.35 + 0.35 * hash(salt, key, 61 + r);
              const off = FACE + 0.05 + 0.1 * hash(salt, key, 62 + r);
              const slide = (hash(salt, key, 63 + r) - 0.5) * MODULE * C;
              this.put(b, pick(S.boulder, hash(salt, key, 64 + r)), px + di * off + ax * slide, py + dj * off + ay * slide, lo - 0.1, hash(salt, key, 65 + r) * 6.28, [sz, sz, sz], false);
            }
          }
          // a corner piece at each end, once for each corner point (two runs meet at it)
          ([
            [0, s, ends[0], 1],
            [e - s, e - 1, ends[1], -1],
          ] as const).forEach(([u, q, kind, inward]) => {
            const [ci, cj] = cellOf(q);
            const lo = tierAt(ci + di, cj + dj) * T;
            const [px, py] = at(u);
            const id = `${Math.round(px * 2)},${Math.round(py * 2)},${lo}`;
            if (corners.has(id)) return;
            corners.add(id);
            const d = drop(q);
            const names = kind === 'outer' ? S.outer : S.inner;
            for (let t = 0; t < d; t++) {
              const name = pick(names, hash(salt, L * n + q, dir, 99 + t));
              const piece = this.pieces.get(name);
              const back = fit(piece);
              // an outer corner's chunk sits inside the corner: its side ends on the other wall's line, which runs
              // through the corner point (an inner one's other half stands in the high ground, so it stays centred)
              const side = kind === 'outer' ? inward * (Math.max(piece?.left ?? 0, piece?.right ?? 0) - FACE) : 0;
              this.put(b, name, px + di * back + ax * side, py + dj * back + ay * side, lo + t * T, yaw, [1, (T - 0.03) / (piece?.h ?? T), 1], t === d - 1);
            }
          });
          s = e;
        }
      }
    }

    // R5.10.12: the dressing's rock along the cliffs, by its layers' rules
    for (const p of dressKit(k, this.dressing)) this.putDress(p);

    // the dressing: a tuft at a lip now and then, scrub at a wall's foot, a few on the tops
    const dress: number[] = [];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const c = j * n + i;
        if (k.blockOf[c]! >= 0 || k.setOf[c]! >= 0) continue;
        const h = k.tiers[c]! * T;
        const cx = X0 + (i + 0.5) * C;
        const cy = X0 + (j + 0.5) * C;
        for (const [di, dj] of STEPS) {
          if (!inGrid(i + di, j + dj)) continue;
          const o = k.tiers[(j + dj) * n + i + di]! * T;
          const r = hash(salt, c, di * 3 + dj, 70);
          const along = (hash(salt, c, di * 3 + dj, 71) - 0.5) * C * 0.8;
          if (o < h && r < 0.3) dress.push(cx + di * C * 0.38 + dj * along, cy + dj * C * 0.38 + di * along, h, 0, 0.6 + 0.5 * hash(salt, c, 72));
          // (at a wall's foot: in the strip between the line a body stops at and the face, so none stands where a
          // fighter does)
          else if (o > h && r < 0.16) dress.push(cx + di * (C / 2 - FACE / 2) + dj * along, cy + dj * (C / 2 - FACE / 2) + di * along, h, 1, 0.7 + 0.6 * hash(salt, c, 73));
        }
        if (hash(salt, c, 74) < 0.05) dress.push(cx + (hash(salt, c, 75) - 0.5) * C, cy + (hash(salt, c, 76) - 0.5) * C, h, 2, 0.5 + 0.5 * hash(salt, c, 77));
      }
    this.dress = Float32Array.from(dress);

    // the tops: each cell a patch at its tier, rolling a little (for the eye only: the rules keep it flat), held flat
    // near its walls and blocks so the pieces meet it clean; and a floor under all of it, a little low, so a gap
    // between pieces shows ground, never sky
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) if (k.setOf[j * n + i]! < 0) this.top(i, j);
    this.drawSets(this.buf(0, 0));
    this.quad(this.buf(0, 0), X0, X0, -X0, -X0, -0.3);

    for (const b of this.bufs.values()) {
      const m = b.mesh(this.material);
      if (m) {
        this.statics.add(m);
        this.tris += b.p.length / 9;
      }
    }
    this.bufs.clear();
  }

  /**
   * The set pieces where the rules stood them (core/realtime/kit.ts standSets; Jan's Tripo buttes and terraces):
   * each drawn at its true size centred on its square, its foot sunk a little into the floor. Their cells take no
   * walls or tops of the kit's own (build()), and the rules' rock there is the piece's stamped footprint.
   */
  private drawSets(b: Buf) {
    const k = this.kit;
    for (const set of k.sets) {
      const x = -k.half + (set.i + set.cells / 2) * k.cell;
      const y = -k.half + (set.j + set.cells / 2) * k.cell;
      this.put(b, set.name, x, y, -0.15, 0, [1, 1, 1], true);
    }
  }

  /** Brings the mesas' blocks up to the rules': whole, cracked once worn, rubble once broken. */
  sync() {
    const g = this.g;
    if (this.seen === g.changed.length) return;
    this.seen = g.changed.length;
    for (const o of this.props.children) (o as THREE.Mesh).geometry.dispose();
    this.props.clear();
    const k = this.kit;
    const S = this.set;
    const T = k.tier;
    const b = new Buf();
    for (const block of k.blocks) {
      const x = -k.half + (block.i + 1) * k.cell;
      const y = -k.half + (block.j + 1) * k.cell;
      // as high as the rules stand it now (a level above a broken one stands while the rules keep it)
      const cell = Math.floor((y + g.half) / g.cell) * g.n + Math.floor((x + g.half) / g.cell);
      const standing = block.chunks.includes(g.top[cell]!) ? Math.round(g.heights[cell]! / T) : 0;
      for (let l = 0; l < standing; l++) {
        const c = g.chunks[block.chunks[l]!]!;
        // (a level the rules keep standing over a broken one shows cracked)
        const worn = rtWear(c) > 0 || c.broken;
        const name = worn ? pick(S.cracked, hash(k.salt, block.i, block.j, l + 3)) : pick(S.mesa, hash(k.salt, block.i, block.j, l));
        const p = this.pieces.get(name);
        const turn = Math.floor(hash(k.salt, block.i, block.j, l + 9) * 4) * (Math.PI / 2);
        const across = (RT_KIT.block * k.cell) / 2 / reach(p);
        this.put(b, name, x, y, l * T, turn + (hash(k.salt, block.i, l, 13) - 0.5) * 0.1, [across, (T - 0.02) / (p?.h ?? T), across], l === standing - 1);
      }
      if (block.chunks.some((id) => g.chunks[id]!.broken)) {
        const name = pick(S.rubble, hash(k.salt, block.i, block.j, 17));
        const p = this.pieces.get(name);
        const across = (RT_KIT.block * k.cell) / 2 / reach(p);
        this.put(b, name, x, y, standing * T, hash(k.salt, block.i, block.j, 19) * 6.28, [across, 1, across], false);
      }
    }
    const m = b.mesh(this.material);
    if (m) this.props.add(m);
  }

  /** `&kitgrid`: where the rules stop a body, drawn over all: a red band on the low side of every wall line. */
  private gridBand(): THREE.Mesh {
    const k = this.kit;
    const { n, cell: C, tier: T } = k;
    const pts: number[] = [];
    const H = (c: number) => (k.blockOf[c]! >= 0 ? T : k.tiers[c]! * T);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        for (const [di, dj] of [
          [1, 0],
          [0, 1],
        ] as const) {
          if (i + di >= n || j + dj >= n) continue;
          const a = H(j * n + i);
          const b = H((j + dj) * n + i + di);
          if (!(Math.abs(a - b) > 0.6)) continue;
          // the edge, and the side it is low on
          const ex = -k.half + (i + 1) * C;
          const ey = -k.half + (j + 1) * C;
          const [x0, y0, x1, y1] = di ? [ex, ey - C, ex, ey] : [ex - C, ey, ex, ey];
          const lo = Math.min(a, b) + 0.05;
          const s = a < b ? -1 : 1;
          const [ox, oy] = [di * s * 0.25, dj * s * 0.25];
          pts.push(x0, lo, y0, x1, lo, y1, x0 + ox, lo, y0 + oy, x0 + ox, lo, y0 + oy, x1, lo, y1, x1 + ox, lo, y1 + oy);
        }
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const band = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: 0xff3a2a, depthTest: false, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    band.renderOrder = 10;
    band.layers.set(CARDS);
    return band;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }
}
