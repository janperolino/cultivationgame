import { areaAt, generateRegion, regionMap, type MapPlace } from '../../src/core/map/region.ts';
import { MapLifeSchema, type MapLife } from '../../src/core/map/schema.ts';
import type { Pt } from '../../src/core/map/geometry.ts';
import { fogOf, drawFog } from '../../src/ui/map/fog.ts';
import { onArtLoad } from '../../src/ui/map/art.ts';
import guide from '../../art/map/qm-bianhuang/guide.json';
import registration from './stylized-map-registration.json';
import originalUrl from '../../art/map/qm-bianhuang/painting.png';
import guideUrl from '../../art/map/qm-bianhuang/guide.png';
import { applyMatrix, inverse, IDENTITY, type Affine } from '../../tools/map-registration-math.ts';
import overviewUrl from '../../output/imagegen/map-style-study-2026-12-10/09-full-border-wilds-small-symbols.png';
import detailUrl from '../../output/imagegen/map-style-study-2026-12-10/06-full-border-wilds-regional-scale.png';
import localDetailUrl from '../../output/imagegen/map-style-study-2026-12-10/11-march-detail.png';
import detailManifest from '../../output/imagegen/map-style-study-2026-12-10/11-march-detail-frame.json';
import closeDetailUrl from '../../output/imagegen/map-style-study-2026-12-10/12-riverbend-close.png';
import closeManifest from '../../output/imagegen/map-style-study-2026-12-10/12-riverbend-close-frame.json';
import symbolsUrl from '../../output/imagegen/poi-symbols-2026-12-10/painted-poi-atlas.png';
import { POI_KINDS, POI_LABELS, poiKind, poiImportance, poiWidth, preparePoiAtlas, type PoiKind } from './map-poi-symbols.ts';
import painterlyCityUrl from '../../output/imagegen/map-symbols-2026-12-10/04-high-view-river-city.png';
import { prepareSymbol } from './map-symbol-paint.ts';
import { drawGroundedSymbol } from './map-symbol-ground.ts';
import airyPictureUrl from '../../output/imagegen/poi-picture-vignettes-2026-12-10/01-airy-fade.png';
import charcoalPictureUrl from '../../output/imagegen/poi-picture-vignettes-2026-12-10/02-charcoal-wash.png';
import cityPictureUrl from '../../output/imagegen/poi-picture-set-2026-12-10/city.png';
import sectPictureUrl from '../../output/imagegen/poi-picture-set-2026-12-10/sect.png';
import villagePictureUrl from '../../output/imagegen/poi-picture-set-2026-12-10/village.png';
import ruinsPictureUrl from '../../output/imagegen/poi-picture-set-2026-12-10/ruins.png';
import cavePictureUrl from '../../output/imagegen/poi-picture-set-2026-12-10/cave.png';
import shrinePictureUrl from '../../output/imagegen/poi-picture-set-2026-12-10/shrine.png';
import wildPictureUrl from '../../output/imagegen/poi-picture-set-2026-12-10/wild.png';
import { pictureBlend, pictureWidth, drawPoiMark, majorPoi } from './map-poi-pictures.ts';
import { drawPoiFrame } from './map-poi-frames.ts';
import { poiLabel } from './map-poi-labels.ts';
import { createMapCamera, releaseSpeed, wheelFactor } from './map-camera.ts';

// A separate art-study page. Uses sample data and the game's real fog; no save/store imports.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('map');
const ctx = canvas.getContext('2d')!;
const fogCanvas = document.createElement('canvas');
const fogCtx = fogCanvas.getContext('2d')!;
const originalMap = regionMap(generateRegion('qm-bianhuang', 'stylized-art-preview'));
let map = { ...originalMap };
const origin =
  map.places.find((p) => p.id === 'qm-hewan-cheng') ??
  map.places.find((p) => p.id === 'pacified-fort')!;
let selected: MapPlace = origin;
let hovered: string | null = null;
let life: MapLife;
let art: 'auto' | 'overview' | 'detail' = 'auto';
// Resolve more detail while retaining the wider, regional framing.
const detailZoom = {
  marchStart: 2.4,
  marchFull: 4.4,
  marchFocus: 4.5,
  closeStart: 4.8,
  closeFull: 7,
  closeFocus: 7.2,
  maximum: 18,
} as const;
let width = 1,
  height = 1,
  dpr = 1,
  minScale = 0.005;
const camera = { x: origin.x, y: origin.y, scale: minScale };
let ready = false,
  scheduled = false;
let hits: { place: MapPlace; x: number; y: number; radius: number; box?: { x: number; y: number; w: number; h: number } }[] = [];
function hitAt(x: number, y: number) {
  return hits.find(h => h.box
    ? x >= h.box.x && x <= h.box.x + h.box.w && y >= h.box.y && y <= h.box.y + h.box.h
    : Math.hypot(h.x - x, h.y - y) < h.radius);
}
let transition = 0,
  closeTransition = 0;
// Places fade in and out as room opens and closes around them, rather than popping.
const FADE_MS = 170;
const presence = new Map<string, { alpha: number; compact: boolean }>();
let lastDraw = 0,
  fading = false,
  drawMs = 0;
