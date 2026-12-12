// R5.10, the ground's models drawn (plan.md): glTF pieces loaded as geometry (the look paints them), and set into
// merged buffers with the painter's cues, turned and scaled as the rules placed them. Made for R5.10.1's tier kit
// (gone in R5.10.16); the hybrid ground (hybrid.ts) draws every model through it.
import * as THREE from 'three';
import { markEdges } from './edges.ts';

/**
 * A model: its corners (flat, three a triangle), their normals, its size (x across, y up, z deep), how far its face
 * comes forward of its pivot (+z), and how far it reaches to each side (x).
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

/** Loads named pieces from a folder under the site's base. */
export async function loadPieces(
  dir: string,
  names: readonly string[],
): Promise<Map<string, Piece>> {
  const list = await Promise.all(
    names.map(
      async (n) => [n, await loadPiece(`${import.meta.env.BASE_URL}${dir}${n}.gltf`)] as const,
    ),
  );
  return new Map(list);
}

async function loadPiece(url: string): Promise<Piece> {
  type Gltf = {
    buffers: { uri: string }[];
    bufferViews: { byteOffset?: number }[];
    accessors: { bufferView: number; byteOffset?: number; count: number; componentType: number }[];
    meshes: {
      primitives: { attributes: { POSITION: number; NORMAL?: number }; indices: number }[];
    }[];
  };
  const g = (await (await fetch(url)).json()) as Gltf;
  const bin = await (
    await fetch(new URL(g.buffers[0]!.uri, new URL(url, location.href)))
  ).arrayBuffer();
  const prim = g.meshes[0]!.primitives[0]!;
  const view = (i: number) => {
    const a = g.accessors[i]!;
    return { at: (g.bufferViews[a.bufferView]!.byteOffset ?? 0) + (a.byteOffset ?? 0), a };
  };
  const pv = view(prim.attributes.POSITION);
  const pos = new Float32Array(bin, pv.at, pv.a.count * 3).slice();
  const iv = view(prim.indices);
  const src =
    iv.a.componentType === 5125
      ? new Uint32Array(bin, iv.at, iv.a.count)
      : new Uint16Array(bin, iv.at, iv.a.count);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(src), 1));
  // (a piece that brings its own normals keeps them: the look study's rounded columns, smooth with sharp crowns)
  if (prim.attributes.NORMAL !== undefined) {
    const nv = view(prim.attributes.NORMAL);
    geo.setAttribute(
      'normal',
      new THREE.BufferAttribute(new Float32Array(bin, nv.at, nv.a.count * 3).slice(), 3),
    );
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

/**
 * 2026-12-11, zoomed out: the plainer models drawn far out. A model of at least `from` triangles (the scanned buttes
 * and terraces, 11,000 to 35,000 each) is simplified by vertex clustering, the oldest of the fast ways to make a far
 * model (Rossignac and Borrel): its corners snapped to a grid of `across` cells over its widest side, each cell's
 * corners merged at their mean, and the triangles that fold to a line dropped. Its outline and mass stay; the chisel
 * marks go, which at that distance are a pixel or less. Each corner takes its cell's mean normal (its facet's where
 * that mean turns against it). Made once a model (cached), the first time far out.
 */
export const LOW = { from: 2000, across: 28 };
const lows = new WeakMap<Piece, Piece>();

/** The plainer model for far out (LOW), or the model itself if it is small already. */
export function lowPiece(p: Piece): Piece {
  const tris = p.pos.length / 9;
  if (tris < LOW.from) return p;
  const had = lows.get(p);
  if (had) return had;
  const cell = Math.max(p.w, p.h, p.d) / LOW.across;
  const key = (o: number) =>
    `${Math.round(p.pos[o]! / cell)},${Math.round(p.pos[o + 1]! / cell)},${Math.round(p.pos[o + 2]! / cell)}`;
  // each cell's mean corner and mean normal
  const ids = new Map<string, number>();
  const of = new Int32Array(tris * 3);
  const sum: number[] = [];
  for (let c = 0; c < tris * 3; c++) {
    const o = c * 3;
    const k = key(o);
    let id = ids.get(k);
    if (id === undefined) {
      id = ids.size;
      ids.set(k, id);
      sum.push(0, 0, 0, 0, 0, 0, 0);
    }
    of[c] = id;
    const s = id * 7;
    sum[s] = sum[s]! + p.pos[o]!;
    sum[s + 1] = sum[s + 1]! + p.pos[o + 1]!;
    sum[s + 2] = sum[s + 2]! + p.pos[o + 2]!;
    sum[s + 3] = sum[s + 3]! + p.nor[o]!;
    sum[s + 4] = sum[s + 4]! + p.nor[o + 1]!;
    sum[s + 5] = sum[s + 5]! + p.nor[o + 2]!;
    sum[s + 6] = sum[s + 6]! + 1;
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const seen = new Set<string>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < tris; t++) {
    const i = of[t * 3]!;
    const j = of[t * 3 + 1]!;
    const k = of[t * 3 + 2]!;
    if (i === j || j === k || i === k) continue;
    // (the same three cells, turned the same way, once)
    const lo = Math.min(i, j, k);
    const tri = lo === i ? `${i},${j},${k}` : lo === j ? `${j},${k},${i}` : `${k},${i},${j}`;
    if (seen.has(tri)) continue;
    seen.add(tri);
    for (const id of [i, j, k]) {
      const s = id * 7;
      const n = sum[s + 6]!;
      pos.push(sum[s]! / n, sum[s + 1]! / n, sum[s + 2]! / n);
    }
    const o = pos.length - 9;
    a.fromArray(pos, o);
    b.fromArray(pos, o + 3).sub(a);
    c.fromArray(pos, o + 6).sub(a);
    const face = b.cross(c);
    if (face.lengthSq() < 1e-12) {
      pos.length = o;
      continue;
    }
    face.normalize();
    for (const id of [i, j, k]) {
      const s = id * 7;
      const m = a.set(sum[s + 3]!, sum[s + 4]!, sum[s + 5]!);
      // (a cell whose normals cancel, or turn against the facet, takes the facet's)
      if (m.lengthSq() < 1e-6 || m.dot(face) < 0) m.copy(face);
      else m.normalize();
      nor.push(m.x, m.y, m.z);
    }
  }
  const low: Piece = { ...p, pos: Float32Array.from(pos), nor: Float32Array.from(nor) };
  lows.set(p, low);
  return low;
}

/** A seeded number in 0 to 1 for the layout's salt and a few integers. */
function hash(salt: number, a: number, b: number, c = 0): number {
  let h =
    Math.imul(a ^ salt, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The strata's tints (R5.7's rock palette): what stands takes a stratum's by its absolute height. */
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
 * a cool foot, and a warm lip on a topmost piece (`lip`).
 */
export function putPiece(
  b: Buf,
  p: Piece,
  x: number,
  y: number,
  base: number,
  yaw: number,
  s: [number, number, number],
  lip: boolean,
) {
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
    v.set(p.nor[i]!, p.nor[i + 1]!, p.nor[i + 2]!)
      .applyMatrix3(nm)
      .normalize();
    b.n.push(v.x, v.y, v.z);
    // the painter's cues: a cool foot, a warm lip on the topmost piece; what faces up takes the painted ground
    const t = (wy - base) / Math.max(0.1, top - base);
    const foot = 1 - THREE.MathUtils.smoothstep(t, 0, 0.3);
    const lp = lip ? THREE.MathUtils.smoothstep(t, 0.75, 1) : 0;
    const up = v.y > 0.6;
    const tone = up
      ? topTone(wy)
      : STRATA[Math.floor(hash(11, Math.floor(wy / 1.1), 6) * STRATA.length)]!;
    b.c.push(
      tone[0] * (1 - 0.3 * foot + 0.08 * lp),
      tone[1] * (1 - 0.28 * foot + 0.04 * lp),
      tone[2] * (1 - 0.16 * foot - 0.02 * lp),
    );
    if (up) b.q.push(0, 0, lp * 0.4, 0);
    else b.q.push(lp * 0.5, foot, 0, 1);
  }
}
