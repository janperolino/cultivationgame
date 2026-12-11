// The places on the stylized map (WM, from the stylized map preview; Jan's call of 2026-12-10:
// readable symbols over literal city scale, separate from the terrain, since places grow, shrink
// and fall). Each place is one of eight kinds: far out a small chart mark in the kind's shape,
// close in a portrait of its kind in a diamond frame, gold for the major places and bronze for the
// rest, its name centred below. Sizes and fades are read against the zoom level, a multiple of
// ZOOM_1, so the preview's numbers carry over as they were tuned.
import type { MapPlace } from '../../core/map/region.ts';

/**
 * The zoom level 1, in screen pixels a li: the preview's fitted view of the whole Border Wilds on
 * the 1920×1080 stage, which every fade and size below was tuned against.
 */
export const ZOOM_1 = 0.0061;
export const zoomLevel = (k: number) => k / ZOOM_1;

export const POI_KINDS = ['city', 'sect', 'village', 'ruins', 'fort', 'cave', 'shrine', 'wild'] as const;
export type PoiKind = (typeof POI_KINDS)[number];

type Kinded = Pick<MapPlace, 'id' | 'name' | 'sub' | 'kind'>;

/** The kind a place shows as, from its sub-kind and, for the atlas's own places, its name. */
export function poiKind(place: Kinded): PoiKind {
  if (place.sub === 'city') return 'city';
  if (
    place.id === 'pacified-fort' ||
    /\bfort\b/i.test(place.name) ||
    ['checkpoint', 'camp'].includes(place.sub)
  )
    return 'fort';
  if (
    ['ruin', 'tomb', 'stele'].includes(place.sub) ||
    /\bruins?\b|\bbarrow\b|\bmounds?\b|\btomb\b/i.test(place.name)
  )
    return 'ruins';
  if (['cave', 'den', 'mine'].includes(place.sub) || /\bcaves?\b|\bvein\b/i.test(place.name))
    return 'cave';
  if (['shrine', 'realm', 'heart'].includes(place.sub) || /\btemple\b|\bshrine\b/i.test(place.name))
    return 'shrine';
  if (place.sub === 'power') return 'sect';
  if (place.kind === 'town' || ['town', 'village', 'hut'].includes(place.sub)) return 'village';
  return 'wild';
}

/** How much larger than its kind a place is drawn: the two great cities, then the famous. */
export function poiImportance(place: Pick<MapPlace, 'id' | 'famous'> & Partial<Pick<MapPlace, 'sub'>>): number {
  if (place.id === 'qm-shoukou-cheng') return 1.18;
  if (place.id === 'qm-hewan-cheng') return 1.1;
  return place.famous ? 1.05 : 1;
}

const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** The atlas's places, the famous and the Pacified Fort: gold frames, resolved from farther out. */
export const majorPoi = (place: Pick<MapPlace, 'kind' | 'famous' | 'id'>) =>
  place.kind === 'atlas' || !!place.famous || place.id === 'pacified-fort';

/** How far a place's mark has turned into its portrait, 0 to 1, at a zoom level. */
export const pictureBlend = (zoom: number, place?: Pick<MapPlace, 'kind' | 'famous' | 'id'>) =>
  place && !majorPoi(place) ? smooth(3.8, 5.8, zoom) : smooth(1.65, 3.5, zoom);

const PICTURE_BASE: Record<PoiKind, number> = {
  city: 184,
  sect: 138,
  village: 92,
  ruins: 103,
  fort: 122,
  cave: 88,
  shrine: 105,
  wild: 88,
};

/** A portrait's width in screen pixels: bounded, growing a little as you come in. */
export function pictureWidth(
  place: Pick<MapPlace, 'id' | 'name' | 'sub' | 'kind' | 'famous'>,
  zoom: number,
  sizePercent = 100,
): number {
  const major = majorPoi(place);
  const base = PICTURE_BASE[poiKind(place)];
  const importance =
    poiImportance(place) * (place.kind === 'atlas' ? 1.12 : 1) * (place.famous ? 1.1 : 1);
  const approach = 0.65 + 0.35 * smooth(2, 8.5, zoom);
  const size = major ? Math.max(150, base * importance) * 0.72 : Math.min(77, base * 0.7) * 0.6;
  return Math.max(20, Math.min(195, (size * approach * sizePercent) / 100));
}

