// The painted land under the travel map (A5, A5.1; design § The travel map, The look; the pipeline
// in docs/art-pipeline.md § The travel map). Each painted region is its painting, laid on the world
// through its fit, and its detail tiles over it at every zoom, each drawn from the level of its chunk
// pyramid the zoom needs and only the chunks on screen, so the land is one picture near and far.
// The frames come from art/map/<region>/ at build time; the images from public/map/<region>/, a
// chunk at a time. A region is painted once its painting has been fitted (tools/map-fit.ts).
//
// WM: a region with a stylized manifest (art/map/<region>/stylized.json, tools/map-stylized.ts)
// wears the stylized look instead, in three levels as the stylized map preview lays them: the faint
// painted overview with the regional relief under it, the regional detail tiles fading in between
// 2.4× and 4.4×, and the close tiles between 4.8× and 7× (zoom levels, ui/map/poi.ts ZOOM_1). Its
// pictures are drawn as painted, not lifted.
import { ZOOM_1, zoomLevel } from './poi.ts';

/** Where a picture sits in the world: W×H pixels, k pixels a li, its corner at x0, y0. */
interface Frame {
  W: number;
  H: number;
  k: number;
  x0: number;
  y0: number;
  /** tools/map-fit.ts: guide pixel to painting pixel, a canvas matrix. */
  fit?: number[];
}

interface Pyramid {
  chunk: number;
  /** Chunk pixels a pixel of the painting the fit was made for. */
  scale: number;
  levels: { cols: number; rows: number; w: number; h: number }[];
}

interface TileFrame extends Frame {
  id: string;
  pyramid?: Pyramid;
}

interface RegionArt {
  id: string;
  guide: Frame;
  tiles: TileFrame[];
  painting: HTMLImageElement | null;
}

const GUIDES = import.meta.glob<Frame & { region: string }>('../../../art/map/*/guide.json', {
  eager: true,
  import: 'default',
});
const TILES = import.meta.glob<{ region: string; tiles: TileFrame[] }>(
  '../../../art/map/*/tiles.json',
  { eager: true, import: 'default' },
);

const ART: RegionArt[] = Object.values(GUIDES)
  .filter((g) => g.fit)
  .map((g) => ({
    id: g.region,
    guide: g,
    tiles: (Object.values(TILES).find((t) => t.region === g.region)?.tiles ?? []).filter(
      (t) => t.pyramid,
    ),
    painting: null,
  }));

/** A stylized region's manifest (tools/map-stylized.ts StylizedManifest, as the game reads it). */
interface Stylized {
  region: string;
  space: { W: number; H: number; fit: number[] };
  relief?: unknown;
  tiles: {
    id: string;
    level: 2 | 3;
    crop: { x: number; y: number; width: number; height: number };
    pyramid?: { chunk: number; W: number; H: number; levels: { cols: number; rows: number }[] };
  }[];
}
const STYLIZED = new Map(
  Object.values(
    import.meta.glob<Stylized>('../../../art/map/*/stylized.json', {
      eager: true,
      import: 'default',
    }),
  ).map((m) => [m.region, m]),
);
const stylizedPics = new Map<string, HTMLImageElement>();

/** The closest zoom on a stylized region: where its close tiles are drawn pixel for pixel. */
export const STYLIZED_MAX_K = ZOOM_1 * 18;
/** Whether a region wears the stylized look. */
export const isStylized = (region: string) => STYLIZED.has(region);

const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
/** How much of each stylized level shows at k pixels a li (the preview's blend). */
export function stylizedBlend(k: number): { relief: number; regional: number; close: number } {
  const z = zoomLevel(k);
  return {
    relief: 0.28 + 0.32 * smooth(1.4, 4.8, z),
    regional: smooth(2.4, 4.4, z),
    close: smooth(4.8, 7, z),
  };
}

const url = (path: string) => `${import.meta.env.BASE_URL}map/${path}`;

/** Called when a picture arrives, so the map draws again. */
let onLoad: () => void = () => {};
export function onArtLoad(cb: () => void): () => void {
  onLoad = cb;
  return () => {
    if (onLoad === cb) onLoad = () => {};
  };
}

/** Something the map draws has arrived (a painting, a chunk, the cloud sheet): draw again. */
export function artArrived(): void {
  onLoad();
}

/** How much the painted land is lifted under the fog: a gain on its colors (Jan's call in A5.1). */
export const LAND_GAIN = 1.5;

/**
 * Each picture lifted by LAND_GAIN once, as it arrives, rather than the whole canvas copied onto
 * itself every frame. Its colors scale and black stays black, as the old lift did; alpha is kept.
 */
export function lifted(
  img: CanvasImageSource & { width: number; height: number },
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d')!;
  g.filter = `brightness(${LAND_GAIN})`;
  g.drawImage(img, 0, 0);
  return c;
}

