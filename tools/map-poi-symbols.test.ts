import { describe, expect, it } from 'vitest';
import type { MapPlace } from '../src/core/map/region.ts';
import { POI_KINDS, poiImportance, poiKind, poiWidth } from '../docs/mockups/map-poi-symbols.ts';

describe('painted preview POI categories', () => {
  const p = (sub: string, name = 'Example', kind: MapPlace['kind'] = 'atlas', id = 'example') => ({ sub, name, kind, id });
  it('distinguishes settlement, faction, ruin and natural silhouettes', () => {
    expect(poiKind(p('city'))).toBe('city');
    expect(poiKind(p('power', 'Lamp-Keeper Sect'))).toBe('sect');
    expect(poiKind(p('village', 'Spear-Plow Village', 'town'))).toBe('village');
    expect(poiKind(p('town', 'Pacified Fort', 'town', 'pacified-fort'))).toBe('fort');
    expect(poiKind(p('landmark', 'Ruins of the Starfall Sect'))).toBe('ruins');
    expect(poiKind(p('power', 'Red Marrow Cave'))).toBe('cave');
    expect(poiKind(p('power', 'Temple of the Quiet Bell'))).toBe('shrine');
    expect(poiKind(p('peak', 'Ape-Cry Peaks'))).toBe('wild');
  });
  it('keeps widths bounded, progressive and ordered by importance', () => {
    for (const kind of POI_KINDS) {
      let last = 0;
      for (const zoom of [0, 1, 2, 4, 7.2, 8.5, 30]) {
        const w = poiWidth(kind, 1, zoom, 100); expect(w).toBeGreaterThanOrEqual(last); expect(w).toBeGreaterThanOrEqual(18); expect(w).toBeLessThanOrEqual(150); last = w;
      }
    }
    expect(poiWidth('city', 1, 7.2, 100)).toBeGreaterThan(poiWidth('village', 1, 7.2, 100));
    expect(poiImportance({ id: 'qm-shoukou-cheng', sub: 'city', famous: true })).toBeGreaterThan(poiImportance({ id: 'qm-hewan-cheng', sub: 'city', famous: true }));
  });
});
