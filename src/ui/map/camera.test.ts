import { describe, expect, it } from 'vitest';
import { MAP_MAX_SCALE, mapFitScale, clampMapScale } from './camera.ts';

describe('world map camera limits', () => {
  it('fits charted bounds with room without changing the close-up ceiling', () => {
    const bounds = [100, 200, 60100, 100200] as const;
    const fit = mapFitScale(bounds, 1200, 900);
    expect(fit).toBeCloseTo(900 / (100000 * 1.15));
    expect(clampMapScale(fit / 5, fit)).toBe(fit);
    expect(clampMapScale(2, fit)).toBe(MAP_MAX_SCALE);
    expect(clampMapScale(.03, fit)).toBe(.03);
  });
  it('handles a newly charted point and expanded knowledge', () => {
    expect(mapFitScale([1, 1, 1, 1], 1200, 900)).toBe(MAP_MAX_SCALE);
    expect(mapFitScale([0, 0, 100000, 100000], 1200, 900))
      .toBeLessThan(mapFitScale([0, 0, 10000, 10000], 1200, 900));
  });
});
