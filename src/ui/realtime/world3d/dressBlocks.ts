// R5.10.12 (and R5.9's "no new art" rock): the dressing's own blocks, made once in code. Each is an irregular solid,
// a five- or four-sided prism whose corners are jittered so its faces slant and no corner is square, its top cut on a
// slant, in a unit box (1 across, 1 up, 1 deep, its foot's middle at the origin, its front toward +z), so the
// dressing stretches it to the size its layer rolled. Seeded by its number, so the same block is always the same.
import * as THREE from 'three';
import { mulberry32 } from '../../../core/rng.ts';
import type { Piece } from './kit.ts';

/** The block `block:<n>`: even numbers tall columns (five-sided), odd ones broad slabs (four-sided). */
export function dressBlock(n: number): Piece {
  const rnd = mulberry32(0x5eed + n * 7919);
  const sides = n % 2 === 0 ? 5 : 4;
  const turn = rnd() * Math.PI * 2;
  // the foot's ring and the top's, the top drawn in and cut on a slant
  const tilt = (rnd() - 0.5) * 0.35;
  const tiltDir = rnd() * Math.PI * 2;
  const pinch = 0.72 + 0.2 * rnd();
  const foot: THREE.Vector3[] = [];
  const top: THREE.Vector3[] = [];
  for (let s = 0; s < sides; s++) {
    const a = turn + (s / sides) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
    const r = 0.5 * (0.8 + 0.2 * rnd());
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    foot.push(new THREE.Vector3(x, 0, z));
    const k = pinch * (0.9 + 0.2 * rnd());
    const tx = x * k;
    const tz = z * k;
    top.push(new THREE.Vector3(tx, 1 - 0.08 * rnd() + tilt * (tx * Math.cos(tiltDir) + tz * Math.sin(tiltDir)), tz));
  }
  const tri: number[] = [];
  const push = (...vs: THREE.Vector3[]) => vs.forEach((v) => tri.push(v.x, v.y, v.z));
  const footMid = new THREE.Vector3(0, 0, 0);
  const topMid = top.reduce((m, v) => m.add(v), new THREE.Vector3()).multiplyScalar(1 / sides);
  for (let s = 0; s < sides; s++) {
    const t = (s + 1) % sides;
    // a side (outward, counter-clockwise seen from outside), the top's fan, the foot's fan
    push(foot[s]!, top[t]!, foot[t]!);
    push(foot[s]!, top[s]!, top[t]!);
    push(topMid, top[t]!, top[s]!);
    push(footMid, foot[s]!, foot[t]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
  // (wound so the fronts face out whichever way the ring ran)
  g.computeVertexNormals();
  const pos = g.getAttribute('position').array as Float32Array;
  const nor = g.getAttribute('normal').array as Float32Array;
  // a side whose normal points in was wound backwards: turn it round
  for (let o = 0; o < pos.length; o += 9) {
    const cx = (pos[o]! + pos[o + 3]! + pos[o + 6]!) / 3;
    const cz = (pos[o + 2]! + pos[o + 5]! + pos[o + 8]!) / 3;
    const cy = (pos[o + 1]! + pos[o + 4]! + pos[o + 7]!) / 3;
    const out = cx * nor[o]! + (cy - 0.5) * nor[o + 1]! + cz * nor[o + 2]!;
    if (out < 0) {
      for (let c = 0; c < 3; c++) {
        const a = pos[o + 3 + c]!;
        pos[o + 3 + c] = pos[o + 6 + c]!;
        pos[o + 6 + c] = a;
      }
    }
  }
  g.getAttribute('position').needsUpdate = true;
  g.computeVertexNormals();
  const box = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);
  const size = box.getSize(new THREE.Vector3());
  return {
    pos: g.getAttribute('position').array as Float32Array,
    nor: g.getAttribute('normal').array as Float32Array,
    w: size.x,
    h: size.y,
    d: size.z,
    front: box.max.z,
    left: -box.min.x,
    right: box.max.x,
  };
}
