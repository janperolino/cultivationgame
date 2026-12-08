// R5, terrain and destruction (plan.md): grounds laid out at their true size by seed, height in the rules (leaping to
// a point, falling by height against the body), shots stopped by a cliff, rock that breaks in chunks by its volume,
// things that block and break by realm, and a toppling thing that crushes what is under it.
import { describe, expect, it } from 'vitest';
import {
  createFight,
  lineUp,
  noControls,
  stepFight,
  type RtControls,
  type RtFight,
} from './fight.ts';
import {
  CANYON_SHAPE,
  breakChunk,
  chunkAt,
  douseAt,
  fireAt,
  fireX,
  fireY,
  flattenDress,
  groundAt,
  igniteAt,
  rtScars,
  scarText,
  stepFire,
  hitChunk,
  hitThing,
  makeGround,
  rubbleAt,
  tierAt,
  type RtChunk,
  type RtGround,
  type RtThing,
} from './ground.ts';
import { runHeadless } from './run.ts';
import { RT_FEEL_NOW, RT_FEEL_R2C, type RtFeel } from '../../content/realtime.ts';
import { RT_GROUND, RT_GROUNDS, RT_THINGS, type RtGroundKind } from '../../content/realtimeGround.ts';
import type { RealmId } from '../../content/realms.ts';

/** Two fighters on a ground, hand-driven: me (index 0) and a foe (index 1) who stands still. */
function duel(kind: RtGroundKind, realm: RealmId = 'qi-condensation', seed = 1, feel: RtFeel = RT_FEEL_R2C): RtFight {
  return createFight(
    seed,
    lineUp([
      { realm, stage: 5, count: 1, ai: false, mastery: 0.5 },
      { realm, stage: 5, count: 1, ai: false, mastery: 0.5 },
    ]),
    'ground',
    feel,
    undefined,
    kind,
  );
}

/** Clears a ground to flat and empty, then slopes it up from x = 0 eastward by `slope` metres a metre. */
function ramp(g: RtGround, slope: number) {
  cliff(g, 1e9, 0);
  for (let j = 0; j < g.n; j++)
    for (let i = 0; i < g.n; i++) g.heights[j * g.n + i] = Math.max(0, (-g.half + (i + 0.5) * g.cell) * slope);
}

/** Clears a ground to flat and empty, then raises every cell with x ≥ x0 to height h (a cliff along x = x0). */
function cliff(g: RtGround, x0: number, h: number) {
  g.things.length = 0;
  g.top.fill(-1);
  for (let j = 0; j < g.n; j++)
    for (let i = 0; i < g.n; i++) {
      const x = -g.half + (i + 0.5) * g.cell;
      g.heights[j * g.n + i] = x >= x0 ? h : 0;
    }
}

const run = (fight: RtFight, n: number, hands: (i: number) => Partial<RtControls>[]) => {
  const events: string[] = [];
  for (let i = 0; i < n; i++) {
    const hs = hands(i).map((h) => ({ ...noControls(), ...h }));
    stepFight(fight, hs);
    for (const e of fight.ground?.events ?? []) events.push(e.kind);
  }
  return events;
};

/** Puts fighter i at (x, y) on the ground there. */
function put(fight: RtFight, i: number, x: number, y: number) {
  const f = fight.fighters[i]!;
  f.x = x;
  f.y = y;
  f.z = fight.ground ? groundAt(fight.ground, x, y) : 0;
  f.air = false;
  f.vx = f.vy = 0;
}

/** The first chunk of rock met walking from (x, 0) north. */
function firstChunkNorth(g: RtGround, x = 0): RtChunk {
  for (let y = 0; y > -g.radius; y -= g.cell) {
    const c = chunkAt(g, x, y);
    if (c && !c.solid) return c;
  }
  throw new Error('no rock north of the middle');
}

