import { describe, expect, it } from 'vitest';
import { boneTransform } from './authoredRigPaint.ts';

describe('painting-fitted bone transforms', () => {
  it('preserves source proportions in the rest pose', () => {
    const a = { x: -20, y: -150 },
      b = { x: -30, y: -110 };
    for (const point of [{ x: -10, y: -130 }, { x: -40, y: -100 }, a, b]) {
      const result = boneTransform(point, a, b, a, b);
      expect(result.x).toBeCloseTo(point.x);
      expect(result.y).toBeCloseTo(point.y);
    }
  });
  it('rotates artwork without stretching its distance from the joint', () => {
    const sourceA = { x: 0, y: 0 },
      sourceB = { x: 0, y: 40 },
      a = { x: 10, y: 15 },
      b = { x: 50, y: 15 };
    const point = { x: 8, y: 20 },
      result = boneTransform(point, sourceA, sourceB, a, b);
    expect(Math.hypot(result.x - a.x, result.y - a.y)).toBeCloseTo(Math.hypot(point.x, point.y));
    const end = boneTransform(sourceB, sourceA, sourceB, a, b);
    expect(end.x).toBeCloseTo(b.x);
    expect(end.y).toBeCloseTo(b.y);
  });
});
