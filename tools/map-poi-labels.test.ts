import { describe, expect, it } from 'vitest';
import { poiLabel } from '../docs/mockups/map-poi-labels.ts';

describe('map names below their place', () => {
  const measure = (text: string) => text.length * 7;
  it('centres both major and minor names below the anchor, outside the portrait', () => {
    for (const major of [true, false]) {
      const label = poiLabel('River-Bend City', 400, 300, major, measure);
      expect(label.x + label.w / 2).toBe(400);
      expect(label.y).toBeGreaterThan(308);
      expect(label.lines.join(' ')).toBe('River-Bend City');
    }
  });
  it('reserves space for the full wrapped name instead of moving it beside the icon', () => {
    const name = 'A forgotten watch post in the mountains';
    const label = poiLabel(name, 100, 200, false, measure);
    expect(label.lines.length).toBeGreaterThan(1);
    expect(label.lines.join(' ')).toBe(name);
    expect(label.x + label.w / 2).toBe(100);
    expect(label.y).toBe(212);
    expect(label.h).toBeGreaterThan(label.lines.length * 14);
  });
});
