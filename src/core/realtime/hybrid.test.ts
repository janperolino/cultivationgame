// R5.10.13, the hybrid ground (plan.md): rolling ground stepped into terraces of stacked rock, with models set into
// it, laid the same from the same seed, each model stamped into the rules' heights by its footprint, the starts on
// even ground, a walker stopped at the rock as drawn, qinggong onto it, and the rock breaking: each model its
// own chunk, as tough as its kind, and what is stacked on it coming down with it.
import { describe, expect, it } from 'vitest';
import {
  createFight,
  lineUp,
  noControls,
  qinggongTarget,
  stepFight,
  type RtControls,
  type RtFight,
} from './fight.ts';
import { breakChunk, hitChunk, makeGround, tierAt, type RtGround } from './ground.ts';
import { dropBuried, propHeight, propVolume, toughOf } from './hybrid.ts';
import { RT_BODY, RT_FEEL_NOW, RT_FEEL_R2C, type RtFeel } from '../../content/realtime.ts';
import { RT_GROUND, RT_GROUNDS, RT_QINGGONG } from '../../content/realtimeGround.ts';
import { CANYON_HYBRID } from '../../content/realtimeHybrid.ts';

// (at the dev fight's canyon's size: a duel's arena of 95 m; its terraces, R5.10.17's first variant)
const canyon = (seed: number, R = 95): RtGround =>
  makeGround('canyon', seed, R, 0, () => 10, undefined, undefined, { variant: 'terraces' })!;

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
    { variant: 'terraces' },
  );
}

