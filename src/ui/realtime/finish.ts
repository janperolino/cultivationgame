// R4.2, the rig's finish (Jan: "Getting our current 2d to the quality of those reference images"): the drawn rig's
// shapes and springs stay, and are painted over instead of filled flat. Every part is a mesh whose vertices carry
// their light: each one's surface normal (the bell a cone flaring to the hem, the torso and head domes, the arms
// tubes) lit from up and to the left, warm in the light and cool in the shade, with the folds' ridges and valleys
// read off the hem's springs. The cloth is a texture tiled over it (silk, brocade, hemp, a kasaya's patches), with
// an embroidered band along the hem and the cuffs; the hat and the hair carry their weave and strands. No ink line:
// the edges fade out over a thin ring instead (Jan: "yes drop the ink").
//
// The textures are made in code for now (Jan: "try code made ones for now"), on one atlas; painted swatches can
// replace its regions later without touching the rig. One mesh a figure, one draw call.
import {
  Assets,
  Buffer,
  BufferUsage,
  Geometry,
  GlProgram,
  Mesh,
  Shader,
  Texture,
  UniformGroup,
  type TextureSource,
} from 'pixi.js';
import { mulberry32 } from '../../core/rng.ts';
import painted from './garments/painted.json';
import sheetLayout from './garments/sheet.json';
import type { Outfit, Wear, Wearing } from './outfits.ts';
import { NEVER, ROCK_FRAG, ROCK_VERT, rockDepth } from './depth.ts';

/** R4.2: every painted garment sheet in garments/, by outfit id (`scholar.png` is the scholar's); the template isn't
 *  one. An outfit wears its sheet once one is saved there, no code needed. */
const SHEET_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('./garments/*.png', { eager: true, query: '?url', import: 'default' }),
  )
    .map(([path, url]) => [path.replace(/^.*\/|\.png$/g, ''), url] as const)
    .filter(([id]) => id !== 'template'),
);
/** Whether a painted garment sheet exists. */
export const hasSheet = (id: string) => SHEET_URLS[id] !== undefined;

/** What an outfit wears from the sheets: its own `wear`, else the pieces its own sheet paints (garments/painted.json),
 *  else nothing. Pieces of a sheet not yet painted are left out, so they stay the code-made cloth. */
export function wearOf(o: Outfit): Wearing {
  const pieces = Object.keys(sheetLayout.pieces) as SheetPiece[];
  const own = (painted.sheets as Record<string, string[]>)[o.id] ?? pieces;
  const w: Wearing =
    o.wear ?? (hasSheet(o.id) ? Object.fromEntries(own.map((k) => [k, { sheet: o.id }])) : {});
  const out: Wearing = {};
  for (const k of pieces) if (w[k] && hasSheet(w[k].sheet)) out[k] = w[k];
  return out;
}

/** A figure's own sheet is put together at this size from the pieces it wears. */
const COMPOSE = 1024;
const images = new Map<string, Promise<HTMLImageElement>>();
function image(url: string) {
  let p = images.get(url);
  if (!p) {
    p = new Promise((ok, fail) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = fail;
      im.src = url;
    });
    images.set(url, p);
  }
  return p;
}
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * Dyes a piece: its cloth (the greys and pale colours) takes the dye, keeping its own folds and sheen, so the
 * cloth's mean comes out the dye and its light and shade swing round it; the saturated parts (gold thread, a
 * coloured trim) stay as painted.
 */
function dyePiece(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  dye: number,
) {
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  const [dr, dg, db] = rgb(dye);
  let sum = 0;
  let cnt = 0;
  const lum = (i: number) => (0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!) / 255;
  const sat = (i: number) => {
    const mx = Math.max(d[i]!, d[i + 1]!, d[i + 2]!);
    const mn = Math.min(d[i]!, d[i + 1]!, d[i + 2]!);
    return mx > 0 ? (mx - mn) / mx : 0;
  };
  for (let i = 0; i < d.length; i += 16) {
    if (sat(i) < 0.2) {
      sum += lum(i);
      cnt++;
    }
  }
  const mean = cnt > 0 ? Math.max(0.05, sum / cnt) : 0.5;
  for (let i = 0; i < d.length; i += 4) {
    const k = 1 - smoothstep(0.14, 0.34, sat(i));
    if (k <= 0) continue;
    const l = lum(i) / mean;
    d[i] = d[i]! + (Math.min(255, dr * 255 * l) - d[i]!) * k;
    d[i + 1] = d[i + 1]! + (Math.min(255, dg * 255 * l) - d[i + 1]!) * k;
    d[i + 2] = d[i + 2]! + (Math.min(255, db * 255 * l) - d[i + 2]!) * k;
  }
  ctx.putImageData(img, x, y);
}
/** The figures' composed sheets, by what they wear. */
const composedSheets = new Map<string, Promise<TextureSource>>();
function compose(key: string, w: Wearing): Promise<TextureSource> {
  let p = composedSheets.get(key);
  if (!p) {
    p = (async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = COMPOSE;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, COMPOSE, COMPOSE);
      const k = COMPOSE / sheetLayout.size;
      for (const [piece, wear] of Object.entries(w) as [SheetPiece, Wear][]) {
        const im = await image(SHEET_URLS[wear.sheet]!);
        const src = im.width / sheetLayout.size;
        const [x, y, pw, ph] = sheetLayout.pieces[piece].rect as [number, number, number, number];
        const dx = Math.round(x * k);
        const dy = Math.round(y * k);
        const dw = Math.round(pw * k);
        const dh = Math.round(ph * k);
        ctx.drawImage(im, x * src, y * src, pw * src, ph * src, dx, dy, dw, dh);
        if (wear.dye !== undefined) dyePiece(ctx, dx, dy, dw, dh, wear.dye);
      }
      const source = Texture.from(canvas).source;
      source.scaleMode = 'linear';
      return source;
    })();
    composedSheets.set(key, p);
  }
  return p;
}

