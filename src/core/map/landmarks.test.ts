import { describe, expect, it } from 'vitest';
import { worldLandmarkOf } from './landmarks.ts';
import { placeById } from './region.ts';
import { ensureMap, mapOf } from './travel.ts';
import { newLife } from '../state.ts';

function setup() {
  const s = ensureMap(
    newLife({ name: 'Han Li', seed: 'lm-test', origin: { id: 'cave-orphan', choice: 'along' } }),
  );
  const map = mapOf(s)!;
  return { s, map };
}

describe('worldLandmarkOf', () => {
  it('gives River-Bend City a prominent river-city landmark with a nested city map', () => {
    const { s, map } = setup();
    const riverBend = placeById(map, 'qm-hewan-cheng')!;
    const lm = worldLandmarkOf(map, riverBend, { life: s.map, prosperity: 6 });
    expect(lm.kind).toBe('city');
    expect(lm.silhouette).toBe('river-city');
    expect(lm.tier).toBe(3);
    expect(lm.state).toBe('normal');
    expect(lm.hasCityMap).toBe(true);
    expect(lm.prominent).toBe(true);
    expect(lm.radiusLi).toBeGreaterThan(0);
    expect(lm.artKey).toBe('landmark-river-city-normal');
  });

  it('assigns distinct modular silhouettes to sects, forts, the Wall, and towns', () => {
    const { map } = setup();
    const sect = worldLandmarkOf(map, placeById(map, 'qm-shoudeng-zong')!);
    const fort = worldLandmarkOf(map, placeById(map, 'pacified-fort')!);
    const wall = worldLandmarkOf(map, placeById(map, 'qm-duigu-qiang')!);
    const mouth = worldLandmarkOf(map, placeById(map, 'qm-shoukou-cheng')!);
    expect(sect.silhouette).toBe('sect-peaks');
    expect(fort.silhouette).toBe('fortress');
    expect(wall.silhouette).toBe('wall-bastion');
    expect(mouth.silhouette).toBe('walled-city');
    expect(mouth.hasCityMap).toBe(false);
  });

  it('reflects dynamic settlement growth, decline, and destruction in size and art keys', () => {
    const { s, map } = setup();
    const riverBend = placeById(map, 'qm-hewan-cheng')!;
    const normal = worldLandmarkOf(map, riverBend, { life: s.map, prosperity: 5 });
    const thriving = worldLandmarkOf(map, riverBend, { life: s.map, prosperity: 8 });
    const declining = worldLandmarkOf(map, riverBend, { life: s.map, prosperity: 2 });
    const ruined = worldLandmarkOf(map, riverBend, {
      life: { ...s.map!, placeStates: { 'qm-hewan-cheng': 'ruined' } },
      prosperity: 6,
    });
    const razed = worldLandmarkOf(map, riverBend, {
      life: { ...s.map!, placeStates: { 'qm-hewan-cheng': 'razed' } },
      prosperity: 6,
    });

    expect(thriving.state).toBe('thriving');
    expect(declining.state).toBe('declining');
    expect(ruined.state).toBe('ruined');
    expect(razed.state).toBe('razed');
    expect(thriving.radiusLi).toBeGreaterThan(normal.radiusLi);
    expect(declining.radiusLi).toBeLessThan(normal.radiusLi);
    expect(razed.radiusLi).toBeLessThan(ruined.radiusLi);
    expect(ruined.artKey).toBe('landmark-river-city-ruined');
  });

  it('keeps wild sites as non-prominent seals with zero landmark radius', () => {
    const { map } = setup();
    const site = map.places.find((p) => p.kind === 'site')!;
    const lm = worldLandmarkOf(map, site);
    expect(lm.prominent).toBe(false);
    expect(lm.radiusLi).toBe(0);
    expect(lm.silhouette).toBe('site-seal');
  });
});
