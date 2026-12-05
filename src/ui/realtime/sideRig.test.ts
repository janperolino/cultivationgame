import { describe, expect, it } from 'vitest';
import { elbow, SideRig, type SideInput } from './sideRig.ts';
const input: SideInput = { x: 0, y: 0, aimX: 100, aimY: 0, attack: false, dash: false };
const step = (r: SideRig, n: number, i: Partial<SideInput> = {}) => {
  for (let k = 0; k < n; k++) r.update(1 / 60, { ...input, ...i });
};
describe('four-view skeletal motion', () => {
  it('selects four views independently of travel', () => {
    for (const [aimX, aimY, view] of [
      [100, 0, 'east'],
      [-100, 0, 'west'],
      [0, 100, 'south'],
      [0, -100, 'north'],
    ] as const) {
      const r = new SideRig();
      step(r, 1, { x: 1, aimX, aimY, attack: true });
      expect(r.view).toBe(view);
      expect(r.x).toBeGreaterThan(0);
    }
  });
  it('ignores pointer movement while idle and faces the direction of travel', () => {
    const r = new SideRig();
    step(r, 1, { aimX: -100 });
    expect(r.view).toBe('east');
    step(r, 1, { y: -1, aimX: 100 });
    expect(r.view).toBe('north');
    step(r, 10, { aimY: 100 });
    expect(r.view).toBe('north');
    step(r, 1, { attack: true, aimX: -100 });
    expect(r.view).toBe('west');
  });
  it('dashes vertically from a stationary vertical facing', () => {
    const r = new SideRig();
    step(r, 1, { view: 'north' });
    step(r, 1, { dash: true });
    expect(r.vx).toBe(0);
    expect(r.vy).toBeLessThan(0);
  });
  it('holds the view through a strike, then allows a turn', () => {
    const r = new SideRig();
    step(r, 1, { attack: true });
    step(r, 15, { x: -1, aimX: -100 });
    expect(r.view).toBe('east');
    step(r, 60, { x: -1, aimX: -100 });
    expect(r.view).toBe('west');
  });
  it('buffers a three-strike combo without looping a held press', () => {
    const r = new SideRig();
    step(r, 1, { attack: true });
    step(r, 14);
    step(r, 1, { attack: true });
    step(r, 22);
    expect(r.combo).toBe(1);
    step(r, 10);
    step(r, 1, { attack: true });
    step(r, 40);
    expect(r.combo).toBe(2);
    step(r, 100, { attack: true });
    expect(r.combo).toBe(-1);
  });
  it('normalizes diagonal dashes and ends their burst', () => {
    const a = new SideRig(),
      b = new SideRig();
    step(a, 1, { x: 1, dash: true });
    step(b, 1, { x: 1, y: 1, dash: true });
    expect(Math.hypot(a.vx, a.vy)).toBeCloseTo(Math.hypot(b.vx, b.vy));
    step(b, 20);
    expect(b.dashTime).toBe(0);
  });
  it('keeps all joint positions finite in every action and view', () => {
    const r = new SideRig();
    for (let k = 0; k < 1000; k++) {
      r.update(1 / 60, {
        ...input,
        x: Math.sin(k),
        y: Math.cos(k),
        aimX: Math.sin(k / 90) * 200,
        aimY: Math.cos(k / 90) * 200,
        attack: k % 17 === 0,
        dash: k % 80 === 0,
      });
      const p = r.pose();
      for (const joint of [p.hip, p.chest, p.head, ...p.hands, ...p.elbows, ...p.knees, ...p.feet])
        expect(Number.isFinite(joint.x) && Number.isFinite(joint.y)).toBe(true);
    }
  });
  it('solves stable joints even with coincident or unreachable targets', () => {
    for (const target of [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ]) {
      const e = elbow({ x: 0, y: 0 }, target, 34, 33);
      expect(Math.hypot(e.x, e.y)).toBeCloseTo(34);
    }
  });
});
