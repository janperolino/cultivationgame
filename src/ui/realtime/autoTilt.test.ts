import { describe, expect, it } from 'vitest';
import { AutoTilt, clearTilt } from './autoTilt.ts';

// a wall `h` metres tall from y0 south of the point onward (the camera's side, looking north)
const wall = (y0: number, h: number) => (_x: number, y: number) => (y >= y0 ? h : 0);
const opts = { step: 0.25, peak: 30, margin: 0 };

describe('clearTilt', () => {
  it('keeps the base tilt on open ground and behind the point', () => {
    expect(clearTilt(() => 0, 0, 0, 1, 45, opts)).toBe(45);
    expect(clearTilt(wall(-1e9, 0), 0, 0, 1, 45, opts)).toBe(45);
    // (rock to the north is behind the point: never in the way)
    expect(clearTilt((_x, y) => (y < 0 ? 20 : 0), 0, 0, 1, 45, opts)).toBe(45);
  });

  it('steepens just enough to see over a wall on the camera side', () => {
    // 10 m of wall 5 m away, the point 1 m up: seen over when tan t ≤ 5 / 9
    const t = clearTilt(wall(5, 11), 0, 0, 1, 45, opts);
    expect(t).toBeCloseTo((Math.atan(5 / 10) * 180) / Math.PI, 0);
    expect(t).toBeLessThan(45);
  });

  it('stops at the floor, and follows a turned way down the screen', () => {
    expect(clearTilt(wall(1, 40), 0, 0, 0, 45, { ...opts, peak: 40, floor: 15 })).toBe(15);
    // looking west (the screen's down is east): a wall to the east hides, one to the south doesn't
    const east = (x: number) => (x >= 5 ? 11 : 0);
    expect(clearTilt(east, 0, 0, 1, 45, { ...opts, wayX: 1, wayY: 0 })).toBeLessThan(45);
    expect(clearTilt(wall(5, 11), 0, 0, 1, 45, { ...opts, wayX: 1, wayY: 0 })).toBe(45);
  });
});

describe('AutoTilt', () => {
  it('eases steeper at once and back only after the hold', () => {
    const a = new AutoTilt();
    a.step(45, 45, 1 / 60);
    expect(a.now).toBe(45);
    for (let i = 0; i < 60; i++) a.step(20, 45, 1 / 60);
    expect(a.now).toBeLessThan(25);
    // (settled there a while: the hold still waits once it clears)
    for (let i = 0; i < 300; i++) a.step(20, 45, 1 / 60);
    expect(a.now).toBeLessThan(20.1);
    // clear again: held for a moment, then back to 45
    for (let i = 0; i < 20; i++) a.step(45, 45, 1 / 60);
    expect(a.now).toBeLessThan(20.1);
    for (let i = 0; i < 600; i++) a.step(45, 45, 1 / 60);
    expect(a.now).toBe(45);
  });

  it('comes back slower while you move down the screen', () => {
    const across = new AutoTilt();
    const toward = new AutoTilt();
    for (const a of [across, toward]) for (let i = 0; i < 400; i++) a.step(20, 45, 1 / 60);
    // clear for two seconds: one walking across the screen, one walking toward the eye at full speed
    for (let i = 0; i < 120; i++) {
      across.step(45, 45, 1 / 60, 0);
      toward.step(45, 45, 1 / 60, 5);
    }
    expect(across.now).toBeGreaterThan(30);
    expect(toward.now).toBeLessThan(across.now - 8);
  });
});