const load = (path: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${path}`));
    img.src = path;
  });
let overview: HTMLImageElement,
  detail: HTMLImageElement,
  original: HTMLImageElement,
  atlasGuide: HTMLImageElement,
  localDetail: HTMLCanvasElement,
  closeDetail: HTMLCanvasElement;
let symbolSprites: Record<PoiKind, ReturnType<typeof prepareSymbol>>;
let previousRiverSprite: ReturnType<typeof prepareSymbol>;
let pictureSprites: Record<string, ReturnType<typeof prepareSymbol>>;
const pictureMode = () => document.querySelector<HTMLSelectElement>('#poi-picture')?.value ?? 'previous';
const isPicture = (id: string) => pictureMode() !== 'previous'
  && (document.querySelector<HTMLInputElement>('#all-poi-pictures')?.checked || id === 'pacified-fort');
const placeFor = (id: string) => originalMap.places.find(p => p.id === id)!;
const framed = () => !!document.querySelector<HTMLInputElement>('#poi-frames')?.checked;
const blendFor = (id: string, zoom: number) => pictureBlend(zoom, placeFor(id));
const symbolPlaces: Record<string, { kind: PoiKind; importance: number }> = Object.fromEntries(
  originalMap.places.map(p => [p.id, { kind: poiKind(p), importance: poiImportance(p) }]),
);
const maximumScale = () => minScale * detailZoom.maximum;
function spriteFor(id: string) {
  if (isPicture(id)) return pictureSprites[id === 'pacified-fort' && pictureMode() === 'charcoal'
    ? 'charcoal' : symbolPlaces[id]!.kind]!;
  if (id === origin.id && $<HTMLInputElement>('earlier-symbol').checked) return previousRiverSprite;
  return symbolSprites[symbolPlaces[id]!.kind];
}
function symbolWidth(id: string, zoom: number) {
  const preset = symbolPlaces[id];
  if (!preset) return 0;
  if (isPicture(id)) {
    const t = blendFor(id, zoom);
    return 14 + (pictureWidth(placeFor(id), zoom, Number($<HTMLInputElement>('symbol-size').value)) - 14) * t;
  }
  const w = poiWidth(preset.kind, preset.importance, zoom, Number($<HTMLInputElement>('symbol-size').value));
  const sprite = spriteFor(id);
  return Math.min(w, (isPicture(id) ? 220 : 125) * sprite.normal.width / sprite.normal.height);
}
function drawSymbol(g: CanvasRenderingContext2D, id: string, x: number, y: number, zoom: number) {
  const preset = symbolPlaces[id];
  if (!preset) return;
  const sprite = spriteFor(id),
    w = symbolWidth(id, zoom),
    h = (w * sprite.normal.height) / sprite.normal.width;
  if (isPicture(id)) {
    const t = blendFor(id, zoom), opacity = g.globalAlpha;
    g.save();
    g.globalAlpha = opacity * (1 - t);
    drawPoiMark(g, preset.kind, x, y, preset.importance * (majorPoi(placeFor(id)) ? 1.2 : .85), selected.id === id || hovered === id);
    g.globalAlpha = opacity * t;
    if (framed()) {
      const place = placeFor(id), major = majorPoi(place);
      drawPoiFrame(g, sprite.normal, x, y, w, major, selected.id === id || hovered === id);
    } else g.drawImage(sprite.normal, x - w / 2, y - h + 3, w, h);
    g.restore();
    return;
  }
  // Keep changing throughout the zoom range: full aged paint at overview, clean close up.
  const atlasWeight = $<HTMLInputElement>('symbol-wash').checked
    ? .62 * (1 - smooth(1, 8.5, zoom))
    : 0;
  g.save();
  const opacity = g.globalAlpha;
  // Crossfade in a small isolated layer to retain full silhouette coverage while mixing treatments.
  const stamp = document.createElement('canvas');
  stamp.width = Math.ceil(w * dpr);
  stamp.height = Math.ceil(h * dpr);
  const sg = stamp.getContext('2d')!;
  sg.globalAlpha = 1 - atlasWeight;
  sg.drawImage(sprite.normal, 0, 0, stamp.width, stamp.height);
  sg.globalAlpha = atlasWeight;
  sg.globalCompositeOperation = 'lighter';
  sg.drawImage(sprite.atlas, 0, 0, stamp.width, stamp.height);
  g.globalAlpha = opacity;
  g.shadowColor = 'rgba(8,19,22,.7)';
  g.shadowBlur = 2.7;
  g.shadowOffsetY = 1;
  if (document.querySelector<HTMLInputElement>('#symbol-grounding')?.checked) {
    drawGroundedSymbol(g, stamp, x, y, w, h, dpr, .18 + .24 * smooth(1, 4.5, zoom));
    g.restore();
    return;
  }
  g.shadowColor = `rgba(18,29,31,${0.18 + 0.13 * smooth(2, 6, zoom)})`;
  g.shadowBlur = 1.5 * dpr;
  g.drawImage(stamp, x - w / 2, y - h + 3, w, h);
  g.restore();
}
const detailFrame = detailManifest.frame;
const closeFrame = closeManifest.frame;
const correction = (layer: keyof typeof registration.corrections): Affine =>
  $<HTMLInputElement>('registration-applied').checked
    ? (registration.corrections[layer] as unknown as Affine)
    : IDENTITY;
const [a, b, c, d, e, f] = guide.fit as [number, number, number, number, number, number];
const determinant = a * d - b * c;
const worldToPixel = (x: number, y: number): Pt => {
  const gx = (x - guide.x0) * guide.k,
    gy = (y - guide.y0) * guide.k;
  return [a * gx + c * gy + e, b * gx + d * gy + f];
};
const pixelToWorld = (x: number, y: number): Pt => [
  guide.x0 + (d * (x - e) - c * (y - f)) / determinant / guide.k,
  guide.y0 + (-b * (x - e) + a * (y - f)) / determinant / guide.k,
];
const corners = (
  [
    [0, 0],
    [guide.W, 0],
    [guide.W, guide.H],
    [0, guide.H],
  ] as const
).map(([x, y]) => pixelToWorld(x, y));
const bounds: [number, number, number, number] = [
  Math.min(...corners.map((p) => p[0])),
  Math.min(...corners.map((p) => p[1])),
  Math.max(...corners.map((p) => p[0])),
  Math.max(...corners.map((p) => p[1])),
];
// Use the actual panels so places remain reachable at small widths and with controls hidden.
const measureMapViewport = () => {
  const panel = $('place-panel');
  const panelEdge = panel.hidden || width <= 700 ? 0 : panel.getBoundingClientRect().right + 10;
  const railEdge = document.querySelector<HTMLElement>('.rail')!.getBoundingClientRect().right;
  return {
    left: Math.max(railEdge + 14, panelEdge),
    right: Math.max(railEdge + 15, width - 65),
    top: 86,
    bottom: height - (width <= 700 ? 66 : 48),
  };
};
let viewport = { left: 405, right: 406, top: 86, bottom: 87 };
const mapViewport = () => viewport;
const openCentre = (): Pt => {
  const view = mapViewport();
  return [(view.left + view.right) / 2, (view.top + view.bottom) / 2];
};
const project = (x: number, y: number): Pt => {
  const o = openCentre();
  return [(x - camera.x) * camera.scale + o[0], (y - camera.y) * camera.scale + o[1]];
};
const unproject = (x: number, y: number): Pt => {
  const o = openCentre();
  return [(x - o[0]) / camera.scale + camera.x, (y - o[1]) / camera.scale + camera.y];
};
const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
function worldTransform(g: CanvasRenderingContext2D) {
  const o = openCentre();
  g.setTransform(
    dpr * camera.scale,
    0,
    0,
    dpr * camera.scale,
    dpr * (o[0] - camera.x * camera.scale),
    dpr * (o[1] - camera.y * camera.scale),
  );
}
const frameOf = () => {
  const view = mapViewport();
  return {
    cx: (view.left + view.right) / 2,
    cy: (view.top + view.bottom) / 2,
    w: view.right - view.left,
    h: view.bottom - view.top,
  };
};
const limitsOf = () => ({ bounds, minScale, maxScale: maximumScale() });
// All camera movement goes through this: see map-camera.ts for the feel and its tunables.
const motion = createMapCamera(camera, frameOf(), limitsOf());
function requestDraw() {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame((now) => {
      scheduled = false;
      const moving = motion.step(now);
      const began = performance.now();
      draw();
      drawMs += (performance.now() - began - drawMs) * .2;
      // The map moved under a still pointer: what it is over may have changed.
      if (pointer && !drag) hover(pointer);
      if (moving || fading) requestDraw();
    });
  }
}
/** Travel to a point at a zoom level given as a multiple of the fitted view. */
function go(x: number, y: number, level: number) {
  motion.flyTo({ x, y, scale: minScale * level });
  requestDraw();
}
/** Near enough that the place's own picture has resolved. Never zooms out from somewhere closer. */
function goToPlace(place: MapPlace) {
  const level = majorPoi(place) ? detailZoom.marchFocus : 6.2;
  motion.flyTo({ x: place.x, y: place.y, scale: Math.max(motion.target.scale, minScale * level) });
  requestDraw();
}
/** Slide just far enough to bring a place clear of the panel and the screen's edges. */
function reveal(place: MapPlace) {
  const view = mapViewport(), rest = motion.target;
  const o = openCentre();
  const x = (place.x - rest.x) * rest.scale + o[0],
    y = (place.y - rest.y) * rest.scale + o[1];
  const tall = painted() ? symbolWidth(place.id, rest.scale / minScale) + 16 : 20;
  const within = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  const tx = within(x, view.left + 90, view.right - 80),
    ty = within(y, view.top + tall + 14, view.bottom - 56);
  if (tx === x && ty === y) return;
  motion.flyTo({ x: rest.x + (x - tx) / rest.scale, y: rest.y + (y - ty) / rest.scale });
  requestDraw();
}
const painted = () => $<HTMLInputElement>('city-layer').checked;
onArtLoad(requestDraw);

function roadPath(from: string, to: string): Pt[] {
  if (from === to) return [];
  const queue = [from],
    previous = new Map<string, { id: string; points: Pt[] }>();
  previous.set(from, { id: from, points: [] });
  while (queue.length) {
    const id = queue.shift()!;
    if (id === to) break;
    for (const road of map.roads) {
      const next = road.a === id ? road.b : road.b === id ? road.a : null;
      if (!next || previous.has(next)) continue;
      const points: Pt[] = road.pts.map((p) => [p[0], p[1]]);
      const start = map.places.find((p) => p.id === id);
      if (
        start &&
        points.length > 1 &&
        Math.hypot(points[0]![0] - start.x, points[0]![1] - start.y) >
          Math.hypot(points.at(-1)![0] - start.x, points.at(-1)![1] - start.y)
      )
        points.reverse();
      previous.set(next, { id, points });
      queue.push(next);
    }
  }
  const segments: Pt[][] = [];
  let at = to;
  while (at !== from) {
    const step = previous.get(at);
    if (!step) return [];
    segments.unshift(step.points);
    at = step.id;
  }
  return segments.flat();
}
function scenario() {
  const mode = $<HTMLSelectElement>('scenario').value;
  map = { ...originalMap };
  const trail: Pt[] =
    mode === 'arrived'
      ? [[origin.x, origin.y]]
      : [
          ...roadPath('qm-shoukou-cheng', 'qm-tushou-men'),
          ...roadPath('qm-tushou-men', 'pacified-fort'),
          ...roadPath('pacified-fort', origin.id),
        ];
  if (!trail.length) trail.push([origin.x, origin.y]);
  const know: MapLife['know'] = { [map.id]: 'sketched', [origin.id]: 'seen' };
  if (mode !== 'arrived') know['qm-anbian-fu'] = 'seen';
  if (mode === 'journey') {
    know['qm-shiyan-guo'] = 'sketched';
    know['qm-muling-guo'] = 'sketched';
  }
  if (mode === 'charted' || mode === 'explored')
    for (const area of map.areas) know[area.id] = mode === 'explored' ? 'seen' : 'sketched';
  for (const p of trail) {
    const area = areaAt(map, p);
    if (area) know[area.id] = 'seen';
  }
  for (const p of map.places) {
    const area = areaAt(map, [p.x, p.y]);
    if (mode === 'explored') know[p.id] = 'seen';
    else if (p.id === origin.id || trail.some((t) => Math.hypot(t[0] - p.x, t[1] - p.y) < 1800))
      know[p.id] = 'seen';
    else if (
      area &&
      know[area.id] &&
      !p.hidden &&
      (p.kind === 'town' || p.famous || p.sub === 'city')
    )
      know[p.id] = 'sketched';
  }
  life = MapLifeSchema.parse({
    region: map.id,
    at: [origin.x, origin.y],
    know,
    told: {},
    rings: {},
    been: [origin.id],
    trail,
    pins: [],
    course: null,
    roadRoutine: '',
    ownRoutines: [],
    way: 'light-step',
    group: null,
    gathered: 0,
    lookedAt: 0,
    flown: { day: 0, hours: 0 },
    inside: null,
    heard: {},
    stance: 'careful',
    veiled: false,
    notice: { n: 0, next: 1 },
    encounters: [],
    detour: 0,
    hidden: null,
    postings: [],
    road: [],
  });
  requestDraw();
}
function inspect(place: MapPlace) {
  selected = place;
  $('place-name').textContent = place.name;
  $('place-terrain').textContent = [
    POI_LABELS[poiKind(place)],
    place.terrain,
    life?.know[place.id] === 'seen' ? 'Visited / seen' : 'Charted',
  ]
    .filter(Boolean)
    .join(' · ');
  $('place-lore').textContent =
    place.lore || 'A place in the Border Wilds. Pan and zoom to inspect the surrounding terrain.';
  requestDraw();
}
function fit() {
  go((bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2, 1);
}
function resize() {
  const ratio = camera.scale / minScale;
  width = innerWidth; height = innerHeight;
  viewport = measureMapViewport();
  dpr = Math.min(devicePixelRatio || 1, 2);
  for (const c of [canvas, fogCanvas]) { c.width = Math.round(width * dpr); c.height = Math.round(height * dpr); }
  minScale = Math.min(
    (width > 700 && !$('place-panel').hidden
      ? Math.max(180, width - Math.min(405, width * .4) - 105)
      : Math.max(80, mapViewport().right - mapViewport().left - 40)) / (bounds[2] - bounds[0]),
    Math.max(100, height - (width <= 700 ? 182 : 130)) / (bounds[3] - bounds[1]),
  );
  motion.reframe(frameOf(), limitsOf());
  motion.jump({ scale: Math.min(maximumScale(), minScale * Math.max(1, ratio)) });
  requestDraw();
}
function zoom(factor: number, anchor: Pt = openCentre() as Pt) {
  motion.zoomAt(factor, anchor);
  requestDraw();
}
function featherTile(img: HTMLImageElement): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = img.naturalWidth;
  tile.height = img.naturalHeight;
  const g = tile.getContext('2d')!;
  g.drawImage(img, 0, 0);
  const mask = document.createElement('canvas');
  mask.width = tile.width;
  mask.height = tile.height;
  const m = mask.getContext('2d')!;
  const feather = Math.min(tile.width, tile.height) * 0.1;
  const horizontal = m.createLinearGradient(0, 0, tile.width, 0);
  horizontal.addColorStop(0, 'transparent');
  horizontal.addColorStop(feather / tile.width, '#fff');
  horizontal.addColorStop(1 - feather / tile.width, '#fff');
  horizontal.addColorStop(1, 'transparent');
  m.fillStyle = horizontal;
  m.fillRect(0, 0, tile.width, tile.height);
  m.globalCompositeOperation = 'destination-in';
  const vertical = m.createLinearGradient(0, 0, 0, tile.height);
  vertical.addColorStop(0, 'transparent');
  vertical.addColorStop(feather / tile.height, '#fff');
  vertical.addColorStop(1 - feather / tile.height, '#fff');
  vertical.addColorStop(1, 'transparent');
  m.fillStyle = vertical;
  m.fillRect(0, 0, tile.width, tile.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(mask, 0, 0);
  return tile;
}
function paint(
  g: CanvasRenderingContext2D,
  img: CanvasImageSource,
  alpha: number,
  frame = { x: 0, y: 0, width: guide.W, height: guide.H },
  adjustment: Affine = IDENTITY,
) {
  g.save();
  g.globalAlpha = alpha;
  g.translate(guide.x0, guide.y0);
  g.scale(1 / guide.k, 1 / guide.k);
  g.transform(
    d / determinant,
    -b / determinant,
    -c / determinant,
    a / determinant,
    (c * f - d * e) / determinant,
    (b * e - a * f) / determinant,
  );
  g.transform(...adjustment);
  g.drawImage(img, frame.x, frame.y, frame.width, frame.height);
  g.restore();
}
function draw() {
  if (!ready || !life) return;
  const now = performance.now();
  const fadeStep = Math.min(50, now - lastDraw) / FADE_MS;
  lastDraw = now;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#071018';
  ctx.fillRect(0, 0, width, height);
  const zoomLevel = camera.scale / minScale;
  const aligning = $<HTMLInputElement>('alignment').checked;
  transition =
    art === 'overview'
      ? 0
      : art === 'detail'
        ? 1
        : smooth(detailZoom.marchStart, detailZoom.marchFull, zoomLevel);
  closeTransition =
    art === 'auto' && $<HTMLInputElement>('close-level').checked
      ? smooth(detailZoom.closeStart, detailZoom.closeFull, zoomLevel)
      : 0;
  const reliefBlend = art === 'overview' ? 0 : 0.28 + 0.32 * smooth(1.4, 4.8, zoomLevel);
  const sourceCentre = worldToPixel(camera.x, camera.y);
  const centrePixel = applyMatrix(inverse(correction('march')), sourceCentre);
  const closePixel = applyMatrix(inverse(correction('close')), sourceCentre);
  const inDetail =
    centrePixel[0] >= detailFrame.x &&
    centrePixel[0] <= detailFrame.x + detailFrame.width &&
    centrePixel[1] >= detailFrame.y &&
    centrePixel[1] <= detailFrame.y + detailFrame.height;
  const inClose =
    closePixel[0] >= closeFrame.x &&
    closePixel[0] <= closeFrame.x + closeFrame.width &&
    closePixel[1] >= closeFrame.y &&
    closePixel[1] <= closeFrame.y + closeFrame.height;
  worldTransform(ctx);
  const reference = $<HTMLSelectElement>('reference').value;
  if (aligning && reference !== 'art') {
    if (reference === 'guide') paint(ctx, atlasGuide, 1, undefined, guide.fit as unknown as Affine);
    else paint(ctx, original, 1);
  }
  // Composite before opacity so overlapping detail levels do not compound the comparison.
  const artAlpha =
    aligning && reference !== 'art' ? Number($<HTMLInputElement>('align-opacity').value) / 100 : 1;
  // A comparison opacity needs the art composed on its own surface first; otherwise it goes
  // straight to the screen and saves a full-screen copy every frame.
  const direct = artAlpha === 1;
  const artCtx = direct ? ctx : fogCtx;
  if (!direct) {
    fogCtx.setTransform(1, 0, 0, 1, 0, 0);
    fogCtx.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
    worldTransform(fogCtx);
  }
  paint(artCtx, overview, 1, undefined, correction('overview'));
  if (reliefBlend > 0) paint(artCtx, detail, reliefBlend, undefined, correction('regional'));
  if (transition > 0) paint(artCtx, localDetail, transition, detailFrame, correction('march'));
  if (closeTransition > 0)
    paint(artCtx, closeDetail, closeTransition, closeFrame, correction('close'));
  const cityPixels = symbolWidth(origin.id, zoomLevel);
  if (!direct) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = artAlpha;
    ctx.drawImage(fogCanvas, 0, 0, width, height);
    ctx.restore();
  }
  if (aligning) {
    for (const path of registration.paths) {
      ctx.strokeStyle = path.style === 'river' ? '#65e4ed' : '#d19afb';
      ctx.lineWidth = 2 / camera.scale;
      ctx.beginPath();
      path.points.forEach((p, i) => (i ? ctx.lineTo(p[0]!, p[1]!) : ctx.moveTo(p[0]!, p[1]!)));
      ctx.stroke();
    }
  }
  if ($<HTMLInputElement>('roads').checked) {
    ctx.lineWidth = 2 / camera.scale;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(211,184,128,.65)';
    for (const road of map.roads)
      if (aligning || (life.know[road.a] && life.know[road.b])) {
        ctx.beginPath();
        road.pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
        ctx.stroke();
      }
  }
  if (!aligning && $<HTMLInputElement>('fog').checked) {
    const held = fogOf(map, life);
    const fog = $<HTMLInputElement>('clouds').checked ? held.fog : { ...held.fog, banks: [] };
    fogCtx.setTransform(1, 0, 0, 1, 0, 0);
    fogCtx.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
    worldTransform(fogCtx);
    const topLeft = unproject(0, 0),
      bottomRight = unproject(width, height);
    drawFog(fogCtx, fog, [...topLeft, ...bottomRight]);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = Number($<HTMLInputElement>('fog-strength').value) / 100;
    ctx.drawImage(fogCanvas, 0, 0, width, height);
    ctx.globalAlpha = 1;
    if (held.stale) requestDraw();
  }
  if ($<HTMLInputElement>('tile-boundary').checked) {
    worldTransform(ctx);
    ctx.save();
    ctx.strokeStyle = '#e0c58d';
    ctx.lineWidth = 1.5 / camera.scale;
    ctx.setLineDash([7 / camera.scale, 5 / camera.scale]);
    for (const [frame, layer, color] of [
      [detailFrame, 'march', '#e0c58d'],
      [closeFrame, 'close', '#87c3c7'],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      [
        [frame.x, frame.y],
        [frame.x + frame.width, frame.y],
        [frame.x + frame.width, frame.y + frame.height],
        [frame.x, frame.y + frame.height],
      ].forEach((p, i) => {
        const q = pixelToWorld(...applyMatrix(correction(layer), [p[0]!, p[1]!]));
        if (i) ctx.lineTo(...q);
        else ctx.moveTo(...q);
      });
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  hits = [];
  type Box = { x: number; y: number; w: number; h: number };
  const intersects = (a: Box, b: Box, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  const filter = document.querySelector<HTMLSelectElement>('#poi-filter')?.value ?? 'all';
  const priority = (p: MapPlace) => p.id === selected.id ? 1000 : p.id === origin.id ? 900 : majorPoi(p) ? 100 + poiImportance(p) : p.kind === 'town' ? 70 : 10;
  const candidates = map.places.filter(p => {
    if (filter !== 'all' && symbolPlaces[p.id]?.kind !== filter) return false;
    const state = life.know[p.id];
    const anchor = aligning && registration.anchors.some(a => a.id === p.id);
    if (!anchor && (!state || (p.hidden && state !== 'seen'))) return false;
    return anchor || !!state;
  }).sort((p, q) => priority(q) - priority(p) || p.id.localeCompare(q.id));
  const paintedNow = painted();
  const names = $<HTMLInputElement>('labels').checked;
  type Entry = { p: MapPlace; x: number; y: number; w: number; h: number; box: Box; label: ReturnType<typeof poiLabel> | null; alpha: number; leaving: boolean };
  const entries: Entry[] = [];
  const makeEntry = (p: MapPlace, x: number, y: number, compact: boolean): Entry => {
    const w = paintedNow && !compact ? symbolWidth(p.id, zoomLevel) : 14;
    let h = paintedNow && !compact ? w * spriteFor(p.id).normal.height / spriteFor(p.id).normal.width : 14;
    if (paintedNow && !compact && isPicture(p.id) && framed()) h = blendFor(p.id, zoomLevel) > 0 ? w + 9 : 14;
    ctx.font = `${majorPoi(p) ? 12 : 11}px Georgia`;
    return { p, x, y, w, h, alpha: 1, leaving: false,
      box: { x: x - w / 2 - 3, y: y - h - 1, w: w + 6, h: h + 9 },
      label: names ? poiLabel(p.name, x, y, majorPoi(p), text => ctx.measureText(text).width) : null,
    };
  };
  // Reserve a symbol and its name together. Names never jump sideways or vanish on hover.
  const occupied = (entry: Entry) => entry.label ? [entry.box, entry.label] : [entry.box];
  const fits = (entry: Entry) => occupied(entry).every(box =>
    !entries.some(other => occupied(other).some(b => intersects(b, box, 4))));
  // Places run off under the panel and past the screen's edge; they are dropped only once clear
  // of it, so nothing blinks out while it can still be seen.
  const onScreen = (x: number, y: number) => x > -130 && x < width + 130 && y > -40 && y < height + 230;
  const at = new Map<string, Pt>();
  for (const p of candidates) {
    const [x, y] = project(p.x, p.y);
    if (!onScreen(x, y)) continue;
    at.set(p.id, [x, y]);
    const entry = makeEntry(p, x, y, false);
    if (fits(entry)) entries.push(entry);
    // Dense minor portraits remain usable chart marks rather than disappearing entirely.
    else if (paintedNow && isPicture(p.id) && !majorPoi(p) && entry.w > 22) {
      const compact = makeEntry(p, x, y, true);
      if (fits(compact)) entries.push(compact);
    }
  }
  fading = false;
  const placed = new Set<string>();
  for (const entry of entries) {
    const was = presence.get(entry.p.id)?.alpha ?? 0;
    entry.alpha = Math.min(1, was + fadeStep);
    presence.set(entry.p.id, { alpha: entry.alpha, compact: entry.w === 14 });
    placed.add(entry.p.id);
    if (entry.alpha < 1) fading = true;
  }
  // Places that just lost their room fade away where they stand, over whatever took it.
  const leaving: Entry[] = [];
  for (const [id, was] of presence) {
    if (placed.has(id)) continue;
    const spot = at.get(id), alpha = was.alpha - fadeStep;
    if (!spot || alpha <= 0) { presence.delete(id); continue; }
    was.alpha = alpha;
    leaving.push({ ...makeEntry(placeFor(id), spot[0], spot[1], was.compact), alpha, leaving: true });
    fading = true;
  }
  // Lower-priority symbols first; selected landmarks remain visually on top.
  for (const { p, x, y, w, alpha } of [...leaving, ...[...entries].reverse()]) {
    const active = p.id === selected.id, hot = p.id === hovered;
    const painted = paintedNow;
    ctx.save();
    ctx.globalAlpha = (life.know[p.id] === 'sketched' ? .76 : 1) * alpha;
    if ((active || hot) && painted) {
      ctx.strokeStyle = active ? '#f0cf8e' : 'rgba(240,207,142,.55)'; ctx.lineWidth = active ? 1.4 : 1;
      ctx.beginPath(); ctx.ellipse(x, y + 3, Math.max(14, w * .32), 5, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (painted) {
      if (isPicture(p.id) && w === 14 && blendFor(p.id, zoomLevel) > 0)
        drawPoiMark(ctx, poiKind(p), x, y, .85, active || hot);
      else drawSymbol(ctx, p.id, x, y, zoomLevel);
      ctx.fillStyle = '#152b2d'; ctx.strokeStyle = active ? '#ffe3a0' : '#c7b68a'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y + 4, active ? 2.7 : 1.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    else {
      ctx.fillStyle = active ? '#d6b56f' : '#11191e'; ctx.strokeStyle = active || hot ? '#fff1c7' : '#b59b60'; ctx.lineWidth = active ? 2 : 1;
      ctx.beginPath(); ctx.arc(x, y, active ? 6 : hot ? 4.5 : 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  for (const { p, x, y, box, label, alpha, leaving: gone } of [...leaving, ...entries]) {
    const active = p.id === selected.id, lit = active || p.id === hovered;
    const painted = paintedNow;
    if (!gone) hits.push({ place: p, x, y: y - box.h / 2, radius: 18, box });
    if (!label) continue;
    if (!gone) hits.push({ place: p, x, y, radius: 18, box: label });
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${majorPoi(p) ? 12 : 11}px Georgia`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const ribbon = painted && isPicture(p.id) && framed() && majorPoi(p) && blendFor(p.id, zoomLevel) > .65;
    if (ribbon) {
      ctx.fillStyle = '#17242a'; ctx.strokeStyle = lit ? '#f5dd9f' : '#ba995c'; ctx.lineWidth = 1;
      ctx.fillRect(label.x, label.y, label.w, label.h);
      ctx.strokeRect(label.x, label.y, label.w, label.h);
    }
    ctx.lineJoin = 'round'; ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(3,8,12,.95)';
    ctx.fillStyle = lit ? '#fff0cc' : majorPoi(p) ? '#f5dd9f' : '#e1dfcf';
    label.lines.forEach((line, i) => {
      const ly = label.y + 4 + i * 14;
      if (!ribbon) ctx.strokeText(line, x, ly);
      ctx.fillText(line, x, ly);
    });
    ctx.restore();
  }
  const [px, py] = project(...life.at);
  ctx.strokeStyle = '#f5d58c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, life.at[0] === origin.x && life.at[1] === origin.y ? 5 : 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#f5d58c';
  ctx.beginPath();
  ctx.arc(px, py, 3, 0, Math.PI * 2);
  ctx.fill();
  $('zoom-value').textContent = `${zoomLevel.toFixed(1)}×`;
  $('scale-value').textContent = `100 px ≈ ${Math.round(100 / camera.scale).toLocaleString()} li`;
  $('city-readout').textContent =
    `${POI_LABELS[poiKind(selected)]} · ${Math.round(symbolWidth(selected.id, zoomLevel))} px · ${isPicture(selected.id) ? blendFor(selected.id, zoomLevel) === 0 ? 'Overview symbol' : blendFor(selected.id, zoomLevel) === 1 ? framed() ? majorPoi(selected) ? 'Major · gold diamond' : 'Minor · bronze diamond' : 'Airy picture' : 'Symbol → picture' : 'Previous symbol'} · illustrative scale.`;
  $('layer-fill').style.width = `${(transition + closeTransition) * 50}%`;
  $('layer-label').textContent =
    closeTransition > 0 && inClose
      ? closeTransition === 1
        ? 'Level 3 · full close-up detail'
        : `Level 3 · ${Math.round(closeTransition * 100)}% close-up`
      : transition === 0
        ? 'Faint painted overview'
        : transition === 1
          ? inDetail
            ? 'Level 2 · March detail'
            : 'Outside the March detail section'
          : `March section · ${Math.round(transition * 100)}% local detail`;
  $('status').textContent =
    `${aligning ? 'Alignment inspection · fog hidden' : $<HTMLInputElement>('fog').checked ? 'Sample fog active' : 'Fog hidden'} · ${entries.length} visible places · ${inClose ? 'Close-up coverage' : inDetail ? 'March detail area' : 'Overview coverage'}`;
  $('alignment-readout').textContent =
    `${selected.name}: ${selected.x.toLocaleString()}, ${selected.y.toLocaleString()} li. ${$<HTMLInputElement>('registration-applied').checked ? 'Experimental fit applied' : 'Original placement'}. Regional coast IoU ${registration.fits.regional.baseline.oceanIoU.toFixed(3)} → ${registration.fits.regional.registered.oceanIoU.toFixed(3)}. Interior geography unverified.`;
  // Read-only observation hook for smoke tests; does not touch game saves.
  Object.assign(window, {
    mapPreviewState: {
      zoom: zoomLevel,
      detail: transition,
      closeDetail: closeTransition,
      closeCoverage: inClose,
      closePixels: [closeDetail.width, closeDetail.height],
      localCoverage: inDetail,
      detailPixels: [localDetail.width, localDetail.height],
      art,
      fog: $<HTMLInputElement>('fog').checked,
      selected: selected.id,
      centre: [camera.x, camera.y],
      cityPixels,
      cityVisible: $<HTMLInputElement>('city-layer').checked,
      ready: true,
      pictureMode: pictureMode(),
      picturesForAll: !!document.querySelector<HTMLInputElement>('#all-poi-pictures')?.checked,
      pictureBlend: blendFor(selected.id, zoomLevel),
      frames: framed(),
      major: majorPoi(selected),
      selectedPixels: symbolWidth(selected.id, zoomLevel),
      totalPlaces: map.places.length,
      visiblePlaces: entries.length,
      moving: motion.motion,
      drawMs: Math.round(drawMs * 10) / 10,
    },
  });
}
// A press that moves less than this, in screen pixels, is a click rather than a drag.
const TAP = 4;
let drag: {
  x: number;
  y: number;
  /** The world point held under the pointer once the drag is under way. */
  world: Pt | null;
  /** The press stopped a map that was still travelling, so it is not also a click. */
  caught: boolean;
  samples: { t: number; x: number; y: number }[];
} | null = null;
let pointer: Pt | null = null;
/** The place the last click chose: its second click still means that place, though the map has slid. */
let picked: { place: MapPlace; t: number } | null = null;
function hover(at: Pt) {
  const hit = hitAt(at[0], at[1]);
  const next = hit?.place.id ?? null;
  canvas.style.cursor = hit ? 'pointer' : '';
  if (next !== hovered) { hovered = next; requestDraw(); }
}
function select(place: MapPlace) {
  inspect(place);
  reveal(place);
}
canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  const caught = motion.motion === 'glide' || motion.motion === 'fly';
  if (caught) motion.jump({});
  drag = { x: ev.clientX, y: ev.clientY, world: null, caught, samples: [] };
  canvas.setPointerCapture(ev.pointerId);
});
canvas.addEventListener('pointermove', (ev) => {
  pointer = [ev.clientX, ev.clientY];
  if (!drag) return hover(pointer);
  if (!drag.world) {
    if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < TAP) return;
    // Take hold where the pointer is now, so the map does not lurch by the distance it took to tell.
    drag.world = motion.toWorld(pointer);
    canvas.classList.add('dragging');
    if (hovered) hovered = null;
  }
  motion.dragTo(drag.world, pointer);
  drag.samples.push({ t: ev.timeStamp, x: ev.clientX, y: ev.clientY });
  if (drag.samples.length > 12) drag.samples.shift();
  requestDraw();
});
canvas.addEventListener('pointerleave', () => {
  pointer = null;
  if (hovered) { hovered = null; requestDraw(); }
});
canvas.addEventListener('pointerup', (ev) => {
  if (!drag) return;
  const { world, caught, samples } = drag;
  drag = null;
  canvas.classList.remove('dragging');
  if (canvas.hasPointerCapture(ev.pointerId)) canvas.releasePointerCapture(ev.pointerId);
  if (world) {
    motion.release(...releaseSpeed(samples, ev.timeStamp));
    requestDraw();
  } else if (!caught) {
    const h = hitAt(ev.clientX, ev.clientY);
    picked = h ? { place: h.place, t: ev.timeStamp } : null;
    if (h) select(h.place);
  }
});
canvas.addEventListener('pointercancel', () => {
  drag = null;
  canvas.classList.remove('dragging');
});
canvas.addEventListener('dblclick', (ev) => {
  const place = picked && ev.timeStamp - picked.t < 700 ? picked.place : hitAt(ev.clientX, ev.clientY)?.place;
  if (place) { inspect(place); goToPlace(place); }
  else zoom(2, [ev.clientX, ev.clientY]);
});
canvas.addEventListener(
  'wheel',
  (ev) => {
    ev.preventDefault();
    zoom(wheelFactor(ev), [ev.clientX, ev.clientY]);
  },
  { passive: false },
);
// Keys work wherever the focus is, except in a control or the panel, which use them themselves.
window.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.target instanceof Element && ev.target.closest('input, select, textarea, aside')) return;
  const step = 150 / camera.scale, rest = motion.target;
  const slide = (dx: number, dy: number) => {
    motion.flyTo({ x: rest.x + dx * step, y: rest.y + dy * step }, 190);
    requestDraw();
  };
  switch (ev.key) {
    case '+':
    case '=':
      zoom(1.5);
      break;
    case '-':
    case '_':
      zoom(1 / 1.5);
      break;
    case '0':
      fit();
      break;
    case 'ArrowLeft':
      slide(-1, 0);
      break;
    case 'ArrowRight':
      slide(1, 0);
      break;
    case 'ArrowUp':
      slide(0, -1);
      break;
    case 'ArrowDown':
      slide(0, 1);
      break;
    default:
      return;
  }
  ev.preventDefault();
});
$('zoom-in').onclick = () => zoom(1.5);
$('zoom-out').onclick = () => zoom(1 / 1.5);
$('fit').onclick = fit;
$('you').onclick = () => {
  motion.flyTo({ x: life.at[0], y: life.at[1], scale: Math.max(motion.target.scale, minScale * 3.2) });
  requestDraw();
};
$('detail-area').onclick = () => {
  const centre = pixelToWorld(
    ...applyMatrix(correction('march'), [
      detailFrame.x + detailFrame.width / 2,
      detailFrame.y + detailFrame.height / 2,
    ]),
  );
  go(centre[0], centre[1], detailZoom.marchFocus);
  art = 'auto';
  document
    .querySelectorAll<HTMLButtonElement>('[data-art]')
    .forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.art === art)));
  requestDraw();
};
$('focus-place').onclick = () => goToPlace(selected);
$('city-area').onclick = () => {
  inspect(origin);
  go(origin.x, origin.y, detailZoom.closeFocus);
  art = 'auto'; $<HTMLInputElement>('close-level').checked = true; requestDraw();
};
$('alignment-pilot').onclick = () => {
  $<HTMLInputElement>('alignment').checked = true;
  inspect(origin);
  go(origin.x, origin.y, detailZoom.marchFocus);
};
$('close-area').onclick = () => {
  const centre = pixelToWorld(
    ...applyMatrix(correction('close'), [
      closeFrame.x + closeFrame.width / 2,
      closeFrame.y + closeFrame.height / 2,
    ]),
  );
  go(centre[0], centre[1], detailZoom.closeFocus);
  art = 'auto';
  $<HTMLInputElement>('close-level').checked = true;
  document
    .querySelectorAll<HTMLButtonElement>('[data-art]')
    .forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.art === art)));
  requestDraw();
};
$('scout-place').onclick = () => {
  life = {
    ...life,
    at: [selected.x, selected.y],
    trail: [...life.trail, [selected.x, selected.y]],
    know: { ...life.know, [selected.id]: 'seen' },
  };
  const area = areaAt(map, life.at);
  if (area) life.know[area.id] = 'seen';
  map = { ...map };
  inspect(selected);
  requestDraw();
};
$('scenario').onchange = () => {
  scenario();
  inspect(selected);
};
for (const id of [
  'fog',
  'clouds',
  'labels',
  'roads',
  'tile-boundary',
  'close-level',
  'alignment',
  'registration-applied',
  'reference',
  'city-layer',
  'symbol-wash',
  'earlier-symbol',
])
  $(id).onchange = requestDraw;
