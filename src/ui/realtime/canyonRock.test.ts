import { describe, expect, it } from 'vitest';
import { cliffFaceOffset, cliffFault, cliffLip } from './canyonRock.ts';

describe('sandstone shaping', () => {
  it('keeps the shared foot and lip attached while varying the wall depth', () => {
    const offsets = [];
    for (let x = -18; x < 18; x += 0.3) {
      expect(cliffFaceOffset(x, 5, 2, 0)).toBeCloseTo(0, 6);
      expect(cliffFaceOffset(x, 5, 12, 1)).toBeCloseTo(0, 6);
      offsets.push(cliffFaceOffset(x, 5, 4, 0.25), cliffFaceOffset(x, 5, 9, 0.72));
    }
    expect(Math.max(...offsets)).toBeGreaterThan(0.6);
    expect(Math.min(...offsets)).toBeLessThan(-0.8);
    expect(offsets.every(Number.isFinite)).toBe(true);
  });
  it('continues fracture columns vertically and chips the cap within a bounded bevel', () => {
    let recesses = 0;
    for (let x = -18; x < 18; x += 0.2) {
      const low = cliffFault(x, 5, 3),
        high = cliffFault(x, 5, 10);
      if (low.edge < 0.07 && high.edge < 0.12) recesses++;
      const cap = cliffLip(x, 5, 10);
      expect(cap.projection).toBeGreaterThanOrEqual(0);
      expect(cap.projection).toBeLessThanOrEqual(0.28);
      expect(cap.drop).toBeGreaterThan(0);
      expect(cap.drop).toBeLessThan(0.33);
      expect(cliffLip(x, 5, 10)).toEqual(cap);
    }
    expect(recesses).toBeGreaterThan(5);
  });
});
