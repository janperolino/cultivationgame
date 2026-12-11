import { prepareSymbol } from './map-symbol-paint.ts';

export { POI_KINDS, poiImportance, poiKind, type PoiKind } from '../../src/ui/map/poi.ts';
import type { PoiKind } from '../../src/ui/map/poi.ts';
import { POI_KINDS } from '../../src/ui/map/poi.ts';
export const POI_LABELS: Record<PoiKind, string> = {
  city: 'City', sect: 'Sect / faction seat', village: 'Village / town', ruins: 'Ruins',
  fort: 'Fort / outpost', cave: 'Cave / mine', shrine: 'Shrine / realm', wild: 'Wild landmark',
};
export function poiWidth(kind: PoiKind, importance: number, zoom: number, sizePercent: number): number {
  const sizes: Record<PoiKind, readonly [number, number]> = {
    city: [46, 102], sect: [34, 72], village: [29, 57], ruins: [30, 58],
    fort: [37, 76], cave: [29, 54], shrine: [29, 55], wild: [26, 48],
  };
  const t = Math.max(0, Math.min(1, (zoom - 1) / 7.5)), blend = t * t * (3 - 2 * t);
  const [far, close] = sizes[kind];
  return Math.max(18, Math.min(150, (far + (close - far) * blend) * importance * sizePercent / 100));
}
export function preparePoiAtlas(image: HTMLImageElement): Record<PoiKind, ReturnType<typeof prepareSymbol>> {
  const probe = document.createElement('canvas'); probe.width = image.naturalWidth; probe.height = image.naturalHeight;
  const ctx = probe.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
  return Object.fromEntries(POI_KINDS.map((kind, i) => {
    const col = i % 4, row = Math.floor(i / 4), cellW = probe.width / 4, cellH = probe.height / 2;
    const x0 = Math.ceil(col * cellW) + 2, x1 = Math.floor((col + 1) * cellW) - 2;
    const y0 = Math.ceil(row * cellH) + 2, y1 = Math.floor((row + 1) * cellH) - 2;
    let left = x1, right = x0, top = y1, bottom = y0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (data[(y * probe.width + x) * 4 + 3]! > 30) {
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    return [kind, prepareSymbol(image, { x: left, y: top, width: Math.max(1, right - left + 1), height: Math.max(1, bottom - top + 1) })];
  })) as Record<PoiKind, ReturnType<typeof prepareSymbol>>;
}
