// The Studio's stand-in for Starsector's engine, on PixiJS 8 (plan.md, R1). The mod's Technique Studio
// (jlaxionships docs/atlas/studio.js) draws every look against GL11 immediate mode, sprites with additive and
// normal blend, and the engine's particles; the looks here are that code brought over close to line for line,
// so this file stands in for the same calls: Color, GL11 (glBegin / glColor4f / glVertex2f / glEnd, blend
// funcs, GL_TEXTURE_2D on and off), SpriteAPI (renderAtCenter), addHitParticle and its kin, and the camera
// kick (Studio.shake).
//
// Everything drawn in a frame goes into one batch: runs of the same blend share one mesh, all on one texture
// atlas, so a frame is a few draw calls. The vertex arrays, meshes and particles are pooled: drawing a frame
// creates nothing once the pools have grown to the fight's size.
//
// Units are the mod's (u): a cultivator's radius is 10 u there and 0.45 m here, so U = 22.2 u a metre. The
// looks' container is scaled by 1 / U inside the fight's world (metres).
import {
  Buffer,
  BufferUsage,
  Container,
  Geometry,
  GlProgram,
  Mesh,
  Shader,
  Texture,
  type TextureSource,
} from 'pixi.js';
import glowPng from './img/glow.png';
import runeRingPng from './img/rune_ring.png';
import iceShardPng from './img/ice_shard.png';
import { NEVER, ROCK_FRAG, ROCK_VERT, rockDepth } from '../depth.ts';

/** The mod's units in a metre: its cultivator's 10 u radius over ours of 0.45 m. */
export const U = 10 / 0.45;

// ── java.awt.Color ─────────────────────────────────────────────────────────────────────────────────────────────
export class Color {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
  constructor(r: number, g: number, b: number, a = 255) {
    const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    this.r = c(r);
    this.g = c(g);
    this.b = c(b);
    this.a = c(a);
  }
  getRed() {
    return this.r;
  }
  getGreen() {
    return this.g;
  }
  getBlue() {
    return this.b;
  }
  getAlpha() {
    return this.a;
  }
  static readonly WHITE = new Color(255, 255, 255);
}

// ── The texture atlas: the mod's sprites and the Studio's engine textures ──────────────────────────────────────
export type Region =
  'white' | 'glow' | 'hit' | 'smooth' | 'smoke' | 'nebula' | 'rune_ring' | 'ice_shard';
/** [x, y, w, h] of each region on the 512 × 256 atlas. */
const REGIONS: Record<Region, [number, number, number, number]> = {
  white: [0, 0, 4, 4],
  glow: [8, 0, 32, 32],
  hit: [48, 0, 64, 64],
  smooth: [120, 0, 64, 64],
  smoke: [192, 0, 64, 64],
  nebula: [264, 0, 128, 128],
  rune_ring: [400, 0, 64, 64],
  ice_shard: [472, 0, 8, 20],
};
const ATLAS_W = 512;
const ATLAS_H = 256;
/** Each region's UVs: u0, v0 (its bottom row: local −y), u1, v1 (its top row). */
const UV: Record<Region, [number, number, number, number]> = {} as never;
for (const k of Object.keys(REGIONS) as Region[]) {
  const [x, y, w, h] = REGIONS[k];
  // Half a texel in, so linear filtering never bleeds a neighbour.
  UV[k] = [
    (x + 0.5) / ATLAS_W,
    (y + h - 0.5) / ATLAS_H,
    (x + w - 0.5) / ATLAS_W,
    (y + 0.5) / ATLAS_H,
  ];
}
const WHITE_U = (REGIONS.white[0] + 2) / ATLAS_W;
const WHITE_V = (REGIONS.white[1] + 2) / ATLAS_H;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

/** Each region's UVs on the atlas (u0, v0 its bottom row, u1, v1 its top row): for the converter (vfx/looks3d.ts). */
export function regionUV(reg: Region): readonly [number, number, number, number] {
  return UV[reg];
}

let atlasOnce: Promise<HTMLCanvasElement> | null = null;
/** The atlas, drawn once and shared (the 2D batches and the converter). */
export function atlas(): Promise<HTMLCanvasElement> {
  return (atlasOnce ??= drawAtlas());
}