/** A picture as it was painted, ready to draw like a lifted one. */
function asCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext('2d')!.drawImage(img, 0, 0);
  return c;
}

/**
 * Pictures decoded and lifted, ready to draw. An image is drawn only once the browser has decoded
 * it off the main thread (`decode()`), so a chunk arriving mid-pan never stalls a frame.
 */
const READY = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

function load(src: string, lift = true): HTMLImageElement {
  const img = new Image();
  img.src = src;
  const ready = () => {
    READY.set(img, lift ? lifted(img) : asCanvas(img));
    artArrived();
  };
  // A decode that fails still leaves a loaded image the canvas can draw; a broken one draws nothing.
  img.decode().then(ready, () => {
    if (img.complete && img.naturalWidth) ready();
  });
  return img;
}

function paintingOf(r: RegionArt): HTMLCanvasElement | null {
  r.painting ??= load(url(`${r.id}/painting.webp`));
  return READY.get(r.painting) ?? null;
}

/** Fetches every region's painting ahead of the Map, so its first visit shows painted land. */
export function prefetchPaintings(): void {
  for (const r of ART)
    if (STYLIZED.has(r.id)) stylizedPic(r.id, 'overview');
    else paintingOf(r);
}

function stylizedPic(region: string, name: 'overview' | 'relief'): HTMLCanvasElement | null {
  const key = `${region}/stylized/${name}.webp`;
  let img = stylizedPics.get(key);
  if (!img) {
    img = load(url(key), false);
    stylizedPics.set(key, img);
  }
  return READY.get(img) ?? null;
}

/** The chunks loaded, oldest first, held to a few hundred so a long session never grows. */
const CHUNKS = new Map<string, HTMLImageElement>();
const MAX_CHUNKS = 400;
function chunk(dir: string, l: number, c: number, r: number, lift = true) {
  const key = `${dir}/L${l}/${c}-${r}.webp`;
  let img = CHUNKS.get(key);
  if (img) {
    CHUNKS.delete(key);
    CHUNKS.set(key, img);
  } else {
    if (CHUNKS.size >= MAX_CHUNKS) CHUNKS.delete(CHUNKS.keys().next().value!);
    img = load(url(key), lift);
    CHUNKS.set(key, img);
  }
  return READY.get(img) ?? null;
}

/** From a painting's own pixels to the world: its frame, then the inverse of its fit. */
function intoFrame(ctx: CanvasRenderingContext2D, f: Frame) {
  ctx.transform(1 / f.k, 0, 0, 1 / f.k, f.x0, f.y0);
  if (f.fit) {
    const [a, b, c, d, e, g] = f.fit as [number, number, number, number, number, number];
    const det = a * d - b * c;
    ctx.transform(d / det, -b / det, -c / det, a / det, (c * g - d * e) / det, (b * e - a * g) / det);
  }
}

/** A tile's pyramid: the level the zoom needs, only the chunks on screen, over its smallest level. */
function drawPyramid(ctx: CanvasRenderingContext2D, region: string, t: TileFrame) {
  const p = t.pyramid!;
  ctx.save();
  intoFrame(ctx, t);
  ctx.scale(1 / p.scale, 1 / p.scale);
  drawChunks(ctx, `${region}/chunks/${t.id}`, p.chunk, p.levels, true);
  ctx.restore();
}

/**
 * Draws a chunk pyramid whose level 0 lies in the context's space a pixel to a unit: the level the
 * zoom needs and only its chunks on screen, over its smallest level so nothing is ever a hole.
 */
function drawChunks(
  ctx: CanvasRenderingContext2D,
  dir: string,
  size: number,
  levels: readonly { cols: number; rows: number }[],
  lift: boolean,
) {
  const m = ctx.getTransform();
  const s = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
  const top = levels.length - 1;
  const want = Math.max(0, Math.min(top, Math.floor(Math.log2(1 / s))));
  const inv = m.inverse();
  const corners = [
    [0, 0],
    [ctx.canvas.width, 0],
    [0, ctx.canvas.height],
    [ctx.canvas.width, ctx.canvas.height],
  ].map(([x, y]) => inv.transformPoint({ x, y }));
  const xs = corners.map((q) => q.x);
  const ys = corners.map((q) => q.y);
  for (const l of want === top ? [top] : [top, want]) {
    const lv = levels[l]!;
    const span = size * 2 ** l;
    const c0 = Math.max(0, Math.floor(Math.min(...xs) / span));
    const c1 = Math.min(lv.cols - 1, Math.floor(Math.max(...xs) / span));
    const r0 = Math.max(0, Math.floor(Math.min(...ys) / span));
    const r1 = Math.min(lv.rows - 1, Math.floor(Math.max(...ys) / span));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const img = chunk(dir, l, c, r, lift);
        if (!img) continue;
        // A hair larger than the chunk, so neighbours meet without a seam.
        const z = 2 ** l;
        ctx.drawImage(
          img,
          c * span,
          r * span,
          img.width * z + z * 0.6,
          img.height * z + z * 0.6,
        );
      }
  }
}