describe('the hybrid ground', () => {
  it('lays rolling ground and models the same from the same seed', () => {
    const a = canyon(4);
    expect(a.props.length).toBeGreaterThan(20);
    const layers = new Set(a.props.map((p) => p.layer));
    for (const id of ['walls', 'rim', 'boulders', 'stones']) expect(layers.has(id)).toBe(true);
    const b = canyon(4);
    expect(b.props).toEqual(a.props);
    expect(Array.from(b.heights)).toEqual(Array.from(a.heights));
    expect(canyon(5).props).not.toEqual(a.props);
  });

  it('opens on a floor a body can walk, and steps up in terraces either side of it', () => {
    const g = canyon(6);
    const floor = CANYON_HYBRID.walls!.floor * g.half;
    const roll = g.roll;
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
          CANYON_HYBRID.walls!.ramp!.run / 2 -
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
    const walls = g.props.filter((p) => p.layer === 'walls');
    expect(walls.length).toBeGreaterThan(60);
    const stacked = walls.filter((p) => (g.chunks[p.chunk!]!.holds ?? []).length > 0);
    expect(stacked.length).toBeGreaterThan(5);
  });

  it('stamps each model into the heights by its footprint: its top is the rules rock there, smoothed underfoot', () => {
    const g = canyon(7);
    for (const p of g.props.filter((q) => q.layer === 'walls' || q.layer === 'rim').slice(0, 30)) {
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
      for (const p of g.props.filter((q) => q.layer !== 'stones'))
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
      const props = g.props;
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
        // (ground rising no steeper than a walkable slope is walked, not a wall: bodyOut's R5.10.16 rule; the terrace
        // blocks cut from the L have a sloping ledge at their foot)
        if (g.heights[j * g.n + i]! <= f.z + RT_GROUND.step + d * RT_GROUND.steep) continue;
        expect(d).toBeGreaterThan(keep - 0.05);
      }
  });

  describe('qinggong (Space jumps to the cursor, chained on landing)', () => {
    // a lane 12 m wide cut north from the floor: level, then a step 2 m up, one 3 m more, and a wall 8 m more
    function lane() {
      const fight = duel(3, RT_FEEL_NOW);
      const g = fight.ground!;
      g.things.length = 0;
      const z0 = tierAt(g, 0, 0);
      const stair = (y: number) => (y > -8 ? 0 : y > -16 ? 2 : y > -24 ? 5 : 13);
      for (let j = 0; j < g.n; j++)
        for (let i = 0; i < g.n; i++) {
          const x = -g.half + (i + 0.5) * g.cell;
          const y = -g.half + (j + 0.5) * g.cell;
          if (Math.abs(x) < 6 && y < 4 && y > -34) g.heights[j * g.n + i] = z0 + stair(y);
        }
      const f = fight.fighters[0]!;
      Object.assign(f, { x: 0, y: 0, z: z0, air: false, vx: 0, vy: 0, focus: 0 });
      Object.assign(fight.fighters[1]!, { x: 30, y: 0, z: tierAt(g, 30, 0) });
      const step = (c: Partial<RtControls> = {}) =>
        stepFight(fight, [{ ...noControls(), aimX: 0, aimY: -12, ...c }, noControls()]);
      return { fight, g, f, z0, step };
    }

    it('lands exactly where the cursor points, up onto rock, never inside it, for a little Focus', () => {
      const { g, f, z0, step } = lane();
      step({ aimY: -9.5, qinggong: true });
      let t = 0;
      while (f.hop && t++ < 120) {
        step({ aimY: -9.5 });
        expect(tierAt(g, f.x, f.y) - f.z).toBeLessThan(0.05);
      }
      expect(f.hop).toBeNull();
      expect(f.air).toBe(false);
      expect(f.x).toBeCloseTo(0, 5);
      expect(f.y).toBeCloseTo(-9.5, 5);
      expect(f.z).toBeCloseTo(z0 + 2, 3);
      expect(f.focusSpent).toBeCloseTo(RT_QINGGONG.focus, 6);
      expect(f.hp).toBe(f.hpMax);
    });

    it('chains a press made in the air as it lands, each jump costing more Focus than the last', () => {
      const { f, z0, step } = lane();
      step({ aimY: -9.5, qinggong: true });
      for (let s = 0; s < 6; s++) step({ aimY: -9.5 });
      step({ aimY: -18, qinggong: true });
      // (where each lands: the second leaves on the step the first lands)
      const landings: number[] = [];
      for (let s = 0; s < 200 && landings.length < 2; s++) {
        const was = f.hop;
        step({ aimY: -18 });
        if (was && f.hop !== was) landings.push(was.y1);
      }
      expect(landings).toEqual([-9.5, -18]);
      expect(f.y).toBeCloseTo(-18, 5);
      expect(f.z).toBeCloseTo(z0 + 5, 3);
      expect(f.qgChain).toBe(2);
      expect(f.focusSpent).toBeCloseTo(RT_QINGGONG.focus * (1 + RT_QINGGONG.grow), 6);
    });

    it('pulls a cursor past its reach or up a wall back to the furthest place it can land on the way', () => {
      const { fight, f, z0 } = lane();
      // (the 8 m wall's top is past a jump's climb: the jump lands on the step under it instead)
      Object.assign(f, { y: -18, z: z0 + 5 });
      const to = qinggongTarget(fight, f, 0, -28)!;
      expect(to.z).toBeCloseTo(z0 + 5, 3);
      expect(to.y).toBeGreaterThan(-24);
      // (and a point past its reach is pulled in to its reach)
      Object.assign(f, { y: 0, z: z0 });
      const far = qinggongTarget(fight, f, 20, 0)!;
      expect(Math.hypot(far.x - f.x, far.y - f.y)).toBeLessThanOrEqual(
        RT_QINGGONG.range * f.reach + 1e-6,
      );
    });

    it('lets a dash go mid-jump from where it is, never taking it back to the jump’s way after', () => {
      const { f, step } = lane();
      step({ aimY: -9.5, qinggong: true });
      for (let s = 0; s < 14; s++) step({ aimY: -9.5 });
      expect(f.air).toBe(true);
      step({ aimY: -9.5, moveX: 1, dash: true, move: 'water-escape', dashAlong: true });
      expect(f.hop).toBeNull();
      expect(f.dash).not.toBeNull();
      let most = f.x;
      for (let s = 0; s < 90; s++) {
        step({ aimY: -9.5 });
        // (it never goes back toward the jump's line, x = 0)
        expect(f.x).toBeGreaterThan(most - 0.3);
        most = Math.max(most, f.x);
      }
      expect(most).toBeGreaterThan(2);
      expect(f.air).toBe(false);
    });

    it('is no dodge: a blow mid-jump knocks it out of the air into a fall', () => {
      const { f, step } = lane();
      step({ aimY: -11, qinggong: true });
      for (let s = 0; s < 12; s++) step({ aimY: -11 });
      expect(f.air).toBe(true);
      f.kx = 6;
      step();
      expect(f.hop).toBeNull();
      expect(f.air).toBe(true);
      expect(f.leaping).toBe(false);
    });
  });

  it('breaks a model as rock: its integrity its volume times its kinds toughness, the edge never', () => {
    const g = canyon(9);
    const rim = g.props.find((p) => p.layer === 'rim')!;
    expect(g.chunks[rim.chunk!]!.solid).toBe(true);
    const boulders = g.props.filter((p) => p.layer === 'boulders');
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
    const lower = g.props.find(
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
    const roll = g.roll;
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
    const steps = g.props.filter((p) => p.layer === 'walls');
    expect(steps.reduce((m, p) => Math.max(m, p.top - p.z), 0)).toBeGreaterThan(pine);
    expect(g.peak).toBeGreaterThan(pine * 3);
  });

  it('R5.10.16: lays every kind as the hybrid, its starts on even ground, its trees and houses standing', () => {
    for (const { id } of RT_GROUNDS) {
      if (id === 'none') continue;
      for (const R of [23, 95]) {
        const g = makeGround(id, 3, R, 0, () => 10)!;
        expect(g.roll.length, id).toBe(g.n * g.n);
        expect(g.props.length, id).toBeGreaterThan(0);
        // (the floor is one rock that never breaks; every other chunk is a model)
        expect(
          g.chunks.filter((c) => c.solid && !g.props.some((p) => p.chunk === c.id)).length,
          id,
        ).toBe(1);
        for (const x of [-0.35 * R, 0.35 * R]) {
          const h = tierAt(g, x, 0);
          for (const [dx, dy] of [
            [2, 0],
            [-2, 0],
            [0, 2],
            [0, -2],
          ] as const)
            expect(Math.abs(tierAt(g, x + dx, dy) - h), `${id} ${R}`).toBeLessThan(RT_GROUND.step);
        }
      }
    }
    // (the rules' own things still stand where the kind has them: a forest's trees, a village's houses)
    expect(
      makeGround('forest', 3, 95, 0, () => 10)!.things.filter((t) => t.kind === 'tree').length,
    ).toBeGreaterThan(10);
    expect(makeGround('village', 3, 95, 0, () => 10)!.things.some((t) => t.kind === 'house')).toBe(
      true,
    );
  });
});