/**
 * R4.2: the hair's sheet, one a hair style (hair/<style>.png, 1024 px): the long fall of hair down the back (root at
 * the top, tips at the bottom; each strand wears a slice of it), the top of the head from above, and the bun.
 */
const HAIR_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('./hair/*.png', { eager: true, query: '?url', import: 'default' }),
  )
    .map(([path, url]) => [path.replace(/^.*\/|\.png$/g, ''), url] as const)
    .filter(([id]) => id !== 'template'),
);
export const hasHair = (style: string) => HAIR_URLS[style] !== undefined;
const HAIR_BASE = 200;
const HAIR_LAYOUT = {
  fall: [0, 0, 768, 1024],
  crown: [768, 0, 256, 256],
  bun: [768, 256, 256, 256],
};
const HAIR_SIZE = 1024;
export const HAIR = {
  fall: HAIR_BASE,
  crown: HAIR_BASE + 1,
  bun: HAIR_BASE + 2,
} as const;
/** A hair piece's rect: as a garment piece's (negative size), its x pushed past 1 to say "the hair's sheet". */
const hairRects: [number, number, number, number][] = Object.values(HAIR_LAYOUT).map(
  ([x, y, w, h]) => [x! / HAIR_SIZE + 10, y! / HAIR_SIZE, -w! / HAIR_SIZE, -h! / HAIR_SIZE],
);

/** The atlas's regions: a 4×4 grid of 256 px tiles, each tileable (fract wraps inside its region). */
export const REGION = {
  flat: 0,
  soft: 1,
  silk: 2,
  brocade: 3,
  hemp: 4,
  kasaya: 5,
  embroidery: 6,
  hair: 7,
  straw: 8,
  fret: 9,
  paper: 10,
} as const;
export type Region = (typeof REGION)[keyof typeof REGION];

/**
 * R4.2: the garment sheet, the cloth's surface laid flat like a sewing pattern (garments/sheet.json; made by
 * tools/garment-sheet.py). A piece is drawn by its own region number, past the atlas's: its rect is marked by a
 * negative size, and its uv runs 0..1 across the piece without wrapping.
 */
const SHEET_BASE = 100;
export type SheetPiece = keyof typeof sheetLayout.pieces;
export const SHEET = Object.fromEntries(
  Object.keys(sheetLayout.pieces).map((k, i) => [k, SHEET_BASE + i]),
) as Record<SheetPiece, number>;
const sheetRects: [number, number, number, number][] = Object.values(sheetLayout.pieces).map(
  (p) => {
    const [x, y, w, h] = p.rect as [number, number, number, number];
    const s = sheetLayout.size;
    return [x / s, y / s, -w / s, -h / s];
  },
);
export type Cloth = 'silk' | 'brocade' | 'hemp' | 'kasaya';

const TILE = 256;
const GRID = 4;
const ATLAS = TILE * GRID;
/** Half a texel in, so a tile's wrap never samples its neighbour. */
const INSET = 1.5 / ATLAS;

