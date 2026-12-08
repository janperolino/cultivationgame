// R5.10.13, the hybrid ground (plan.md): rolling ground with models set into it, laid the same from the same seed,
// each model stamped into the rules' heights by its footprint, the starts on even ground, and a walker stopped at the
// rock as drawn.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFight, lineUp, noControls, stepFight, type RtControls, type RtFight } from './fight.ts';
import { CANYON_SHAPE, makeGround, tierAt, type RtGround } from './ground.ts';
import { propHeight } from './hybrid.ts';
import { RT_FEEL_R2C } from '../../content/realtime.ts';
import { RT_GROUND } from '../../content/realtimeGround.ts';

const canyon = (seed: number, R = 45): RtGround => makeGround('canyon', seed, R, 0, () => 10)!;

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

describe('the hybrid ground', () => {
  beforeEach(() => {
    CANYON_SHAPE.hybrid = true;
  });
  afterEach(() => {
    CANYON_SHAPE.hybrid = false;
  });

  it('lays rolling ground and models, not the kit, the same from the same seed', () => {
    const a = canyon(4);
    expect(a.kit).toBeUndefined();
    expect(a.props!.length).toBeGreaterThan(20);
    const layers = new Set(a.props!.map((p) => p.layer));
    for (const id of ['rim', 'buttes', 'stacks', 'boulders', 'stones']) expect(layers.has(id)).toBe(true);
    const b = canyon(4);
    expect(b.props).toEqual(a.props);
    expect(Array.from(b.heights)).toEqual(Array.from(a.heights));
    expect(canyon(5).props).not.toEqual(a.props);
  });

  it('rolls: slopes a body can walk, a few metres from low to high', () => {
    const g = canyon(6);
    const roll = g.roll!;
    let lo = Infinity;
    let hi = -Infinity;
    let steepest = 0;
    for (let j = 0; j < g.n; j++)
      for (let i = 0; i + 1 < g.n; i++) {
        const k = j * g.n + i;
        lo = Math.min(lo, roll[k]!);
        hi = Math.max(hi, roll[k]!);
        steepest = Math.max(steepest, Math.abs(roll[k + 1]! - roll[k]!) / g.cell);
      }
    expect(hi - lo).toBeGreaterThan(1);
    expect(hi - lo).toBeLessThan(6);
    expect(steepest).toBeLessThan(RT_GROUND.steep);
  });

  it('stamps each model into the heights by its footprint: its top is the rules rock there', () => {
    const g = canyon(7);
    for (const p of g.props!.filter((q) => q.layer === 'buttes' || q.layer === 'rim').slice(0, 20)) {
      let most = -Infinity;
      // (at the rules' cells' middles, where they read the ground)
      const at = (v: number) => -g.half + (Math.floor((v + g.half) / g.cell) + 0.5) * g.cell;
      for (let y = at(p.y - p.r); y <= p.y + p.r; y += g.cell)
        for (let x = at(p.x - p.r); x <= p.x + p.r; x += g.cell) {
          const h = propHeight(p, x, y);
          if (!Number.isNaN(h)) {
            most = Math.max(most, h);
            if (Math.abs(x) < g.half && Math.abs(y) < g.half) expect(tierAt(g, x, y)).toBeGreaterThanOrEqual(h - 1e-3);
          }
        }
      expect(most).toBeGreaterThan(p.top - 0.6);
    }
  });

  it('opens on even ground: the starts stand clear of every big model', () => {
    const fight = duel(3);
    const g = fight.ground!;
    for (const f of fight.fighters) {
      for (const p of g.props!.filter((q) => q.layer !== 'stones')) expect(Math.hypot(p.x - f.x, p.y - f.y)).toBeGreaterThan(p.r);
      for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const)
        expect(Math.abs(tierAt(g, f.x + dx, f.y + dy) - tierAt(g, f.x, f.y))).toBeLessThan(RT_GROUND.step);
    }
  });

  it('stops a walker at a butte, as drawn: it never stands inside the rock', () => {
    const fight = duel(2);
    const g = fight.ground!;
    g.things.length = 0;
    // the nearest butte to the middle, walked at from open ground beside it
    const butte = g.props!.filter((p) => p.layer === 'buttes').sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0]!;
    const ux = -butte.x / Math.hypot(butte.x, butte.y);
    const uy = -butte.y / Math.hypot(butte.x, butte.y);
    const f = fight.fighters[0]!;
    const sx = butte.x + ux * (butte.r + 4);
    const sy = butte.y + uy * (butte.r + 4);
    Object.assign(f, { x: sx, y: sy, z: tierAt(g, sx, sy), air: false, vx: 0, vy: 0 });
    Object.assign(fight.fighters[1]!, { x: -sx, y: -sy, z: tierAt(g, -sx, -sy) });
    let rose = 0;
    for (let s = 0; s < 240; s++) {
      const hands: RtControls[] = [{ ...noControls(), moveX: -ux, moveY: -uy }, noControls()];
      const z0 = f.z;
      stepFight(fight, hands);
      rose = Math.max(rose, f.z - z0);
      // (where it stands, the rock is no higher than its feet plus a step)
      expect(tierAt(g, f.x, f.y) - f.z).toBeLessThan(RT_GROUND.step + 1e-3);
    }
    expect(rose).toBeLessThan(RT_GROUND.step + 1e-3);
    // it got to the rock and stopped there, short of the butte's middle
    expect(Math.hypot(f.x - butte.x, f.y - butte.y)).toBeLessThan(butte.r + 2);
    expect(Math.hypot(f.x - butte.x, f.y - butte.y)).toBeGreaterThan(0.5);
  });

  it('keeps the tier kit when the switch is off', () => {
    CANYON_SHAPE.hybrid = false;
    const g = canyon(4);
    expect(g.kit).toBeTruthy();
    expect(g.props).toBeUndefined();
  });
});