describe('grounds', () => {
  it('varies the cliff surfaces themselves while retaining steep edges', () => {
    // (R5.7's layout, its layers as laid out; the kit's are whole tiers, kit.test.ts)
    CANYON_SHAPE.kit = false;
    const g = makeGround('canyon', 42, 45, 0, () => 10)!;
    CANYON_SHAPE.kit = true;
    let unevenLayers = 0;
    // (R5.7: the canyon's terraces are solid now, never breaking, so they count; a ramp is solid too, and slopes
    // with no steep edge, so a layer counts only with one)
    for (let l = 0; l < g.layers.length; l++) {
      const cells = g.chunks.filter(c => c.layer === l).flatMap(c => c.cells);
      const exposed = cells.filter(q => g.top[q]! >= 0 && g.chunks[g.top[q]!]!.layer === l);
      if (exposed.length < 2) continue;
      const heights = exposed.map(q => g.heights[q]!);
      if (Math.max(...heights) - Math.min(...heights) < 0.5) continue;
      const steep = exposed.some(q => [q - 1, q + 1, q - g.n, q + g.n].some(n =>
        n >= 0 && n < g.heights.length && g.heights[q]! - g.heights[n]! > RT_GROUND.step,
      ));
      if (steep) unevenLayers++;
    }
    expect(unevenLayers).toBeGreaterThanOrEqual(3);
  });
  it('leaves a walkable canyon route between the starts across varied layouts', () => {
    for (const radius of [23, 45, 90]) for (const seed of [1, 7, 42]) {
      const g = makeGround('canyon', seed, radius, 0, () => 10)!;
      const cell = (x: number, y: number) => Math.floor((y + g.half) / g.cell) * g.n + Math.floor((x + g.half) / g.cell);
      const start = cell(-radius * 0.35, 0);
      const end = cell(radius * 0.35, 0);
      const seen = new Uint8Array(g.n * g.n);
      const queue = [start];
      seen[start] = 1;
      for (let head = 0; head < queue.length && !seen[end]; head++) {
        const q = queue[head]!;
        const x = q % g.n;
        const y = Math.floor(q / g.n);
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nx = x + dx!, ny = y + dy!;
          if (nx < 0 || ny < 0 || nx >= g.n || ny >= g.n) continue;
          const next = ny * g.n + nx;
          if (seen[next] || Math.abs(g.heights[next]! - g.heights[q]!) > RT_GROUND.step) continue;
          seen[next] = 1;
          queue.push(next);
        }
      }
      expect(seen[end], `radius ${radius}, seed ${seed}`).toBe(1);
    }
  });
  it('lays out every ground the same from the same seed, and differently from another', () => {
    for (const { id } of RT_GROUNDS) {
      const a = makeGround(id, 7, 23, 0, () => 10);
      const b = makeGround(id, 7, 23, 0, () => 10);
      const c = makeGround(id, 8, 23, 0, () => 10);
      if (id === 'none') {
        expect(a).toBeNull();
        continue;
      }
      expect(a!.things.map((t) => [t.kind, t.x, t.y])).toEqual(b!.things.map((t) => [t.kind, t.x, t.y]));
      expect(Array.from(a!.heights)).toEqual(Array.from(b!.heights));
      expect(Array.from(a!.top)).toEqual(Array.from(b!.top));
      expect(JSON.stringify(a!.things.map((t) => [t.x, t.y]))).not.toEqual(
        JSON.stringify(c!.things.map((t) => [t.x, t.y])),
      );
    }
  });

  it("never shifts a fighter's own rolls: the same duel on a bare arena and on a ground start alike", () => {
    const bare = duel('none');
    const canyon = duel('canyon');
    expect(bare.ground).toBeNull();
    expect(canyon.ground).not.toBeNull();
    expect(canyon.fighters[0]!.rng.next()).toBe(bare.fighters[0]!.rng.next());
  });

  it('keeps the starts clear and stands what it places on the arena', () => {
    for (const { id } of RT_GROUNDS)
      for (const realm of ['qi-condensation', 'core-formation'] as const) {
        const fight = duel(id, realm);
        const g = fight.ground;
        if (!g) continue;
        for (const f of fight.fighters) expect(groundAt(g, f.x, f.y)).toBeLessThan(RT_GROUND.step);
        for (const t of g.things) expect(Math.hypot(t.x, t.y)).toBeLessThan(fight.radius);
        expect(g.things.length).toBeLessThanOrEqual(RT_GROUND.things);
      }
  });

  it('keeps the world at its true size whatever the realm: a wider arena is a wider window on it', () => {
    const qc = duel('canyon', 'qi-condensation').ground!;
    const core = duel('canyon', 'core-formation').ground!;
    // the same canyon: its first ledges a tier (4 m) up at both, and the 40 m rim inside Core Formation's window
    // (R5.10.1: snapped to the kit's 4 m tiers, so the south's 3 m ledge stands 4 m)
    const levels = (g: RtGround) => new Set(Array.from(g.heights).map((h) => Math.round(h)));
    expect(levels(qc).has(4)).toBe(true);
    expect(levels(core).has(4)).toBe(true);
    expect(levels(core).has(40)).toBe(true);
    expect(qc.peak).toBeLessThan(core.peak);
    // a boulder is a boulder at every realm; what is more than two realms under the arena's is ground
    const found = duel('field', 'foundation-establishment').ground!;
    for (const t of found.things) expect(t.w).toBe(RT_THINGS[t.kind].w);
    expect(core.things.every((t) => t.cls >= 0)).toBe(true);
  });

  it('plays an AI duel to its end on every ground', () => {
    for (const { id } of RT_GROUNDS) {
      const fight = createFight(
        3,
        lineUp([
          { realm: 'qi-condensation', stage: 5, count: 1, ai: true, mastery: 0.5 },
          { realm: 'qi-condensation', stage: 5, count: 1, ai: true, mastery: 0.5 },
        ]),
        'ground',
        RT_FEEL_R2C,
        undefined,
        id,
      );
      runHeadless(fight, 300);
      expect(fight.winner).not.toBe(-1);
      for (const f of fight.fighters) expect(Number.isFinite(f.x + f.y + f.z)).toBe(true);
    }
  });
});

