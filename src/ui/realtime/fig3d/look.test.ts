import { describe, expect, it } from 'vitest';
import { HAIRS, lookOf, OUTFITS, partOf, ROBES } from './look.ts';

describe('a figure look (R5.8)', () => {
  it('is the same for the same person, and varies across a crowd', () => {
    expect(lookOf('foe-3')).toEqual(lookOf('foe-3'));
    const robes = new Set(Array.from({ length: 16 }, (_, i) => JSON.stringify(lookOf(`f${i}`).robe)));
    expect(robes.size).toBeGreaterThan(4);
  });

  it('takes its robe, hair and outfit from the lists', () => {
    for (let i = 0; i < 40; i++) {
      const look = lookOf(`p${i}`);
      if (look.robe) expect(ROBES).toContain(look.robe);
      expect(HAIRS.map((h) => h.ramp)).toContain(look.hair);
      expect(OUTFITS).toContain(look.off);
    }
  });

  it('recolours cloth and hair by their VRoid names, never skin, face or eyes', () => {
    expect(partOf('N00_007_01_Tops_01_CLOTH_01 (Instance)')).toBe('robe');
    expect(partOf('N00_000_Hair_00_HAIR (Instance)')).toBe('hair');
    expect(partOf('N00_000_00_HairBack_00_HAIR (Instance)')).toBe('hair');
    expect(partOf('N00_000_00_Body_00_SKIN (Instance)')).toBeNull();
    expect(partOf('N00_000_00_EyeIris_00_EYE (Instance)')).toBeNull();
    expect(partOf('N00_000_00_FaceMouth_00_FACE (Instance)')).toBeNull();
  });
});
