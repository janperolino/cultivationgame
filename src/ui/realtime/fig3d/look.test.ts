import { describe, expect, it } from 'vitest';
import { PIECES } from './wardrobe.ts';
import { GOWNS, HAIRS, HAIRSTYLES, lookOf, OUTFITS_M, partOf, ROBES, shiftLook } from './look.ts';

describe('a figure look (R5.8)', () => {
  it('is the same for the same person, and varies across a crowd', () => {
    expect(lookOf('foe-3')).toEqual(lookOf('foe-3'));
    const robes = new Set(Array.from({ length: 16 }, (_, i) => JSON.stringify(lookOf(`f${i}`).robe)));
    expect(robes.size).toBeGreaterThan(4);
  });

  it('takes its robe, hair and pieces from the lists, each piece made for its body', () => {
    for (let i = 0; i < 40; i++) {
      const look = lookOf(`p${i}`);
      if (look.robe) expect(ROBES).toContain(look.robe);
      expect(HAIRS.map((h) => h.ramp)).toContain(look.hair);
      for (const id of look.wear ?? []) {
        const piece = PIECES.find((p) => p.id === id);
        expect(piece).toBeDefined();
        expect(piece!.bodies ?? [look.body]).toContain(look.body);
      }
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

  it('moves along the wardrobe for O and H: her gown and hair, his outfit, round and back to the start', () => {
    const her = { robe: null, hair: null, off: [], body: 'female' as const, wear: [GOWNS[0]!, HAIRSTYLES[0]!] };
    expect(shiftLook(her, 1, 0).wear).toEqual([GOWNS[1], HAIRSTYLES[0]]);
    expect(shiftLook(her, 0, 2).wear).toEqual([GOWNS[0], HAIRSTYLES[2]]);
    expect(shiftLook(her, GOWNS.length, HAIRSTYLES.length).wear).toEqual(her.wear);
    const him = { robe: null, hair: null, off: [], body: 'male' as const, wear: [...OUTFITS_M[0]!] };
    expect(shiftLook(him, 1, 5).wear).toEqual([...OUTFITS_M[1]!]);
    expect(shiftLook(him, OUTFITS_M.length, 0).wear).toEqual(him.wear);
  });
  it('makes a person the body asked for, dressed from that body’s own lists only', () => {
    for (let k = 0; k < 12; k++) {
      const him = lookOf(`p${k}`, 'male');
      expect(him.body).toBe('male');
      expect(OUTFITS_M.some((o) => JSON.stringify(o) === JSON.stringify(him.wear))).toBe(true);
      const her = lookOf(`p${k}`, 'female');
      expect(her.body).toBe('female');
      expect(GOWNS.includes(her.wear![0]!) && HAIRSTYLES.includes(her.wear![1]!)).toBe(true);
      expect(her.robe).toEqual(him.robe);
    }
  });
});
