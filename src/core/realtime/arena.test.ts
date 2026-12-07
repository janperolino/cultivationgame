// R5.10.6, the arena editor (plan.md): an arena made by hand is laid as the rules' rock from its own grid, so a body
// stops where its walls are, its blocks still break, and a saved arena reads back the same.
import { describe, expect, it } from 'vitest';
import {
  addBlock,
  arenaCells,
  arenaKit,
  arenaRadius,
  brushCells,
  canBlock,
  cloneKit,
  emptyKit,
  kitArena,
  readArena,
  removeBlockAt,
  setTiers,
  type RtArena,
} from './arena.ts';
import { createFight, lineUp, noControls, stepFight, type RtControls } from './fight.ts';
import { hitChunk, makeGround, tierAt } from './ground.ts';
import { RT_BODY, RT_FEEL_R2C } from '../../content/realtime.ts';
import { RT_KIT } from '../../content/realtimeGround.ts';

/** A flat arena of n cells with a wall `tiers` high along row `row` (all of it north of that row raised). */
function walled(n = 40, row = 12, tiers = 2): RtArena {
  const k = emptyKit(n);
  const cells: number[] = [];
  for (let j = 0; j < row; j++) for (let i = 0; i < n; i++) cells.push(j * n + i);
  setTiers(k, cells, tiers);
  return kitArena(k, 'test', 'canyon', 9);
}

const duelOn = (arena: RtArena) =>
  createFight(
    1,
    lineUp([
      { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
      { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
    ]),
    'ground',
    RT_FEEL_R2C,
    undefined,
    'none',
    arena,
  );

describe('arenas made by hand', () => {
  it('saves a seeded canyon as an arena that lays the same rock', () => {
    const seeded = makeGround('canyon', 5, 45, 0, () => 10)!;
    const arena = kitArena(seeded.kit!, 'from-seed', 'canyon', 5);
    expect(arena.n).toBe(arenaCells(45));
    const laid = makeGround('none', 0, 45, 0, () => 10, undefined, undefined, arena)!;
    expect(laid.kind).toBe('canyon');
    expect(laid.n).toBe(seeded.n);
    expect(laid.heights).toEqual(seeded.heights);
    expect(laid.kit!.salt).toBe(seeded.kit!.salt);
    expect(laid.kit!.blocks.map((b) => [b.i, b.j, b.levels])).toEqual(seeded.kit!.blocks.map((b) => [b.i, b.j, b.levels]));
  });

  it('reads back what it saved, and refuses what is not an arena', () => {
    const a = walled();
    const k = arenaKit(a);
    addBlock(k, 20, 20, 2);
    const saved = JSON.parse(JSON.stringify(kitArena(k, 'x', 'canyon', 9))) as unknown;
    const back = readArena(saved);
    expect(arenaKit(back).tiers).toEqual(k.tiers);
    expect(back.blocks).toEqual([{ i: 20, j: 20, levels: 2 }]);
    expect(() => readArena({ ...a, version: 99 })).toThrow();
    expect(() => readArena({ ...a, rows: a.rows.slice(1) })).toThrow();
    expect(() => readArena({ ...a, rows: a.rows.map((r) => r.replace('0', '!')) })).toThrow();
    expect(() => readArena(null)).toThrow();
  });

  it('gives the fight the arena grid as its whole map', () => {
    const a = walled(40);
    const fight = duelOn(a);
    expect(fight.radius).toBeCloseTo(arenaRadius(a));
    expect(fight.ground!.half).toBeCloseTo((40 * RT_KIT.cell) / 2);
    expect(fight.ground!.n % 40).toBe(0);
  });

  it('stops a walker with its edge on a painted wall', () => {
    const n = 40;
    const row = 12;
    const fight = duelOn(walled(n, row));
    const g = fight.ground!;
    const k = g.kit!;
    const line = -k.half + row * k.cell;
    expect(tierAt(g, 0, line - 1)).toBe(2 * RT_KIT.tier);
    expect(tierAt(g, 0, line + 1)).toBe(0);
    g.things.length = 0;
    const f = fight.fighters[0]!;
    Object.assign(f, { x: 0, y: line + 4, z: 0, air: false, vx: 0, vy: 0 });
    Object.assign(fight.fighters[1]!, { x: 10, y: 20 });
    for (let s = 0; s < 120; s++) {
      const hands: RtControls[] = [{ ...noControls(), moveY: -1 }, noControls()];
      stepFight(fight, hands);
      expect(f.y - line).toBeGreaterThan(RT_BODY.radius - 0.01);
    }
    expect(f.z).toBe(0);
    expect(f.y - line).toBeLessThan(RT_BODY.radius + 0.05);
  });

  it('lays a placed block as rock that breaks, level by level', () => {
    const k = arenaKit(walled());
    expect(addBlock(k, 20, 24, 2)).toBe(true);
    const g = makeGround('none', 0, 40, 0, () => 10, undefined, undefined, kitArena(k, 'b', 'canyon', 9))!;
    const b = g.kit!.blocks[0]!;
    const x = -g.half + (b.i + 1) * RT_KIT.cell;
    const y = -g.half + (b.j + 1) * RT_KIT.cell;
    expect(tierAt(g, x, y)).toBe(2 * RT_KIT.tier);
    const top = g.chunks[b.chunks[1]!]!;
    expect(top.solid).toBe(false);
    expect(hitChunk(g, top, top.hp + 1, x, y, 0)).toBeGreaterThan(0);
    expect(tierAt(g, x, y)).toBe(RT_KIT.tier);
  });

  it('keeps the brushes to the rules: blocks on the floor only, and raised ground takes a block away', () => {
    const k = arenaKit(walled(40, 12));
    // (on the wall, off the grid, overlapping)
    expect(canBlock(k, 4, 4)).toBe(false);
    expect(canBlock(k, 39, 30)).toBe(false);
    expect(addBlock(k, 10, 20, 1)).toBe(true);
    expect(canBlock(k, 11, 21)).toBe(false);
    expect(addBlock(k, 14, 20, 1)).toBe(true);
    // raising a cell of the first takes it away, and the second keeps its cells
    expect(setTiers(k, [21 * 40 + 11], 1)).toBe(true);
    expect(k.blocks.map((b) => b.i)).toEqual([14]);
    expect(k.blockOf[20 * 40 + 14]).toBe(0);
    expect(k.blockOf[20 * 40 + 10]).toBe(-1);
    expect(removeBlockAt(k, 21 * 40 + 15)).toBe(true);
    expect(k.blocks.length).toBe(0);
    expect(setTiers(k, [21 * 40 + 11], 1)).toBe(false);
  });

  it('paints a square brush inside the grid, and a copy stands apart from its original', () => {
    const k = emptyKit(10);
    expect(brushCells(k, 5, 5, 3).length).toBe(9);
    expect(brushCells(k, 0, 0, 3).length).toBe(4);
    const copy = cloneKit(k);
    setTiers(copy, [0], 3);
    expect(k.tiers[0]).toBe(0);
    expect(copy.tiers[0]).toBe(3);
  });
});