/** The Studio's engine textures (makeEngineTextures) and the mod's three sprites, drawn on one canvas. */
async function drawAtlas(): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = ATLAS_W;
  c.height = ATLAS_H;
  const g = c.getContext('2d')!;
  const at = (k: Region, fn: (s: number) => void) => {
    const [x, y, w, h] = REGIONS[k];
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    fn(w);
    g.restore();
  };
  const radial = (stops: [number, number][]) => (s: number) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    for (const [o, a] of stops) gr.addColorStop(o, `rgba(255,255,255,${a})`);
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
  };
  const puff = (n: number, seed: number) => (s: number) => {
    let st = seed;
    const r = () => {
      st = (st * 16807) % 2147483647;
      return st / 2147483647;
    };
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = r() * s * 0.22;
      const rad = s * (0.12 + r() * 0.2);
      const x = s / 2 + Math.cos(a) * d;
      const y = s / 2 + Math.sin(a) * d;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,0.35)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
    }
  };
  at('white', (s) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, s, s);
  });
  at(
    'hit',
    radial([
      [0, 1],
      [0.12, 0.95],
      [0.3, 0.45],
      [0.6, 0.12],
      [1, 0],
    ]),
  );
  at(
    'smooth',
    radial([
      [0, 1],
      [0.25, 0.8],
      [0.55, 0.35],
      [0.8, 0.08],
      [1, 0],
    ]),
  );
  at('smoke', puff(14, 7));
  at('nebula', puff(22, 11));
  const [glow, ring, shard] = await Promise.all([
    loadImage(glowPng),
    loadImage(runeRingPng),
    loadImage(iceShardPng),
  ]);
  for (const [k, img] of [
    ['glow', glow],
    ['rune_ring', ring],
    ['ice_shard', shard],
  ] as const) {
    const [x, y] = REGIONS[k];
    g.drawImage(img, x, y);
  }
  return c;
}

// ── The batch ──────────────────────────────────────────────────────────────────────────────────────────────────
const FLOATS = 11; // x, y, u, v, r, g, b, a, additive, depth (y, floor)
const VERTEX = `
in vec2 aPosition;
in vec2 aUV;
in vec4 aColor;
in float aAdd;
in vec2 aDepth;
out vec2 vUV;
out vec4 vColor;
out float vAdd;
out vec2 vDepth;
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
  vColor = vec4(aColor.rgb, aColor.a * uColor.a);
  vAdd = aAdd;
  vDepth = aDepth;
  vRockUV = rockUV(aPosition);
}`;
// Straight colour in the vertex, a premultiplied texture: out comes premultiplied light under Pixi's normal
// blend (one, one − src alpha). Additive light (GL's src alpha, one) is the same light with its alpha written
// as nothing, so it adds onto what is there and covers none of it: both blends in one mesh, in draw order.
const FRAGMENT = `
in vec2 vUV;
in vec4 vColor;
in float vAdd;
in vec2 vDepth;
in vec2 vRockUV;
uniform sampler2D uTexture;
${ROCK_FRAG}
void main() {
  // (faded out along rock's edge, not cut: depth.ts rockHides)
  float shown = 1.0 - rockHides(vRockUV, vDepth);
  if (shown < 0.001) discard;
  vec4 t = texture(uTexture, vUV);
  gl_FragColor = vec4(t.rgb * vColor.rgb * vColor.a, t.a * vColor.a * (1.0 - vAdd)) * shown;
}`;

/**
 * Where the batch's own drawing goes instead, while it is set (R5.11b's converter, vfx/looks3d.ts): every sprite
 * quad and GL11 primitive, so whatever a look or the scene draws on the 2D layer is drawn in the 3D scene.
 */
export interface RawSink {
  /** Batch.quad's quad: region, centre, size, turn (degrees), straight colour 0..1, alpha, additive. */
  quad(reg: Region, x: number, y: number, w: number, h: number, deg: number, r: number, g: number, b: number, a: number, add: boolean): void;
  /** A GL11 primitive just ended: n vertices of (x, y, r, g, b, a) in p, its mode, additive. */
  prim(p: Float32Array, n: number, mode: number, add: boolean): void;
}
export const RAW: { to: RawSink | null } = { to: null };

/** GL state the looks set, as the Studio's GL object keeps it. */
const GL = {
  texOn: true,
  add: false,
  r: 1,
  g: 1,
  b: 1,
  a: 1,
  begun: -1,
  /** The primitive being built: x, y, r, g, b, a per vertex. */
  prim: new Float32Array(6 * 1024),
  primN: 0,
};

/**
 * R5.2: what the looks are hidden behind (depth.ts). The scene marks, each frame, where every fighter and shot is
 * drawn (u), how far round it its look reaches, its y (with its margin) and the ground it stands over; each piece
 * of a look takes the depth of the nearest mark it falls within, and a piece near none is never hidden.
 */
const anchors = { n: 0, a: new Float32Array(6 * 64), v: 0 };
/** 2026-12-11, close-up fights: `&lod=0` turns this file's savings off (the marks' grid, the particles' budget), to
 *  compare. */
const LOD = typeof location === 'undefined' || new URLSearchParams(location.search).get('lod') !== '0';
/**
 * 2026-12-11: the marks bucketed on a grid, so a piece of a look asks only the marks near it. Every quad and every
 * triangle of a ring or a column asked every mark (each fighter and each shot): a brawl's thousands of pieces times its
 * dozens of marks, each frame. The grid's cell is the widest mark's reach, a mark is listed in every cell its reach
 * touches, in the order it was marked, so a piece finds the same mark it did (the nearest, the first on a tie).
 */