describe('height', () => {
  it('stops a walk at a rise it cannot step up, and leaps onto one within reach', () => {
    const fight = duel('field');
    cliff(fight.ground!, 0, 2);
    put(fight, 0, -1.5, 0);
    put(fight, 1, 8, 8);
    run(fight, 6, () => [{ moveX: 1 }, {}]);
    expect(fight.fighters[0]!.z).toBe(0);
    expect(fight.fighters[0]!.x).toBeLessThan(0);
    put(fight, 0, -1.2, 0);
    const ev = run(fight, 90, (i) => [{ moveX: 1, leap: i === 0 }, {}]);
    expect(ev).toContain('jump');
    expect(fight.fighters[0]!.z).toBeCloseTo(2);
    expect(fight.fighters[0]!.x).toBeGreaterThan(0);
  });

  it('leaps to a point: onto a ledge three leaps up for more Focus, and not onto one past its reach', () => {
    const fight = duel('field');
    const f = fight.fighters[0]!;
    const L = RT_GROUND.leap * f.reach;
    cliff(fight.ground!, 0, 2.6 * L);
    put(fight, 0, -2, 0);
    put(fight, 1, -8, 8);
    run(fight, 120, (i) => [{ aimX: 1.5, aimY: 0, leap: i === 0, leapAlong: false }, {}]);
    expect(f.z).toBeCloseTo(2.6 * L);
    expect(f.x).toBeCloseTo(1.5, 0);
    expect(f.focusSpent).toBeCloseTo(RT_GROUND.leapFocus + RT_GROUND.leapClimb * 2.6);
    // a ledge four leaps up: it leaps at it, meets the face and comes back down
    const high = duel('field');
    cliff(high.ground!, 0, 4 * L);
    put(high, 0, -2, 0);
    put(high, 1, -8, 8);
    run(high, 160, (i) => [{ aimX: 1.5, aimY: 0, leap: i === 0, leapAlong: false }, {}]);
    expect(high.fighters[0]!.z).toBeLessThan(0.1);
    expect(high.fighters[0]!.x).toBeLessThan(0);
  });

  it('flies: one press takes off over a cliff it could not climb, glides on when the feet stop, and lands unhurt', () => {
    const fight = duel('field');
    cliff(fight.ground!, 0, 12);
    put(fight, 0, -6, 0);
    put(fight, 1, -8, 8);
    const f = fight.fighters[0]!;
    const before = f.shield + f.hp;
    run(fight, 150, (i) => [{ moveX: 1, fly: i === 0 }, {}]);
    expect(f.flying).toBe(true);
    expect(f.x).toBeGreaterThan(2);
    expect(f.z).toBeGreaterThan(12);
    // the feet let go: it carries on a way before it stops
    const x = f.x;
    run(fight, 6, () => [{}, {}]);
    expect(f.x).toBeGreaterThan(x + 0.2);
    // the press again brings it down onto the top, and no fall hurts
    run(fight, 120, (i) => [{ fly: i === 0 }, {}]);
    expect(f.flying).toBe(false);
    expect(f.air).toBe(false);
    expect(f.z).toBeCloseTo(12);
    expect(f.shield + f.hp).toBeCloseTo(before);
  });

  /** Fighter 0 taken off on a flat field and flown east three seconds, near its top speed; its speed then. */
  const cruising = () => {
    const fight = duel('field');
    cliff(fight.ground!, 1e9, 0);
    put(fight, 0, -22, 0);
    put(fight, 1, 20, 20);
    run(fight, 180, (i) => [{ moveX: 1, fly: i === 0 }, {}]);
    const f = fight.fighters[0]!;
    return { fight, f, cruise: Math.hypot(f.vx, f.vy) };
  };

  it('glides: let go at cruise, it carries on for metres, slowing, where feet stop', () => {
    const { fight, f, cruise } = cruising();
    expect(cruise).toBeGreaterThan(RT_GROUND.flySpeed * 5);
    // (still gaining near the top: it builds for seconds, not a moment)
    const near = cruising();
    run(near.fight, 30, () => [{ moveX: 1 }, {}]);
    expect(Math.hypot(near.f.vx, near.f.vy)).toBeGreaterThan(cruise);
    const x = f.x;
    run(fight, 60, () => [{}, {}]);
    // a second's coast: most of RT_GROUND.flyCoast's glide, still moving at the end of it
    expect(f.x - x).toBeGreaterThan(cruise * 0.6);
    expect(f.vx).toBeGreaterThan(cruise * 0.4);
    expect(f.vx).toBeLessThan(cruise * 0.7);
  });

  it('brakes against its way in a straight line, facing the new way, then sets off again from still', () => {
    const { fight, f, cruise } = cruising();
    const v0 = f.vx;
    run(fight, 20, () => [{ moveX: -1 }, {}]);
    // a third of a second in: still going east, slower, along the same line, braking toward the west
    expect(f.vx).toBeGreaterThan(0);
    expect(f.vx).toBeLessThan(v0);
    expect(Math.abs(f.vy)).toBeLessThan(1e-6);
    expect(Math.abs(Math.cos(f.braking ?? 0) + 1)).toBeLessThan(1e-6);
    // the brake lasts most of a second from near top speed (not a snap round)
    let steps = 20;
    while (f.braking !== null && steps < 300) {
      run(fight, 1, () => [{ moveX: -1 }, {}]);
      steps++;
    }
    expect(steps).toBeGreaterThan(45);
    // stopped, then going west from still: the speed it had is built again, not kept
    expect(Math.abs(f.vx)).toBeLessThan(cruise * 0.2);
    run(fight, 30, () => [{ moveX: -1 }, {}]);
    expect(f.vx).toBeLessThan(0);
    expect(-f.vx).toBeLessThan(cruise * 0.6);
  });

  it('carves a turn at speed and pivots from slow', () => {
    const { fight, f, cruise } = cruising();
    run(fight, 6, () => [{ moveY: 1 }, {}]);
    // a tenth of a second into a right-angle turn it is still going mostly east, on an arc
    expect(f.vy).toBeGreaterThan(0.3);
    expect(f.vx).toBeGreaterThan(cruise * 0.6);
    // a turn keeps its speed (no brake), carving round
    expect(f.braking).toBeNull();
    run(fight, 100, () => [{ moveY: 1 }, {}]);
    expect(f.vy).toBeGreaterThan(Math.abs(f.vx) * 3);
    expect(Math.hypot(f.vx, f.vy)).toBeGreaterThan(cruise * 0.8);
    // from a hover it swings at once to the keys
    const still = duel('field');
    cliff(still.ground!, 1e9, 0);
    put(still, 0, 0, 0);
    put(still, 1, 20, 20);
    run(still, 30, (i) => [{ fly: i === 0 }, {}]);
    run(still, 6, () => [{ moveY: -1 }, {}]);
    const g = still.fighters[0]!;
    expect(g.vy).toBeLessThan(-0.5);
    expect(Math.abs(g.vx)).toBeLessThan(0.05);
  });

  it('sees a tall face coming at speed and climbs it early, never stopped against it', () => {
    for (const h of [6, 12, 20]) {
      const fight = duel('field');
      cliff(fight.ground!, 6, h);
      put(fight, 0, -22, 0);
      put(fight, 1, -20, 20);
      const f = fight.fighters[0]!;
      let slowest = Infinity;
      let lowest = Infinity;
      for (let i = 0; i < 240; i++) {
        run(fight, 1, () => [{ moveX: 1, fly: i === 0 }, {}]);
        // (once it is up to speed: it never loses its way against the face)
        if (i > 60) slowest = Math.min(slowest, f.vx);
        // over the top, it never dips under its height
        if (f.x > 6) lowest = Math.min(lowest, f.z);
      }
      expect(f.x).toBeGreaterThan(14);
      expect(slowest).toBeGreaterThan(5);
      expect(lowest).toBeGreaterThan(h);
    }
  });

  it('R5.6: a slope too steep is a wall to feet, and a gentle one is walked', () => {
    const steep = duel('field', 'qi-condensation', 1, RT_FEEL_NOW);
    ramp(steep.ground!, 1.4);
    put(steep, 0, -2, 0);
    put(steep, 1, -8, 8);
    run(steep, 120, () => [{ moveX: 1 }, {}]);
    expect(steep.fighters[0]!.z).toBeLessThan(0.8);
    const gentle = duel('field', 'qi-condensation', 1, RT_FEEL_NOW);
    ramp(gentle.ground!, 0.4);
    put(gentle, 0, -2, 0);
    put(gentle, 1, -8, 8);
    run(gentle, 120, () => [{ moveX: 1 }, {}]);
    expect(gentle.fighters[0]!.z).toBeGreaterThan(1.5);
  });

  it('R5.6: a movement art aimed up onto a ledge lands on it, in an arc over the lip', () => {
    const fight = duel('field', 'qi-condensation', 1, RT_FEEL_NOW);
    cliff(fight.ground!, 0, 3);
    put(fight, 0, -1, 0);
    put(fight, 1, -8, 8);
    const f = fight.fighters[0]!;
    let top = 0;
    for (let i = 0; i < 90; i++) {
      stepFight(fight, [
        { ...noControls(), aimX: 1.6, aimY: 0, dash: i === 0, dashAlong: false, move: 'wind-step' },
        noControls(),
      ]);
      top = Math.max(top, f.z);
    }
    expect(f.dash).toBeNull();
    expect(f.x).toBeGreaterThan(0.5);
    expect(f.z).toBeCloseTo(3);
    expect(top).toBeGreaterThan(3.3);
    // and it comes out of it still moving
    const still = duel('field', 'qi-condensation', 1, RT_FEEL_NOW);
    cliff(still.ground!, 1e9, 0);
    put(still, 0, -3, 0);
    put(still, 1, -8, 8);
    const s = still.fighters[0]!;
    let out = 0;
    for (let i = 0; i < 90 && out === 0; i++) {
      stepFight(still, [
        { ...noControls(), aimX: 3, aimY: 0, dash: i === 0, dashAlong: false, move: 'wind-step' },
        noControls(),
      ]);
      if (i > 0 && !s.dash) out = Math.hypot(s.vx, s.vy);
    }
    expect(out).toBeGreaterThan(3);
  });

  it('R5.6: a run builds to its top speed, and a turn about starts it again', () => {
    const fight = duel('field', 'qi-condensation', 1, RT_FEEL_NOW);
    cliff(fight.ground!, 1e9, 0);
    put(fight, 0, -6, 0);
    put(fight, 1, -8, 8);
    const f = fight.fighters[0]!;
    run(fight, 12, () => [{ moveX: 1 }, {}]);
    const early = Math.hypot(f.vx, f.vy);
    run(fight, 90, () => [{ moveX: 1 }, {}]);
    const full = Math.hypot(f.vx, f.vy);
    expect(early).toBeGreaterThan(2);
    expect(full).toBeGreaterThan(early * 1.2);
    expect(f.run).toBe(1);
    run(fight, 8, () => [{ moveX: -1 }, {}]);
    expect(f.vx).toBeLessThan(0);
    expect(f.run).toBeLessThan(0.5);
  });

  it('walks off a ledge into a fall, and a fall hurts by its drop against the body', () => {
    const fight = duel('field');
    cliff(fight.ground!, 0, 12);
    put(fight, 0, 1, 0);
    put(fight, 1, -8, 8);
    const f = fight.fighters[0]!;
    const before = f.shield + f.hp;
    run(fight, 90, () => [{ moveX: -1 }, {}]);
    expect(f.z).toBe(0);
    expect(f.falls).toBe(1);
    const past = 12 / (RT_GROUND.leap * f.reach) - RT_GROUND.fallSafe;
    expect(before - (f.shield + f.hp)).toBeCloseTo(RT_GROUND.fallHurt * past * f.hpMax, 0);

    // Foundation's body takes the same drop as nothing (its leap is about twice as high)
    const high = duel('field', 'foundation-establishment');
    cliff(high.ground!, 0, 12);
    put(high, 0, 1, 0);
    put(high, 1, -8, 8);
    run(high, 120, () => [{ moveX: -1 }, {}]);
    expect(high.fighters[0]!.z).toBe(0);
    expect(high.fighters[0]!.falls).toBe(0);
  });

  it('stops a shot on a cliff when the foe stands back from its rim, and lets one through at the rim', () => {
    for (const [back, hurt] of [
      [6, false],
      [0.6, true],
    ] as const) {
      const fight = duel('field');
      cliff(fight.ground!, 0, 8);
      put(fight, 0, -6, 0);
      put(fight, 1, back, 0);
      const foe = fight.fighters[1]!;
      run(fight, 120, (i) => [{ aimX: foe.x, aimY: 0, press: i === 0 ? [1] : [] }, {}]);
      expect(foe.taken > 0).toBe(hurt);
    }
  });
});