const VERTEX = `
in vec2 aPosition;
in vec2 aUV;
in vec4 aRect;
in vec4 aColor;
in vec4 aNormal;
in vec2 aInk;
in vec4 aFold;
out vec2 vUV;
out vec4 vRect;
out vec4 vColor;
out vec4 vNormal;
out vec2 vInk;
out vec2 vPos;
out vec4 vFold;
out vec2 vRockUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;
${ROCK_VERT}
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
  vRect = aRect;
  vColor = vec4(aColor.rgb * uColor.rgb, aColor.a * uColor.a);
  vNormal = aNormal;
  vInk = aInk;
  vPos = aPosition;
  vFold = aFold;
  vRockUV = rockUV(aPosition);
}`;
// Ink and wash (Jan's reference: Tale of Immortal's painted figures, WLOP's half-real finish): a soft wash lit from
// up and to the left (cool grey-teal in the shade, the paper's white blooming in the light, never a hard 3D
// gradient), the paper's grain through it, and a fine ink line, broken by the brush, round each part's edge and down
// the robe's folds. The texture is premultiplied; the vertex colour is straight; out comes premultiplied.
const FRAGMENT = `
in vec2 vUV;
in vec4 vRect;
in vec4 vColor;
in vec4 vNormal;
in vec2 vInk;
in vec2 vPos;
in vec4 vFold;
in vec2 vRockUV;
uniform sampler2D uTexture;
uniform sampler2D uSheet;
uniform sampler2D uHair;
uniform vec3 uLight;
uniform vec4 uPaper;
uniform vec4 uWash;
// R5.2: the figure's depth (its y with a margin, the ground it stands on with one, 1 for a faint silhouette where rock
// hides it) and the silhouette's colour
uniform vec4 uMe;
uniform vec4 uGhost;
${ROCK_FRAG}
void main() {
  float hid = rockHides(vRockUV, uMe.xy);
  if (hid > 0.5 && uMe.z < 0.5) discard;
  vec4 t;
  if (vRect.z < 0.0 && vRect.x > 5.0) {
    // a hair sheet's piece
    t = texture(uHair, vRect.xy - vec2(10.0, 0.0) - clamp(vUV, 0.004, 0.996) * vRect.zw);
  } else if (vRect.z < 0.0) {
    // a garment sheet's piece: painted, not tiled
    t = texture(uSheet, vRect.xy - clamp(vUV, 0.004, 0.996) * vRect.zw);
  } else {
    t = texture(uTexture, vRect.xy + fract(vUV) * vRect.zw);
  }
  float paper = texture(uTexture, uPaper.xy + fract(vPos * 1.3) * uPaper.zw).r;
  float grain = texture(uTexture, uPaper.xy + fract(vPos * 7.0 + 0.37) * uPaper.zw).r;
  vec3 tex = t.a > 0.001 ? t.rgb / t.a : vec3(1.0);
  // Painted cloth should read as broad matte folds at combat scale. Compress
  // the sheet's baked highlights gently; leave hair, skin and spell marks alone.
  if (vRect.z < 0.0 && vRect.x < 5.0) {
    float luminance = dot(tex, vec3(0.299, 0.587, 0.114));
    tex = mix(tex, vec3(luminance), 0.08) * 0.86 + vec3(0.045);
  }
  vec3 base = vColor.rgb * tex;
  vec3 col = base;
  // R4.2, the cloth's own folds (Jan, on Sol's scholar: "look at those folds"): many soft ridges down the cloth, fixed
  // to it (s runs across the cloth, v down it), gathered at the waist and opening to the hem, bending as they fall.
  // They tilt the normal per pixel, so they catch the light live as the cloth swings, and their valleys sit in shade.
  // vFold: s across, v down, the direction s runs on the ground (an angle), and strength + 10 × gauze
  float fh = 0.0;
  float fk = 0.0;
  float gauze = floor(vFold.w / 10.0);
  vec2 tilt = vec2(0.0);
  if (vFold.w > 0.0) {
    float v = vFold.y;
    // a big fold, a smaller one riding it, and a fine crease, bending as they fall
    float s = vFold.x + 0.7 * sin(v * 2.2 + vFold.x * 0.37) * v;
    fh = 0.6 * sin(s) + 0.3 * sin(2.37 * s + 1.7 * v + 0.6) + 0.1 * sin(4.1 * s + 2.0 - v);
    float dh = 0.6 * cos(s) + 0.711 * cos(2.37 * s + 1.7 * v + 0.6) + 0.41 * cos(4.1 * s + 2.0 - v);
    fk = (vFold.w - gauze * 10.0) * (0.3 + 0.7 * smoothstep(0.0, 0.85, v));
    tilt = vec2(cos(vFold.z), sin(vFold.z)) * dh * fk * 0.85;
  }
  if (vNormal.w > -0.5) {
    vec3 n = normalize(vNormal.xyz - vec3(tilt, 0.0));
    float ndl = dot(n, uLight);
    float lit = smoothstep(-0.45, 0.6, ndl);
    vec3 paperWhite = vec3(0.96, 0.95, 0.91);
    vec3 wash = mix(base, paperWhite, uWash.x);
    vec3 shade = mix(base, base * vec3(0.6, 0.66, 0.72), uWash.y);
    col = mix(shade, wash, lit);
    // the light blooming white on the lit side
    col = mix(col, paperWhite, smoothstep(0.62, 0.98, ndl) * uWash.z);
    // a sheen: soft, a painted band, not a plastic spot
    float h = dot(n, normalize(uLight + vec3(0.0, 0.0, 1.0)));
    col += vNormal.w * smoothstep(0.86, 0.97, h) * 0.45;
    // the paper's grain through the wash
    col *= 0.93 + 0.1 * paper * (0.6 + 0.4 * grain);
    // a painted piece carries its own light and shade already: the wash only half applies, so it isn't shaded twice
    if (vRect.z < 0.0) col = mix(col, base * (0.9 + 0.2 * lit), 0.55);
    // painted hair carries its own strands and gloss: shown nearly as painted, the light only nudging it
    if (vRect.z < 0.0 && vRect.x > 5.0) col = base * (0.95 + 0.15 * lit);
    // the folds' valleys deep in shade, cool; their crests lifted
    float valley = smoothstep(0.1, -0.75, fh) * fk;
    col = mix(col, col * vec3(0.66, 0.7, 0.78), valley * 0.6);
    col += smoothstep(0.45, 0.95, fh) * fk * 0.04;
  }
  float fillA = t.a * vColor.a;
  // gauze (vFold.w): thin where a single layer stretches over a crest, thick where the folds bunch in a valley
  fillA *= 1.0 - gauze * 0.34 * smoothstep(-0.3, 0.85, fh);
  float inkA = 0.0;
  if (vInk.x >= 0.0) {
    float brush = smoothstep(0.25, 0.75, paper) * (0.7 + 0.3 * grain);
    float edge = smoothstep(0.06, 0.16, vInk.x) * (1.0 - smoothstep(0.34, 0.52, vInk.x));
    inkA = max(edge, vInk.y) * (0.35 + 0.65 * brush) * uWash.w;
  }
  float a = max(fillA, inkA);
  vec3 inkC = vec3(0.16, 0.14, 0.13);
  vec3 c = a > 0.0 ? mix(col, inkC, inkA / a) : col;
  if (hid > 0.5) {
    // your own figure behind rock (Jan's call, R5.2): your side's colour at about a third, a brighter rim round each
    // part's edge
    float rim = vInk.x >= 0.0 ? smoothstep(0.02, 0.1, vInk.x) * (1.0 - smoothstep(0.22, 0.4, vInk.x)) : 0.0;
    float g = clamp(fillA * uGhost.a + rim * 0.5 * step(0.05, fillA) * vColor.a, 0.0, 1.0);
    gl_FragColor = vec4(uGhost.rgb * g, g);
    return;
  }
  gl_FragColor = vec4(c * a, a);
}`;