const grid = { v: -1, cell: 1, x0: 0, y0: 0, cols: 0, rows: 0, start: new Int32Array(1), list: new Int32Array(0) };
/** Fewer marks than this are asked one by one (the grid costs more than it saves). */
const GRID_FROM = 32;
function buildGrid() {
  const a = anchors.a;
  const n = anchors.n;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let widest = 0;
  for (let i = 0, o = 0; i < n; i++, o += 6) {
    const r = 1 / Math.sqrt(a[o + 2]!);
    if (!(r >= 0) || r === Infinity) {
      // (a mark of no edge reaches everything: asked one by one, as before)
      grid.v = anchors.v;
      grid.cols = -1;
      return;
    }
    x0 = Math.min(x0, a[o]! - r);
    y0 = Math.min(y0, a[o + 1]! - r);
    x1 = Math.max(x1, a[o]! + r);
    y1 = Math.max(y1, a[o + 1]! + r);
    widest = Math.max(widest, r);
  }
  grid.v = anchors.v;
  if (!(x1 >= x0)) {
    grid.cols = grid.rows = 0;
    return;
  }
  let cell = Math.max(widest, 1e-3);
  // (at most 64 × 64 cells: marks spread over the whole arena share bigger ones)
  cell = Math.max(cell, (x1 - x0) / 64, (y1 - y0) / 64);
  const cols = Math.floor((x1 - x0) / cell) + 1;
  const rows = Math.floor((y1 - y0) / cell) + 1;
  Object.assign(grid, { cell, x0, y0, cols, rows });
  if (grid.start.length < cols * rows + 1) grid.start = new Int32Array(cols * rows + 1);
  const start = grid.start;
  start.fill(0, 0, cols * rows + 1);
  const span = (i: number, put: (c: number) => void) => {
    const o = i * 6;
    const r = 1 / Math.sqrt(a[o + 2]!);
    if (!(r >= 0) || r === Infinity) return;
    const ca = Math.floor((a[o]! - r - x0) / cell);
    const cb = Math.min(cols - 1, Math.floor((a[o]! + r - x0) / cell));
    const ra = Math.floor((a[o + 1]! - r - y0) / cell);
    const rb = Math.min(rows - 1, Math.floor((a[o + 1]! + r - y0) / cell));
    for (let row = Math.max(0, ra); row <= rb; row++) for (let col = Math.max(0, ca); col <= cb; col++) put(row * cols + col);
  };
  for (let i = 0; i < n; i++) span(i, (c) => start[c + 1]!++);
  for (let c = 0; c < cols * rows; c++) start[c + 1]! += start[c]!;
  if (grid.list.length < start[cols * rows]!) grid.list = new Int32Array(start[cols * rows]! * 2);
  const fill = start.slice(0, cols * rows);
  for (let i = 0; i < n; i++) span(i, (c) => (grid.list[fill[c]!++] = i));
}
/**
 * Volume under a tilted view (Jan: "make projectiles look 3d and have depth"). The looks' layers lie in the ground's
 * plane, squashed on y by the tilt, which is right for a ring on the ground and wrong for anything with a body: a
 * ball of fire is as tall as it is wide from any angle. `k` is how much the tilt squashes (1 / cos tilt; 1 from
 * straight above), set by the scene each frame. A glow, a spark or a puff of smoke is drawn round, about its own
 * middle; a long sprite keeps its length along the ground and gets its whole width back; and what a look draws by
 * hand round a shot marked as standing (DEPTH.add) is stood up about the shot's middle. Off: everything flat.
 */
export const STAND = {
  on: true,
  k: 1,
  /** tan(tilt): how far up the layer's y a metre of height is drawn; and the figures' scale on screen. */
  lean: 0,
  fig: 1,
};
/** The sprites that lie on the ground whatever the view (a rune circle), so never stood up. */
const FLAT = new Set<Region>(['white', 'rune_ring']);
export const DEPTH = {
  clear() {
    anchors.n = 0;
    anchors.v++;
  },
  /** A mark at (x, y) u, reaching `reach` u round it, its y `depthY` m (its margin added), over ground `floor` m. */
  add(x: number, y: number, reach: number, depthY: number, floor: number, stands = false) {
    if ((anchors.n + 1) * 6 > anchors.a.length) {
      const bigger = new Float32Array(anchors.a.length * 2);
      bigger.set(anchors.a);
      anchors.a = bigger;
    }
    const o = anchors.n++ * 6;
    anchors.v++;
    const a = anchors.a;
    a[o] = x;
    a[o + 1] = y;
    a[o + 2] = 1 / (reach * reach);
    a[o + 3] = depthY;
    a[o + 4] = floor;
    a[o + 5] = stands ? 1 : 0;
  },
};