describe('rock in chunks', () => {
  it("gives a chunk its integrity by its volume, and breaks it by the blow's worth", () => {
    const g = duel('highlands').ground!;
    const c = firstChunkNorth(g);
    expect(c.hpMax).toBeCloseTo(g.rock * c.volume);
    // A jagged chunk's centroid can fall outside its exposed footprint.
    // Check destruction at a cell belonging to the rock actually struck.
    const q = c.cells.find(q => g.top[q] === c.id)!;
    const x = -g.half + (q % g.n + 0.5) * g.cell;
    const y = -g.half + (Math.floor(q / g.n) + 0.5) * g.cell;
    const before = tierAt(g, x, y);
    // a blow short of it: it holds, worn by that much
    expect(hitChunk(g, c, c.hpMax * 0.4, c.x, c.y, 0)).toBe(-1);
    expect(c.hp).toBeCloseTo(c.hpMax * 0.6);
    expect(c.broken).toBe(false);
    // a blow past it: it breaks, and what is left of the blow comes back to fly on
    expect(hitChunk(g, c, c.hpMax, c.x, c.y, 0)).toBeCloseTo(c.hpMax * 0.4);
    expect(c.broken).toBe(true);
    expect(tierAt(g, x, y)).toBeLessThan(before);
    expect(rubbleAt(g, x, y)).toBe(true);
    expect(g.events.some((e) => e.kind === 'rockfall')).toBe(true);
  });

  it('bares the rock behind a broken chunk and brings a higher one down onto the rock under it', () => {
    const g = duel('highlands', 'foundation-establishment').ground!;
    // A higher terrace breaks down to the actual uneven ledge beneath it.
    const high = g.chunks.find((c) => !c.solid && c.top > 8 && c.top < 16 && g.top[c.cells[0]!] === c.id)!;
    const k = high.cells.find((q) => g.top[q] === high.id)!;
    const x = -g.half + (k % g.n + 0.5) * g.cell;
    const y = -g.half + (Math.floor(k / g.n) + 0.5) * g.cell;
    const under = Math.max(0, ...g.layers.filter((_, l) => l !== high.layer)
      .map(l => l.at(x, y)).filter(h => Number.isFinite(h) && h < g.heights[k]!));
    expect(under).toBeGreaterThan(0);
    breakChunk(g, high, 0);
    expect(g.heights[k]!).toBeCloseTo(under);
    expect(g.top[k]!).toBeGreaterThanOrEqual(0);
    expect(g.chunks[g.top[k]!]!.broken).toBe(false);
  });

  it('leaves no pillar: the last chunk of a stack, alone and thin, crumbles with the one beside it', () => {
    let tried = 0;
    for (let seed = 1; seed <= 12; seed++) {
      // (R5.7's layout, its mesas cut in a seeded Voronoi; the kit's are whole blocks, kit.test.ts)
      CANYON_SHAPE.kit = false;
      const g = duel('canyon', 'qi-condensation', seed).ground!;
      CANYON_SHAPE.kit = true;
      // a mesa in the floor: one layer's chunks, at least 5 m high, two or more of them
      for (let l = 0; l < g.layers.length; l++) {
        const stack = g.chunks.filter((c) => c.layer === l && !c.solid);
        if (stack.length < 2 || stack.length > 6 || stack[0]!.top < 5 || stack[0]!.top > 8) continue;
        tried++;
        for (const c of stack.slice(0, -1)) breakChunk(g, c, 0);
        const last = stack[stack.length - 1]!;
        // thin against its height, it went with them; wide, it may stand
        if (last.top > last.r * 2.4 + RT_GROUND.step) expect(last.broken).toBe(true);
      }
    }
    expect(tried).toBeGreaterThan(0);
  });

  it('never breaks a ramp', () => {
    const g = duel('canyon', 'foundation-establishment').ground!;
    const ramp = g.chunks.find((c) => c.solid)!;
    expect(hitChunk(g, ramp, 1e12, ramp.x, ramp.y, 0)).toBe(-1);
    expect(ramp.broken).toBe(false);
  });

  it("R5.7: a canyon's walls and terraces never break; the mesas in its floor still do", () => {
    const g = duel('canyon').ground!;
    const wall = chunkAt(g, 0, -g.radius * 0.6)!;
    expect(wall.solid).toBe(true);
    expect(hitChunk(g, wall, 1e12, wall.x, wall.y, 0)).toBe(-1);
    const mesa = g.chunks.find((c) => !c.solid && Math.abs(c.y) < g.radius * 0.4)!;
    expect(mesa).toBeDefined();
    breakChunk(g, mesa, 0);
    expect(mesa.broken).toBe(true);
  });

  it('breaks rock with a shot, and a blow worth more flies on into the rock behind', () => {
    const fight = duel('pass');
    const g = fight.ground!;
    const me = fight.fighters[0]!;
    const c = firstChunkNorth(g, me.x);
    // The impact test needs rock that holds the first shot. Natural relief can
    // make the first exposed chunk a small chip, whose volume is tested separately.
    c.hp = c.hpMax = 1e6;
    put(fight, 1, fight.fighters[1]!.x, 6);
    // a peer's shard: the chunk holds, chipped
    let ev = run(fight, 90, (i) => [{ aimX: me.x, aimY: me.y - 0.5, press: i === 0 ? [1] : [] }, {}]);
    expect(ev).toContain('rock');
    expect(c.broken).toBe(false);
    expect(c.hp).toBeLessThan(c.hpMax);
    // worn to a sliver, the next breaks it
    c.hp = 1e-6;
    me.cooldowns = {};
    ev = run(fight, 90, (i) => [{ aimX: me.x, aimY: me.y - 0.5, press: i === 0 ? [1] : [] }, {}]);
    expect(ev).toContain('rockfall');
    expect(c.broken).toBe(true);
  });
});