/** Floats a vertex: x, y, u, v, the region's rect, r, g, b, a, the normal and its sheen, the ink (edge, line), the
 *  folds (across, down, their direction, strength + 10 × gauze). */
const FLOATS = 22;
/** Floats a grid vertex in the scratch: x, y, u, v, r, g, b, a, nx, ny, nz, sheen, edge, line, fold ×4. */
export const GV = 18;
/** A normal's sheen that means unlit (a shadow, a smear: drawn in its colour as it is). */
export const UNLIT = -1;
/** An edge that means no ink. */
export const NO_INK = -1;

/** The wash's knobs: how far the light lifts to the paper, how cool the shade goes, the bloom, the ink. */
export const WASH = { lift: 0.12, cool: 0.8, bloom: 0.28, ink: 0 };

let atlasSource: TextureSource | null = null;
let program: GlProgram | null = null;
/** The garment sheets loaded so far, by outfit id, and the loads under way. */
/** The painted sheets loaded so far (garments and hair), by url, and the loads under way. */
const sheetSources = new Map<string, TextureSource>();
const sheetLoads = new Map<string, Promise<TextureSource>>();
function loadSheet(url: string): Promise<TextureSource> {
  let load = sheetLoads.get(url);
  if (!load) {
    load = Assets.load<Texture>(url).then((tex) => {
      tex.source.scaleMode = 'linear';
      sheetSources.set(url, tex.source);
      return tex.source;
    });
    sheetLoads.set(url, load);
  }
  return load;
}

function atlas(): TextureSource {
  if (atlasSource) return atlasSource;
  const canvas = drawAtlas();
  atlasSource = Texture.from(canvas).source;
  atlasSource.scaleMode = 'linear';
  return atlasSource;
}

const rects: [number, number, number, number][] = [];
for (let i = 0; i < GRID * GRID; i++) {
  const x = (i % GRID) / GRID;
  const y = Math.floor(i / GRID) / GRID;
  rects.push([x + INSET, y + INSET, 1 / GRID - 2 * INSET, 1 / GRID - 2 * INSET]);
}

/** The light from a direction on the ground (the figure's frame): a unit vector, z up off the ground. */
export function lightFrom(lx: number, ly: number): [number, number, number] {
  const d = Math.hypot(lx, ly) || 1;
  const x = (lx / d) * 0.7;
  const y = (ly / d) * 0.7;
  const z = 0.71;
  const n = Math.hypot(x, y, z);
  return [x / n, y / n, z / n];
}

/** An rgb in 0..1 from a hex colour. */
export const rgb = (c: number): [number, number, number] => [
  ((c >> 16) & 255) / 255,
  ((c >> 8) & 255) / 255,
  (c & 255) / 255,
];

/** One figure's mesh: parts are added bottom to top each frame, then uploaded as one draw. */
export class LitBatch {
  readonly mesh: Mesh<Geometry, Shader>;
  private geometry: Geometry;
  private vbuf: Buffer;
  private ibuf: Buffer;
  private data = new Float32Array(0);
  private cap = 0;
  private n = 0;
  private uniforms: UniformGroup;
  private shader: Shader;
  /** What this figure wears: its composed garment sheet's key and its hair sheet's url ('' none). */
  private worn = { uSheet: '', uHair: '' };
  /** A shared scratch of grid vertices (GV floats each). */
  private scratch = new Float32Array(GV * 64 * 16);

