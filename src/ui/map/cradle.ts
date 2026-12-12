// The places' ink and cloud cradle on the travel map (Jan's pick from the world map UI study,
// 2026-12-11: "ink plus cradle" with heavier clouds and ink stroke names). Close in, a place is its
// own painting with no frame: the picture bleeds out over a ragged ink edge, a dark ink halo under
// it lifts it off the bright stylized land, and it rests on clouds cut from the map's own cloud
// sheet. Each place gets its own clouds (which pieces, how wide, how they lean, a puff to a side, a
// wisp over the picture), seeded by its id, so a place always looks the same. Its name sits on a
// dry ink brush stroke, and a major place carries a vermilion seal with its hanzi.
import cloudsUrl from '../art/map/clouds.webp';
import { bannerArt } from '../placeArt.ts';
import { artArrived } from './art.ts';
import { drawSeal } from './poi.ts';

type Pic = CanvasImageSource & { width: number; height: number };

/** The cloud pieces on the sheet (ui/art/map/clouds.webp, 1248×832), as x, y, w, h. */
const PIECES: readonly (readonly [number, number, number, number])[] = [
  [70, 90, 540, 110],
  [690, 30, 430, 180],
  [110, 240, 460, 150],
  [660, 250, 470, 130],
  [130, 420, 390, 160],
  [600, 440, 560, 140],
  [230, 640, 200, 100],
  [560, 590, 580, 200],
];
/** The pieces wide and flat enough to carry a place. */
const BASES = [1, 3, 4, 5, 7];
/** The small pieces, for puffs at the side and wisps over the picture. */
const PUFFS = [0, 2, 6, 7];
const WISPS = [0, 2, 6];

/** How much bigger the clouds are than the plain cradle ("heavier clouds"). */
const CLOUD_SCALE = 1.3;
/** The picture's height over its width. */
const ASPECT = 0.8;

// ---------------------------------------------------------------- seeded randomness

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const between = (r: () => number, a: number, b: number) => a + (b - a) * r();

/** Smooth value noise in 0..1, a few octaves, for ragged edges. */
function noiseField(w: number, h: number, seed: number): Float32Array {
  const out = new Float32Array(w * h);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < 4; o++) {
    const cell = Math.max(2, w / 6 / 2 ** o);
    const gw = Math.ceil(w / cell) + 2;
    const gh = Math.ceil(h / cell) + 2;
    const r = rng(seed + o * 7919);
    const grid = new Float32Array(gw * gh).map(() => r());
    for (let y = 0; y < h; y++) {
      const gy = y / cell;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < w; x++) {
        const gx = x / cell;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const g = (i: number, j: number) => grid[j * gw + i]!;
        const top = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * sx;
        const bot = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * sx;
        out[y * w + x]! += (top + (bot - top) * sy) * amp;
      }
    }
    total += amp;
    amp /= 2;
  }
  for (let i = 0; i < out.length; i++) out[i]! /= total;
  return out;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}

// ---------------------------------------------------------------- the art, loaded once

let sheet: HTMLImageElement | null = null;
let sheetReady = false;
const clouds = new Map<number, HTMLCanvasElement>();

/** A cloud piece as white mist, its brightness its alpha; null until the sheet loads. */
function cloud(i: number): HTMLCanvasElement | null {
  if (!sheet) {
    sheet = new Image();
    sheet.src = cloudsUrl;
    sheet.decode().then(
      () => {
        sheetReady = true;
        artArrived();
      },
      () => {},
    );
  }
  if (!sheetReady) return null;
  let c = clouds.get(i);
  if (!c) {
    const [x, y, w, h] = PIECES[i]!;
    const [cv, g] = canvas(w, h);
    g.drawImage(sheet, x, y, w, h, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h);
    const d = px.data;
    for (let p = 0; p < d.length; p += 4) {
      const l = (d[p]! * 0.299 + d[p + 1]! * 0.587 + d[p + 2]! * 0.114) / 255;
      const v = Math.min(1, 0.62 + l * 0.6) * 255;
      d[p] = v * 0.97;
      d[p + 1] = v * 0.97;
      d[p + 2] = v * 0.96;
      d[p + 3] = Math.max(0, Math.min(1, (l - 0.06) * 2)) * 255;
    }
    g.putImageData(px, 0, 0);
    c = cv;
    clouds.set(i, c);
  }
  return c;
}

const banners = new Map<string, HTMLImageElement | null>();
/** A place's own banner painting once it has arrived, if it has one. */
export function bannerOf(placeId: string): HTMLImageElement | null {
  if (!banners.has(placeId)) {
    banners.set(placeId, null);
    const src = bannerArt(placeId);
    if (src) {
      const img = new Image();
      img.src = src;
      img.decode().then(
        () => {
          banners.set(placeId, img);
          artArrived();
        },
        () => {},
      );
    }
  }
  return banners.get(placeId) ?? null;
}

