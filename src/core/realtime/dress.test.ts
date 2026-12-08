// R5.10.12, dressing by rule (plan.md): a canyon's rock dressed along its cliffs from the kit's grid, the same every
// time for a layout, each layer on its own stream, and standing on rock, never in the air or out on the floor.
import { describe, expect, it } from 'vitest';
import { makeGround, type RtGround } from './ground.ts';
import { dressKit } from './dress.ts';
import { CANYON_DRESS, RT_DRESS_PEBBLE } from '../../content/realtimeDress.ts';

const canyon = (seed: number, R = 45): RtGround => makeGround('canyon', seed, R, 0, () => 10)!;

describe('dressing by rule', () => {
  it('dresses a canyon along its cliffs, every layer finding sites', () => {
    const put = dressKit(canyon(3).kit!, CANYON_DRESS);
    const by = new Map<string, number>();
    for (const p of put) by.set(p.layer, (by.get(p.layer) ?? 0) + 1);
    for (const L of CANYON_DRESS) expect(by.get(L.id) ?? 0).toBeGreaterThan(0);
    for (const p of put) {
      expect(Number.isFinite(p.x + p.y + p.z + p.yaw)).toBe(true);
      expect(p.h).toBeGreaterThan(0);
    }
  });

  it('is the same for the same layout, and another layout is dressed otherwise', () => {
    const a = dressKit(canyon(5).kit!, CANYON_DRESS);
    const b = dressKit(canyon(5).kit!, CANYON_DRESS);
    expect(b).toEqual(a);
    const c = dressKit(canyon(6).kit!, CANYON_DRESS);
    expect(c).not.toEqual(a);
  });

  it('rolls each layer from its own stream: taking a later layer away leaves the earlier ones as they were', () => {
    const k = canyon(7).kit!;
    const all = dressKit(k, CANYON_DRESS);
    const first = dressKit(k, CANYON_DRESS.slice(0, 2));
    expect(all.filter((p) => p.layer === CANYON_DRESS[0]!.id || p.layer === CANYON_DRESS[1]!.id)).toEqual(first);
  });

  it('stands on rock: the ground under each piece is at its foot or higher, and only pebbles stand on the floor', () => {
    const k = canyon(9).kit!;
    const { n, cell: C, tier: T, half } = k;
    const heightAt = (x: number, y: number) => {
      const i = Math.max(0, Math.min(n - 1, Math.floor((x + half) / C)));
      const j = Math.max(0, Math.min(n - 1, Math.floor((y + half) / C)));
      return k.tiers[j * n + i]! * T;
    };
    for (const p of dressKit(k, CANYON_DRESS)) {
      const under = heightAt(p.x, p.y);
      expect(under).toBeGreaterThanOrEqual(p.z - 1e-6);
      // (a piece whose middle is on ground lower than its own wall's top stands at the foot: there, only pebbles may
      // stand forward of the face, so its middle stays in the rock unless it is a pebble)
      const onFloor = under < p.z + 0.5 && p.layer !== 'lip-caps';
      if (onFloor) expect(p.h).toBeLessThanOrEqual(RT_DRESS_PEBBLE.high + 1e-6);
    }
  });
});
