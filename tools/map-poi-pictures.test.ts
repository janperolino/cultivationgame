import { describe, expect, it } from 'vitest';
import { generateRegion, regionMap } from '../src/core/map/region.ts';
import { pictureBlend, pictureWidth, majorPoi } from '../docs/mockups/map-poi-pictures.ts';
import { POI_KINDS, poiKind } from '../docs/mockups/map-poi-symbols.ts';

describe('picture POIs across the Border Wilds', () => {
  const places = regionMap(generateRegion('qm-bianhuang', 'stylized-art-preview')).places;
  it('covers every named and generated place with a bounded, growing picture', () => {
    for (const place of places) {
      expect(POI_KINDS).toContain(poiKind(place));
      const near = pictureWidth(place, 8.5, 100);
      expect(near).toBeGreaterThanOrEqual(pictureWidth(place, 2, 100));
      expect(near).toBeLessThanOrEqual(195);
      if (!majorPoi(place)) expect(near).toBeLessThanOrEqual(47);
      expect(pictureWidth(place, 18, 100)).toBe(near);
      expect(Number.isFinite(near)).toBe(true);
    }
  });
  it('gives major cities more prominence than ordinary sites', () => {
    const guarded = places.find(p => p.id === 'qm-shoukou-cheng')!;
    const river = places.find(p => p.id === 'qm-hewan-cheng')!;
    const village = places.find(p => p.sub === 'village')!;
    const cave = places.find(p => p.sub === 'cave')!;
    expect(pictureWidth(guarded, 7.2, 100)).toBeGreaterThan(pictureWidth(river, 7.2, 100));
    expect(pictureWidth(river, 7.2, 100)).toBeGreaterThan(pictureWidth(village, 7.2, 100) * 1.8);
    expect(pictureWidth(river, 7.2, 100)).toBeGreaterThan(pictureWidth(cave, 7.2, 100));
  });
  it('leaves overview pictures invisible and smoothly resolves close pictures', () => {
    expect(pictureBlend(1)).toBe(0);
    expect(pictureBlend(1.65)).toBe(0);
    expect(pictureBlend(2.5)).toBeGreaterThan(0);
    expect(pictureBlend(2.5)).toBeLessThan(1);
    expect(pictureBlend(3.5)).toBe(1);
    expect(pictureBlend(8.5)).toBe(1);
  });
  it('reveals major landmarks earlier without promoting selected small sites', () => {
    const fort = places.find(p => p.id === 'pacified-fort')!;
    const village = places.find(p => p.sub === 'village')!;
    const cave = places.find(p => p.sub === 'cave')!;
    expect(majorPoi(fort)).toBe(true);
    expect(majorPoi(village)).toBe(false);
    expect(majorPoi(cave)).toBe(false);
    expect(pictureBlend(3.5, fort)).toBe(1);
    expect(pictureBlend(3.5, village)).toBe(0);
    expect(pictureBlend(4.8, village)).toBeGreaterThan(0);
    expect(pictureBlend(5.8, village)).toBe(1);
    expect(pictureWidth(fort, 7.2, 100)).toBeGreaterThan(pictureWidth(village, 7.2, 100) * 1.8);
  });
});
