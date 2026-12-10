// The terrain study's plan (docs/mockups/terrain-gen-study.md): the canyon's gorge laid out first from a layout, the
// ground carved from it, the rock placed by where it stands against the floor.
import { describe, expect, it } from 'vitest';
import { groundAt, makeGround, pickVariant } from './ground.ts';
import { planOf } from './plan.ts';
import { RT_TERRAIN } from '../../content/realtimeHybrid.ts';

const R = 95;
const half = R * 1.15;
const starts = [
  [-0.35 * R, 0],
  [0.35 * R, 0],
] as const;
const gorge = RT_TERRAIN.canyon.variants.find((v) => v.id === 'gorge')!;
const plan = gorge.plan!;

describe('the planned gorge', () => {
  it('is a trial by id only, never the seed’s pick', () => {
    for (let seed = 1; seed <= 30; seed++) expect(pickVariant('canyon', seed).id).not.toBe('gorge');
  });

  it('picks each of its layouts over a run of seeds, the same one for the same seed, mirrored or not', () => {
    const seen = new Set<string>();
    const mirrored = new Set<boolean>();
    for (let seed = 1; seed <= 40; seed++) {
      const a = planOf(plan, seed, half, starts);
      // Each plan fills its metre grid, so the replay is checked on a few seeds only, to keep it quick on a busy run.
      if (seed <= 3) expect(planOf(plan, seed, half, starts).layout).toBe(a.layout);
      seen.add(a.layout);
      mirrored.add(a.mirror);
    }
    expect([...seen].sort()).toEqual(['bay', 'bend', 'fork', 'narrows']);
    expect([...mirrored].sort()).toEqual([false, true]);
  });

  it('keeps every start well inside the floor, and runs the floor off the map both ways', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const P = planOf(plan, seed, half, starts);
      for (const [x, y] of starts) expect(P.wall(x, y).d, `seed ${seed}`).toBeLessThan(-15);
      for (const side of [-1, 1]) {
        let open = false;
        for (let y = -half; y < half && !open; y += 2) open = P.wall(side * half, y).d < 0;
        expect(open, `seed ${seed} side ${side}`).toBe(true);
      }
    }
  });

  it('climbs in steps away from the floor, never in bands round the middle', () => {
    const P = planOf(plan, 5, half, starts);
    // (the faces after the first stand that far apart)
    for (let k = 1; k < P.faces.length; k++) {
      const gap = P.faces[k]! - P.faces[k - 1]!;
      expect(gap).toBeGreaterThanOrEqual(plan.steps.depth[0]);
      expect(gap).toBeLessThanOrEqual(plan.steps.depth[1]);
    }
    // (the floor itself is level, the ground past the last face as high as every step)
    expect(P.rise(starts[0][0], starts[0][1])).toBe(0);
    let far = 0;
    for (let x = -half; x < half; x += 4)
      for (let y = -half; y < half; y += 4)
        if (P.wall(x, y).d > P.faces.at(-1)! + 10) far = Math.max(far, P.rise(x, y));
    expect(far).toBeGreaterThan(plan.steps.count * plan.steps.high[0] * (1 - plan.swell[0]));
  });

  it('lays a fight on it: the starts level and clear, the landmarks where the layout puts them', () => {
    const g = makeGround('canyon', 7, R, 0, () => 10, starts, undefined, { variant: 'gorge' })!;
    expect(g.look.variant).toBe('gorge');
    const [a, b] = starts.map(([x, y]) => groundAt(g, x, y));
    expect(Math.abs(a! - b!)).toBeLessThan(2);
    for (const p of g.props) {
      if (p.scenery) continue;
      for (const [x, y] of starts)
        expect(Math.hypot(p.x - x, p.y - y), `${p.layer} ${p.name}`).toBeGreaterThan(3);
    }
    const P = planOf(plan, 7, g.half, starts);
    // (the towers, not the boulders heaped at their feet)
    const giants = g.props.filter((p) => p.layer === 'giants' && p.solid);
    expect(giants.length).toBeGreaterThan(0);
    // (each giant's middle near one of the layout's spots: its pivot is off its middle by at most its reach)
    for (const p of giants)
      expect(Math.min(...P.marks.map(([x, y]) => Math.hypot(p.x - x, p.y - y) - p.r))).toBeLessThan(
        1,
      );
  });

  it('places the rock by where it stands: pillars up the terraces, the floor’s middle open', () => {
    const g = makeGround('canyon', 11, R, 0, () => 10, starts, undefined, { variant: 'gorge' })!;
    const P = planOf(plan, 11, g.half, starts);
    // (only stones stand far out on the floor: the deepest zone is the fallen pillars' at 16 m in, its heap a few metres
    // past that)
    for (const p of g.props) {
      if (p.scenery || p.layer === 'stones') continue;
      expect(P.wall(p.x, p.y).d + p.r, `${p.layer} ${p.name}`).toBeGreaterThan(-24);
    }
  });
});
