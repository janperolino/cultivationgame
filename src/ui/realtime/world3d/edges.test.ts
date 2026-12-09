import { describe, expect, it } from 'vitest';
import { edgeMarks } from './edges.ts';

// A ground triangle facing up, sharing its edge (0,0,0)–(1,0,0) (opposite its corner 1) with a wall at z = 0.
const GROUND = [0, 0, 0, 0, 0, 1, 1, 0, 0];
/** The wall dropping below the edge, facing away from the ground: a box's corner. */
const DROP = [1, 0, 0, 0, -1, 0, 0, 0, 0];
/** The wall rising above it, facing over the ground: the foot of a cliff. */
const RISE = [1, 0, 0, 0, 1, 0, 0, 0, 0];
/** More ground, level with the first. */
const LEVEL = [0, 0, 0, 1, 0, 0, 1, 0, -1];

const marked = (m: Int8Array) => [...m].filter((v) => v !== 0);

describe('edge marks', () => {
  it('leaves a level join unmarked', () => {
    expect(marked(edgeMarks([...GROUND, ...LEVEL]))).toEqual([]);
  });

  it('marks a box corner a ridge and the foot of a wall a crease', () => {
    const ridge = marked(edgeMarks([...GROUND, ...DROP]));
    const crease = marked(edgeMarks([...GROUND, ...RISE]));
    expect(ridge.length).toBe(6);
    expect(ridge.every((v) => v > 0)).toBe(true);
    expect(crease.length).toBe(6);
    expect(crease.every((v) => v < 0)).toBe(true);
  });

  it('marks only the shared edge, on every corner of both triangles, fully past `full`', () => {
    const m = edgeMarks([...GROUND, ...DROP]);
    for (let c = 0; c < 6; c++) expect([m[c * 3], m[c * 3 + 1], m[c * 3 + 2]]).toEqual([0, 127, 0]);
  });
});
