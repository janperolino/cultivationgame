import { describe, expect, it } from 'vitest';
import { projectRigPoint, handHeight, chainHeight } from './rigHeight.ts';

describe('painted rig height projection', () => {
  it('preserves the original overhead pose exactly', () => {
    for (const facing of [0, 0.8, Math.PI, -Math.PI / 2])
      expect(projectRigPoint(0.3, -0.2, 1.7, facing, 0)).toEqual({ x: 0.3, y: -0.2 });
  });
  it('raises a part screen-up regardless of facing, while ground points follow terrain squash', () => {
    const tilt = (20 * Math.PI) / 180;
    for (let facing = -Math.PI; facing <= Math.PI; facing += Math.PI / 8) {
      const c = Math.cos(facing),
        s = Math.sin(facing);
      const p = projectRigPoint(0.3, -0.2, 1.7, facing, 20);
      expect(p.x * c - p.y * s).toBeCloseTo(0.3 * c + 0.2 * s);
      expect(p.x * s + p.y * c).toBeCloseTo(
        (0.3 * s - 0.2 * c) * Math.cos(tilt) - 1.7 * Math.sin(tilt),
      );
      expect(projectRigPoint(0, 0, 0, facing, 20)).toEqual({ x: 0, y: 0 });
    }
  });
  it('interpolates height continuously along a bent limb', () => {
    const points = [0, 0, 1, 0, 1, 1];
    expect(chainHeight(0.5, 0, points, [1.4, 1.2, 0.9])).toBeCloseTo(1.3);
    expect(chainHeight(1, 0, points, [1.4, 1.2, 0.9])).toBeCloseTo(1.2);
    expect(chainHeight(1, 1, points, [1.4, 1.2, 0.9])).toBeCloseTo(handHeight(1));
    expect(chainHeight(0, 0, [0, 0, 0, 0], [1, 1])).toBe(1);
  });
});