/**
 * A stylized region (WM): the overview, the relief under it, then the regional and close tiles as
 * the zoom brings them in, each through the overview's own pixel grid. The context is in the
 * guide's frame already.
 */
function drawStylized(ctx: CanvasRenderingContext2D, m: Stylized, g: Frame): boolean {
  const overview = stylizedPic(m.region, 'overview');
  if (!overview) return false;
  const blend = stylizedBlend(viewK(ctx));
  ctx.save();
  intoFrame(ctx, { ...g, fit: m.space.fit });
  ctx.drawImage(overview, 0, 0, m.space.W, m.space.H);
  const relief = m.relief ? stylizedPic(m.region, 'relief') : null;
  if (relief && blend.relief > 0) {
    ctx.globalAlpha = blend.relief;
    ctx.drawImage(relief, 0, 0, m.space.W, m.space.H);
  }
  // Only the tiles on screen: the screen's corners taken into the overview's pixels.
  const inv = ctx.getTransform().inverse();
  const pts = [
    [0, 0],
    [ctx.canvas.width, 0],
    [0, ctx.canvas.height],
    [ctx.canvas.width, ctx.canvas.height],
  ].map(([x, y]) => inv.transformPoint({ x, y }));
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  for (const level of [2, 3] as const) {
    const a = level === 2 ? blend.regional : blend.close;
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    for (const t of m.tiles) {
      const { x, y, width, height } = t.crop;
      if (t.level !== level || !t.pyramid) continue;
      if (x > box[2]! || y > box[3]! || x + width < box[0]! || y + height < box[1]!) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(width / t.pyramid.W, height / t.pyramid.H);
      drawChunks(ctx, `${m.region}/stylized/${t.id}`, t.pyramid.chunk, t.pyramid.levels, false);
      ctx.restore();
    }
  }
  ctx.restore();
  return true;
}

/** Screen pixels a li under the context's transform, at the canvas's own density. */
function viewK(ctx: CanvasRenderingContext2D): number {
  const m = ctx.getTransform();
  return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) / (DENSITY || 1);
}
let DENSITY = 1;

/**
 * Draws every painted region that falls on screen, in world space (the context's transform set to
 * the view): the painting through its fit, its tiles over it, and the painted sea fading into the
 * void at the frame's edges. The land round the region is painted too and stays, faint under the
 * fog's dark. Returns whether any painting was drawn.
 */
export function drawPainted(
  ctx: CanvasRenderingContext2D,
  view: readonly [number, number, number, number],
  dpr = 1,
): boolean {
  DENSITY = dpr;
  let any = false;
  for (const r of ART) {
    const g = r.guide;
    const gw = g.W / g.k;
    const gh = g.H / g.k;
    if (g.x0 > view[2] || g.y0 > view[3] || g.x0 + gw < view[0] || g.y0 + gh < view[1]) continue;
    const style = STYLIZED.get(r.id);
    const img = style ? null : paintingOf(r);
    if (!style && !img) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(g.x0, g.y0, gw, gh);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (style) {
      if (!drawStylized(ctx, style, g)) {
        ctx.restore();
        continue;
      }
    } else {
      ctx.save();
      intoFrame(ctx, g);
      ctx.drawImage(img!, 0, 0);
      ctx.restore();
    }
    any = true;
    for (const t of style ? [] : r.tiles) {
      const tw = t.W / t.k;
      const th = t.H / t.k;
      if (t.x0 > view[2] || t.y0 > view[3] || t.x0 + tw < view[0] || t.y0 + th < view[1]) continue;
      drawPyramid(ctx, r.id, t);
    }
    const fade = Math.min(gw, gh) * 0.06;
    for (const [ax, ay, bx, by, x, y, w, h] of [
      [g.x0, 0, g.x0 + fade, 0, g.x0, g.y0, fade, gh],
      [g.x0 + gw, 0, g.x0 + gw - fade, 0, g.x0 + gw - fade, g.y0, fade, gh],
      [0, g.y0, 0, g.y0 + fade, g.x0, g.y0, gw, fade],
      [0, g.y0 + gh, 0, g.y0 + gh - fade, g.x0, g.y0 + gh - fade, gw, fade],
    ] as const) {
      const grad = ctx.createLinearGradient(ax, ay, bx, by);
      grad.addColorStop(0, '#040507');
      grad.addColorStop(1, 'rgba(4,5,7,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  }
  return any;
}
