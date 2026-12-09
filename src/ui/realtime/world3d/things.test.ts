// R5.10: the things on the ground drawn in 3D (things.ts): every kind has a shape, and the pieces follow the rules'
// things as they lean, fall and lie as rubble.
import { describe, expect, it } from 'vitest';
import { Box3, MeshLambertMaterial, Vector3 } from 'three';
import { RT_THINGS, type RtThingKind } from '../../../content/realtimeGround.ts';
import { breakThing, makeGround } from '../../../core/realtime/ground.ts';
import { shapeOf, Things3d } from './things.ts';

describe('the things in 3D', () => {
  it('gives every kind a shape', () => {
    for (const kind of Object.keys(RT_THINGS) as RtThingKind[])
      expect(shapeOf({ kind } as Parameters<typeof shapeOf>[0])).toMatch(/rock|pillar|tree|rubble|length|block/);
  });

  it('stands a piece for each thing, on its ground, and follows a break', () => {
    // (R5.10.16: the models are every ground's rock, so a house stands in for the boulder the canyon placed)
    const g = makeGround('village', 42, 45, 0, () => 10)!;
    const t3 = new Things3d(new MeshLambertMaterial());
    t3.sync(g);
    expect(t3.pieces.size).toBe(g.things.length + g.dress.length);
    const t = g.things.find((x) => x.state === 'whole' && x.kind === 'house')!;
    const p = t3.pieces.get(t.id)!;
    expect(p.obj.position.toArray()).toEqual([t.x, t.base, t.y]);
    // (a piece fits its thing: its box about as wide as the thing, on the ground)
    p.obj.updateMatrixWorld(true);
    const box = new Vector3();
    new Box3().setFromObject(p.obj).getSize(box);
    expect(box.x).toBeGreaterThan(t.w * 0.6);
    expect(box.x).toBeLessThan(t.w * 1.4);
    breakThing(g, t, 0, -1);
    t3.sync(g);
    // (a house broken lies as rubble: a piece of its own, new)
    const now = g.things.find((x) => x.id === t.id) ?? g.dress.find((x) => x.id === t.id);
    if (now) expect(t3.pieces.get(t.id)!.key.startsWith(now.kind)).toBe(true);
    expect(t3.pieces.size).toBe(g.things.length + g.dress.length);
  });
});
