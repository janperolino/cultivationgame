import { describe, expect, it } from 'vitest';
import { makeGround } from '../../core/realtime/ground.ts';
import { canyonBackingGeometry, canyonGeometry, copyCanyonDepth } from './canyonGeometry.ts';

function obliqueCliff() {
  const g = makeGround('canyon', 7, 23, 0, () => 1)!;
  g.n = 12;
  g.half = 6;
  g.cell = 1;
  g.heights = new Float32Array(144);
  g.top = new Int32Array(144).fill(-1);
  const chunk = new Int32Array(144).fill(-1);
  const at = (x: number, y: number) => (x + y * 0.3 >= 0.13 ? 8 : NaN);
  for (let j = 0; j < 12; j++)
    for (let i = 0; i < 12; i++) {
      const h = at(i - 5.5, j - 5.5),
        q = j * 12 + i;
      if (h > 0) {
        g.heights[q] = h;
        g.top[q] = 0;
        chunk[q] = 0;
      }
    }
  g.layers = [{ at, chunk, solid: false }];
  g.chunks = [{ ...g.chunks[0]!, id: 0, layer: 0, broken: false }];
  return g;
}

describe('procedural canyon mesh', () => {
  it('keeps a continuous recessed rock core behind the sculpted skin', () => {
    const g = obliqueCliff(),
      positions = canyonBackingGeometry(g);
    expect(positions.length).toBe((g.n + 1) ** 2 * 18);
    expect(positions.every(Number.isFinite)).toBe(true);
    let upper = 0;
    for (let i = 0; i < positions.length; i += 3) {
      expect(positions[i + 1]).toBeLessThan(8);
      if (positions[i + 1]! > 1) {
        upper++;
        expect(positions[i]! + positions[i + 2]! * 0.3).toBeGreaterThan(1.13);
      }
    }
    expect(upper).toBeGreaterThan(0);
  });
  it('solves an oblique cliff edge between simulation samples instead of drawing square cell walls', () => {
    const g = obliqueCliff(),
      positions = canyonGeometry(g, false);
    expect(positions.every(Number.isFinite)).toBe(true);
    let exactEdges = 0;
    for (let i = 0; i < positions.length; i += 3) {
      if (
        positions[i + 1] === 8 &&
        Math.abs(positions[i]! + positions[i + 2]! * 0.3 - 0.13) < 0.001
      )
        exactEdges++;
    }
    expect(exactEdges).toBeGreaterThan(20);
    expect(canyonGeometry(g, false)).toEqual(positions);
  });
  it('does not restore a destroyed formation from its original procedural footprint', () => {
    const g = obliqueCliff();
    expect(canyonGeometry(g).some((v, i) => i % 3 === 1 && v > 1)).toBe(true);
    g.heights.fill(0);
    g.top.fill(-1);
    g.chunks[0]!.broken = true;
    const positions = canyonGeometry(g);
    expect(positions.every((v, i) => i % 3 !== 1 || v === 0)).toBe(true);
  });
  it('maps GPU depth to the same top-left image coordinates and world metres as the fighter mask', () => {
    const pixels = new Uint8Array([0, 0, 0, 255, 255, 255, 0, 255, 64, 0, 0, 255, 128, 0, 0, 255]);
    const depth = new Float32Array(4),
      bytes = new Uint8Array(16);
    copyCanyonDepth(pixels, 2, 10, depth, bytes);
    expect(depth[0]).toBeCloseTo(-5, 3);
    expect(depth[1]).toBeCloseTo(0, 3);
    expect(depth[2]).toBe(-10);
    expect(depth[3]).toBe(10);
    expect(Array.from(bytes.filter((_, i) => i % 4 < 2))).toEqual([64, 0, 128, 0, 0, 0, 255, 255]);
  });
});
