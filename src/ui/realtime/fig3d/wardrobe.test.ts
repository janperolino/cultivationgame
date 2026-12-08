import { describe, expect, it } from 'vitest';
import { HIDE, shownTriangles } from './wardrobe.ts';

// A strip of skin along x, facing +z: four triangles over x 0..0.2 (two quads of 0.1).
const skin = new Float32Array([0, 0, 0, 0.1, 0, 0, 0.1, 0.1, 0, 0, 0.1, 0, 0.2, 0, 0, 0.2, 0.1, 0]);
const normals = new Float32Array(Array.from({ length: 6 }, () => [0, 0, 1]).flat());
const index = [0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2];
// cloth a few mm over the skin's vertices
const over = (vs: number[], dz: number) => new Float32Array(vs.flatMap((v) => [skin[v * 3]!, skin[v * 3 + 1]!, dz]));

describe('skin hidden under tight pieces (wardrobe.ts hideUnder)', () => {
  it('leaves out the triangles whose three corners are all under the cloth', () => {
    const kept = shownTriangles(index, 6, skin, normals, [over([0, 1, 2, 3], 0.005)]);
    expect([...kept]).toEqual([1, 4, 5, 1, 5, 2]);
  });

  it('keeps a triangle the cloth only partly covers (the edge of a sleeve)', () => {
    const kept = shownTriangles(index, 6, skin, normals, [over([0, 1], 0.005)]);
    expect(kept.length).toBe(index.length);
  });

  it('ignores cloth behind the skin (the other side of a thin limb) and cloth too far off it', () => {
    expect(shownTriangles(index, 6, skin, normals, [over([0, 1, 2, 3], -0.02)]).length).toBe(index.length);
    expect(shownTriangles(index, 6, skin, normals, [over([0, 1, 2, 3], HIDE.cover + 0.01)]).length).toBe(index.length);
  });

  it('works on a skin with no index, and on cloth from several pieces', () => {
    const flat = new Float32Array(index.flatMap((v) => [skin[v * 3]!, skin[v * 3 + 1]!, skin[v * 3 + 2]!]));
    const flatN = new Float32Array(index.flatMap(() => [0, 0, 1]));
    const kept = shownTriangles(null, index.length, flat, flatN, [over([0, 1], 0.004), over([2, 3], 0.004)]);
    expect([...kept]).toEqual([6, 7, 8, 9, 10, 11]);
  });
});