/** Everything a frame draws, in order, as one mesh: one draw call whatever the looks ask for. */
export class Batch {
  readonly container = new Container();
  private mesh: Mesh<Geometry, Shader> | null = null;
  private geometry: Geometry | null = null;
  private vbuf: Buffer | null = null;
  private ibuf: Buffer | null = null;
  private data = new Float32Array(0);
  private cap = 0;
  private n = 0;
  private program: GlProgram;
  private source: TextureSource | null = null;
  /** The depth the next vertices take (DEPTH). */
  private dy = NEVER;
  private dz = 0;
  /** The mark those came from, when it stands (STAND): its middle and 1 / its reach squared; else none (sr 0). */
  private sx = 0;
  private sy = 0;
  private sr = 0;

  constructor() {
    this.program = GlProgram.from({
      vertex: VERTEX,
      fragment: FRAGMENT,
      name: 'jlax-studio-batch',
    });
    this.container.eventMode = 'none';
  }

  async load() {
    const canvas = await atlas();
    this.source = Texture.from(canvas).source;
    this.source.scaleMode = 'linear';
    this.make(16384);
  }

  get ready() {
    return this.source !== null;
  }

  /** Vertices drawn last frame (for the readout). */
  get vertices() {
    return this.n;
  }

  private make(cap: number) {
    this.cap = cap;
    this.data = new Float32Array(cap * FLOATS);
    const idx = new Uint32Array(cap);
    for (let i = 0; i < cap; i++) idx[i] = i;
    this.vbuf = new Buffer({ data: this.data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    this.ibuf = new Buffer({ data: idx, usage: BufferUsage.INDEX | BufferUsage.COPY_DST });
    const stride = FLOATS * 4;
    this.geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.vbuf, format: 'float32x2', stride, offset: 0 },
        aUV: { buffer: this.vbuf, format: 'float32x2', stride, offset: 8 },
        aColor: { buffer: this.vbuf, format: 'float32x4', stride, offset: 16 },
        aAdd: { buffer: this.vbuf, format: 'float32', stride, offset: 32 },
        aDepth: { buffer: this.vbuf, format: 'float32x2', stride, offset: 36 },
      },
      indexBuffer: this.ibuf,
    });
    const rock = rockDepth();
    const shader = new Shader({
      glProgram: this.program,
      resources: { uTexture: this.source!, uDepth: rock.source, rock: rock.uniforms },
    });
    this.mesh = new Mesh({ geometry: this.geometry, shader });
    this.mesh.eventMode = 'none';
    this.mesh.blendMode = 'normal';
    this.container.addChild(this.mesh);
  }

  /** Starts a frame. */
  begin() {
    this.n = 0;
  }

  /** Ends a frame: uploads what was drawn. */
  end() {
    if (!this.mesh) return;
    this.mesh.visible = this.n > 0;
    this.geometry!.indexCount = this.n;
    if (this.n > 0) this.vbuf!.update(this.n * FLOATS * 4);
  }

  /** Room for `need` more vertices (it grows, rarely: a size the fight's busiest moment asks for). */
  private room(need: number) {
    if (this.n + need <= this.cap) return;
    const cap = Math.max(this.cap * 2, this.n + need);
    const data = new Float32Array(cap * FLOATS);
    data.set(this.data.subarray(0, this.n * FLOATS));
    const idx = new Uint32Array(cap);
    for (let i = 0; i < cap; i++) idx[i] = i;
    this.data = data;
    this.cap = cap;
    this.vbuf!.data = data;
    this.ibuf!.data = idx;
  }

  /** One vertex (its room already made). */
  private put(
    x: number,
    y: number,
    u: number,
    v: number,
    r: number,
    g: number,
    b: number,
    a: number,
    add: number,
  ) {
    const d = this.data;
    let o = this.n * FLOATS;
    d[o++] = x;
    d[o++] = y;
    d[o++] = u;
    d[o++] = v;
    d[o++] = r;
    d[o++] = g;
    d[o++] = b;
    d[o++] = a;
    d[o++] = add;
    d[o++] = this.dy;
    d[o] = this.dz;
    this.n++;
  }

  /** Takes the depth of the nearest mark (DEPTH) the point (x, y) u falls within, else none. */
  private depthAt(x: number, y: number) {
    const a = anchors.a;
    let best = 1;
    this.dy = NEVER;
    this.dz = 0;
    this.sr = 0;
    if (LOD && anchors.n >= GRID_FROM) {
      if (grid.v !== anchors.v) buildGrid();
    }
    if (LOD && anchors.n >= GRID_FROM && grid.cols >= 0) {
      const col = Math.floor((x - grid.x0) / grid.cell);
      const row = Math.floor((y - grid.y0) / grid.cell);
      if (!(col >= 0 && col < grid.cols && row >= 0 && row < grid.rows)) return;
      const c = row * grid.cols + col;
      for (let j = grid.start[c]!, end = grid.start[c + 1]!; j < end; j++) {
        const o = grid.list[j]! * 6;
        const d = ((x - a[o]!) ** 2 + (y - a[o + 1]!) ** 2) * a[o + 2]!;
        if (d < best) {
          best = d;
          this.dy = a[o + 3]!;
          this.dz = a[o + 4]!;
          this.sx = a[o]!;
          this.sy = a[o + 1]!;
          this.sr = a[o + 5]! ? a[o + 2]! : 0;
        }
      }
      return;
    }
    for (let i = 0, o = 0; i < anchors.n; i++, o += 6) {
      const d = ((x - a[o]!) ** 2 + (y - a[o + 1]!) ** 2) * a[o + 2]!;
      if (d < best) {
        best = d;
        this.dy = a[o + 3]!;
        this.dz = a[o + 4]!;
        this.sx = a[o]!;
        this.sy = a[o + 1]!;
        this.sr = a[o + 5]! ? a[o + 2]! : 0;
      }
    }
  }

  /** A quad of region `reg`, centre (x, y), size w × h, turned `deg` degrees, local −y at the image's bottom. */
  quad(
    reg: Region,
    x: number,
    y: number,
    w: number,
    h: number,
    deg: number,
    r: number,
    g: number,
    b: number,
    a: number,
    add: boolean,
  ) {
    if (a <= 0.002) return;
    if (RAW.to) return RAW.to.quad(reg, x, y, w, h, deg, r, g, b, a, add);
    this.room(6);
    const A = add ? 1 : 0;
    const [u0, v0, u1, v1] = UV[reg];
    const rad = (deg * Math.PI) / 180;
    const cs = Math.cos(rad);
    const sn = Math.sin(rad);
    const hx = w / 2;
    const hy = h / 2;
    // the quad's two axes, along its width (u) and its height (v)
    let ux = cs;
    let uy = sn;
    let vx = -sn;
    let vy = cs;
    const k = STAND.on ? STAND.k : 1;
    if (k > 1.001 && !FLAT.has(reg)) {
      if (w > h * 1.5 || h > w * 1.5) {
        // long: its length stays along the ground; its width is set square to that on the screen, whole
        const wide = w > h;
        const lx = wide ? ux : vx;
        const ly = wide ? uy : vy;
        const m = Math.hypot(lx, ly / k) || 1;
        let px = -ly / k / m;
        let py = (lx * k) / m;
        if (px * (wide ? vx : ux) + py * (wide ? vy : uy) < 0) {
          px = -px;
          py = -py;
        }
        if (wide) {
          vx = px;
          vy = py;
        } else {
          ux = px;
          uy = py;
        }
      } else {
        uy *= k;
        vy *= k;
      }
    }
    // corners: A (−hx, −hy), B (hx, −hy), C (hx, hy), D (−hx, hy)
    const ax = x - hx * ux - hy * vx;
    const ay = y - hx * uy - hy * vy;
    const bx = x + hx * ux - hy * vx;
    const by = y + hx * uy - hy * vy;
    const cx = x + hx * ux + hy * vx;
    const cy = y + hx * uy + hy * vy;
    const dx = x - hx * ux + hy * vx;
    const dy = y - hx * uy + hy * vy;
    this.depthAt(x, y);
    this.put(ax, ay, u0, v0, r, g, b, a, A);
    this.put(bx, by, u1, v0, r, g, b, a, A);
    this.put(cx, cy, u1, v1, r, g, b, a, A);
    this.put(ax, ay, u0, v0, r, g, b, a, A);
    this.put(cx, cy, u1, v1, r, g, b, a, A);
    this.put(dx, dy, u0, v1, r, g, b, a, A);
  }

  /** The GL primitive just ended, as triangles of untextured colour (the looks' GL11 calls). */
  flushPrim(mode: number) {
    const p = GL.prim;
    const n = GL.primN;
    let tris = 0;
    if (mode === GL_TRIANGLES) tris = Math.floor(n / 3);
    else if (mode === GL_QUADS) tris = Math.floor(n / 4) * 2;
    else if (
      mode === GL_TRIANGLE_STRIP ||
      mode === GL_QUAD_STRIP ||
      mode === GL_TRIANGLE_FAN ||
      mode === GL_POLYGON
    )
      tris = Math.max(0, n - 2);
    if (tris === 0) return;
    this.room(tris * 3);
    const A = GL.add ? 1 : 0;
    const k = STAND.on ? STAND.k : 1;
    const v = (i: number) => {
      const o = i * 6;
      const x = p[o]!;
      let y = p[o + 1]!;
      if (this.sr > 0 && k > 1.001) {
        // stood up about its shot's middle, easing off toward the mark's edge so a trail leaving it doesn't kink
        const d = ((x - this.sx) ** 2 + (y - this.sy) ** 2) * this.sr;
        if (d < 1) y = this.sy + (y - this.sy) * (1 + (k - 1) * Math.min(1, (1 - d) * 2));
      }
      this.put(x, y, WHITE_U, WHITE_V, p[o + 2]!, p[o + 3]!, p[o + 4]!, p[o + 5]!, A);
    };
    const tri = (a: number, b: number, c: number) => {
      this.depthAt((p[a * 6]! + p[b * 6]! + p[c * 6]!) / 3, (p[a * 6 + 1]! + p[b * 6 + 1]! + p[c * 6 + 1]!) / 3);
      v(a);
      v(b);
      v(c);
    };
    if (mode === GL_TRIANGLES) for (let i = 0; i + 2 < n; i += 3) tri(i, i + 1, i + 2);
    else if (mode === GL_QUADS)
      for (let i = 0; i + 3 < n; i += 4) {
        tri(i, i + 1, i + 2);
        tri(i, i + 2, i + 3);
      }
    else if (mode === GL_TRIANGLE_FAN || mode === GL_POLYGON)
      for (let i = 1; i + 1 < n; i++) tri(0, i, i + 1);
    else for (let i = 0; i + 2 < n; i++) tri(i, i + 1, i + 2);
  }
}

