import { describe, expect, it } from 'vitest';
import { Batch, DEPTH } from './engine.ts';

/** The nearest mark a point falls within, asked one by one (what the grid must agree with). */
function nearest(marks: number[][], x: number, y: number) {
  let best = 1;
  let at = -1;
  marks.forEach(([mx, my, reach], i) => {
    const d = ((x - mx!) ** 2 + (y - my!) ** 2) / (reach! * reach!);
    if (d < best) {
      best = d;
      at = i;
    }
  });
  return at;
}

describe('the looks’ depth marks', () => {
  it('a piece takes the same mark through the grid as asked one by one', () => {
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const b = Object.create(Batch.prototype) as { depthAt(x: number, y: number): void; dy: number };
    for (const count of [3, 31, 40, 200]) {
      DEPTH.clear();
      const marks: number[][] = [];
      for (let i = 0; i < count; i++) {
        const m = [rnd() * 2000 - 1000, rnd() * 2000 - 1000, 5 + rnd() * (i % 7 === 0 ? 300 : 40)];
        marks.push(m);
        // (its depth is its index, so the test can read which it took)
        DEPTH.add(m[0]!, m[1]!, m[2]!, i, 0);
      }
      for (let k = 0; k < 3000; k++) {
        const x = rnd() * 2400 - 1200;
        const y = rnd() * 2400 - 1200;
        b.depthAt(x, y);
        const want = nearest(marks, x, y);
        if (want < 0) expect(b.dy).not.toBeLessThan(count);
        else expect(b.dy).toBe(want);
      }
    }
  });
});