/** The size the bled picture is cut at, then scaled to the place's width. */
const CUT = 256;
const bled = new Map<string, { pic: Pic; out: HTMLCanvasElement }>();

/** The picture cut to a ragged ink edge, seeded by the place, cached until the picture changes. */
function bleed(placeId: string, pic: Pic): HTMLCanvasElement {
  const have = bled.get(placeId);
  if (have && have.pic === pic) return have.out;
  const w = CUT;
  const h = Math.round(CUT * ASPECT);
  const [out, g] = canvas(w, h);
  const scale = Math.max(w / pic.width, h / pic.height);
  const iw = pic.width * scale;
  const ih = pic.height * scale;
  g.drawImage(pic, (w - iw) / 2, (h - ih) / 2, iw, ih);
  const n = noiseField(w, h, hash(placeId));
  const mask = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / (w / 2);
      const dy = (y - h / 2) / (h / 2);
      const v = 1 - Math.hypot(dx, dy) + (n[y * w + x]! - 0.5) * 0.8;
      mask.data[(y * w + x) * 4 + 3] = Math.max(0, Math.min(1, (v - 0.12) * 9)) * 255;
    }
  }
  const [m, mg] = canvas(w, h);
  mg.putImageData(mask, 0, 0);
  g.save();
  g.globalCompositeOperation = 'destination-in';
  g.filter = 'blur(1.2px)';
  g.drawImage(m, 0, 0);
  g.restore();
  bled.set(placeId, { pic, out });
  return out;
}

// ---------------------------------------------------------------- the cradle

interface Puff {
  piece: number;
  /** Its width, x and y as fractions of the picture's width and height from its centre. */
  w: number;
  dx: number;
  dy: number;
  alpha: number;
  flip: boolean;
  /** Its lean, in radians. */
  lean: number;
}

const layouts = new Map<string, { behind: Puff[]; base: Puff; wisp: Puff | null }>();

/** Which clouds a place rests on: the same every time, and different from its neighbours. */
function layoutOf(placeId: string) {
  let l = layouts.get(placeId);
  if (l) return l;
  const r = rng(hash(placeId) + 7);
  const deg = Math.PI / 180;
  const behind: Puff[] = [];
  const count = pick(r, [1, 2, 2, 3]);
  for (let i = 0; i < count; i++) {
    const side = r() < 0.5 ? -1 : 1;
    behind.push({
      piece: pick(r, PUFFS),
      w: between(r, 0.35, 0.65),
      dx: side * between(r, 0.4, 0.6),
      dy: between(r, 0.05, 0.35),
      alpha: between(r, 0.7, 0.95),
      flip: r() < 0.5,
      lean: between(r, -6, 6) * deg,
    });
  }
  const base: Puff = {
    piece: pick(r, BASES),
    w: between(r, 0.85, 1.35),
    dx: between(r, -0.14, 0.14),
    dy: between(r, 0.38, 0.52),
    alpha: between(r, 0.85, 1),
    flip: r() < 0.5,
    lean: between(r, -5, 5) * deg,
  };
  const wisp: Puff | null =
    r() < 0.85
      ? {
          piece: pick(r, WISPS),
          w: between(r, 0.35, 0.6),
          dx: between(r, -0.35, 0.35),
          dy: -between(r, 0.05, 0.3),
          alpha: between(r, 0.45, 0.7),
          flip: r() < 0.5,
          lean: between(r, -8, 8) * deg,
        }
      : null;
  l = { behind, base, wisp };
  layouts.set(placeId, l);
  return l;
}

function drawPuff(
  g: CanvasRenderingContext2D,
  p: Puff,
  cx: number,
  cy: number,
  w: number,
  h: number,
) {
  const c = cloud(p.piece);
  if (!c) return;
  const cw = w * p.w * CLOUD_SCALE;
  const ch = (cw * c.height) / c.width;
  g.save();
  g.globalAlpha *= p.alpha;
  g.translate(cx + w * p.dx, cy + h * p.dy);
  g.rotate(p.lean);
  if (p.flip) g.scale(-1, 1);
  g.drawImage(c, -cw / 2, -ch / 2, cw, ch);
  g.restore();
}

/** What you know of a place, as the cradle shows it (ui/map/poi.ts, PoiLook). */
export interface CradleLook {
  /** Off a bought map or a told route: the picture faded to sepia. */
  sketched?: boolean;
  /** You have stood there: the red 到 seal at the picture's foot. */
  been?: boolean;
}

/**
 * A place's picture in its ink and cloud cradle, standing on its anchor: the halo, the clouds
 * behind, the bled picture, the cloud it rests on, a wisp over it, and a gilt ring under it while
 * it is hovered or selected.
 */
