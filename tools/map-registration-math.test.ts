import { describe, it, expect } from 'vitest';
import {
  applyMatrix,
  compose,
  inverse,
  frameMatrix,
  liftCorrection,
  fitAffine,
  type Affine,
} from './map-registration-math.ts';
describe('map art registration', () => {
  it('round-trips a rotated, stretched and translated painting coordinate', () => {
    const m: Affine = [0.92, 0.13, -0.08, 1.04, 37, -19],
      p = [452, 720] as const;
    const got = applyMatrix(inverse(m), applyMatrix(m, p));
    expect(got[0]).toBeCloseTo(p[0], 9);
    expect(got[1]).toBeCloseTo(p[1], 9);
    expect(() => inverse([1, 1, 1, 1, 0, 0])).toThrow('Singular');
  });
  it('lifts crop corrections into their parent painting coordinates', () => {
    const parent = { x: 288, y: 576, width: 384, height: 288 },
      local: Affine = [1.02, 0, 0, 0.99, 3, -2],
      base: Affine = [1, 0, 0, 1, -7, 9];
    const parentCorrection = compose(base, liftCorrection(local, parent, 384, 288));
    const relative = [164, 144] as const;
    const expected = applyMatrix(
      base,
      applyMatrix(frameMatrix(parent, 384, 288), applyMatrix(local, relative)),
    );
    const got = applyMatrix(parentCorrection, [parent.x + relative[0], parent.y + relative[1]]);
    expect(got[0]).toBeCloseTo(expected[0], 9);
    expect(got[1]).toBeCloseTo(expected[1], 9);
  });
  it('recovers a known sampling translation while respecting bounds', () => {
    const optimum: Affine = [1, 0, 0, 1, 7, -4];
    const points = [
      [10, 30],
      [40, 75],
      [80, 20],
    ] as const;
    const score = (m: Affine) =>
      -points.reduce((sum, p) => {
        const a = applyMatrix(m, p),
          b = applyMatrix(optimum, p);
        return sum + (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
      }, 0);
    const result = fitAffine(
      100,
      100,
      score,
      [0.01, 0.01, 0.01, 10, 10],
      [0.005, 0.005, 0.005, 2, 2],
    );
    expect(result.after).toBeGreaterThan(result.before);
    expect(result.referenceToImage[4]).toBeCloseTo(7, 0);
    expect(result.referenceToImage[5]).toBeCloseTo(-4, 0);
  });
});