/** The batch the GL11 and sprite calls draw into this frame (one screen draws at a time). */
let active: Batch | null = null;
export function drawInto(b: Batch | null) {
  active = b;
}

// ── GL11 ───────────────────────────────────────────────────────────────────────────────────────────────────────
const GL_TRIANGLES = 4;
const GL_TRIANGLE_STRIP = 5;
const GL_TRIANGLE_FAN = 6;
const GL_QUADS = 7;
const GL_QUAD_STRIP = 8;
const GL_POLYGON = 9;

export const GL11 = {
  GL_TEXTURE_2D: 3553,
  GL_BLEND: 3042,
  GL_SRC_ALPHA: 770,
  GL_ONE_MINUS_SRC_ALPHA: 771,
  GL_ONE: 1,
  GL_TRIANGLES,
  GL_TRIANGLE_STRIP,
  GL_TRIANGLE_FAN,
  GL_QUADS,
  GL_QUAD_STRIP,
  GL_POLYGON,
  glEnable(c: number) {
    if (c === 3553) GL.texOn = true;
  },
  glDisable(c: number) {
    if (c === 3553) GL.texOn = false;
  },
  glBlendFunc(_s: number, d: number) {
    GL.add = d === 1;
  },
  glColor4f(r: number, g: number, b: number, a: number) {
    GL.r = r;
    GL.g = g;
    GL.b = b;
    GL.a = a;
  },
  glBegin(mode: number) {
    GL.begun = mode;
    GL.primN = 0;
  },
  glVertex2f(x: number, y: number) {
    if ((GL.primN + 1) * 6 > GL.prim.length) {
      const bigger = new Float32Array(GL.prim.length * 2);
      bigger.set(GL.prim);
      GL.prim = bigger;
    }
    const o = GL.primN * 6;
    const p = GL.prim;
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = GL.r;
    p[o + 3] = GL.g;
    p[o + 4] = GL.b;
    p[o + 5] = GL.a;
    GL.primN++;
  },
  glEnd() {
    if (RAW.to) RAW.to.prim(GL.prim, GL.primN, GL.begun, GL.add);
    else if (active) active.flushPrim(GL.begun);
    GL.begun = -1;
  },
};

