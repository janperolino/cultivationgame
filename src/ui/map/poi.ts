// The places on the stylized map (WM, from the stylized map preview; Jan's call of 2026-12-10:
// readable symbols over literal city scale, separate from the terrain, since places grow, shrink
// and fall). Each place is one of eight kinds: far out a small chart mark in the kind's outline,
// close in a portrait in a lacquer frame of that outline, gilt for the major places and bronze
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

/**
 * How much a place matters on the map, 3 to 1, and so from how far out it shows (Jan after WM:
 * "some small things shouldn't be showing, and some big things should"): 3 the atlas's own places
 * (its cities, powers, landmarks and realms), the famous and the Pacified Fort, shown from the
 * whole region; 2 the towns and villages and the atlas's hand-written sites; 1 the seeded sites
 * (a yurt camp, a wolf den, a spring), which show only once you come in.
 */
export function poiRank(place: Pick<MapPlace, 'kind' | 'famous' | 'id' | 'pinyin'>): 1 | 2 | 3 {
  if (majorPoi(place)) return 3;
  if (place.kind === 'town' || place.pinyin !== '') return 2;
  return 1;
}

/** The zoom level from which each rank shows: the whole region shows only rank 3. */
export const RANK_FROM: Record<1 | 2 | 3, number> = { 3: 0, 2: 1.8, 1: 3 };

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
 * Each kind's outline, one silhouette at every size, so a far-out mark grows into its frame. The
 * outlines are the garden windows of a Chinese wall (花窗), each kind looking out through its own:
 * a city's square cut at the corners (方), a sect's moon gate (圆), a village's fan (扇), a fort's
 * hexagon (六角), a shrine's crabapple (海棠), a ruin's octagon (八角, its rim broken), a cave's
 * gourd (葫芦), a wild site's leaf (叶).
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
    case 'city': {
      const s = 0.88,
        c = 0.2;
      poly([
        [-s + c, -s],
        [s - c, -s],
        [s, -s + c],
        [s, s - c],
        [s - c, s],
        [-s + c, s],
        [-s, s - c],
        [-s, -s + c],
      ]);
      break;
    }
    case 'sect':
      g.arc(x, y, r * 0.98, 0, Math.PI * 2);
      break;
    case 'village': {
      // A folding fan: a ring's sector, opening upward.
      const cy = y + r * 1.15,
        half = 0.62;
      g.arc(x, cy, r * 1.72, -Math.PI / 2 - half, -Math.PI / 2 + half);
      g.arc(x, cy, r * 0.71, -Math.PI / 2 + half, -Math.PI / 2 - half, true);
      g.closePath();
      break;
    }
    case 'fort':
      poly([
        [0, -1.02],
        [0.9, -0.51],
        [0.9, 0.51],
        [0, 1.02],
        [-0.9, 0.51],
        [-0.9, -0.51],
      ]);
      break;
    case 'shrine': {
      // Four lobes round a centre, meeting at points.
      const d = 0.48 * r,
        lobe = 0.52 * r,
        b = 1.497;
      for (const a of [-Math.PI / 2, 0, Math.PI / 2, Math.PI])
        g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, lobe, a - b, a + b);
      g.closePath();
      break;
    }
    case 'ruins': {
      const pts: [number, number][] = [];
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + Math.PI / 8 + (i * Math.PI) / 4;
        pts.push([Math.cos(a) * 1.02, Math.sin(a) * 1.02]);
      }
      poly(pts);
      break;
    }
    case 'cave':
      // A gourd: a small round over a large one.
      g.arc(x, y - r * 0.5, r * 0.42, 0.926, 2.216, true);
      g.arc(x, y + r * 0.38, r * 0.6, -2.005, -1.136, true);
      g.closePath();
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

/** How far above its centre each outline's top sits, in its radius: where the kind's tab hangs. */
const POI_TOP: Record<PoiKind, number> = {
  city: 0.88,
  sect: 0.98,
  village: 0.57,
  fort: 1.02,
  shrine: 1,
  ruins: 0.94,
  cave: 0.92,
  wild: 1.06,
};

/** Each kind's hanzi, on the tab over its frame. */
const POI_HANZI: Record<PoiKind, string> = {
  city: '城',
  sect: '宗',
  village: '村',
  fort: '寨',
  shrine: '祠',
  ruins: '墟',
  cave: '洞',
  wild: '野',
};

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

/** The lacquer every frame and mark is backed with, the gilt of its hairline, and a seal's red. */
const LACQUER = '#15110d';
const GILT = '#e6c47c';
const BRONZE = '#a98c66';
const SKETCH_INK = '#d8c49a';
const SEAL_RED = '#b8322a';