  constructor() {
    program ??= GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'rig-finish' });
    this.cap = 4096;
    this.data = new Float32Array(this.cap * FLOATS);
    this.vbuf = new Buffer({ data: this.data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    this.ibuf = new Buffer({
      data: seq(this.cap),
      usage: BufferUsage.INDEX | BufferUsage.COPY_DST,
    });
    const stride = FLOATS * 4;
    this.geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.vbuf, format: 'float32x2', stride, offset: 0 },
        aUV: { buffer: this.vbuf, format: 'float32x2', stride, offset: 8 },
        aRect: { buffer: this.vbuf, format: 'float32x4', stride, offset: 16 },
        aColor: { buffer: this.vbuf, format: 'float32x4', stride, offset: 32 },
        aNormal: { buffer: this.vbuf, format: 'float32x4', stride, offset: 48 },
        aInk: { buffer: this.vbuf, format: 'float32x2', stride, offset: 64 },
        aFold: { buffer: this.vbuf, format: 'float32x4', stride, offset: 72 },
      },
      indexBuffer: this.ibuf,
    });
    this.uniforms = new UniformGroup({
      uLight: { value: new Float32Array([-0.5, -0.5, 0.7]), type: 'vec3<f32>' },
      uPaper: { value: new Float32Array(rects[REGION.paper]!), type: 'vec4<f32>' },
      uWash: { value: new Float32Array(4), type: 'vec4<f32>' },
      uMe: { value: new Float32Array([NEVER, 0, 0, 0]), type: 'vec4<f32>' },
      uGhost: { value: new Float32Array([1, 1, 1, 0.35]), type: 'vec4<f32>' },
    });
    const shader = new Shader({
      glProgram: program,
      resources: {
        uTexture: atlas(),
        uSheet: Texture.WHITE.source,
        uHair: Texture.WHITE.source,
        finish: this.uniforms,
        uDepth: rockDepth().source,
        rock: rockDepth().uniforms,
      },
    });
    this.shader = shader;
    this.mesh = new Mesh({ geometry: this.geometry, shader });
    this.mesh.eventMode = 'none';
  }

  /** Wears the painted garments given, composed (and dyed) into this figure's own sheet; white until it's ready. */
  setWear(w: Wearing) {
    const key = JSON.stringify(Object.entries(w).sort(([a], [b]) => (a < b ? -1 : 1)));
    if (key === this.worn.uSheet) return;
    this.worn.uSheet = key;
    this.shader.resources.uSheet = Texture.WHITE.source;
    if (Object.keys(w).length === 0) return;
    void compose(key, w).then((src) => {
      if (this.worn.uSheet === key) this.shader.resources.uSheet = src;
    });
  }

  /** Wears a hair style's sheet. */
  setHair(style: string) {
    this.wear('uHair', HAIR_URLS[style] ?? '');
  }

  private wear(slot: 'uSheet' | 'uHair', url: string) {
    if (url === this.worn[slot]) return;
    this.worn[slot] = url;
    const loaded = url ? sheetSources.get(url) : undefined;
    this.shader.resources[slot] = loaded ?? Texture.WHITE.source;
    if (url && !loaded)
      void loadSheet(url).then((src) => {
        if (this.worn[slot] === url) this.shader.resources[slot] = src;
      });
  }

  /** Where the light comes from, in the figure's frame (and the wash's knobs with it). */
  setLight(l: [number, number, number]) {
    const u = this.uniforms.uniforms as { uLight: Float32Array; uWash: Float32Array };
    u.uLight[0] = l[0];
    u.uLight[1] = l[1];
    u.uLight[2] = l[2];
    u.uWash[0] = WASH.lift;
    u.uWash[1] = WASH.cool;
    u.uWash[2] = WASH.bloom;
    u.uWash[3] = WASH.ink;
    this.uniforms.update();
  }

  /**
   * R5.2: the figure's depth for the rock to hide it by (depth.ts): its y with its margin, the ground it stands on
   * with one, and the silhouette's colour where it is hidden, or none to hide it whole.
   */
  setDepth(y: number, floor: number, ghost: number | null) {
    const u = this.uniforms.uniforms as { uMe: Float32Array; uGhost: Float32Array };
    const on = ghost === null ? 0 : 1;
    if (u.uMe[0] === y && u.uMe[1] === floor && u.uMe[2] === on) return;
    u.uMe[0] = y;
    u.uMe[1] = floor;
    u.uMe[2] = on;
    if (ghost !== null) {
      u.uGhost[0] = ((ghost >> 16) & 255) / 255;
      u.uGhost[1] = ((ghost >> 8) & 255) / 255;
      u.uGhost[2] = (ghost & 255) / 255;
    }
    this.uniforms.update();
  }

  /** R5.3: the layers this frame's vertices came in (each from `at` on, lying at `key`), and a scratch to sort in. */
  private layers: { key: number; at: number }[] = [];
  private sorted = new Float32Array(0);

  begin() {
    this.n = 0;
    this.layers.length = 0;
    this.layers.push({ key: 0, at: 0 });
  }

  /**
   * R5.3: what is painted from here on lies at `key`: `end` draws the layers lowest first, and the ones at one key
   * in the order they were painted. So a part can be painted where its code stands and still lie under or over
   * another by which side of the figure the eye is on, inside the one mesh.
   */
  layer(key: number) {
    const last = this.layers[this.layers.length - 1];
    if (last && last.at === this.n) last.key = key;
    else if (!last || last.key !== key) this.layers.push({ key, at: this.n });
  }

  private order() {
    const L = this.layers;
    let inOrder = true;
    for (let i = 1; i < L.length; i++) if (L[i]!.key < L[i - 1]!.key) inOrder = false;
    if (inOrder) return;
    const spans = L.map((l, i) => ({
      key: l.key,
      at: l.at,
      to: i + 1 < L.length ? L[i + 1]!.at : this.n,
      i,
    }));
    spans.sort((a, b) => a.key - b.key || a.i - b.i);
    // (sorted into a second array of the same size, which then becomes the mesh's: one copy, not two)
    if (this.sorted.length !== this.data.length) this.sorted = new Float32Array(this.data.length);
    let k = 0;
    for (const sp of spans) {
      this.sorted.set(this.data.subarray(sp.at * FLOATS, sp.to * FLOATS), k);
      k += (sp.to - sp.at) * FLOATS;
    }
    const was = this.data;
    this.data = this.sorted;
    this.sorted = was;
    this.vbuf.data = this.data;
  }

  end() {
    this.order();
    this.mesh.visible = this.n > 0;
    this.geometry.indexCount = this.n;
    if (this.n > 0) this.vbuf.update(this.n * FLOATS * 4);
  }

  private room(need: number) {
    if (this.n + need <= this.cap) return;
    const cap = Math.max(this.cap * 2, this.n + need);
    const data = new Float32Array(cap * FLOATS);
    data.set(this.data.subarray(0, this.n * FLOATS));
    this.data = data;
    this.cap = cap;
    this.vbuf.data = data;
    this.ibuf.data = seq(cap);
  }

  /** One vertex from a grid's scratch (GV floats at o). */
  private vs(s: Float32Array, o: number, region: number) {
    this.room(1);
    const d = this.data;
    let k = this.n * FLOATS;
    const R =
      region >= HAIR_BASE
        ? hairRects[region - HAIR_BASE]!
        : region >= SHEET_BASE
          ? sheetRects[region - SHEET_BASE]!
          : rects[region]!;
    d[k++] = s[o]!;
    d[k++] = s[o + 1]!;
    d[k++] = s[o + 2]!;
    d[k++] = s[o + 3]!;
    d[k++] = R[0];
    d[k++] = R[1];
    d[k++] = R[2];
    d[k++] = R[3];
    for (let i = 4; i < GV; i++) d[k++] = s[o + i]!;
    this.n++;
  }

  /**
   * A grid of `cols` × `rows` vertices, filled by `fill(i, j, out, o)` (out[o..o+GV-1]: x, y, u, v, r, g, b, a,
   * nx, ny, nz, sheen, edge, line, fold ×4), drawn as quads. A closed ring repeats its first column at the end.
   */
  grid(
    cols: number,
    rows: number,
    region: number,
    fill: (i: number, j: number, out: Float32Array, o: number) => void,
  ) {
    const need = cols * rows * GV;
    if (this.scratch.length < need) this.scratch = new Float32Array(need);
    const s = this.scratch;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) fill(i, j, s, (j * cols + i) * GV);
    const put = (i: number, j: number) => this.vs(s, (j * cols + i) * GV, region);
    this.room((cols - 1) * (rows - 1) * 6);
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        put(i, j);
        put(i + 1, j);
        put(i + 1, j + 1);
        put(i, j);
        put(i + 1, j + 1);
        put(i, j + 1);
      }
  }

  /** A soft round blob (a shadow, an occlusion, a glow), centre alpha `a` fading to nothing at its edge. */
  blob(x: number, y: number, rx: number, ry: number, rot: number, col: number, a: number) {
    const [r, g, b] = rgb(col);
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const p = (u: number, w: number) => {
      const dx = (u - 0.5) * 2 * rx;
      const dy = (w - 0.5) * 2 * ry;
      return [x + dx * c - dy * s, y + dx * s + dy * c] as const;
    };
    const quad: [number, number][] = [
      [0, 0],
      [0.999, 0],
      [0.999, 0.999],
      [0, 0],
      [0.999, 0.999],
      [0, 0.999],
    ];
    const tmp = new Float32Array(GV);
    for (const [u, w] of quad) {
      const [px, py] = p(u, w);
      tmp.set([px, py, u, w, r, g, b, a, 0, 0, 1, UNLIT, NO_INK, 0, 0, 0, 0, 0]);
      this.vs(tmp, 0, REGION.soft);
    }
  }
}

