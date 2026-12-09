// R5.10.7's edges for the two styles (style.ts): which edges of a low-poly mesh are sharp, and whether each is a
// ridge (the surface bends away, a corner the light catches) or a crease (it bends in, where grime gathers). The
// shader draws a line of a few pixels along each, by the corner's place in its triangle (the barycentric wireframe
// trick: catlikecoding.com's flat and wireframe shading; wunkolo's GL_EXT_fragment_shader_barycentric post). A curvature
// read off the normals per pixel (madebyevan.com/shaders/curvature) was tried first: on these coarse meshes it lit whole
// facets, not their edges.
//
// Meshes must be drawn unindexed (three triangles' corners never shared, as the ground's are), so a corner's place is
// its vertex's index mod 3 and needs no attribute; each corner carries its triangle's three edge marks (`aEdge`, the
// edge opposite corner i in component i: 1 a ridge, −1 a crease, scaled by how sharp, 0 none).
import * as THREE from 'three';

/** Edges bent less than this (degrees) are left unmarked; fully marked from `full`. */
export const EDGES = { from: 28, full: 60, snap: 2e-3 };

/** The marks for an unindexed triangle list (positions x, y, z per corner, three corners a triangle). */
export function edgeMarks(pos: ArrayLike<number>, from = EDGES.from, full = EDGES.full, snap = EDGES.snap): Int8Array {
  const corners = Math.floor(pos.length / 3);
  const tris = Math.floor(corners / 3);
  const marks = new Int8Array(corners * 3);
  // the corners welded where they meet
  const ids = new Int32Array(corners);
  // (a number for each snapped point while it fits in 51 bits, ±2^16 snaps on each axis; text past that)
  const B = 65536;
  const seen = new Map<number | string, number>();
  for (let c = 0; c < corners; c++) {
    const x = Math.round(pos[c * 3]! / snap), y = Math.round(pos[c * 3 + 1]! / snap), z = Math.round(pos[c * 3 + 2]! / snap);
    const k = Math.abs(x) < B && Math.abs(y) < B && Math.abs(z) < B ? ((x + B) * 2 * B + (y + B)) * 2 * B + (z + B) : `${x},${y},${z}`;
    let id = seen.get(k);
    if (id === undefined) seen.set(k, (id = seen.size));
    ids[c] = id;
  }
  const n = seen.size;
  // each triangle's own normal
  const nrm = new Float32Array(tris * 3);
  for (let t = 0; t < tris; t++) {
    const a = t * 9;
    const ux = pos[a + 3]! - pos[a]!, uy = pos[a + 4]! - pos[a + 1]!, uz = pos[a + 5]! - pos[a + 2]!;
    const vx = pos[a + 6]! - pos[a]!, vy = pos[a + 7]! - pos[a + 1]!, vz = pos[a + 8]! - pos[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z) || 1;
    nrm[t * 3] = x / l;
    nrm[t * 3 + 1] = y / l;
    nrm[t * 3 + 2] = z / l;
  }
  const cosFrom = Math.cos((from * Math.PI) / 180);
  const cosFull = Math.cos((full * Math.PI) / 180);
  const mark = (t: number, e: number, v: number) => {
    for (let c = 0; c < 3; c++) marks[(t * 3 + c) * 3 + e] = v;
  };
  // each edge (the corners opposite it numbered as its triangle's), met from its two triangles
  const open = new Map<number, number>();
  for (let t = 0; t < tris; t++) {
    for (let e = 0; e < 3; e++) {
      const p = ids[t * 3 + ((e + 1) % 3)]!;
      const q = ids[t * 3 + ((e + 2) % 3)]!;
      if (p === q) continue;
      const key = Math.min(p, q) * n + Math.max(p, q);
      const other = open.get(key);
      if (other === undefined) {
        open.set(key, t * 3 + e);
        continue;
      }
      open.delete(key);
      const t2 = Math.floor(other / 3);
      const e2 = other % 3;
      const cos = nrm[t * 3]! * nrm[t2 * 3]! + nrm[t * 3 + 1]! * nrm[t2 * 3 + 1]! + nrm[t * 3 + 2]! * nrm[t2 * 3 + 2]!;
      if (cos > cosFrom) continue;
      // (a ridge when the other triangle's far corner lies under this one's plane)
      const far = (t2 * 3 + e2) * 3;
      const here = t * 9;
      const side =
        nrm[t * 3]! * (pos[far]! - pos[here]!) +
        nrm[t * 3 + 1]! * (pos[far + 1]! - pos[here + 1]!) +
        nrm[t * 3 + 2]! * (pos[far + 2]! - pos[here + 2]!);
      const k = Math.min(1, (cosFrom - cos) / Math.max(1e-3, cosFrom - cosFull));
      const v = Math.round((side < 0 ? 1 : -1) * (0.25 + 0.75 * k) * 127);
      mark(t, e, v);
      mark(t2, e2, v);
    }
  }
  return marks;
}

const marked = new WeakSet<THREE.BufferGeometry>();

/** Gives an unindexed geometry its edge marks (once; an indexed one is left without, and so has no lines). */
export function markEdges(geo: THREE.BufferGeometry) {
  if (marked.has(geo)) return;
  marked.add(geo);
  const p = geo.attributes.position;
  if (geo.index || !p || p.count % 3) return;
  geo.setAttribute('aEdge', new THREE.BufferAttribute(edgeMarks(p.array), 3, true));
}