describe('things', () => {
  it('chips a thing from below its class, breaks one at it, shatters one from above in one blow', () => {
    const g = duel('field').ground!;
    g.things.length = 0;
    const crag = makeBoulder(g, 0, 0, 1000);
    crag.cls = 1;
    // from Qi Condensation (realm 0) on a Foundation thing: a chip
    expect(hitThing(g, crag, 0, 900, 0, 0)).toBe(-1);
    expect(crag.hp).toBeCloseTo(1000 - 900 * RT_GROUND.chip);
    // from Core (realm 2): gone in one blow, the blow flying on near whole
    expect(hitThing(g, crag, 2, 1, 0, 0)).toBeGreaterThan(0.99);
    expect(crag.kind).toBe('rubble');
  });

  it('lets a shot that shatters cover fly on, and stops one that does not', () => {
    const fight = duel('field');
    const g = fight.ground!;
    cliff(g, 99, 0);
    put(fight, 0, -6, 0);
    put(fight, 1, 6, 0);
    makeBoulder(g, 0, 0, 0.01);
    const foe = fight.fighters[1]!;
    run(fight, 120, (i) => [{ aimX: 6, aimY: 0, press: i === 0 ? [1] : [] }, {}]);
    expect(g.things[0]!.kind).toBe('rubble');
    expect(foe.taken).toBeGreaterThan(0);
    const again = duel('field');
    cliff(again.ground!, 99, 0);
    put(again, 0, -6, 0);
    put(again, 1, 6, 0);
    makeBoulder(again.ground!, 0, 0, 1e9);
    run(again, 120, (i) => [{ aimX: 6, aimY: 0, press: i === 0 ? [1] : [] }, {}]);
    expect(again.fighters[1]!.taken).toBe(0);
    expect(again.ground!.things[0]!.hp).toBeLessThan(1e9);
  });

  it('topples a broken tall thing the way it was struck, warns, and crushes who stays under it', () => {
    const fight = duel('field');
    const g = fight.ground!;
    cliff(g, 99, 0);
    const stone = makeBoulder(g, 0, 0, 1);
    Object.assign(stone, { kind: 'stone', h: 7, w: 1.4, d: 1.4, falls: 'topple' });
    put(fight, 0, -6, 6);
    put(fight, 1, 4, 0);
    const foe = fight.fighters[1]!;
    hitThing(g, stone, 0, 10, 0, 0);
    expect(stone.state).toBe('lean');
    const ev = run(fight, 240, () => [{}, {}]);
    expect(ev).toContain('land');
    expect(stone.kind).toBe('fallen');
    expect(stone.x).toBeGreaterThan(2);
    expect(foe.taken).toBeGreaterThan(0);
  });
});

