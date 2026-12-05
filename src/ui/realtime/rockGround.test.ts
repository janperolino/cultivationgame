import { describe, expect, it } from 'vitest';
import { buildRock, buildSector, ROCK_STONE, ROCK_TOP, ROCK_WALL, type RockField, type RockMesh } from './rockGround.ts';

const N = 128;
const HALF = 30;
/** A field of heights from a rule over the map's metres. */
function field(rule: (x: number, y: number) => number): RockField {
  const f = new Float32Array(N * N);
  const c = (HALF * 2) / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) f[j * N + i] = rule(-HALF + (i + 0.5) * c, -HALF + (j + 0.5) * c);
  return { field: f, n: N, half: HALF };
}
const kinds = (m: RockMesh) => {
  const out = { top: 0, wall: 0, stone: 0 };
  for (let i = 3; i < m.cue.length; i += 4) {
    const k = m.cue[i];
    if (k === ROCK_TOP) out.top++;
    else if (k === ROCK_WALL) out.wall++;
    else if (k === ROCK_STONE) out.stone++;
  }
  return out;
};
const all = (built: { mesh: RockMesh }[]) => {
  const t = { top: 0, wall: 0, stone: 0 };
  for (const b of built) {
    const k = kinds(b.mesh);
    t.top += k.top;
    t.wall += k.wall;
    t.stone += k.stone;
  }
  return t;
};

describe('the rock built from the layout', () => {
  it('builds flat ground as tops only, no walls', () => {
    const built = buildRock(field(() => 3), 3);
    const k = all(built);
    expect(k.top).toBeGreaterThan(0);
    expect(k.wall).toBe(0);
  });

  it('turns a step into a wall facing the eye, its top at the step', () => {
    // a 10 m terrace north of y = 0, the floor south of it
    const f = field((_, y) => (y < 0 ? 10 : 0));
    const built = buildRock(f, 10);
    expect(all(built).wall).toBeGreaterThan(100);
    // walls facing south (three's +z) outnumber those facing north: the cliff faces the eye
    let south = 0;
    let north = 0;
    let highest = 0;
    for (const { mesh } of built)
      for (let v = 0; v < mesh.cue.length / 4; v++) {
        if (mesh.cue[v * 4 + 3] !== ROCK_WALL) continue;
        const nz = mesh.normal[v * 3 + 2]!;
        if (nz > 0.5) south++;
        if (nz < -0.5) north++;
        highest = Math.max(highest, mesh.position[v * 3 + 1]!);
      }
    expect(south).toBeGreaterThan(north * 3);
    expect(highest).toBeLessThanOrEqual(10.3);
    expect(highest).toBeGreaterThan(9);
  });

  it('is the same rock every time, and every number is a number', () => {
    const f = field((x, y) => (Math.hypot(x - 4, y + 2) < 8 ? 6 : 0) + (y < -15 ? 12 : 0));
    const a = buildSector(f, -24, -24, 18);
    const b = buildSector(f, -24, -24, 18);
    expect(a.position.length).toBeGreaterThan(0);
    expect(Array.from(a.position)).toEqual(Array.from(b.position));
    for (const arr of [a.position, a.normal, a.color, a.cue]) expect(arr.every(Number.isFinite)).toBe(true);
  });

  it('heaps rubble where rock has broken', () => {
    const f = field(() => 0);
    const none = all(buildRock(f, 1)).stone;
    const broken = all(buildRock({ ...f, rubble: new Float32Array([2, 3, 3]) }, 1)).stone;
    expect(broken).toBeGreaterThan(none);
  });
});