/** A soft dark pool under a place, so it lifts off the busy painting (a cartographer's halo). */
function halo(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  const pool = g.createRadialGradient(x, y, 0, x, y, 1);
  pool.addColorStop(0, 'rgba(6,8,10,.5)');
  pool.addColorStop(0.55, 'rgba(6,8,10,.3)');
  pool.addColorStop(1, 'rgba(6,8,10,0)');
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  g.translate(-x, -y);
  g.fillStyle = pool;
  g.beginPath();
  g.arc(x, y, 1, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** A small red seal stamped at a spot: a place you have been. */
export function drawSeal(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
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

/** The kind's tab: a lacquer disc with its hanzi in gilt, hung at the top of a frame. */
function drawTab(
  g: CanvasRenderingContext2D,
  kind: PoiKind,
  x: number,
  y: number,
  size: number,
  rim: string,
) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,.6)';
  g.shadowBlur = 3;
  g.beginPath();
  g.arc(x, y, size, 0, Math.PI * 2);
  g.fillStyle = LACQUER;
  g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = 1;
  g.strokeStyle = rim;
  g.stroke();
  g.fillStyle = KIND_INK[kind].line;
  g.font = `${Math.round(size * 1.25)}px 'Ma Shan Zheng', KaiTi, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(POI_HANZI[kind], x, y + size * 0.06);
  g.restore();
}

/** The small chart marks: the kind's outline in lacquer, its colour inside, a gilt hairline. */
export function drawPoiMark(
  g: CanvasRenderingContext2D,
  kind: PoiKind,
  x: number,
  y: number,
  importance: number,
  active: boolean,
  look: Omit<PoiLook, 'kind'> = {},
) {
  const r = Math.max(5, Math.min(8.5, 5.4 * importance));
  const sketched = look.state === 'sketched';
  const cy = y - r;
  g.save();
  if (!sketched) halo(g, x, cy, r * 2.2, r * 1.9);
  poiPath(g, kind, x, cy, r);
  g.fillStyle = sketched ? 'rgba(20,24,28,.6)' : LACQUER;
  g.fill();
  g.strokeStyle = active ? '#fff0b9' : sketched ? SKETCH_INK : GILT;
  g.lineWidth = active ? 1.7 : sketched ? 1 : 1.3;
  if (sketched) g.setLineDash([2, 1.6]);
  g.stroke();
  g.setLineDash([]);
  if (!sketched) {
    g.beginPath();
    g.arc(x, cy, Math.max(1.4, r * 0.3), 0, Math.PI * 2);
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
  halo(g, x, y, r * 2, r * 2);
  poiPath(g, kind, x, y, r);
  g.fillStyle = 'rgba(14,16,18,.85)';
  g.fill();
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
 * A portrait in its kind's window, standing on its anchor: a band of dark lacquer round the
 * picture between two hairlines, gilt outside (bronze for the lesser places) and the kind's
 * colour inside, on a soft dark pool; the larger frames hang the kind's hanzi on a tab at the top.
 * Sketched, the frame is ink line-work and the picture faded to sepia; been there, a red seal.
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
  const band = sketched ? 2 : Math.max(2.5, r * (major ? 0.1 : 0.12));
  const shape = (inset: number) => poiPath(g, kind, x, cy, Math.max(1, r - inset));
  const rim = major ? GILT : BRONZE;
  g.save();
  g.lineJoin = 'round';
  if (!sketched) halo(g, x, cy + r * 0.1, r * 1.55, r * 1.45);
  // The lacquer backing, with its shadow cast on the land.
  g.shadowColor = 'rgba(0,0,0,.7)';
  g.shadowBlur = sketched ? 2 : 6;
  g.shadowOffsetY = 2;
  shape(0);
  g.fillStyle = sketched ? 'rgba(24,26,26,.55)' : LACQUER;
  g.fill();
  g.shadowColor = 'transparent';
  g.shadowOffsetY = 0;
  // The picture, inside the band; a sketched one faded to sepia, as off a bought map.
  g.save();
  shape(band);
  g.clip();
  const scale = Math.max(width / image.width, width / image.height) * 1.14;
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
    shape(0.5);
    g.lineWidth = 1.2;
    g.strokeStyle = active ? '#fff0b9' : SKETCH_INK;
    g.stroke();
    shape(3.5);
    g.setLineDash([3, 2.5]);
    g.lineWidth = 0.8;
    g.stroke();
    g.setLineDash([]);
  } else {
    // A ruin's rim is broken: the hairline runs in pieces with gaps.
    if (kind === 'ruins') g.setLineDash([r * 0.7, r * 0.12, r * 0.35, r * 0.2]);
    shape(0.6);
    g.lineWidth = major ? 1.6 : 1.1;
    g.strokeStyle = active ? '#fff0b9' : rim;
    g.stroke();
    g.setLineDash([]);
    shape(band);
    g.lineWidth = 1;
    g.strokeStyle = KIND_INK[kind].line;
    g.globalAlpha *= 0.85;
    g.stroke();
    g.globalAlpha /= 0.85;
    if (r >= 26)
      drawTab(g, kind, x, cy - r * POI_TOP[kind], Math.max(9, Math.min(13, r * 0.2)), rim);
  }
  if (active) {
    shape(-2.5);
    g.strokeStyle = '#fff0b4';
    g.lineWidth = 1;
    g.shadowColor = '#dfae54';
    g.shadowBlur = 6;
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
