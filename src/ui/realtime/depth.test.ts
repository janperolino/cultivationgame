import { describe, expect, it } from 'vitest';
import { ROCK_PX, putDepth, rockDepth } from './depth.ts';

describe('terrain depth resolution', () => {
  it('keeps texture storage and the encoded first and last pixels aligned', () => {
    const depth = rockDepth();
    expect(depth.source.width).toBe(ROCK_PX);
    expect(depth.source.height).toBe(ROCK_PX);
    expect(depth.data.length).toBe(ROCK_PX * ROCK_PX * 4);
    expect(depth.source.scaleMode).toBe('nearest');
    const half = 45;
    for (const [index, y] of [[0, -half], [ROCK_PX * ROCK_PX - 1, half], [ROCK_PX + 1, 12.34]]) {
      putDepth(index!, y!, half);
      const offset = index! * 4;
      const decoded = ((depth.data[offset]! * 256 + depth.data[offset + 1]!) / 65535) * half * 2 - half;
      expect(Math.abs(decoded - y!)).toBeLessThan(half * 2 / 65535);
    }
  });
});