/** A boulder at (x, y) with this integrity, added to the ground. */
function makeBoulder(g: RtGround, x: number, y: number, hp: number): RtThing {
  const t: RtThing = {
    id: g.things.length,
    kind: 'boulder',
    x,
    y,
    ang: 0,
    w: 2.4,
    d: 2.4,
    h: 1.8,
    base: 0,
    shape: 'round',
    cls: 0,
    hp,
    hpMax: hp,
    falls: 'shatter',
    stand: true,
    crown: 0,
    state: 'whole',
    t: 0,
    dir: 0,
    by: -1,
    was: 'boulder',
    fire: 0,
    fireBy: -1,
    charred: false,
    dress: false,
  };
  g.things.push(t);
  return t;
}

// ── R5: fire and water, thrown into terrain, dressing, scars ─────────────────────────────────────────────────────

/** A fire cell's index with grass on it, nearest the middle, and its middle. */
function grassNear(g: RtGround, x0 = 0, y0 = 0): [number, number] {
  let best = -1;
  let bd = Infinity;
  for (let k = 0; k < g.fn * g.fn; k++) {
    if (!g.fuel[k] || g.water[k]) continue;
    const d = Math.hypot(fireX(g, k) - x0, fireY(g, k) - y0);
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return [fireX(g, best), fireY(g, best)];
}

describe('fire and water', () => {
  it('spreads through grass at a walking pace, burns out to ash, and never takes water', () => {
    const g = duel('field').ground!;
    g.things.length = 0;
    const [x, y] = grassNear(g);
    expect(igniteAt(g, x, y, 0.5, 0)).toBeGreaterThan(0);
    const first = g.burning.length;
    for (let i = 0; i < 180; i++) stepFire(g, 1 / 60);
    // three seconds on: the front is about 3 × fireSpread metres out, and the middle is ash
    expect(g.burning.length).toBeGreaterThan(first);
    let far = 0;
    for (const k of g.burning) far = Math.max(far, Math.hypot(fireX(g, k) - x, fireY(g, k) - y));
    expect(far).toBeGreaterThan(RT_GROUND.fireSpread * 3 * 0.5);
    expect(far).toBeLessThan(RT_GROUND.fireSpread * 3 * 1.6);
    for (let i = 0; i < 60 * 240 && g.burning.length; i++) stepFire(g, 1 / 60);
    expect(g.burning.length).toBe(0);
    expect(g.burnt).toBeGreaterThan(100);
    expect(g.water.some((w) => w === 1)).toBe(true);
    for (let k = 0; k < g.water.length; k++) if (g.water[k]) expect(g.ash[k]).toBe(0);
    // ash doesn't light again
    expect(igniteAt(g, x, y, 0.5, 0)).toBe(0);
  });

  it('lays the same fire from the same seed', () => {
    const burn = () => {
      const g = duel('forest', 'qi-condensation', 5).ground!;
      const [x, y] = grassNear(g);
      igniteAt(g, x, y, 1, 0);
      for (let i = 0; i < 300; i++) stepFire(g, 1 / 60);
      return [g.burning.length, g.burnt, g.things.filter((t) => t.state !== 'whole').length];
    };
    expect(burn()).toEqual(burn());
  });

  it('is put out by water, and wet ground will not light until it dries', () => {
    const g = duel('field').ground!;
    g.things.length = 0;
    const [x, y] = grassNear(g);
    igniteAt(g, x, y, 2, 0);
    expect(fireAt(g, x, y)).toBe(0);
    expect(douseAt(g, x, y, 4)).toBeGreaterThan(0);
    stepFire(g, 1 / 60);
    expect(g.burning.length).toBe(0);
    expect(g.burnt).toBe(0);
    expect(igniteAt(g, x, y, 2, 0)).toBe(0);
    for (let i = 0; i < 60 * (RT_GROUND.wet + 1); i++) stepFire(g, 1 / 60);
    expect(igniteAt(g, x, y, 2, 0)).toBeGreaterThan(0);
  });

  it('burns whoever stands in it, the one who lit it too', () => {
    const fight = duel('field');
    const g = fight.ground!;
    g.things.length = 0;
    const [x, y] = grassNear(g);
    put(fight, 0, x, y);
    put(fight, 1, x + 0.3, y);
    igniteAt(g, x, y, 2, 0);
    run(fight, 30, () => [{}, {}]);
    expect(fight.fighters[0]!.taken).toBeGreaterThan(0);
    expect(fight.fighters[1]!.taken).toBeGreaterThan(0);
  });

  it('lights the grass under a fire art that lands, and a water art puts it out', () => {
    const fight = duel('field');
    const g = fight.ground!;
    g.things.length = 0;
    const [x, y] = grassNear(g);
    put(fight, 0, x, y);
    put(fight, 1, x + 7, y);
    const me = fight.fighters[0]!;
    const ring = me.bar.findIndex((s) => s && fight.arts[s.art]?.element === 'fire');
    expect(ring).toBeGreaterThanOrEqual(0);
    run(fight, 240, (i) => [{ aimX: x + 4, aimY: y, press: i === 0 ? [ring] : [] }, {}]);
    expect(g.burning.length + g.burnt).toBeGreaterThan(0);
  });

  it('sets a tree alight from the grass, and it comes down charred when its time is up', () => {
    const fight = duel('field');
    const g = fight.ground!;
    g.things.length = 0;
    const [x, y] = grassNear(g);
    const tree = makeBoulder(g, x, y, 5);
    Object.assign(tree, { kind: 'tree', was: 'tree', h: 11, w: 0.9, d: 0.9, falls: 'topple', stand: false, cls: -1 });
    put(fight, 0, x - 15, y - 15);
    put(fight, 1, x + 15, y + 15);
    igniteAt(g, x + 1, y, 0.6, 0);
    const ev = run(fight, 60 * (RT_THINGS.tree.burns + 4), () => [{}, {}]);
    expect(ev).toContain('lean');
    expect(tree.charred).toBe(true);
    expect(tree.state).not.toBe('whole');
  });
});

describe('thrown into terrain', () => {
  it('hurts the one hurled by what held: a boulder that holds more than one that breaks', () => {
    const slamInto = (hp: number) => {
      const fight = duel('field');
      const g = fight.ground!;
      cliff(g, 99, 0);
      g.fuel.fill(0);
      makeBoulder(g, 0, 0, hp);
      put(fight, 0, -8, 0);
      put(fight, 1, -1.9, 0);
      const foe = fight.fighters[1]!;
      foe.kx = 30;
      foe.kBy = 0;
      const ev = run(fight, 30, () => [{}, {}]);
      return [foe.taken, ev.includes('slam'), g.things[0]!.kind] as const;
    };
    const [held, slammed, kind] = slamInto(1e9);
    expect(slammed).toBe(true);
    expect(kind).toBe('boulder');
    expect(held).toBeGreaterThan(0);
    const [through, , broke] = slamInto(1e-3);
    expect(broke).toBe('rubble');
    expect(through).toBeLessThan(held);
  });

  it('hurts one hurled along the ground into a cliff, and the rock takes the blow', () => {
    const fight = duel('canyon');
    const g = fight.ground!;
    // a spot on the floor with a wall of rock just north of it
    let y = 14;
    let c: RtChunk | null = null;
    for (; y > -g.radius && !c; y -= 0.1) {
      const o = chunkAt(g, 0, y - 0.4);
      if (tierAt(g, 0, y) < 0.01 && o && !o.solid && tierAt(g, 0, y - 0.4) > 1.5) c = o;
    }
    if (!c) throw new Error('no wall north of the floor');
    put(fight, 0, 0, y + 8);
    put(fight, 1, 0, y);
    const foe = fight.fighters[1]!;
    foe.ky = -30;
    foe.kBy = 0;
    const hp = c.hp;
    run(fight, 20, () => [{}, {}]);
    expect(foe.taken).toBeGreaterThan(0);
    expect(c.broken || c.hp < hp).toBe(true);
  });
});

describe('dressing and scars', () => {
  it('keeps what a Core Formation fight no longer counts as dressing: in no one\'s way, flattened by any blast', () => {
    const fight = duel('forest', 'core-formation');
    const g = fight.ground!;
    expect(g.dress.length).toBeGreaterThan(50);
    expect(g.dress.length).toBeLessThanOrEqual(RT_GROUND.dressing);
    expect(g.things.every((t) => t.cls >= g.realm - 2)).toBe(true);
    const pine = g.dress.find((t) => t.kind === 'tree')!;
    expect(groundAt(g, pine.x, pine.y)).toBe(tierAt(g, pine.x, pine.y));
    expect(flattenDress(g, pine.x, pine.y, 3, pine.base + 1, 0)).toBeGreaterThan(0);
    expect(pine.state).toBe('down');
    // a Qi Condensation fight has none: there a pine is a thing
    expect(duel('forest').ground!.dress.length).toBe(0);
  });

  it('reports scars from Core Formation up only: things of note broken, rock down, ground burned', () => {
    const low = duel('highlands').ground!;
    breakChunk(low, firstChunkNorth(low), 0);
    low.rockDown += 1e6;
    expect(rtScars(low)).toEqual([]);
    const g = duel('pass', 'core-formation').ground!;
    expect(rtScars(g)).toEqual([]);
    const rock = makeBoulder(g, 0, 0, 1);
    Object.assign(rock, { kind: 'rock', cls: 1 });
    const small = makeBoulder(g, 8, 0, 1);
    hitThing(g, rock, 2, 10, 0, 0);
    hitThing(g, small, 2, 10, 0, 0);
    g.rockDown = RT_GROUND.scarRock + 10;
    g.burnt = RT_GROUND.scarBurn + 10;
    const scars = rtScars(g);
    expect(scars).toContainEqual({ kind: 'thing', thing: 'rock', count: 1 });
    expect(scars.some((s) => s.kind === 'thing' && s.thing === 'boulder')).toBe(false);
    expect(scars.map(scarText).join('; ')).toMatch(/great boulder shattered.*rock brought down.*ground burned/);
  });
});