export function drawCradle(
  g: CanvasRenderingContext2D,
  placeId: string,
  pic: Pic,
  x: number,
  anchorY: number,
  width: number,
  major: boolean,
  lit: boolean,
  look: CradleLook = {},
) {
  const w = width;
  const h = w * ASPECT;
  const cy = anchorY - h / 2 - 4;
  const l = layoutOf(placeId);
  g.save();
  // The ink halo: a soft dark wash a little wider than the picture.
  const halo = g.createRadialGradient(x, cy, 0, x, cy, w * 0.62);
  halo.addColorStop(0, `rgba(4,5,7,${major ? 0.7 : 0.6})`);
  halo.addColorStop(0.6, `rgba(4,5,7,${major ? 0.45 : 0.38})`);
  halo.addColorStop(1, 'rgba(4,5,7,0)');
  g.save();
  g.translate(x, cy);
  g.scale(1, 0.97);
  g.translate(-x, -cy);
  g.fillStyle = halo;
  g.beginPath();
  g.arc(x, cy, w * 0.62, 0, Math.PI * 2);
  g.fill();
  g.restore();
  if (lit) {
    const glow = g.createRadialGradient(x, cy, w * 0.2, x, cy, w * 0.7);
    glow.addColorStop(0, 'rgba(243,210,122,0.22)');
    glow.addColorStop(1, 'rgba(243,210,122,0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(x, cy, w * 0.7, 0, Math.PI * 2);
    g.fill();
  }
  for (const p of l.behind) drawPuff(g, p, x, cy, w, h);
  g.save();
  if (look.sketched) {
    g.filter = 'grayscale(1) sepia(0.7) contrast(0.85) brightness(0.92)';
    g.globalAlpha *= 0.72;
  }
  g.drawImage(bleed(placeId, pic), x - w / 2, cy - h / 2, w, h);
  g.restore();
  drawPuff(g, l.base, x, cy, w, h);
  if (l.wisp) drawPuff(g, l.wisp, x, cy, w, h);
  if (look.been) drawSeal(g, x + w * 0.36, cy + h * 0.3, Math.max(12, Math.min(20, w * 0.15)));
  g.restore();
}

// ---------------------------------------------------------------- the name

const strokes = new Map<string, HTMLCanvasElement>();

/** A dry ink brush stroke to set a name on, seeded by the name, cached by its size. */
function brushStroke(key: string, w: number, h: number): HTMLCanvasElement {
  const id = `${key}|${Math.round(w)}|${Math.round(h)}`;
  let c = strokes.get(id);
  if (c) return c;
  const [cv, g] = canvas(w, h);
  const W = cv.width;
  const H = cv.height;
  const n = noiseField(W, H, hash(key) % 97);
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ex = Math.min(1, Math.min(x, W - x) / (W * 0.16));
      const ey = 1 - Math.abs((y - H / 2) / (H / 2)) ** 3;
      const v = ex * ey + (n[y * W + x]! - 0.5) * 0.6;
      const o = (y * W + x) * 4;
      img.data[o] = 9;
      img.data[o + 1] = 9;
      img.data[o + 2] = 11;
      img.data[o + 3] = Math.max(0, Math.min(1, (v - 0.25) * 3)) * 215;
    }
  }
  g.putImageData(img, 0, 0);
  c = cv;
  strokes.set(id, c);
  return c;
}

/** How much wider a name's box grows to hold its seal. */
export const SEAL_ROOM = 22;

/**
 * A name on its brush stroke: the lines centred on x from top, and for a major place with hanzi,
 * a vermilion seal at the stroke's right end.
 */
export function drawInkName(
  g: CanvasRenderingContext2D,
  lines: readonly string[],
  x: number,
  top: number,
  textW: number,
  font: string,
  fill: string,
  seal: string | null,
) {
  const lineH = 14;
  const h = lines.length * lineH + 12;
  const w = textW + 28;
  g.save();
  g.drawImage(brushStroke(lines.join(' '), w, h), x - w / 2, top - 2, w, h);
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.fillStyle = fill;
  lines.forEach((line, i) => g.fillText(line, x, top + 4 + i * lineH));
  if (seal) {
    const s = 16;
    const sx = x + w / 2 - s * 0.35;
    const sy = top + (h - s) / 2 - 2;
    g.fillStyle = 'rgba(178,58,44,0.94)';
    g.beginPath();
    g.roundRect(sx, sy, s, s, 2.5);
    g.fill();
    const chars = [...seal].slice(0, 2);
    g.fillStyle = '#faecdc';
    g.textBaseline = 'middle';
    g.font = `${chars.length > 1 ? 7 : 10}px 'Ma Shan Zheng', KaiTi, serif`;
    chars.forEach((ch, i) =>
      g.fillText(ch, sx + s / 2, chars.length > 1 ? sy + s * (0.3 + i * 0.42) : sy + s / 2),
    );
  }
  g.restore();
}
