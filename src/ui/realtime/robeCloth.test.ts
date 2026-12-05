import { describe, expect, it } from 'vitest';
import { RobeCloth } from './robeCloth.ts';

describe('robe independent of the leg skeleton', () => {
  it('keeps the neutral painting intact and pins only the waist', () => {
    const cloth = new RobeCloth(-40, -140, 80, 110);
    for (let i = 0; i < 120; i++) cloth.step(1 / 60, { x: 0, y: 0 }, { x: 0, y: 0 }, []);
    expect(cloth.at(0, 8).x).toBeCloseTo(-40);
    expect(cloth.at(0, 8).y).toBeCloseTo(-30);
    cloth.step(1 / 60, { x: 7, y: 3 }, { x: 0, y: 0 }, []);
    for (let col = 0; col <= cloth.columns; col++) {
      expect(cloth.at(col, 0).x).toBeCloseTo(-40 + (col / cloth.columns) * 80 + 7);
      expect(cloth.at(col, 0).y).toBe(-137);
    }
    expect(cloth.at(3, 8).x).toBeLessThan(7);
  });
  it('lets the hem trail and catch up after reversing travel', () => {
    const cloth = new RobeCloth(-40, -140, 80, 110);
    for (let i = 0; i < 60; i++) cloth.step(1 / 60, { x: 0, y: 0 }, { x: 190, y: 0 }, []);
    expect(cloth.at(3, 8).x).toBeLessThan(0);
    cloth.step(1 / 60, { x: 0, y: 0 }, { x: -190, y: 0 }, []);
    expect(cloth.at(3, 8).x).toBeLessThan(0);
    for (let i = 0; i < 120; i++) cloth.step(1 / 60, { x: 0, y: 0 }, { x: -190, y: 0 }, []);
    expect(cloth.at(3, 8).x).toBeGreaterThan(0);
  });
  it('reacts to a shin without attaching the hem to the shin', () => {
    const cloth = new RobeCloth(-40, -140, 80, 110);
    cloth.step(1 / 60, { x: 0, y: 0 }, { x: 0, y: 0 }, [{ x: 0, y: -20, dx: 20, dy: -10 }]);
    expect(cloth.at(3, 8).x).toBeGreaterThan(0);
    expect(cloth.at(3, 8).x).toBeLessThan(20);
    expect(cloth.at(3, 0).x).toBe(0);
    for (let i = 0; i < 300; i++) cloth.step(1 / 60, { x: 0, y: 0 }, { x: 0, y: 0 }, []);
    expect(cloth.at(3, 8).x).toBeCloseTo(0, 2);
  });
  it('limits link length under dash impulses', () => {
    const cloth = new RobeCloth(-40, -140, 80, 110);
    for (let i = 0; i < 500; i++)
      cloth.step(1 / 60, { x: 0, y: 0 }, { x: i % 60 < 30 ? 850 : -850, y: 200 }, [
        { x: 10, y: -20, dx: 30, dy: -25 },
      ]);
    for (let row = 1; row <= cloth.rows; row++)
      for (let col = 0; col <= cloth.columns; col++) {
        const a = cloth.at(col, row),
          b = cloth.at(col, row - 1);
        expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThanOrEqual(
          (110 / cloth.rows) * 1.12 + 0.001,
        );
      }
  });
});