// ── SpriteAPI ──────────────────────────────────────────────────────────────────────────────────────────────────
/** A sprite as Starsector's SpriteAPI: size, angle (degrees), colour, alpha, blend, drawn at its centre. */
export class SpriteAPI {
  private w: number;
  private h: number;
  private angle = 0;
  private col: Color = Color.WHITE;
  private alpha = 1;
  private add = false;
  constructor(private readonly reg: Region) {
    const [, , w, h] = REGIONS[reg];
    this.w = w;
    this.h = h;
  }
  getWidth() {
    return REGIONS[this.reg][2];
  }
  getHeight() {
    return REGIONS[this.reg][3];
  }
  setSize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }
  setAngle(a: number) {
    this.angle = a;
  }
  setColor(c: Color) {
    this.col = c;
  }
  setAlphaMult(a: number) {
    this.alpha = a;
  }
  setAdditiveBlend() {
    this.add = true;
  }
  setNormalBlend() {
    this.add = false;
  }
  renderAtCenter(x: number, y: number) {
    const to = RAW.to ?? active;
    if (!to) return;
    const c = this.col;
    to.quad(
      this.reg,
      x,
      y,
      this.w,
      this.h,
      this.angle,
      c.r / 255,
      c.g / 255,
      c.b / 255,
      (c.a / 255) * this.alpha,
      this.add,
    );
  }
}

