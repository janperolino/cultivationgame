import { describe, expect, it } from 'vitest';
import { generateRegion, regionMap } from '../src/core/map/region.ts';
import { geography, geoLayers, toGeoPixel, fromGeoPixel, coversLayer, detailAt, draftZoomCeiling } from '../docs/mockups/map-geography.ts';
import drafts from '../output/map-geography-2026-12-10/draft-images.json';

describe('atlas-aligned stylized geography', () => {
  const places = regionMap(generateRegion('qm-bianhuang', 'stylized-art-preview')).places;
  it('keeps all 239 POI coordinates unchanged and round-trips the same frame', () => {
    expect(geography.anchors).toHaveLength(places.length);
    for (const place of places) {
      const anchor = geography.anchors.find(a=>a.id===place.id)!;
      expect(anchor.world).toEqual([place.x,place.y]);
      const back = fromGeoPixel(toGeoPixel([place.x,place.y]));
      expect(back[0]).toBeCloseTo(place.x,8);
      expect(back[1]).toBeCloseTo(place.y,8);
    }
    expect(places.find(p=>p.id==='qm-hewan-cheng')).toMatchObject({x:182300,y:220300});
    expect(places.find(p=>p.id==='qm-shoukou-cheng')).toMatchObject({x:151047,y:212587});
  });
  it('places child layers in their exact shared parent coordinate frame', () => {
    for (const layer of geoLayers) {
      const a = fromGeoPixel([layer.sourceFrame.x,layer.sourceFrame.y]);
      const b = fromGeoPixel([layer.sourceFrame.x+layer.sourceFrame.width,layer.sourceFrame.y+layer.sourceFrame.height]);
      expect(a[0]).toBeCloseTo(layer.world.x0,8);
      expect(a[1]).toBeCloseTo(layer.world.y0,8);
      expect(b[0]-a[0]).toBeCloseTo(layer.world.width,8);
      expect(b[1]-a[1]).toBeCloseTo(layer.world.height,8);
    }
    expect(coversLayer('close',[182300,220300],.1)).toBe(true);
    expect(coversLayer('march',[183600,217200],.1)).toBe(true);
    expect(coversLayer('close',[151047,212587])).toBe(false);
  });
  it('permits close zoom only where the corresponding native detail exists', () => {
    const coast = [151047,212587] as const, city = [182300,220300] as const;
    expect(detailAt(coast)).toBe('regional');
    expect(detailAt(city)).toBe('close');
    expect(draftZoomCeiling(city)).toBeGreaterThan(draftZoomCeiling(coast)*5);
    expect(draftZoomCeiling(city)).toBeLessThanOrEqual(.16);
    expect(draftZoomCeiling(coast)).toBeCloseTo(drafts.regional.nativeStageScale*1.25);
    expect(Object.values(drafts).every(d=>d.hqStatus==='pending')).toBe(true);
  });
});
