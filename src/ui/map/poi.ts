// The places on the stylized map (WM, from the stylized map preview; Jan's call of 2026-12-10:
// readable symbols over literal city scale, separate from the terrain, since places grow, shrink
// and fall). Each place is one of eight kinds: far out a small chart mark in the kind's outline,
// close in a portrait of its kind in a frame of that outline, gold for the major places and bronze
// for the rest, its name centred below; what you know of it (heard of, sketched, seen, been there)
// changes how it is drawn (PoiLook). Sizes and fades are read against the zoom level, a multiple of
// ZOOM_1, so the preview's numbers carry over as they were tuned.
import type { MapPlace } from '../../core/map/region.ts';

/**
 * The zoom level 1, in screen pixels a li: the preview's fitted view of the whole Border Wilds on
 * the 1920×1080 stage, which every fade and size below was tuned against.
 */
export const ZOOM_1 = 0.0061;
export const zoomLevel = (k: number) => k / ZOOM_1;

export const POI_KINDS = [
  'city',
  'sect',
  'village',
  'ruins',
  'fort',
  'cave',
  'shrine',
  'wild',
] as const;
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
export function poiImportance(
  place: Pick<MapPlace, 'id' | 'famous'> & Partial<Pick<MapPlace, 'sub'>>,
): number {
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

/**
 * What the map knows of a place, as its mark and frame show it (Jan, after WM: "different frames
 * depending on the type of thing", and marks that say whether you've only heard of a place, seen
 * it or been there). Shipped maps do the same: Witcher 3 and Biomutant keep a hearsay place a
 * question mark until it is found, Crimson Desert and Breath of the Wild change a mark once it is
 * visited. Here: heard of is the kind's outline in dashed ink with a question mark, in its ring
 * (ui/map/draw.ts); sketched (off a bought map or a told route) is the frame as ink line-work over
 * a faded sepia picture; seen is the full gilt frame in colour; been there adds a red seal.
 */
export type PoiState = 'seen' | 'sketched';
export interface PoiLook {
  kind: PoiKind;
  state?: PoiState;
  /** You have stood there: a small red seal, 到, at the frame's foot. */
  been?: boolean;
}

/**
 * Each kind's outline, one silhouette at every size, so a far-out mark grows into its frame:
 * settlements are walled (a city's square with corner towers, a village's gable, a fort's shield),
 * the cultivators' places are round (a sect's moon gate, a shrine's arch), the wild ones are rough
 * (a ruin's broken diamond, a cave's stone, a wild site's leaf).
 */
function poiPath(g: CanvasRenderingContext2D, kind: PoiKind, x: number, y: number, r: number) {
  g.beginPath();
  const poly = (pts: readonly (readonly [number, number])[]) => {
    pts.forEach(([px, py], i) =>
      i ? g.lineTo(x + px * r, y + py * r) : g.moveTo(x + px * r, y + py * r),
    );
    g.closePath();
  };
  switch (kind) {
    case 'city':
      poly([
        [-0.86, -0.86],
        [0.86, -0.86],
        [0.86, 0.86],
        [-0.86, 0.86],
      ]);
      break;
    case 'fort':
      poly([
        [-0.9, -0.92],
        [0.9, -0.92],
        [0.9, 0.22],
        [0, 1.02],
        [-0.9, 0.22],
      ]);
      break;
    case 'village':
      poly([
        [-0.86, 0.9],
        [0.86, 0.9],
        [0.86, -0.28],
        [0, -1],
        [-0.86, -0.28],
      ]);
      break;
    case 'sect':
      g.arc(x, y, r * 0.98, 0, Math.PI * 2);
      break;
    case 'shrine':
      g.moveTo(x - r * 0.78, y + r * 0.95);
      g.lineTo(x - r * 0.78, y - r * 0.16);
      g.arc(x, y - r * 0.16, r * 0.78, Math.PI, 0);
      g.lineTo(x + r * 0.78, y + r * 0.95);
      g.closePath();
      break;
    case 'ruins':
      poly([
        [0, -1.08],
        [1.08, 0],
        [0, 1.08],
        [-1.08, 0],
      ]);
      break;
    case 'cave':
      poly([
        [-0.5, -0.95],
        [0.38, -1],
        [0.92, -0.46],
        [1, 0.34],
        [0.58, 0.94],
        [-0.42, 1],
        [-0.98, 0.5],
        [-0.94, -0.4],
      ]);
      break;
    default:
      g.moveTo(x, y - r * 1.06);
      g.bezierCurveTo(
        x + r * 0.62,
        y - r * 0.62,
        x + r * 1.02,
        y - r * 0.05,
        x + r * 0.94,
        y + r * 0.42,
      );
      g.bezierCurveTo(x + r * 0.84, y + r * 0.86, x + r * 0.4, y + r * 1.02, x, y + r * 1.02);
      g.bezierCurveTo(
        x - r * 0.4,
        y + r * 1.02,
        x - r * 0.84,
        y + r * 0.86,
        x - r * 0.94,
        y + r * 0.42,
      );
      g.bezierCurveTo(x - r * 1.02, y - r * 0.05, x - r * 0.62, y - r * 0.62, x, y - r * 1.06);
      g.closePath();
  }
}

/** Each kind's own colour: a mark's fill far out, and the fine line inside its frame close in. */
const KIND_INK: Record<PoiKind, { fill: string; line: string }> = {
  city: { fill: '#3a2f22', line: '#f3d88e' },
  village: { fill: '#3b3122', line: '#e2c792' },
  fort: { fill: '#3b2622', line: '#e4a77a' },
  sect: { fill: '#1d3640', line: '#9fd6e2' },
  shrine: { fill: '#41221f', line: '#e8907a' },
  ruins: { fill: '#34322e', line: '#bdb4a2' },
  cave: { fill: '#262b30', line: '#a9b4bb' },
  wild: { fill: '#1f3a2e', line: '#9fd0aa' },
};

/** The ink a sketched place is drawn in, and the red of a seal. */
const SKETCH_INK = '#d8c49a';
const SEAL_RED = '#b8322a';

/** A small red seal stamped at a spot: a place you have been. */
function drawSeal(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.08);
  g.shadowColor = 'rgba(0,0,0,.55)';
  g.shadowBlur = 2;
  g.fillStyle = SEAL_RED;
  g.fillRect(-size / 2, -size / 2, size, size);
  g.shadowColor = 'transparent';
  if (size >= 11) {
    g.strokeStyle = 'rgba(255,226,206,.75)';
    g.lineWidth = 0.8;
    g.strokeRect(-size / 2 + 1.5, -size / 2 + 1.5, size - 3, size - 3);
    g.fillStyle = '#ffe9dc';
    g.font = `${Math.round(size * 0.72)}px 'Ma Shan Zheng', KaiTi, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('到', 0, size * 0.04);
  }
  g.restore();
}

/** The small chart marks: the kind's outline, its colour inside, gilt or sketched round it. */
export function drawPoiMark(
  g: CanvasRenderingContext2D,
  kind: PoiKind,
  x: number,
  y: number,
  importance: number,
  active: boolean,
  look: Omit<PoiLook, 'kind'> = {},
) {
  const r = Math.max(4.5, Math.min(8, 5 * importance));
  const sketched = look.state === 'sketched';
  g.save();
  g.shadowColor = '#111c24';
  g.shadowBlur = sketched ? 0 : 3;
  poiPath(g, kind, x, y - r, r);
  g.fillStyle = sketched ? 'rgba(20,24,28,.55)' : KIND_INK[kind].fill;
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = active ? '#fff0b9' : sketched ? SKETCH_INK : '#e0c18a';
  g.lineWidth = active ? 1.7 : sketched ? 1 : 1.35;
  if (sketched) g.setLineDash([2, 1.6]);
  g.stroke();
  g.setLineDash([]);
  if (!sketched) {
    g.beginPath();
    g.arc(x, y - r, Math.max(1.2, r * 0.26), 0, Math.PI * 2);
    g.fillStyle = KIND_INK[kind].line;
    g.fill();
  }
  if (look.been) drawSeal(g, x + r * 0.95, y - r * 0.15, Math.max(4, r * 0.75));
  g.restore();
}

/** A heard-of place: its kind's outline in dashed ink round a question mark (ui/map/draw.ts). */
export function drawPoiRumor(g: CanvasRenderingContext2D, kind: PoiKind, x: number, y: number) {
  const r = 10;
  g.save();
  poiPath(g, kind, x, y, r);
  g.shadowColor = 'rgba(3,9,12,.9)';
  g.shadowBlur = 5;
  g.fillStyle = 'rgba(14,20,26,.82)';
  g.fill();
  g.shadowColor = 'transparent';
  g.setLineDash([3, 2]);
  g.strokeStyle = '#f0dfb4';
  g.lineWidth = 1.4;
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#ffeec4';
  g.font = `700 15px 'Cormorant Garamond', Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', x, y + 0.5);
  g.restore();
}

/**
 * A portrait in its kind's frame, standing on its anchor: gold for the major places, bronze for
 * the rest, the kind's colour in the fine line inside; sketched, the frame is ink line-work and
 * the picture faded to sepia; been there, a red seal at its foot.
 */
export function drawPoiFrame(
  g: CanvasRenderingContext2D,
  image: CanvasImageSource & { width: number; height: number },
  x: number,
  anchorY: number,
  width: number,
  major: boolean,
  active: boolean,
  look: PoiLook,
) {
  const { kind } = look;
  const sketched = look.state === 'sketched';
  const r = width / 2,
    cy = anchorY - r - 7;
  const shape = (inset: number) => poiPath(g, kind, x, cy, Math.max(1, r - inset));
  g.save();
  g.lineJoin = 'miter';
  // The backing, its shadow cast on the land.
  g.shadowColor = 'rgba(3,9,12,.8)';
  g.shadowBlur = sketched ? 2 : major ? 7 : 3;
  g.shadowOffsetY = 2;
  shape(0);
  g.fillStyle = sketched ? 'rgba(24,26,26,.55)' : '#231f1c';
  g.fill();
  g.shadowColor = 'transparent';
  g.shadowOffsetY = 0;
  // The picture, clipped to the frame; a sketched one faded to sepia, as off a bought map.
  g.save();
  shape(sketched ? 2 : major ? 6 : 3);
  g.clip();
  if (!sketched) {
    const backing = g.createLinearGradient(x, cy - r, x, cy + r);
    backing.addColorStop(0, '#af9d7c');
    backing.addColorStop(1, '#283b40');
    g.fillStyle = backing;
    g.fillRect(x - r, cy - r, width, width);
  }
  const scale = Math.max(width / image.width, width / image.height);
  const iw = image.width * scale,
    ih = image.height * scale;
  if (sketched) {
    g.filter = 'grayscale(1) sepia(0.7) contrast(0.85) brightness(0.92)';
    g.globalAlpha *= 0.72;
  }
  g.drawImage(image, x - iw / 2, cy - ih / 2, iw, ih);
  g.restore();
  if (sketched) {
    // Ink line-work: a thin outline and a dashed one inside it.
    shape(1);
    g.lineWidth = 1.2;
    g.strokeStyle = active ? '#fff0b9' : SKETCH_INK;
    g.stroke();
    shape(4);
    g.setLineDash([3, 2.5]);
    g.lineWidth = 0.8;
    g.stroke();
    g.setLineDash([]);
  } else {
    const metal = g.createLinearGradient(x - r, cy - r, x + r, cy + r);
    metal.addColorStop(0, major ? '#fff0b4' : '#b39b7c');
    metal.addColorStop(0.35, major ? '#be8437' : '#685143');
    metal.addColorStop(0.6, major ? '#f5d68a' : '#a78a65');
    metal.addColorStop(1, major ? '#886022' : '#49382e');
    // A ruin's rim is broken: the stroke runs in pieces with gaps.
    if (kind === 'ruins') g.setLineDash([r * 0.9, r * 0.14, r * 0.5, r * 0.22]);
    shape(1);
    g.lineWidth = major ? 4 : 2;
    g.strokeStyle = metal;
    g.stroke();
    g.setLineDash([]);
    shape(major ? 6 : 4);
    g.lineWidth = major ? 1.3 : 0.8;
    g.strokeStyle = KIND_INK[kind].line;
    g.stroke();
    if (kind === 'city') {
      // The city's four corner towers.
      const t = Math.max(2.5, r * 0.1);
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        const tx = x + sx * r * 0.86,
          ty = cy + sy * r * 0.86;
        g.fillStyle = metal;
        g.fillRect(tx - t, ty - t, t * 2, t * 2);
        g.lineWidth = 0.8;
        g.strokeStyle = '#231f1c';
        g.strokeRect(tx - t, ty - t, t * 2, t * 2);
      }
    }
    if (major) {
      // A finial at the top of the frame.
      const top =
        kind === 'village'
          ? cy - r
          : kind === 'sect'
            ? cy - r * 0.98
            : kind === 'ruins'
              ? cy - r * 1.08
              : cy - r * 0.92;
      g.beginPath();
      g.moveTo(x, top - 9);
      g.lineTo(x + 5, top - 2);
      g.lineTo(x, top + 4);
      g.lineTo(x - 5, top - 2);
      g.closePath();
      g.fillStyle = '#231f1c';
      g.fill();
      g.strokeStyle = '#e8c77c';
      g.lineWidth = 1.2;
      g.stroke();
    }
  }
  if (active) {
    shape(-2);
    g.strokeStyle = '#fff0b4';
    g.lineWidth = 1;
    g.shadowColor = '#dfae54';
    g.shadowBlur = 5;
    g.stroke();
    g.shadowColor = 'transparent';
  }
  if (look.been) drawSeal(g, x + r * 0.74, cy + r * 0.78, Math.max(12, Math.min(20, r * 0.3)));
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
