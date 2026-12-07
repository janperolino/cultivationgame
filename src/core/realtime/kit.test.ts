// R5.10.1, the canyon kit (plan.md): the layout snapped to the kit's grid, the rules' heights read from it, a body
// stopping with its edge on the wall line where the wall is drawn, and mesas that still break.
import { describe, expect, it } from 'vitest';
import { createFight, lineUp, noControls, stepFight, type RtControls, type RtFight } from './fight.ts';
import { CANYON_SHAPE, bodyOut, hitChunk, makeGround, tierAt, type RtGround } from './ground.ts';
import { kitCell } from './kit.ts';
import { RT_BODY, RT_FEEL_R2C } from '../../content/realtime.ts';
import { RT_KIT } from '../../content/realtimeGround.ts';
import { RT_KIT_SETS } from '../../content/realtimeSets.ts';

function duel(seed = 1): RtFight {
  return createFight(
    seed,
    lineUp([
      { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
      { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
    ]),
    'ground',
    RT_FEEL_R2C,
    undefined,
    'canyon',
  );
}

const canyon = (seed: number, R = 45): RtGround => makeGround('canyon', seed, R, 0, () => 10)!;

describe('the canyon kit', () => {
  it('snaps the canyon to the kit grid: whole tiers on whole cells, the rules cells nested in them', () => {
    expect(CANYON_SHAPE.kit).toBe(true);
    const g = canyon(3);
    const k = g.kit!;
    expect(k).toBeTruthy();
    expect(g.n).toBe(k.n * k.per);
    expect(g.half).toBeCloseTo(k.half);
    expect(g.cell * k.per).toBeCloseTo(RT_KIT.cell);
    let walls = 0;
    for (let j = 0; j < g.n; j++)
      for (let i = 0; i < g.n; i++) {
        const x = -g.half + (i + 0.5) * g.cell;
        const y = -g.half + (j + 0.5) * g.cell;
        const c = kitCell(k, x, y);
        const h = g.heights[j * g.n + i]!;
        // whole tiers, and the same height over the whole kit cell
        expect(h / RT_KIT.tier).toBeCloseTo(Math.round(h / RT_KIT.tier));
        if (k.blockOf[c]! < 0) expect(h).toBe(k.tiers[c]! * RT_KIT.tier);
        if (i > 0 && h !== g.heights[j * g.n + i - 1]) {
          walls++;
          // a change of height only ever on a kit cell's edge
          expect(i % k.per).toBe(0);
        }
      }
    expect(walls).toBeGreaterThan(20);
  });

  it('lays the same layout from the same seed, and another from another', () => {
    expect(canyon(5).heights).toEqual(canyon(5).heights);
    expect(canyon(5).heights).not.toEqual(canyon(6).heights);
  });

  it('stops a walker with its edge on the wall line, where the wall is drawn', () => {
    const fight = duel(2);
    const g = fight.ground!;
    const k = g.kit!;
    // a straight wall to the north of a stretch of open floor
    let spot: [number, number] | null = null;
    for (let j = 2; j < k.n - 4 && !spot; j++)
      for (let i = 2; i < k.n - 2 && !spot; i++) {
        // (inside the arena's ring, which holds fighters in)
        let ok = Math.hypot(-k.half + (i + 0.5) * k.cell, -k.half + j * k.cell) < g.radius - 6;
        for (let a = -1; a <= 1 && ok; a++) {
          const wall = (j - 1) * k.n + i + a;
          if (!k.tiers[wall]) ok = false;
          for (let b = 0; b < 3 && ok; b++) {
            const c = (j + b) * k.n + i + a;
            if (k.tiers[c] || k.blockOf[c]! >= 0) ok = false;
          }
        }
        if (ok) spot = [i, j];
      }
    expect(spot).not.toBeNull();
    const [i, j] = spot!;
    const line = -k.half + j * k.cell;
    const x = -k.half + (i + 0.5) * k.cell;
    g.things.length = 0;
    const f = fight.fighters[0]!;
    Object.assign(f, { x, y: line + 4, z: 0, air: false, vx: 0, vy: 0 });
    const o = fight.fighters[1]!;
    Object.assign(o, { x: -x, y: -line });
    for (let s = 0; s < 120; s++) {
      const hands: RtControls[] = [{ ...noControls(), moveY: -1 }, noControls()];
      stepFight(fight, hands);
      expect(f.y - line).toBeGreaterThan(RT_BODY.radius - 0.01);
    }
    expect(f.z).toBe(0);
    expect(f.y - line).toBeLessThan(RT_BODY.radius + 0.05);
  });

  it('pushes a body out of the rock it overlaps, along the wall', () => {
    const g = canyon(4);
    const k = g.kit!;
    // a floor cell with the cell to its east higher
    let found = false;
    for (let c = 0; c < k.n * k.n - 1 && !found; c++) {
      const i = c % k.n;
      if (i >= k.n - 1 || k.tiers[c] || !k.tiers[c + 1] || k.blockOf[c]! >= 0) continue;
      const line = -k.half + (i + 1) * k.cell;
      const y = -k.half + (Math.floor(c / k.n) + 0.5) * k.cell;
      const out = bodyOut(g, line - 0.2, y, 0.55, RT_BODY.radius)!;
      expect(out).not.toBeNull();
      expect(out.x).toBeCloseTo(line - RT_BODY.radius, 3);
      expect(out.y).toBeCloseTo(y, 3);
      expect(out.high).toBe(k.tiers[c + 1]! * k.tier);
      found = true;
    }
    expect(found).toBe(true);
    expect(bodyOut(g, -1000, -1000, 0, RT_BODY.radius)).toBeNull();
  });

  it('keeps the mesas breakable, block by block, down to what is under them', () => {
    let blocks = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const g = canyon(seed);
      for (const b of g.kit!.blocks) {
        blocks++;
        const top = g.chunks[b.chunks[b.levels - 1]!]!;
        expect(top.solid).toBe(false);
        const x = -g.half + (b.i + 1) * RT_KIT.cell;
        const y = -g.half + (b.j + 1) * RT_KIT.cell;
        expect(tierAt(g, x, y)).toBe(b.levels * RT_KIT.tier);
        expect(hitChunk(g, top, top.hp + 1, x, y, 0)).toBeGreaterThan(0);
        expect(top.broken).toBe(true);
        expect(tierAt(g, x, y)).toBe((b.levels - 1) * RT_KIT.tier);
      }
    }
    expect(blocks).toBeGreaterThan(3);
  });

  it('never breaks the walls and terraces', () => {
    const g = canyon(1);
    const wall = g.chunks[g.top.find((id) => id >= 0 && g.chunks[id]!.solid)!]!;
    expect(hitChunk(g, wall, 1e12, wall.x, wall.y, 0)).toBe(-1);
    expect(wall.broken).toBe(false);
  });

  it('lays R5.7 canyon behind the switch', () => {
    CANYON_SHAPE.kit = false;
    const g = canyon(1);
    CANYON_SHAPE.kit = true;
    expect(g.kit).toBeUndefined();
    expect(g.n).toBe(256);
  });

  it('stands an authored set piece on the floor, its footprint stamped into the rules heights', () => {
    const was = CANYON_SHAPE.sets;
    try {
      CANYON_SHAPE.sets = [{ name: 'butte_step', near: [0, -18] }];
      const g = canyon(3);
      const k = g.kit!;
      expect(k.sets.length).toBe(1);
      const set = k.sets[0]!;
      const def = RT_KIT_SETS.find((d) => d.name === 'butte_step')!;
      expect(set.cells).toBe(def.cells);
      let stamped = 0;
      for (let b = 0; b < set.cells; b++)
        for (let a = 0; a < set.cells; a++) {
          const c = (set.j + b) * k.n + set.i + a;
          const t = def.tiers[b * set.cells + a]!;
          // the footprint's tiers stand in the kit, and the rules' heights read them (so a body stops at the rock)
          expect(k.tiers[c]).toBe(t);
          expect(k.setOf[c]).toBe(t > 0 ? 0 : -1);
          const x = -k.half + (set.i + a + 0.5) * k.cell;
          const y = -k.half + (set.j + b + 0.5) * k.cell;
          expect(tierAt(g, x, y)).toBe(t * k.tier);
          if (t > 0) stamped++;
        }
      expect(stamped).toBeGreaterThan(10);
      // the same wishes stand the same way
      expect(canyon(3).kit!.sets).toEqual(k.sets);
    } finally {
      CANYON_SHAPE.sets = was;
    }
  });

  it('stands no set piece unless asked', () => {
    expect(canyon(3).kit!.sets).toEqual([]);
  });
});