function seq(n: number) {
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  return idx;
}

// ── the atlas, made in code (each tile tileable; greys the vertex colour tints) ──

/** A wrapping value noise on a `cells`-wide grid over the tile, smooth (for the cloth's unevenness). */
function noise(rand: () => number, cells: number) {
  const g: number[] = [];
  for (let i = 0; i < cells * cells; i++) g.push(rand());
  const at = (x: number, y: number) =>
    g[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)]!;
  return (px: number, py: number) => {
    const fx = (px / TILE) * cells;
    const fy = (py / TILE) * cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

function drawAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(0x5eed4a2);
  const tile = (region: Region, paint: (c: CanvasRenderingContext2D) => void) => {
    const x = (region % GRID) * TILE;
    const y = Math.floor(region / GRID) * TILE;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, TILE, TILE);
    ctx.clip();
    paint(ctx);
    ctx.restore();
  };
  /** Paints per pixel: f returns a grey (0..1) and an alpha. */
  const pixels = (region: Region, f: (x: number, y: number) => [number, number]) => {
    const img = ctx.createImageData(TILE, TILE);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const [v, a] = f(x, y);
        const o = (y * TILE + x) * 4;
        const g = Math.max(0, Math.min(255, Math.round(v * 255)));
        img.data[o] = g;
        img.data[o + 1] = g;
        img.data[o + 2] = g;
        img.data[o + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
      }
    ctx.putImageData(img, (region % GRID) * TILE, Math.floor(region / GRID) * TILE);
  };
  const TAU = Math.PI * 2;

  tile(REGION.flat, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, TILE, TILE);
  });
  {
    // the soft blob: a smooth falloff, round
    pixels(REGION.soft, (x, y) => {
      const d = Math.hypot(x - TILE / 2 + 0.5, y - TILE / 2 + 0.5) / (TILE / 2);
      const a = d >= 1 ? 0 : Math.pow(1 - d * d, 1.8);
      return [1, a];
    });
  }
  {
    // silk: a fine weave, soft unevenness, and long sheen bands (its u runs round the robe, its v down to the hem)
    const n1 = noise(rand, 8);
    const n2 = noise(rand, 32);
    pixels(REGION.silk, (x, y) => {
      const weave =
        0.012 * Math.sin((x / TILE) * TAU * 64) + 0.012 * Math.sin((y / TILE) * TAU * 96);
      // no sheen bands (they fanned like an umbrella's ribs): a soft, uneven wash, as silk painted
      return [0.92 + weave * 0.6 + 0.07 * (n1(x, y) - 0.5) + 0.03 * (n2(x, y) - 0.5), 1];
    });
  }
  {
    // brocade: silk with a tonal woven pattern of small cloud roundels
    const n1 = noise(rand, 8);
    pixels(REGION.brocade, (x, y) => {
      const cx = ((x % 64) + 64) % 64;
      const cy = (((y + (Math.floor(x / 64) % 2) * 32) % 64) + 64) % 64;
      const d = Math.hypot(cx - 32, cy - 32);
      const ring =
        Math.exp(-Math.pow((d - 14) / 2.2, 2)) + 0.6 * Math.exp(-Math.pow((d - 7) / 1.8, 2));
      const weave = 0.015 * Math.sin((x / TILE) * TAU * 80) * Math.sin((y / TILE) * TAU * 80);
      return [0.86 + 0.09 * ring + weave + 0.06 * (n1(x, y) - 0.5), 1];
    });
  }
  {
    // hemp: a coarse, uneven weave
    const n1 = noise(rand, 16);
    const n2 = noise(rand, 64);
    pixels(REGION.hemp, (x, y) => {
      const wx = Math.sin((x / TILE) * TAU * 40);
      const wy = Math.sin((y / TILE) * TAU * 40);
      const weave = 0.05 * (wx > 0 === wy > 0 ? wx * wx : -wy * wy);
      return [0.84 + weave + 0.1 * (n1(x, y) - 0.5) + 0.08 * (n2(x, y) - 0.5), 1];
    });
  }
  {
    // a kasaya's patchwork: field patches stitched in rows, each a little lighter or darker
    const n1 = noise(rand, 16);
    const shades: number[] = [];
    for (let i = 0; i < 16; i++) shades.push(0.8 + rand() * 0.16);
    pixels(REGION.kasaya, (x, y) => {
      const px = Math.floor(x / 64);
      const py = Math.floor(y / 64);
      const sx = x % 64;
      const sy = y % 64;
      const seam = Math.min(sx, 64 - sx, sy, 64 - sy);
      const seamDark = seam < 2.5 ? 0.62 : seam < 4 ? 0.85 : 1;
      return [(shades[(py * 4 + px) % 16]! + 0.06 * (n1(x, y) - 0.5)) * seamDark, 1];
    });
  }
  tile(REGION.embroidery, (c) => {
    // gold thread worked in line (Jan's target: cloud scrolls outlined in gold at the robe's lower corners, the cloth
    // showing through, and long swirls running off them along the hem). Tiles along u; v runs down to the hem.
    const thread = (draw: () => void, w: number) => {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.save();
      c.translate(0.8, 1.2);
      draw();
      c.lineWidth = w + 1.6;
      c.strokeStyle = 'rgba(40,30,20,0.45)';
      c.stroke();
      c.restore();
      draw();
      c.lineWidth = w;
      c.strokeStyle = 'rgba(230,230,230,1)';
      c.stroke();
      c.save();
      c.translate(-0.5, -0.7);
      draw();
      c.lineWidth = w * 0.35;
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.stroke();
      c.restore();
    };
    /** A cloud scroll: lobes each curling into a spiral, and a tail sweeping off. */
    const scroll = (x: number, y: number, s: number, flip: number) => {
      c.beginPath();
      const lobes: [number, number, number][] = [
        [-22, 6, 12],
        [0, -8, 16],
        [24, 2, 13],
      ];
      for (const [dx, dy, r] of lobes) {
        const cx = x + dx * s * flip;
        const cy = y + dy * s;
        // the lobe's rim, then its curl spiralling in
        c.moveTo(cx - r * s, cy + r * 0.4 * s);
        c.arc(cx, cy, r * s, Math.PI * 0.85, Math.PI * 2.15);
        for (let k = 0; k < 14; k++) {
          const t = k / 13;
          const a = Math.PI * 2.15 + t * Math.PI * 1.7;
          const rr = r * s * (1 - 0.65 * t);
          c.lineTo(cx + Math.cos(a) * rr * 0.9, cy + Math.sin(a) * rr * 0.9);
        }
      }
      // the base line under the lobes, and the tail sweeping off along the hem
      c.moveTo(x - 36 * s * flip, y + 14 * s);
      c.bezierCurveTo(
        x - 10 * s * flip,
        y + 22 * s,
        x + 20 * s * flip,
        y + 20 * s,
        x + 40 * s * flip,
        y + 12 * s,
      );
      c.moveTo(x + 36 * s * flip, y + 14 * s);
      c.bezierCurveTo(
        x + 70 * s * flip,
        y + 26 * s,
        x + 110 * s * flip,
        y + 30 * s,
        x + 150 * s * flip,
        y + 22 * s,
      );
      c.moveTo(x + 40 * s * flip, y + 20 * s);
      c.bezierCurveTo(
        x + 80 * s * flip,
        y + 34 * s,
        x + 120 * s * flip,
        y + 38 * s,
        x + 170 * s * flip,
        y + 34 * s,
      );
    };
    for (const dx of [-TILE, 0, TILE]) {
      thread(() => scroll(60 + dx, 150, 1.6, 1), 3.2);
      thread(() => scroll(205 + dx, 205, 0.9, -1), 2.6);
    }
  });
  {
    // hair: strands along v, each column its own shade, a little wave
    const cols: number[] = [];
    for (let i = 0; i < TILE; i++) cols.push(rand());
    const n1 = noise(rand, 8);
    pixels(REGION.hair, (x, y) => {
      const wx = (x + 3 * Math.sin((y / TILE) * TAU * 2 + x * 0.05) + TILE) % TILE;
      const i = Math.floor(wx);
      const a = cols[i]!;
      const b = cols[(i + 1) % TILE]!;
      const strand = a + (b - a) * (wx - i);
      return [0.55 + 0.4 * strand * (0.7 + 0.6 * n1(x, y)), 1];
    });
  }
  {
    // straw, read polar on the hat (u round the brim, v out from the peak): split-bamboo spokes and woven rings
    const cols: number[] = [];
    for (let i = 0; i < 64; i++) cols.push(rand());
    const n1 = noise(rand, 32);
    pixels(REGION.straw, (x, y) => {
      const sp = (x / TILE) * 64;
      const i = Math.floor(sp);
      const f = sp - i;
      const spoke = 0.75 + 0.2 * cols[i % 64]! - 0.25 * Math.pow(Math.abs(f - 0.5) * 2, 6);
      const ring = (y / TILE) * 16;
      const rf = ring - Math.floor(ring);
      const weave = rf < 0.12 ? 0.72 : Math.floor(ring) % 2 === i % 2 ? 1.0 : 0.9;
      return [spoke * weave * (0.92 + 0.16 * n1(x, y)), 1];
    });
  }
  {
    // a fine fret for the narrow edges (a collar, a cuff's lining)
    pixels(REGION.fret, (x, y) => {
      const k = Math.floor(x / 16) % 2;
      const yy = y % 32;
      const on = yy < 3 || yy > 28 || (k === 0 ? x % 16 < 3 : yy > 14 && yy < 18);
      return [on ? 1 : 0.78, 1];
    });
  }
  {
    // paper: a soft, blotchy value noise and a fine tooth, for the wash's grain and the brush's breaks
    const n1 = noise(rand, 6);
    const n2 = noise(rand, 24);
    const n3 = noise(rand, 96);
    pixels(REGION.paper, (x, y) => [0.5 * n1(x, y) + 0.32 * n2(x, y) + 0.18 * n3(x, y), 1]);
  }
  return canvas;
}