document.querySelector('#symbol-grounding')?.addEventListener('change', requestDraw);
document.querySelector('#poi-filter')?.addEventListener('change', requestDraw);
document.querySelector('#reveal-poi-examples')?.addEventListener('click', () => {
  $<HTMLSelectElement>('scenario').value = 'explored';
  scenario();
  inspect(selected);
});
document.querySelectorAll<HTMLButtonElement>('[data-symbol-kind]').forEach(button => {
  button.onclick = () => {
    if (!ready) return;
    const kind = button.dataset.symbolKind as PoiKind;
    const preferred = kind === 'city' ? origin.id : kind === 'fort' ? 'pacified-fort' : '';
    const examples = map.places.filter(p => poiKind(p) === kind && life.know[p.id] && (!p.hidden || life.know[p.id] === 'seen'))
      .sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred)
        || (kind === 'village' ? Number(b.kind === 'town') - Number(a.kind === 'town') : 0)
        || Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y));
    const place = examples[0];
    if (!place) { $('status').textContent = `No known ${POI_LABELS[kind].toLowerCase()} in this sample. Use “Reveal all sample POIs” to inspect this category.`; return; }
    const filter = document.querySelector<HTMLSelectElement>('#poi-filter'); if (filter) filter.value = 'all';
    inspect(place);
    go(place.x, place.y, 6.2);
  };
});
$('align-opacity').oninput = requestDraw;
$('symbol-size').oninput = requestDraw;
document.querySelector('#poi-picture')?.addEventListener('change', requestDraw);
document.querySelector('#all-poi-pictures')?.addEventListener('change', requestDraw);
document.querySelector('#poi-frames')?.addEventListener('change', requestDraw);
document.querySelector('#focus-poi-picture')?.addEventListener('click', () => {
  if (!ready) return;
  const place = map.places.find(p => p.id === 'pacified-fort');
  if (!place) return;
  $<HTMLSelectElement>('scenario').value = 'explored';
  scenario();
  inspect(place);
  go(place.x, place.y, detailZoom.closeFocus);
  $<HTMLInputElement>('city-layer').checked = true;
});
document.querySelectorAll<HTMLButtonElement>('[data-symbol-place]').forEach((button) => {
  button.onclick = () => {
    const p = map.places.find((place) => place.id === button.dataset.symbolPlace);
    if (p) {
      inspect(p);
      go(p.x, p.y, 4.5);
    }
  };
});
$('fog-strength').oninput = () => {
  $('fog-value').textContent = `${$<HTMLInputElement>('fog-strength').value}%`;
  requestDraw();
};
document.querySelectorAll<HTMLButtonElement>('[data-art]').forEach(
  (button) =>
    (button.onclick = () => {
      art = button.dataset.art as typeof art;
      document
        .querySelectorAll<HTMLButtonElement>('[data-art]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      requestDraw();
    }),
);
function setPanel(open: boolean) {
  $('place-panel').hidden = !open;
  $('toggle-panel').setAttribute('aria-expanded', String(open));
  $('toggle-panel').textContent = open ? 'Hide panel' : 'Show panel';
  resize();
}
$('toggle-panel').addEventListener('click', () => setPanel($('place-panel').hidden === true));
if (innerWidth <= 700) setPanel(false);
window.addEventListener('resize', resize);
async function start() {
  try {
    const images = await Promise.all([
      load(overviewUrl),
      load(detailUrl),
      load(localDetailUrl),
      load(closeDetailUrl),
      load(originalUrl),
      load(guideUrl),
      load(symbolsUrl),
      load(painterlyCityUrl),
      load(airyPictureUrl),
      load(charcoalPictureUrl),
      ...[cityPictureUrl, sectPictureUrl, villagePictureUrl, ruinsPictureUrl, cavePictureUrl, shrinePictureUrl, wildPictureUrl].map(load),
    ]);
    overview = images[0]!;
    detail = images[1]!;
    localDetail = featherTile(images[2]!);
    closeDetail = featherTile(images[3]!);
    original = images[4]!;
    atlasGuide = images[5]!;
    symbolSprites = preparePoiAtlas(images[6]!);
    previousRiverSprite = prepareSymbol(images[7]!, { x: 70, y: 94, width: 1671, height: 679 });
    const rawPicture = (image: HTMLImageElement): ReturnType<typeof prepareSymbol> => {
      const surface = document.createElement('canvas');
      surface.width = image.naturalWidth;
      surface.height = image.naturalHeight;
      surface.getContext('2d')!.drawImage(image, 0, 0);
      return { normal: surface, atlas: surface };
    };
    pictureSprites = {
      airy: rawPicture(images[8]!), fort: rawPicture(images[8]!), charcoal: rawPicture(images[9]!),
      ...Object.fromEntries(['city', 'sect', 'village', 'ruins', 'cave', 'shrine', 'wild'].map((kind, i) => [kind, rawPicture(images[10 + i]!)])),
    };
    for (const kind of POI_KINDS) {
      const preview = document.querySelector<HTMLCanvasElement>('#example-' + kind);
      if (!preview) continue;
      const g = preview.getContext('2d')!, image = document.querySelector<HTMLInputElement>('#all-poi-pictures')?.checked
        ? pictureSprites[kind]!.normal : symbolSprites[kind].normal;
      const scale = Math.min((preview.width - 14) / image.width, (preview.height - 12) / image.height);
      g.clearRect(0, 0, preview.width, preview.height);
      g.drawImage(image, (preview.width - image.width * scale) / 2, (preview.height - image.height * scale) / 2, image.width * scale, image.height * scale);
    }
    scenario();
    ready = true;
    resize();
    inspect(origin);
    motion.jump({ x: origin.x, y: origin.y, scale: minScale * 1.9 });
    if (location.hash === '#riverbend') $('city-area').click();
    if (location.hash === '#poi-pictures') {
      $<HTMLSelectElement>('poi-picture').value = 'airy';
      $('focus-poi-picture').click();
    }
    // The page opens already at its view; only moves made after that travel.
    motion.settle();
    requestDraw();
  } catch (error) {
    $('status').textContent = String(error);
    console.error(error);
  }
}
void start();


