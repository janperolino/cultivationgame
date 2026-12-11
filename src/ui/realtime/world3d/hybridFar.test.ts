import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { RtGround } from '../../../core/realtime/ground.ts';
import type { RtProp } from '../../../core/realtime/hybrid.ts';
import { Hybrid3d } from './hybrid.ts';
import type { Piece } from './pieces.ts';

/** A round model of many triangles (a scanned rock's count), flat corners as loadPiece makes them. */
function ball(): Piece {
  const geo = new THREE.IcosahedronGeometry(3, 40).toNonIndexed();
  geo.computeVertexNormals();
  return { pos: geo.getAttribute('position').array as Float32Array, nor: geo.getAttribute('normal').array as Float32Array, w: 6, h: 6, d: 6, front: 3, left: 3, right: 3 };
}

/** The triangles of rock the ground's group draws now (its floors are flagged by their cue). */
function rockTris(h: Hybrid3d): number {
  let n = 0;
  for (const o of h.group.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh) continue;
    const cue = m.geometry.getAttribute('cue');
    if (cue.getW(0) === -1) continue;
    n += m.geometry.getAttribute('position').count / 3;
  }
  return n;
}

describe('the hybrid ground far out', () => {
  it('draws its plainer models far out and its own back in', () => {
    const n = 8;
    const prop: RtProp = { layer: 'rock', name: 'ball', x: 4, y: 4, z: 0, yaw: 0, s: 1, sx: 1, sz: 1, r: 3, top: 6, tough: 1, solid: false };
    const g = { n, half: 16, cell: 4, roll: new Float32Array(n * n), heights: new Float32Array(n * n), props: [prop], chunks: [], changed: [] } as unknown as RtGround;
    const h = new Hybrid3d(g, new THREE.MeshBasicMaterial(), new Map([['ball', ball()]]));
    h.show(-16, -16, 16, 16);
    const near = rockTris(h);
    expect(near).toBeGreaterThan(2000);
    h.setFar(true);
    h.show(-16, -16, 16, 16);
    const far = rockTris(h);
    expect(far).toBeGreaterThan(100);
    expect(far).toBeLessThan(near / 2);
    h.setFar(false);
    expect(rockTris(h)).toBe(near);
    h.setFar(true);
    expect(rockTris(h)).toBe(far);
    h.dispose();
  });
});
