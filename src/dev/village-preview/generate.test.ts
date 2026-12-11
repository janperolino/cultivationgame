import { describe, expect, it } from 'vitest';
import { generateVillage, riverX, roadAccess } from './generate';

describe('painted village layout study', () => {
  it('reconstructs the same settlement from a shared seed', () => {
    expect(generateVillage('reedwater')).toEqual(generateVillage('reedwater'));
    expect(generateVillage('  reedwater  ')).toEqual(generateVillage('reedwater'));
  });
  it('changes actual buildings, roads and river geometry across seeds', () => {
    const a = generateVillage('reedwater'), b = generateVillage('plum-crossing');
    expect(a.roads).not.toEqual(b.roads);
    expect(a.buildings.map(p => [p.x, p.y])).not.toEqual(b.buildings.map(p => [p.x, p.y]));
    expect(a.river).not.toEqual(b.river);
  });
  it('keeps lots separate, on dry ground, beside accessible roads', () => {
    for (const seed of ['reedwater', 'plum-crossing', 'stone-gate', ...Array.from({ length: 15 }, (_, i) => `village-${i}`)]) {
      const v = generateVillage(seed);
      expect(v.buildings.filter(b => b.kind === 'home').length).toBeGreaterThanOrEqual(15);
      for (const b of v.buildings) {
        expect(Math.abs(b.x - riverX(v, b.y))).toBeGreaterThan(v.river.width / 2 + b.radius);
        expect(roadAccess(b, v.roads).distance).toBeLessThan(145);
        if (b.kind === 'well' || b.kind === 'market') continue;
        expect(roadAccess(b, v.roads).distance).toBeGreaterThan(b.radius * .65 + 17.9);
        for (const other of v.buildings) {
          if (b.id === other.id || other.kind === 'well' || other.kind === 'market') continue;
          expect(Math.hypot(b.x - other.x, (b.y - other.y) * 1.1)).toBeGreaterThan(b.radius + other.radius + 7.9);
        }
      }
      for (const kind of ['inn', 'shrine', 'granary', 'well', 'market']) expect(v.buildings.some(b => b.kind === kind)).toBe(true);
      expect(v.bridge.x).toBe(riverX(v, v.bridge.y));
    }
  });
});
