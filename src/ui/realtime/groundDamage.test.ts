import { describe, expect, it } from 'vitest';
import { makeGround, hitChunk } from '../../core/realtime/ground.ts';
import { groundDamage } from './groundDamage.ts';

describe('visible rock stress', () => {
  it('keeps intact rock quiet and reveals local stress without damaging neighbours', () => {
    const g = makeGround('canyon', 42, 45, 0, () => 10)!;
    expect(groundDamage(g).every(v => v === 0)).toBe(true);
    const c = g.chunks.find(c => !c.solid && c.cells.length > 4)!;
    const integrity = g.chunks.map(c => c.hp);
    hitChunk(g, c, c.hpMax * 0.55, c.x, c.y, 0);
    const stress = groundDamage(g);
    for (const q of c.cells) expect(stress[q]).toBeGreaterThan(0);
    expect(stress.some(v => v > 0 && v < 0.6)).toBe(true);
    expect(stress.some(v => v === 0)).toBe(true);
    expect(g.chunks.every((other, i) => other.id === c.id || other.hp === integrity[i])).toBe(true);
    expect(Array.from(groundDamage(g))).toEqual(Array.from(stress));
    hitChunk(g, c, c.hpMax * 0.3, c.x, c.y, 0);
    const stronger = groundDamage(g);
    expect(stronger[c.cells[0]!]!).toBeGreaterThan(stress[c.cells[0]!]!);
  });
});
