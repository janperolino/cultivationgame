// R5.10.17, variants and modifiers as data (plan.md): a terrain kind holds variants, each its own ground, layers and
// backdrop, picked by the fight's seed or by what calls it; modifiers lie over any variant (the tide's water line, a
// burnt place, the ground a beast tide went over), and the season and weather are carried for the view.
import { describe, expect, it } from 'vitest';
import { createFight, lineUp } from './fight.ts';
import {
  fireX,
  fireY,
  groundAt,
  makeGround,
  pickVariant,
  waterAt,
  type RtGround,
} from './ground.ts';
import { createDuel, type RtDuelSetup } from './record.ts';
import { RT_FEEL_R2C } from '../../content/realtime.ts';
import { RT_GROUNDS } from '../../content/realtimeGround.ts';
import { RT_MODS, RT_TERRAIN, type RtArenaLook } from '../../content/realtimeHybrid.ts';

const ground = (
  seed: number,
  look: RtArenaLook = {},
  kind: 'canyon' | 'forest' = 'canyon',
  R = 95,
): RtGround => makeGround(kind, seed, R, 0, () => 10, undefined, undefined, look)!;
const count = (a: Uint8Array) => a.reduce((n, v) => n + v, 0);

describe('variants', () => {
  it('gives every kind at least one, the canyon four (the raked and the gorge trials), each with its own id', () => {
    for (const { id } of RT_GROUNDS) {
      if (id === 'none') continue;
      const ids = RT_TERRAIN[id].variants.map((v) => v.id);
      expect(ids.length, id).toBeGreaterThan(0);
      expect(new Set(ids).size, id).toBe(ids.length);
    }
    expect(RT_TERRAIN.canyon.variants.map((v) => v.id)).toEqual(['terraces', 'basin', 'raked', 'gorge']);
  });

  it("keeps the raked canyon out of the seed's picks, its floor falling south in ledges and never under zero", () => {
    for (let seed = 1; seed <= 30; seed++) expect(pickVariant('canyon', seed).id).not.toBe('raked');
    const g = ground(3, { variant: 'raked' });
    expect(g.look.variant).toBe('raked');
    const at = (y: number) => groundAt(g, -20, y);
    // (the floor at the middle, the bottom of the second ledge near the south edge: some 20 to 36 m down)
    expect(at(0) - at(g.radius * 0.95)).toBeGreaterThan(15);
    expect(Math.min(...g.heights)).toBeGreaterThanOrEqual(0);
  });

  it('picks one by the seed, the same each time, and both over a run of seeds', () => {
    const picked = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const v = pickVariant('canyon', seed).id;
      expect(pickVariant('canyon', seed).id).toBe(v);
      picked.add(v);
    }
    expect(ground(3).look.variant).toBe(pickVariant('canyon', 3).id);
    expect([...picked].sort()).toEqual(['basin', 'terraces']);
  });

  it('picks the one what calls the fight names, and ignores an id the kind has not', () => {
    for (const seed of [1, 2]) {
      expect(ground(seed, { variant: 'basin' }).look.variant).toBe('basin');
      expect(ground(seed, { variant: 'terraces' }).look.variant).toBe('terraces');
      expect(pickVariant('canyon', seed, 'nowhere').id).toBe(pickVariant('canyon', seed).id);
    }
  });

  it('lays the basin with no terraces, a ring of pillars round its edge and more giants', () => {
    const t = ground(5, { variant: 'terraces' });
    const b = ground(5, { variant: 'basin' });
    expect(t.props.some((p) => p.layer === 'walls')).toBe(true);
    expect(b.props.some((p) => p.layer === 'walls')).toBe(false);
    const ring = b.props.filter((p) => p.layer === 'ring');
    expect(ring.length).toBeGreaterThan(10);
    // (its band starts at 0.8 of the half width, and a cluster's members stand up to 16 m round its middle: the
    // monolith spires of agy/painterly-style put one at 0.68)
    for (const p of ring) expect(Math.hypot(p.x, p.y)).toBeGreaterThan(0.8 * b.half - 16);
    expect(b.props.filter((p) => p.layer === 'giants').length).toBeGreaterThanOrEqual(4);
  });

  it('carries the season and weather for the view, and changes nothing the rules lay by them', () => {
    const a = ground(6, { variant: 'basin' });
    const b = ground(6, { variant: 'basin', season: 'winter', weather: 'snow' });
    expect(b.look).toMatchObject({ variant: 'basin', season: 'winter', weather: 'snow' });
    expect(Array.from(b.heights)).toEqual(Array.from(a.heights));
  });

  it('keeps the look in a duel record, so a replay is fought on the same ground', () => {
    const setup: RtDuelSetup = {
      youRealm: 'qi-condensation',
      youStage: 5,
      foeRealm: 'qi-condensation',
      foeStage: 5,
      map: 'ground',
      mastery: 0.3,
      seed: 9,
      foeFights: false,
      skill: 0.5,
      clock: 'mine',
      feel: RT_FEEL_R2C,
      ground: 'canyon',
      look: { variant: 'basin', mods: ['burnt'] },
    };
    const g = createDuel(JSON.parse(JSON.stringify(setup)) as RtDuelSetup).ground!;
    expect(g.look.variant).toBe('basin');
    expect(g.look.mods).toEqual(['burnt']);
    const f = createFight(
      9,
      lineUp([
        { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
        { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
      ]),
      'ground',
      RT_FEEL_R2C,
      undefined,
      'canyon',
      { variant: 'basin', mods: ['burnt'] },
    );
    expect(f.ground!.props.length).toBe(g.props.length);
    expect(count(f.ground!.ash)).toBe(count(g.ash));
  });
});

describe('modifiers', () => {
  it("floods the low ground up to the water line, never a model's rock", () => {
    for (const variant of ['terraces', 'basin']) {
      const dry = ground(3, { variant });
      const wet = ground(3, { variant, mods: ['flooded'] });
      expect(count(wet.water), variant).toBeGreaterThan(count(dry.water) + 100);
      for (let k = 0; k < wet.fn * wet.fn; k++) {
        if (!wet.water[k] || dry.water[k]) continue;
        expect(wet.fuel[k]).toBe(0);
        // (on the rolling ground: none on a model's rock)
        const x = fireX(wet, k);
        const y = fireY(wet, k);
        expect(waterAt(wet, x, y)).toBe(true);
        const c =
          Math.floor((y + wet.half) / wet.cell) * wet.n + Math.floor((x + wet.half) / wet.cell);
        expect(wet.heights[c]! - wet.roll[c]!, variant).toBeLessThan(0.06);
      }
      // (the same rock either way)
      expect(wet.props.length).toBe(dry.props.length);
    }
  });

  it('burns a place out: ash in patches, nothing left to catch there, the trees burnt', () => {
    const g = ground(4, { mods: ['burnt'] }, 'forest');
    const was = ground(4, {}, 'forest');
    expect(count(g.ash)).toBeGreaterThan(g.fn * g.fn * 0.3);
    for (let k = 0; k < g.fn * g.fn; k++) if (g.ash[k]) expect(g.fuel[k]).toBe(0);
    const trees = g.things.filter((t) => t.was === 'tree');
    expect(trees.length).toBeGreaterThan(10);
    expect(trees.every((t) => t.charred)).toBe(true);
    expect(trees.some((t) => t.kind === 'fallen')).toBe(true);
    expect(trees.some((t) => t.kind === 'tree')).toBe(true);
    // (the place's past: no scar, no event for the view to play)
    expect(g.burnt).toBe(0);
    expect(g.events).toEqual([]);
    expect(was.things.filter((t) => t.kind === 'tree').every((t) => !t.charred)).toBe(true);
  });

  it('leaves the ground a beast tide went over: rock broken to rubble, scorched patches', () => {
    const g = ground(7, { variant: 'basin', mods: ['after-tide'] });
    const can = g.chunks.filter((c) => !c.solid);
    const down = can.filter((c) => c.broken).length;
    expect(down / can.length).toBeGreaterThan(RT_MODS['after-tide'].broken! * 0.6);
    expect(count(g.rubble)).toBeGreaterThan(0);
    expect(count(g.ash)).toBeGreaterThan(0);
    expect(g.rockDown).toBe(0);
    expect(g.changed).toEqual([]);
    // (the solid rock, the edge and the giants, stands)
    expect(g.chunks.filter((c) => c.solid).every((c) => !c.broken)).toBe(true);
  });

  it('lays the same from the same seed, and stacks over each other', () => {
    const look: RtArenaLook = { variant: 'terraces', mods: ['flooded', 'after-tide'] };
    const a = ground(11, look);
    const b = ground(11, look);
    expect(Array.from(a.heights)).toEqual(Array.from(b.heights));
    expect(Array.from(a.water)).toEqual(Array.from(b.water));
    expect(Array.from(a.ash)).toEqual(Array.from(b.ash));
    expect(count(a.water)).toBeGreaterThan(0);
    expect(a.chunks.some((c) => c.broken)).toBe(true);
  });
});
