import { describe, expect, it } from 'vitest';
import { VFX_BLOCK_DEMOS, VFX_EFFECTS, VFX_PALETTES, type VfxEffect, type VfxSpan } from './vfx.ts';

const ok = (v: VfxSpan | undefined, min = 0) =>
  v === undefined || (typeof v === 'number' ? v >= min : v[0] >= min && v[1] >= v[0]);

describe('the VFX library', () => {
  const all: [string, VfxEffect][] = [...Object.entries(VFX_EFFECTS), ...Object.entries(VFX_BLOCK_DEMOS)];

  it('every palette is three colours', () => {
    for (const p of Object.values(VFX_PALETTES)) {
      expect(p).toHaveLength(3);
      for (const c of p) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('every layer names a palette and has sane spans', () => {
    for (const [id, e] of all) {
      expect(e.layers.length, id).toBeGreaterThan(0);
      for (const l of e.layers) {
        expect(VFX_PALETTES[l.palette], `${id} ${l.block}`).toBeDefined();
        expect(ok(l.life, 0.01), `${id} ${l.block} life`).toBe(true);
        expect(ok(l.size, 0), `${id} ${l.block} size`).toBe(true);
        for (const s of [l.radius, l.lift, l.speed, l.up]) expect(ok(s, -100), `${id} ${l.block}`).toBe(true);
        expect((l.count ?? 1) >= 1 && (l.at ?? 0) >= 0 && (l.over ?? 0) >= 0, `${id} ${l.block}`).toBe(true);
      }
    }
  });

  it('every block has a demo', () => {
    for (const [block, demo] of Object.entries(VFX_BLOCK_DEMOS))
      expect(demo.layers.some((l) => l.block === block), block).toBe(true);
  });
});
