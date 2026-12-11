import type { MapPlace } from '../../src/core/map/region.ts';
import { poiImportance, poiKind, type PoiKind } from './map-poi-symbols.ts';

const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** At overview only the chart marks remain; pictures resolve as the camera approaches. */
export const majorPoi = (place: Pick<MapPlace, 'kind' | 'famous' | 'id'>) =>
  place.kind === 'atlas' || place.famous || place.id === 'pacified-fort';

export const pictureBlend = (zoom: number, place?: Pick<MapPlace, 'kind' | 'famous' | 'id'>) =>
  place && !majorPoi(place) ? smooth(3.8, 5.8, zoom) : smooth(1.65, 3.5, zoom);

export function pictureWidth(place: MapPlace, zoom: number, sizePercent: number): number {
  const base: Record<PoiKind, number> = {
    city: 184, sect: 138, village: 92, ruins: 103,
    fort: 122, cave: 88, shrine: 105, wild: 88,
  };
  const major = majorPoi(place);
  const importance = poiImportance(place) * (place.kind === 'atlas' ? 1.12 : 1) * (place.famous ? 1.1 : 1);
  const approach = .65 + .35 * smooth(2, 8.5, zoom);
  const size = major ? Math.max(150, base[poiKind(place)] * importance) * .72 : Math.min(77, base[poiKind(place)] * .7) * .6;
  return Math.max(20, Math.min(195, size * approach * sizePercent / 100));
}

/** Small chart glyphs share a stroke and palette, with a different silhouette for each type. */
export function drawPoiMark(
  g: CanvasRenderingContext2D, kind: PoiKind, x: number, y: number,
  importance: number, active: boolean,
) {
  const r = Math.max(4.5, Math.min(8, 5 * importance));
  g.save(); g.translate(x, y - r);
  g.strokeStyle = active ? '#fff0b9' : '#e0c18a';
  g.fillStyle = '#233039'; g.lineWidth = active ? 1.7 : 1.35;
  g.shadowColor = '#111c24'; g.shadowBlur = 3;
  g.beginPath();
  if (kind === 'city') {
    g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(0, 0, r * .32, 0, Math.PI * 2);
    g.fillStyle = g.strokeStyle; g.fill();
  } else if (kind === 'fort') {
    g.rect(-r, -r, r * 2, r * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-r, -r * .2); g.lineTo(r, -r * .2); g.stroke();
  } else if (kind === 'sect' || kind === 'shrine') {
    g.moveTo(0, -r * 1.2); g.lineTo(r, 0); g.lineTo(0, r * 1.2); g.lineTo(-r, 0); g.closePath();
    g.fill(); g.stroke();
    if (kind === 'shrine') { g.beginPath(); g.arc(0, 0, 1.5, 0, Math.PI * 2); g.fillStyle = g.strokeStyle; g.fill(); }
  } else if (kind === 'village') {
    g.arc(0, 0, r * .7, 0, Math.PI * 2); g.fill(); g.stroke();
  } else if (kind === 'ruins') {
    g.moveTo(-r, r); g.lineTo(-r, -r); g.lineTo(-1, -r); g.moveTo(2, -r);
    g.lineTo(r, -r); g.lineTo(r, r); g.lineTo(1, r); g.stroke();
  } else if (kind === 'cave') {
    g.moveTo(-r, r * .7); g.lineTo(-r * .7, -r * .5); g.lineTo(0, -r);
    g.lineTo(r * .7, -r * .5); g.lineTo(r, r * .7); g.closePath(); g.fill(); g.stroke();
  } else {
    g.moveTo(-r, r * .6); g.lineTo(-r * .15, -r); g.lineTo(r * .4, 0);
    g.lineTo(r * .75, -r * .45); g.lineTo(r * 1.3, r * .6); g.closePath(); g.fill(); g.stroke();
  }
  g.restore();
}
