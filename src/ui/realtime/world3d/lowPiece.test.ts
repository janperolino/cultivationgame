import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lowPiece, LOW, type Piece } from './pieces.ts';

/** A scanned rock model read as loadPiece reads it (flat corners), from public/. */
function piece(file: string): Piece {
  const url = new URL(`../../../../public/${file}`, import.meta.url);
  const g = JSON.parse(readFileSync(url, 'utf8'));
  const bin = readFileSync(new URL(g.buffers[0].uri, url));
  const buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  const prim = g.meshes[0].primitives[0];
  const view = (i: number) => {
    const a = g.accessors[i];
    return { at: (g.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0), a };
  };
  const pv = view(prim.attributes.POSITION);
  const nv = view(prim.attributes.NORMAL);
  const iv = view(prim.indices);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, pv.at, pv.a.count * 3).slice(), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(buf, nv.at, nv.a.count * 3).slice(), 3));
  const idx = iv.a.componentType === 5125 ? new Uint32Array(buf, iv.at, iv.a.count) : new Uint16Array(buf, iv.at, iv.a.count);
  geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1));
  const flat = geo.toNonIndexed();
  geo.computeBoundingBox();
  const size = geo.boundingBox!.getSize(new THREE.Vector3());
  return {
    pos: flat.getAttribute('position').array as Float32Array,
    nor: flat.getAttribute('normal').array as Float32Array,
    w: size.x,
    h: size.y,
    d: size.z,
    front: geo.boundingBox!.max.z,
    left: -geo.boundingBox!.min.x,
    right: geo.boundingBox!.max.x,
  };
}

describe('the plainer models drawn far out', () => {
  it('a scanned butte keeps its size with a fraction of its triangles', () => {
    for (const name of ['butte_peak', 'butte_step', 'terrace_l', 'terrace_long', 'terrace_short']) {
      const p = piece(`kit/tripo/${name}.gltf`);
      const t0 = performance.now();
      const low = lowPiece(p);
      if (process.env.LOW_BENCH) console.log(name, p.pos.length / 9, '->', low.pos.length / 9, `${(performance.now() - t0).toFixed(1)} ms`);
      const tris = p.pos.length / 9;
      const lowTris = low.pos.length / 9;
      expect(lowTris).toBeLessThan(tris * 0.5);
      expect(lowTris).toBeGreaterThan(200);
      expect(low.nor.length).toBe(low.pos.length);
      const box = new THREE.Box3().setFromArray(low.pos);
      const size = box.getSize(new THREE.Vector3());
      const cell = Math.max(p.w, p.h, p.d) / LOW.across;
      expect(Math.abs(size.x - p.w)).toBeLessThan(cell * 1.5);
      expect(Math.abs(size.y - p.h)).toBeLessThan(cell * 1.5);
      expect(Math.abs(size.z - p.d)).toBeLessThan(cell * 1.5);
      for (let i = 0; i < low.nor.length; i += 3) expect(Math.hypot(low.nor[i]!, low.nor[i + 1]!, low.nor[i + 2]!)).toBeCloseTo(1, 3);
      expect(lowPiece(p)).toBe(low);
    }
  });

  it('a small model is drawn as it is', () => {
    const p = piece('kit/dress/Rock_3_A.gltf');
    expect(lowPiece(p)).toBe(p);
  });
});