/** The small chart marks: one stroke and palette, a silhouette for each kind. */
export function drawPoiMark(
  g: CanvasRenderingContext2D,
  kind: PoiKind,
  x: number,
  y: number,
  importance: number,
  active: boolean,
) {
  const r = Math.max(4.5, Math.min(8, 5 * importance));
  g.save();
  g.translate(x, y - r);
  g.strokeStyle = active ? '#fff0b9' : '#e0c18a';
  g.fillStyle = '#233039';
  g.lineWidth = active ? 1.7 : 1.35;
  g.shadowColor = '#111c24';
  g.shadowBlur = 3;
  g.beginPath();
  if (kind === 'city') {
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(0, 0, r * 0.32, 0, Math.PI * 2);
    g.fillStyle = g.strokeStyle;
    g.fill();
  } else if (kind === 'fort') {
    g.rect(-r, -r, r * 2, r * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(-r, -r * 0.2);
    g.lineTo(r, -r * 0.2);
    g.stroke();
  } else if (kind === 'sect' || kind === 'shrine') {
    g.moveTo(0, -r * 1.2);
    g.lineTo(r, 0);
    g.lineTo(0, r * 1.2);
    g.lineTo(-r, 0);
    g.closePath();
    g.fill();
    g.stroke();
    if (kind === 'shrine') {
      g.beginPath();
      g.arc(0, 0, 1.5, 0, Math.PI * 2);
      g.fillStyle = g.strokeStyle;
      g.fill();
    }
  } else if (kind === 'village') {
    g.arc(0, 0, r * 0.7, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  } else if (kind === 'ruins') {
    g.moveTo(-r, r);
    g.lineTo(-r, -r);
    g.lineTo(-1, -r);
    g.moveTo(2, -r);
    g.lineTo(r, -r);
    g.lineTo(r, r);
    g.lineTo(1, r);
    g.stroke();
  } else if (kind === 'cave') {
    g.moveTo(-r, r * 0.7);
    g.lineTo(-r * 0.7, -r * 0.5);
    g.lineTo(0, -r);
    g.lineTo(r * 0.7, -r * 0.5);
    g.lineTo(r, r * 0.7);
    g.closePath();
    g.fill();
    g.stroke();
  } else {
    g.moveTo(-r, r * 0.6);
    g.lineTo(-r * 0.15, -r);
    g.lineTo(r * 0.4, 0);
    g.lineTo(r * 0.75, -r * 0.45);
    g.lineTo(r * 1.3, r * 0.6);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.restore();
}

/** A portrait in its diamond frame, standing on its anchor; gold for the major, bronze else. */
export function drawPoiFrame(
  g: CanvasRenderingContext2D,
  image: CanvasImageSource & { width: number; height: number },
  x: number,
  anchorY: number,
  width: number,
  major: boolean,
  active: boolean,
) {
  const r = width / 2,
    cy = anchorY - r - 7;
  const diamond = (inset: number) => {
    const q = r - inset;
    g.beginPath();
    g.moveTo(x, cy - q);
    g.lineTo(x + q, cy);
    g.lineTo(x, cy + q);
    g.lineTo(x - q, cy);
    g.closePath();
  };
  g.save();
  g.lineJoin = 'miter';
  g.shadowColor = 'rgba(3,9,12,.8)';
  g.shadowBlur = major ? 7 : 3;
  g.shadowOffsetY = 2;
  diamond(0);
  g.fillStyle = '#231f1c';
  g.fill();
  g.shadowColor = 'transparent';
  g.shadowOffsetY = 0;
  g.save();
  diamond(major ? 6 : 3);
  g.clip();
  const backing = g.createLinearGradient(x, cy - r, x, cy + r);
  backing.addColorStop(0, '#af9d7c');
  backing.addColorStop(1, '#283b40');
  g.fillStyle = backing;
  g.fillRect(x - r, cy - r, width, width);
  const scale = Math.max(width / image.width, width / image.height);
  const iw = image.width * scale,
    ih = image.height * scale;
  g.drawImage(image, x - iw / 2, cy - ih / 2, iw, ih);
  g.restore();
  const metal = g.createLinearGradient(x - r, cy - r, x + r, cy + r);
  metal.addColorStop(0, major ? '#fff0b4' : '#b39b7c');
  metal.addColorStop(0.35, major ? '#be8437' : '#685143');
  metal.addColorStop(0.6, major ? '#f5d68a' : '#a78a65');
  metal.addColorStop(1, major ? '#886022' : '#49382e');
  diamond(1);
  g.lineWidth = major ? 4 : 2;
  g.strokeStyle = metal;
  g.stroke();
  diamond(major ? 6 : 4);
  g.lineWidth = major ? 1.3 : 0.7;
  g.strokeStyle = major ? '#f3d88e' : '#b49972';
  g.stroke();
  if (major) {
    // Four small corner ornaments, set on the diamond rather than the picture.
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      g.save();
      g.translate(x, cy);
      g.rotate(angle);
      g.beginPath();
      g.moveTo(0, -r + 6);
      g.lineTo(6, -r + 14);
      g.lineTo(0, -r + 22);
      g.lineTo(-6, -r + 14);
      g.closePath();
      g.strokeStyle = '#e8c77c';
      g.lineWidth = 1;
      g.stroke();
      g.restore();
    }
  }
  if (active) {
    diamond(-2);
    g.strokeStyle = '#fff0b4';
    g.lineWidth = 1;
    g.shadowColor = '#dfae54';
    g.shadowBlur = 5;
    g.stroke();
    g.shadowColor = 'transparent';
  }
  g.restore();
}

/** A name centred below its place, wrapped, measured before the places are laid out. */
export function poiLabel(
  name: string,
  x: number,
  anchorY: number,
  major: boolean,
  measure: (text: string) => number,
) {
  const maxWidth = major ? 160 : 126;
  const lines: string[] = [];
  let line = '';
  for (const word of name.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const w = Math.max(...lines.map(measure), 1) + 14;
  return { x: x - w / 2, y: anchorY + 12, w, h: lines.length * 14 + 8, lines };
}
