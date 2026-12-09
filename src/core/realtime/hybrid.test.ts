// R5.10.13, the hybrid ground (plan.md): rolling ground stepped into terraces of stacked rock, with models set into
// it, laid the same from the same seed, each model stamped into the rules' heights by its footprint, the starts on
// even ground, a walker stopped at the rock as drawn, and the rock breaking: each model its own chunk, as tough as its
// kind, and what is stacked on it coming down with it.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createFight,
  lineUp,
  noControls,
  stepFight,
  type RtControls,
  type RtFight,
} from './fight.ts';
import { CANYON_SHAPE, breakChunk, hitChunk, makeGround, tierAt, type RtGround } from './ground.ts';
import { dropBuried, propHeight, propVolume, toughOf } from './hybrid.ts';
import { RT_BODY, RT_FEEL_NOW, RT_FEEL_R2C, type RtFeel } from '../../content/realtime.ts';
import { RT_GROUND } from '../../content/realtimeGround.ts';
import { CANYON_HYBRID } from '../../content/realtimeHybrid.ts';

// (at the dev fight's canyon's size: a duel's arena of 95 m)
const canyon = (seed: number, R = 95): RtGround => makeGround('canyon', seed, R, 0, () => 10)!;

function duel(seed = 1, feel: RtFeel = RT_FEEL_R2C): RtFight {
  return createFight(
    seed,
    lineUp([
      { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
      { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
    ]),
    'ground',
    feel,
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
    for (const id of ['walls', 'rim', 'boulders', 'stones']) expect(layers.has(id)).toBe(true);
    const b = canyon(4);
    expect(b.props).toEqual(a.props);
    expect(Array.from(b.heights)).toEqual(Array.from(a.heights));
    expect(canyon(5).props).not.toEqual(a.props);
  });

  it('opens on a floor a body can walk, and steps up in terraces either side of it', () => {
    const g = canyon(6);
    const floor = CANYON_HYBRID.walls!.floor * g.half;
    const roll = g.roll!;
    let lo = Infinity;
    let hi = -Infinity;
    let steepest = 0;
    for (let j = 0; j < g.n; j++) {
      const y = -g.half + (j + 0.5) * g.cell;
      // (short of where the first step's wandering line, and a ramp's foot, can come in to)
      if (
        Math.abs(y) >
        floor -
          3 -
          CANYON_HYBRID.walls!.ramp.run / 2 -
          CANYON_HYBRID.walls!.wobble.reduce((s, [a]) => s + a, 0)
      )
        continue;
      for (let i = 0; i + 1 < g.n; i++) {
        const k = j * g.n + i;
        lo = Math.min(lo, roll[k]!);
        hi = Math.max(hi, roll[k]!);
        steepest = Math.max(steepest, Math.abs(roll[k + 1]! - roll[k]!) / g.cell);
      }
    }
    expect(hi - lo).toBeLessThan(4);
    expect(steepest).toBeLessThan(RT_GROUND.steep);
    // north and south the ground climbs, step by step, well past a leap
    const at = (y: number) => {
      const j = Math.floor((y + g.half) / g.cell);
      let s = 0;
      for (let i = 0; i < g.n; i++) s += roll[j * g.n + i]!;
      return s / g.n;
    };
    expect(at(-g.half * 0.8) - at(0)).toBeGreaterThan(12);
    expect(at(g.half * 0.6) - at(0)).toBeGreaterThan(5);
  });

  it('stacks the terraces faces in rows of rock: a tall step takes rocks standing on rocks', () => {
    const g = canyon(8);
    const walls = g.props!.filter((p) => p.layer === 'walls');
    expect(walls.length).toBeGreaterThan(60);
    const stacked = walls.filter((p) => (g.chunks[p.chunk!]!.holds ?? []).length > 0);
    expect(stacked.length).toBeGreaterThan(5);
  });

  it('stamps each model into the heights by its footprint: its top is the rules rock there, smoothed underfoot', () => {
    const g = canyon(7);
    for (const p of g.props!.filter((q) => q.layer === 'walls' || q.layer === 'rim').slice(0, 30)) {
      let most = -Infinity;
      // (at the rules' cells' middles, where they read the ground)
      const at = (v: number) => -g.half + (Math.floor((v + g.half) / g.cell) + 0.5) * g.cell;
      for (let y = at(p.y - p.r); y <= p.y + p.r; y += g.cell)
        for (let x = at(p.x - p.r); x <= p.x + p.r; x += g.cell) {
          const h = propHeight(p, x, y);
          if (!Number.isNaN(h)) {
            most = Math.max(most, h);
            // (its spikes knocked off for feet, never more than walkSink: RT_GROUND.walkFill, walkCut)
            if (Math.abs(x) < g.half && Math.abs(y) < g.half)
              expect(tierAt(g, x, y)).toBeGreaterThanOrEqual(h - RT_GROUND.walkSink - 1e-3);
          }
        }
      if (Math.abs(p.x) < g.half - p.r && Math.abs(p.y) < g.half - p.r)
        expect(most).toBeGreaterThan(p.top - 0.6);
    }
  });

  it('opens on even ground: the starts stand clear of every big model', () => {
    const fight = duel(3);
    const g = fight.ground!;
    for (const f of fight.fighters) {
      for (const p of g.props!.filter((q) => q.layer !== 'stones'))
        expect(Math.hypot(p.x - f.x, p.y - f.y)).toBeGreaterThan(p.r);
      for (const [dx, dy] of [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ] as const)
        expect(Math.abs(tierAt(g, f.x + dx, f.y + dy) - tierAt(g, f.x, f.y))).toBeLessThan(
          RT_GROUND.step,
        );
    }
  });

  it('lays it at a grand scale: a few giants, peaks past the edge drawn only, groups not sprinkles, nothing wholly buried', () => {
    for (const seed of [3, 7]) {
      const g = canyon(seed);
      const props = g.props!;
      // (Jan: "Its the sense of scale that really matters": a handful of towers well over 100 m, three times the rest)
      const giants = props.filter((p) => p.layer === 'giants' && p.top - p.z > 100);
      expect(giants.length).toBeGreaterThanOrEqual(1);
      expect(giants.length).toBeLessThanOrEqual(4);
      const rest = props.filter((p) => !p.scenery && p.layer !== 'giants' && p.layer !== 'rim');
      expect(Math.max(...rest.map((p) => p.top - p.z))).toBeLessThan(
        Math.min(...giants.map((p) => p.top - p.z)) / 1.4,
      );
      // the backdrop: past the map's edge, never rock a body meets
      const scenery = props.filter((p) => p.scenery);
      expect(scenery.length).toBeGreaterThan(3);
      for (const p of scenery) {
        expect(p.chunk).toBeUndefined();
        expect(Math.abs(p.x) - p.r >= g.half || Math.abs(p.y) - p.r >= g.half).toBe(true);
      }
      // grouped: most stones have another within a few metres, and the groups stand apart
      const stones = props.filter((p) => p.layer === 'stones');
      const huddled = stones.filter((p) =>
        stones.some((q) => q !== p && Math.hypot(q.x - p.x, q.y - p.y) < 6),
      );
      expect(huddled.length / stones.length).toBeGreaterThan(0.8);
      // (Jan: "Overlapping is fine but too much of it and it looks ugly"): no model left wholly inside others
      expect(dropBuried(props).length).toBe(props.length);
    }
  });

  it('stops a walker at a terrace wall, as drawn: it never stands inside the rock', () => {
    const fight = duel(2);
    const g = fight.ground!;
    g.things.length = 0;
    // the first rock north of the floor's middle line, walked at straight from it (whatever stands first, a step's row
    // or a rock on its foot)
    const f = fight.fighters[0]!;
    const sx = 0;
    const sy = -1;
    Object.assign(f, { x: sx, y: sy, z: tierAt(g, sx, sy), air: false, vx: 0, vy: 0 });
    Object.assign(fight.fighters[1]!, { x: 20, y: 0, z: tierAt(g, 20, 0) });
    const z0 = f.z;
    for (let s = 0; s < 360; s++) {
      const hands: RtControls[] = [{ ...noControls(), moveY: -1 }, noControls()];
      stepFight(fight, hands);
      expect(tierAt(g, f.x, f.y) - f.z).toBeLessThan(RT_GROUND.step + 1e-3);
    }
    // it walked up to the wall and stopped there, on the floor's level, not up the step
    expect(f.y).toBeLessThan(sy - 2);
    expect(f.z - z0).toBeLessThan(2);
    // and short of the rock by its body and its pad, so the figure leaning in with its sword out stays clear of it
    // (Jan: "fix collisions. Player can clip through again. Remember that the player is a leaning more")
    const keep = RT_BODY.radius + RT_GROUND.rockPad;
    for (let j = 0; j < g.n; j++)
      for (let i = 0; i < g.n; i++) {
        if (g.heights[j * g.n + i]! <= f.z + RT_GROUND.step) continue;
        const ax = -g.half + i * g.cell;
        const ay = -g.half + j * g.cell;
        const d = Math.hypot(
          f.x - Math.max(ax, Math.min(ax + g.cell, f.x)),
          f.y - Math.max(ay, Math.min(ay + g.cell, f.y)),
        );
        expect(d).toBeGreaterThan(keep - 0.05);
      }
  });

  it('steps up a ledge past a step, with a bounce, and stops at one past the step up', () => {
    // (the game's feel: a slope too steep to walk is a wall, so a ledge is told from a face)
    const fight = duel(2, RT_FEEL_NOW);
    const g = fight.ground!;
    g.things.length = 0;
    const f = fight.fighters[0]!;
    const at = (x: number, y: number) => tierAt(g, x, y);
    /** A spot with a ledge `lo` to `hi` metres high 1.2 m north of it, level beyond, and level ground behind. */
    const ledge = (lo: number, hi: number): [number, number] | null => {
      for (let y = -g.half * 0.6; y < g.half * 0.6; y += 0.5)
        for (let x = -g.half * 0.6; x < g.half * 0.6; x += 0.5) {
          const h0 = at(x, y);
          const up = at(x, y - 1.2) - h0;
          if (up < lo || up > hi) continue;
          if (
            Math.abs(at(x, y - 2.6) - at(x, y - 1.2)) > 0.2 ||
            Math.abs(at(x, y + 0.6) - h0) > 0.1
          )
            continue;
          if (
            [-0.4, 0.4].some(
              (dx) =>
                Math.abs(at(x + dx, y - 1.2) - h0 - up) > 0.3 || Math.abs(at(x + dx, y) - h0) > 0.1,
            )
          )
            continue;
          return [x, y];
        }
      return null;
    };
    const walk = ([x, y]: [number, number]) => {
      Object.assign(f, {
        x,
        y,
        z: at(x, y),
        fallFrom: at(x, y),
        air: false,
        vx: 0,
        vy: 0,
        bounceAt: -1,
      });
      const z0 = f.z;
      // (the highest its feet got: past the ledge it walks on, and may walk off the far side)
      let most = 0;
      for (let s = 0; s < 90; s++) {
        stepFight(fight, [{ ...noControls(), moveY: -1 }, noControls()]);
        if (!f.air) most = Math.max(most, f.z - z0);
      }
      return most;
    };
    // (Jan: "maybe just do the hop if the step up ahead is bigger than usual")
    const low = ledge(RT_GROUND.step + 0.15, RT_GROUND.stepUp * f.reach - 0.1)!;
    expect(low).not.toBeNull();
    expect(walk(low)).toBeGreaterThan(RT_GROUND.step);
    expect(f.bounceAt).toBeGreaterThan(0);
    const high = ledge(RT_GROUND.stepUp * f.reach + 0.3, 3)!;
    expect(high).not.toBeNull();
    expect(walk(high)).toBeLessThan(RT_GROUND.step);
  });

  it('breaks a model as rock: its integrity its volume times its kinds toughness, the edge never', () => {
    const g = canyon(9);
    const rim = g.props!.find((p) => p.layer === 'rim')!;
    expect(g.chunks[rim.chunk!]!.solid).toBe(true);
    const boulders = g.props!.filter((p) => p.layer === 'boulders');
    const b = boulders[0]!;
    const c = g.chunks[b.chunk!]!;
    expect(c.solid).toBe(false);
    expect(c.volume).toBeCloseTo(propVolume(b), 3);
    expect(c.hpMax).toBeCloseTo(g.rock * c.volume * toughOf(b.name), 3);
    // (a bigger one of the same kind is that much tougher, by its own volume, stretched as it stands)
    const big = boulders
      .filter((q) => q.name === b.name)
      .sort((x, y) => propVolume(y) - propVolume(x))[0]!;
    expect(g.chunks[big.chunk!]!.hpMax / c.hpMax).toBeCloseTo(propVolume(big) / propVolume(b), 3);
    // a blow short of it holds; one past it brings the rock down to the ground under it
    expect(hitChunk(g, c, c.hp * 0.5, b.x, b.y, 0)).toBe(-1);
    expect(c.broken).toBe(false);
    hitChunk(g, c, c.hpMax, b.x, b.y, 0);
    expect(c.broken).toBe(true);
    for (const k of c.cells)
      if (g.top[k] === c.id) throw new Error('a broken rock still tops a cell');
    expect(tierAt(g, b.x, b.y)).toBeLessThan(b.top - 0.3);
  });

  it('brings down what is stacked on a rock when it breaks: nothing floats', () => {
    const g = canyon(8);
    const lower = g.props!.find(
      (p) => p.layer === 'walls' && (g.chunks[p.chunk!]!.holds ?? []).length > 0,
    )!;
    const held = g.chunks[lower.chunk!]!.holds!.map((id) => g.chunks[id]!);
    const before = g.chunks.filter((c) => c.broken).length;
    breakChunk(g, g.chunks[lower.chunk!]!, 0);
    for (const c of held) expect(c.broken).toBe(true);
    // (and only that: a wall doesn't come down along its length from one rock)
    const fell = g.chunks.filter((c) => c.broken).length - before;
    expect(fell).toBeLessThan(1 + held.length * 4);
  });

  it('covers ground too steep to walk with rock, so what cannot be walked up reads as rock', () => {
    const g = canyon(11);
    const roll = g.roll!;
    let steep = 0;
    let under = 0;
    for (let j = 1; j < g.n - 1; j++)
      for (let i = 1; i < g.n - 1; i++) {
        const k = j * g.n + i;
        const gx = (roll[k + 1]! - roll[k - 1]!) / (2 * g.cell);
        const gy = (roll[k + g.n]! - roll[k - g.n]!) / (2 * g.cell);
        if (Math.hypot(gx, gy) <= RT_GROUND.steep * 1.2) continue;
        steep++;
        if (g.heights[k]! > roll[k]! + 0.5) under++;
      }
    expect(steep).toBeGreaterThan(100);
    // (what is left bare is at rocks' edges, where a rock's surface comes down to meet the ground)
    expect(under / steep).toBeGreaterThan(0.85);
  });

  it('stands its cliffs taller than its trees: no ancient trees, and the north rises well over a pine', () => {
    const g = canyon(12);
    expect(g.things.some((t) => t.kind === 'ancient')).toBe(false);
    const pine = 11;
    const steps = g.props!.filter((p) => p.layer === 'walls');
    expect(steps.reduce((m, p) => Math.max(m, p.top - p.z), 0)).toBeGreaterThan(pine);
    expect(g.peak).toBeGreaterThan(pine * 3);
  });

  it('keeps the tier kit when the switch is off', () => {
    CANYON_SHAPE.hybrid = false;
    const g = canyon(4);
    expect(g.kit).toBeTruthy();
    expect(g.props).toBeUndefined();
  });
});