// ── The engine's particles (addHitParticle and its kin), as the Studio draws them ──────────────────────────────
type PKind = 0 | 1 | 2 | 3; // hit, smooth, smoke, nebula
const P_REG: Region[] = ['hit', 'smooth', 'smoke', 'nebula'];

class Particle {
  kind: PKind = 0;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  size = 0;
  end = 0;
  bright = 1;
  ramp = 0;
  hold = -1;
  dur = 1;
  age = 0;
  col: Color = Color.WHITE;
  add = true;
  rot = 0;
  spin = 0;
  /** How fast it slows (a second): a puff thrown out by a blast flies fast and settles. */
  drag = 0;
  alpha() {
    const t = this.age / this.dur;
    const r = this.ramp;
    const h = this.hold < 0 ? r : this.hold;
    if (r > 0 && t < r) return t / r;
    if (t < h) return 1;
    return Math.max(0, (1 - t) / Math.max(1e-4, 1 - h));
  }
}

/** Points as Vector2f-likes: anything with x and y. */
export interface Vec {
  x: number;
  y: number;
}
const ZERO: Vec = { x: 0, y: 0 };

/**
 * 2026-12-11, close-up fights: how many particles may be alive before new ones are thinned. A brawl's looks kept 1000 to
 * 2500 alive (R5.10.15), each one or two quads a frame, each asking for its depth; past this many a spark more is lost
 * in the others. Thinned evenly, as a crowd's are (DETAIL), never cut off: at twice the budget every other one is made.
 * `&lod=0` turns it off.
 */
export const PARTICLE_BUDGET = 1200;

export class Particles {
  private readonly pool: Particle[] = [];
  private n = 0;
  private wrap = 0;
  private seq = 0;
  private over = 0;
  constructor(private readonly max = 6000) {}
  get count() {
    return this.n;
  }
  clear() {
    this.n = 0;
  }
  private take(): Particle {
    if (this.n < this.pool.length) return this.pool[this.n++]!;
    if (this.pool.length < this.max) {
      const p = new Particle();
      this.pool.push(p);
      this.n++;
      return p;
    }
    // Full: one gives way, taken in turn round the pool (a scan for the oldest costs too much when a
    // crowd's looks keep it full).
    this.wrap = (this.wrap + 1) % this.n;
    return this.pool[this.wrap]!;
  }
  private spawn(
    kind: PKind,
    loc: Vec,
    vel: Vec | null,
    size: number,
    end: number,
    bright: number,
    ramp: number,
    hold: number,
    dur: number,
    col: Color,
    add: boolean,
    spin: number,
    rnd: () => number,
    drag = 0,
  ) {
    // a crowd thins them evenly (DETAIL), a duel keeps every one
    if (DETAIL.k < 1) {
      this.seq = (this.seq + 0.618034) % 1;
      if (this.seq > DETAIL.k) return;
    }
    // (2026-12-11, PARTICLE_BUDGET: past the budget alive, new ones are thinned evenly in proportion)
    if (LOD && this.n > PARTICLE_BUDGET) {
      this.over = (this.over + 0.618034) % 1;
      if (this.over > PARTICLE_BUDGET / this.n) return;
    }
    const p = this.take();
    p.drag = drag;
    p.kind = kind;
    p.x = loc.x;
    p.y = loc.y;
    p.vx = vel ? vel.x : 0;
    p.vy = vel ? vel.y : 0;
    p.size = size;
    p.end = end;
    p.bright = bright;
    p.ramp = ramp;
    p.hold = hold;
    p.dur = Math.max(0.01, dur);
    p.age = 0;
    p.col = col;
    p.add = add;
    p.rot = spin ? rnd() * 360 : 0;
    p.spin = spin ? (rnd() - 0.5) * spin : 0;
  }
  addHitParticle(loc: Vec, vel: Vec | null, size: number, bright: number, dur: number, col: Color) {
    this.spawn(0, loc, vel, size, size, bright, 0, -1, dur, col, true, 0, Math.random);
  }
  addSmoothParticle(
    loc: Vec,
    vel: Vec | null,
    size: number,
    bright: number,
    dur: number,
    col: Color,
  ) {
    this.spawn(1, loc, vel, size, size, bright, 0, -1, dur, col, true, 0, Math.random);
  }
  addSmokeParticle(
    loc: Vec,
    vel: Vec | null,
    size: number,
    opacity: number,
    dur: number,
    col: Color,
    rnd: () => number,
  ) {
    this.spawn(2, loc, vel, size, size * 2, opacity, 0.1, 0.1, dur, col, false, 40, rnd);
  }
  /** A puff of dust thrown out: smoke that grows from `size` to `end`, slowed by `drag` a second. */
  addDustParticle(
    loc: Vec,
    vel: Vec,
    size: number,
    end: number,
    opacity: number,
    dur: number,
    col: Color,
    drag: number,
    rnd: () => number,
  ) {
    this.spawn(2, loc, vel, size, end, opacity, 0.08, 0.2, dur, col, false, 30, rnd, drag);
  }
  spawnExplosion(
    loc: Vec,
    vel: Vec | null,
    col: Color,
    size: number,
    dur: number,
    rnd: () => number,
  ) {
    const v = vel ?? ZERO;
    this.spawn(
      1,
      loc,
      v,
      size * 0.5,
      size * 1.1,
      1,
      0.05,
      0.2,
      Math.max(0.05, dur),
      col,
      true,
      0,
      rnd,
    );
    this.spawn(
      0,
      loc,
      v,
      size * 0.7,
      size * 0.7,
      1,
      0,
      -1,
      Math.max(0.05, dur * 0.35),
      Color.WHITE,
      true,
      0,
      rnd,
    );
    const smoke = new Color(col.r * 0.35 + 30, col.g * 0.3 + 25, col.b * 0.3 + 25);
    for (let i = 0; i < 3; i++) {
      const a = rnd() * Math.PI * 2;
      const s = size * 0.2 * rnd();
      this.spawn(
        2,
        loc,
        { x: v.x + Math.cos(a) * s, y: v.y + Math.sin(a) * s },
        size * 0.35,
        size * 0.8,
        0.35,
        0.2,
        0.3,
        dur * 2.2,
        smoke,
        false,
        20,
        rnd,
      );
    }
  }
  step(dt: number) {
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const p = this.pool[i]!;
      p.age += dt;
      if (p.age >= p.dur) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.drag) {
        const keep = Math.exp(-p.drag * dt);
        p.vx *= keep;
        p.vy *= keep;
      }
      if (p.spin) p.rot += p.spin * dt;
      if (w !== i) {
        this.pool[i] = this.pool[w]!;
        this.pool[w] = p;
      }
      w++;
    }
    this.n = w;
  }
  render(alpha: number) {
    if (!active) return;
    for (let i = 0; i < this.n; i++) {
      const p = this.pool[i]!;
      const t = p.age / p.dur;
      const size = p.size + (p.end - p.size) * t;
      const a = Math.min(1, p.alpha() * p.bright * (p.col.a / 255) * alpha);
      const c = p.col;
      active.quad(
        P_REG[p.kind]!,
        p.x,
        p.y,
        size,
        size,
        p.rot,
        c.r / 255,
        c.g / 255,
        c.b / 255,
        a,
        p.add,
      );
      // vanilla's hit particle is very bright at its heart: a second, smaller white-hot pass
      if (p.kind === 0)
        active.quad(
          'hit',
          p.x,
          p.y,
          size * 0.35,
          size * 0.35,
          0,
          1,
          1,
          1,
          Math.min(1, a * 0.8),
          true,
        );
    }
  }
}

// ── The camera kick (Studio.shake / shakeAt) ───────────────────────────────────────────────────────────────────
export class Shakes {
  private readonly at: number[] = [];
  private readonly amp: number[] = [];
  private readonly dur: number[] = [];
  /** amp in u, fading over dur s; mult is the Camera kick slider. */
  shake(now: number, amp: number, dur: number) {
    if (amp <= 0) return;
    // Drop the spent ones first, so the lists stay short.
    let w = 0;
    for (let i = 0; i < this.at.length; i++) {
      if (now - this.at[i]! >= this.dur[i]!) continue;
      this.at[w] = this.at[i]!;
      this.amp[w] = this.amp[i]!;
      this.dur[w] = this.dur[i]!;
      w++;
    }
    this.at.length = this.amp.length = this.dur.length = w;
    if (w >= 24) return;
    this.at.push(now);
    this.amp.push(amp);
    this.dur.push(dur);
  }
  /** The kick's offset in u at `now`, written into out. */
  offset(now: number, out: Vec) {
    let x = 0;
    let y = 0;
    for (let i = 0; i < this.at.length; i++) {
      const k = this.at[i]!;
      const u = (now - k) / this.dur[i]!;
      if (u < 0 || u >= 1) continue;
      const m = this.amp[i]! * (1 - u) * (1 - u);
      x += Math.sin(now * 90 + k) * m;
      y += Math.cos(now * 71 + k * 3) * m;
    }
    out.x = x;
    out.y = y;
  }
  clear() {
    this.at.length = this.amp.length = this.dur.length = 0;
  }
}

/**
 * How much of each look a frame draws, 0 to 1 (plan.md, R1): 1, every piece as in the Studio, in a duel; less in
 * a crowd, so a hundred fighters casting at once still runs (particles thinned evenly, rings and columns drawn with
 * fewer segments and slices, fewer steel strokes). The scene sets it from how many are fighting.
 */
export const DETAIL = { k: 1 };
