// R5a, the ground drawn (plan.md): a fight map's rock as a lit height map, the things on it, and what breaking it
// throws up. It reads the ground; it never changes it.
//
// The view leans back a little from straight down (R5a, Jan: "elevation isnt shown as easily as i thought"; the old
// top-down trick of a cliff showing its south face while the figures stay drawn from above). The rock is one
// texture: each column is walked from the near edge to the far one, a point at height h drawn h × k up the screen, so
// higher ground hides what is behind it and a rise shows as a face as tall as it is high. Tops are lit from up and
// to the left (R3's sun) with cast shadows, the seams between chunks drawn in, a worn chunk cracked and a fallen one
// rubble; only the columns of a chunk that changed are redrawn. Painted materials replace the flat tones as they
// land (docs/terrain-materials).
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { RtGroundKind } from '../../content/realtimeGround.ts';
import {
  fallSeconds,
  fireX,
  fireY,
  leanSeconds,
  type RtGround,
  type RtThing,
} from '../../core/realtime/ground.ts';
import { hashSeed, mulberry32 } from '../../core/rng.ts';
import { SUN } from './view.ts';
import { PAINTED_ARENAS, type PaintedArena } from '../../content/paintedArenas.ts';
import { ROCK_PX, rockDepth } from './depth.ts';
import { drawStudy, fitStudy, scoreStudy, studyLayers, type StudyFit, type StudyScore } from './depthStudy.ts';
import { groundDamage } from './groundDamage.ts';
import { rtWear, type RtChunk } from '../../core/realtime/ground.ts';
import { RockBake, PPM, dressSprites } from './rockBake.ts';
import { SECTOR, sectorsOf } from './rockGround.ts';
import type { World3d } from './world3d/world.ts';
import type { RockDone, RockJob } from './rockGround.worker.ts';

/** A ground's colours: the floor and the heights (low to high), a cliff's face, rock freshly bared, grain. */
interface Palette {
  low: [number, number, number];
  high: [number, number, number];
  face: [number, number, number];
  fresh: [number, number, number];
  grain: number;
  strata: number;
}

const PALETTES: Record<Exclude<RtGroundKind, 'none'>, Palette> = {
  field: {
    low: [52, 62, 36],
    high: [112, 118, 74],
    face: [74, 66, 52],
    fresh: [150, 132, 100],
    grain: 10,
    strata: 0.06,
  },
  forest: {
    low: [34, 46, 28],
    high: [84, 92, 54],
    face: [64, 58, 44],
    fresh: [128, 108, 78],
    grain: 12,
    strata: 0.06,
  },
  pass: {
    low: [62, 60, 54],
    high: [164, 158, 142],
    face: [84, 80, 74],
    fresh: [196, 190, 176],
    grain: 12,
    strata: 0.1,
  },
  canyon: {
    low: [92, 58, 38],
    high: [212, 152, 98],
    face: [128, 74, 46],
    fresh: [232, 178, 128],
    grain: 12,
    strata: 0.2,
  },
  highlands: {
    low: [70, 74, 58],
    high: [176, 170, 150],
    face: [88, 82, 72],
    fresh: [200, 192, 174],
    grain: 12,
    strata: 0.12,
  },
  village: {
    low: [74, 64, 48],
    high: [136, 120, 92],
    face: [86, 74, 58],
    fresh: [168, 148, 116],
    grain: 9,
    strata: 0.06,
  },
};

/** R5.6: a ground's colour as one tone (between its floor and its heights), for the light a figure in 3D takes
 *  off it (fig3d/layer.ts). */
export function groundTone(kind: RtGroundKind): number {
  const p = PALETTES[kind as Exclude<RtGroundKind, 'none'>] ?? PALETTES.field;
  const c = (i: 0 | 1 | 2) => Math.round(p.low[i] * 0.4 + p.high[i] * 0.6);
  return (c(0) << 16) | (c(1) << 8) | c(2);
}

const PX = ROCK_PX;
const FN = 1024;
/** Milliseconds a frame the rock's texture may spend catching up with broken chunks. */
const SYNC_MS = 3;
/** Milliseconds a frame while the whole picture is drawn again (the first one, a new lean): the fight keeps running. */
const FULL_MS = 14;

/**
 * Painted materials (Jan: the terrain's look painted, as the garments are; docs/terrain-materials): a tiling image
 * a ground's floor, rock top, cliff face and rubble, dropped into `terrain/<ground>-<material>.png` and worn with no
 * code. Without one the palette's flat tones stand in.
 */
const PAINTED = import.meta.glob<string>('./terrain/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const MATERIALS = ['floor', 'top', 'face', 'rubble'] as const;
type Material = (typeof MATERIALS)[number];
/** Metres one tile of a painted material covers. */
const TILE = 8;
const TEX = 256;

/**
 * R5.7, the painted ground: the arenas' paintings (content/paintedArenas.ts), fetched only when a fight's ground is
 * one of them. Each folder's blockout too, the stand-in until its paintings are made.
 */
const PAINTINGS = import.meta.glob<string>(
  ['/art/terrain/To paint/*/outputs/*.png', '/art/terrain/To paint/*/blockout-*.png'],
  { query: '?url', import: 'default' },
);

/**
 * R5.7: the arenas' close-up tiles, fitted to their masters (tools/arena-fit.ts): each a sprite of its own over the
 * ground's texture, about 24 px a metre where the texture's square is 7, so the ground is as sharp as the figures.
 */
const FITTED = import.meta.glob<string>('/art/terrain/To paint/*/outputs/fitted/*.webp', {
  query: '?url',
  import: 'default',
});
type FittedTiles = {
  size: { w: number; h: number };
  tiles: { id: string; x: number; y: number; w: number; h: number; broken: boolean }[];
};
const FITTED_SPECS = import.meta.glob<FittedTiles>('/art/terrain/To paint/*/outputs/fitted/tiles.json', {
  import: 'default',
});

/**
 * R5.7: whether a painted arena wears its painting (P in the dev fight flips it, to compare with the code's ground),
 * and whether one not yet painted wears its grey blockout as a stand-in (`&paint=grey`); and whether it wears the depth
 * study in its place (depthStudy.ts: the painting's depth, measured and drawn back in flat colour from the layout).
 */
export const PAINT = { on: true, grey: false, study: false, rock: true };
/**
 * R5.10.1: the dev fight's `&kitgrid`: the kit's ground drawn with a red band where the rules stop a body. The kit
 * wears its own paint (art/terrain/To paint/canyon-kit, world3d/kitArt.ts); `&clay` draws it in plain lit colour to
 * judge its shapes alone (Jan, before the paint was in: "can we just do it without textures for now?").
 */
export const KIT_VIEW = { grid: false, clay: false, look: '', dress: true };

/** R5.7: the painted stand-ins the baked rock wears until Codex paints its strata material (rockBake.ts). */
const ROCK_PAINT = {
  face: '/art/terrain/To paint/canyon-190m/outputs/face-body.png',
  top: '/art/terrain/To paint/canyon-190m/outputs/top-ground.png',
};

/** R5.7: the baked rock (rockGround.ts, rockBake.ts) while a canyon wears it. */
type RockState = {
  /** The worker that builds R5.7's rock (null once the kit builds the ground instead). */
  worker: Worker | null;
  /** R5.10.1: the ground is the kit's pieces (world3d/kit.ts), drawn in the 3D scene. */
  kit?: boolean;
  bake: RockBake | null;
  /** Each sector's dressing (rockGround.ts's dress: x, y, z, kind, size). */
  dress: Map<string, Float32Array>;
  tiles: { x: number; v: number; size: number; canvas: HTMLCanvasElement; sprite: Sprite | null }[];
  sprites: HTMLCanvasElement[][];
  /** The lean the pictures were baked at, the lean last seen and since when. */
  bakedK: number;
  lastK: number;
  kSince: number;
  /** Pieces still to bake, one a frame: 'depth' or a tile's index. */
  queue: ('depth' | number)[];
  /** The rock's depth at bakedK (depth.ts's bytes), and whether the texture's depth is it. */
  depth: Uint8Array | null;
  applied: boolean;
  /** Sectors waiting to be built again (rock broke), whether the worker is busy, and the last job. */
  pending: Set<string>;
  busy: boolean;
  job: number;
  shown: boolean;
  /** Whether a depth pass is being read back (the queue waits for it). */
  depthPending: boolean;
  /** Timings: the last build in the worker, and the slowest piece baked on the page's thread. */
  lastBuildMs: number;
  pieceMs: number;
  pieces: string[];
};

/**
 * R5.7: a ground's layout as a short print (a hash of its heights), so a painting is only worn by the layout it was
 * painted over. Taken before anything breaks.
 */
export function groundPrint(g: RtGround): string {
  const words = new Uint32Array(g.heights.buffer, g.heights.byteOffset, g.heights.length);
  let h = 0x811c9dc5;
  for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i]!, 0x01000193);
  return `${g.kind}-${(h >>> 0).toString(36)}`;
}

/** The rock as a texture that leans with the view and follows the chunks as they crack and come down. */
export class GroundView {
  readonly sprite: Sprite;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly img: ImageData;
  /** The heights the view draws: the rules' grid, finer and softened so a rim is a curve. */
  private readonly field = new Float32Array(FN * FN);
  private readonly noise: Float32Array;
  private readonly pal: Palette;
  private readonly painted: Partial<Record<Material, Uint8ClampedArray>> = {};
  private k = -1;
  private applied = 0;
  private damage: Float32Array = new Float32Array(0);
  /** Each worn chunk's cracks, made once (split()). */
  private strokes = new Map<number, { pts: number[]; wide: number; level: number }[]>();
  private damageRevision = -1;
  private dead = false;
  /** While a blockout is drawn (blockout()): plain greys in place of the ground's materials. */
  private plain = false;
  /** Columns of the texture waiting to be redrawn (1), and how many. */
  private readonly dirty = new Uint8Array(PX);
  private waiting = 0;
  /** While the whole picture is being drawn again (FULL_MS a frame), not a chunk's columns (SYNC_MS). */
  private whole = false;
  /**
   * R5.2: the y of the ground drawn at each pixel of the picture (depth.ts): how near the eye it is. The shaders read
   * the same in rockDepth(); `hides` reads this. Below it, how many times the picture has changed.
   */
  private readonly depth = new Float32Array(PX * PX);
  version = 0;
  /** R5.2: metres a stratum of a cliff's face is, by the map's size (2 m on Qi Condensation's). */
  private readonly stratum: number;
  /** R5.7: this layout's print, the painted arena it is (if one), and its paintings cut back to the texture's square. */
  readonly print: string;
  readonly arena: PaintedArena | null;
  private paintWhole: Uint8ClampedArray | null = null;
  private paintBroken: Uint8ClampedArray | null = null;
  /** R5.7: whether the texture was last drawn from the painting, and the chunk each pixel showed as first painted. */
  private paintDrawn = false;
  private studyDrawn = false;
  /** R5.7: the depth study, made the first time it is asked for: its flat ground, its curves and its score. */
  private study: { drawn: Uint8ClampedArray; fit: StudyFit; score: StudyScore; ms: number } | null = null;
  private readonly firstChunk = new Int32Array(PX * PX).fill(-2);
  /**
   * R5.7: the close-up tiles over the texture, shown while it wears the painting: the tiles as painted, their broken
   * twins over them seen only where the rock has broken (a mask at the texture's size), and the chunks' cracks
   * multiplied over both (white where there are none).
   */
  readonly paint = new Container();
  private overlay: { mask: Overlay; cracks: Overlay } | null = null;
  /** R5.7: the rock built from the layout and baked (rockGround.ts, rockBake.ts), its tiles over all the rest. */
  readonly rock = new Container();
  private rockState: RockState | null = null;
  /**
   * R5.10: the fight's 3D scene (world3d/world.ts), when it has one: the rock is drawn there, live, in place of the
   * baked tiles and the column walk, and only its depth comes back here, for the 2D layer's hiding (R5.11's to retire).
   */
  private live: World3d | null = null;
  /** R5.10: draws the rock in the fight's 3D scene from now on (before the worker's first sectors come back). */
  useLive(world: World3d) {
    this.live = world;
    // R5.10.1: a ground laid on the kit's grid is built from the kit's pieces, not computed by the worker
    const r = this.rockState;
    if ((this.g.kit || this.g.props) && r && !r.kit) {
      r.worker?.terminate();
      r.worker = null;
      r.kit = true;
      void this.startKit(world);
    }
  }

  /** R5.10.1: the kit's cliffs in the 3D scene, painted by the look (the rock's paint, as R5.10's). */
  private async startKit(live: World3d) {
    const r = this.rockState!;
    const [face, top] = await Promise.all([PAINTINGS[ROCK_PAINT.face]?.(), PAINTINGS[ROCK_PAINT.top]?.()]);
    if (!face || !top || this.dead) return;
    if (!live.painted) await live.paint(this.g.half, face, top, r.sprites);
    if (this.dead) return;
    await live.setKit(this.g, KIT_VIEW.grid, KIT_VIEW.clay, KIT_VIEW.look, KIT_VIEW.dress);
    if (this.dead) return;
    await live.warm();
    r.busy = false;
    r.shown = true;
    r.bakedK = -1;
  }
  /** Whether its rock has been shown once (or it has none to build): the fight waits for it (FightScreen's loading). */
  get ready(): boolean {
    if (!this.rockState || this.rockState.shown) this.everReady = true;
    return this.everReady;
  }
  private everReady = false;
  /** R5.10: whether the 3D scene draws this ground (so the fight's own drawing of it is hidden). */
  get drawnLive() {
    return !!this.live && !!this.rockState?.shown;
  }

  constructor(
    private readonly g: RtGround,
    private readonly original = false,
  ) {
    this.pal = PALETTES[g.kind as Exclude<RtGroundKind, 'none'>] ?? PALETTES.field;
    this.stratum = 2 * Math.max(1, g.half / 45) ** 0.6;
    this.canvas.width = this.canvas.height = PX;
    this.ctx = this.canvas.getContext('2d')!;
    this.img = this.ctx.createImageData(PX, PX);
    this.fill(0, FN - 1, 0, FN - 1);
    const rnd = mulberry32(hashSeed(`ground-view/${g.kind}/${g.radius}`));
    this.noise = new Float32Array(64 * 64).map(() => rnd());
    this.sprite = new Sprite(Texture.from(this.canvas));
    this.sprite.position.set(-g.half, -g.half);
    this.sprite.width = this.sprite.height = g.half * 2;
    this.print = groundPrint(g);
    this.arena = original ? null : (PAINTED_ARENAS.find((a) => a.print === this.print) ?? null);
    if (this.arena) void this.loadPaintings(this.arena).then(() => this.loadTiles(this.arena!));
    this.paint.visible = false;
    this.rock.visible = false;
    if (g.kind === 'canyon' && !original) this.startRock();
    for (const m of MATERIALS) {
      // The rejected canyon tiles are retained as studies, not used by the game.
      if (g.kind === 'canyon') continue;
      const url = PAINTED[`./terrain/${g.kind}-${m}.png`];
      if (!url) continue;
      const image = new Image();
      image.onload = () => {
        if (this.dead) return;
        const c = document.createElement('canvas');
        c.width = c.height = TEX;
        const x = c.getContext('2d')!;
        x.drawImage(image, 0, 0, TEX, TEX);
        this.painted[m] = x.getImageData(0, 0, TEX, TEX).data;
        this.k = -1;
      };
      image.src = url;
    }
  }

  /**
   * R5.7: the arena's two paintings (as it stands, and broken), each cut back out of its sheet by the arena's rect and
   * stretched to the texture's square (the blockout squashed the square by the tilt's cosine onto the sheet). With
   * neither painted, the grey blockout stands in when asked (PAINT.grey), its broken self darkened from it.
   */
  private async loadPaintings(a: PaintedArena) {
    const dir = `/art/terrain/To paint/${a.id}/`;
    const find = (name: string) => PAINTINGS[`${dir}outputs/${name}`];
    let whole = find(`${a.id}.png`);
    const broken = find(`${a.id}-broken.png`);
    let rect = a.rect;
    let grey = false;
    if (!whole) {
      if (!PAINT.grey) return;
      const key = Object.keys(PAINTINGS).find((k) => k.startsWith(`${dir}blockout-`));
      const m = key?.match(/-(\d+)-(\d+)-(\d+)x(\d+)(?:-[\w-]+)?\.png$/);
      if (!key || !m) return;
      whole = PAINTINGS[key];
      rect = { x: +m[1]!, y: +m[2]!, w: +m[3]!, h: +m[4]! };
      grey = true;
    }
    const cut = async (load: () => Promise<string>) => {
      const image = new Image();
      image.src = await load();
      await image.decode();
      const c = document.createElement('canvas');
      c.width = c.height = PX;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.imageSmoothingQuality = 'high';
      x.drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, PX, PX);
      return x.getImageData(0, 0, PX, PX).data;
    };
    const w = await cut(whole!);
    if (this.dead) return;
    let b: Uint8ClampedArray;
    if (broken && !grey) b = await cut(broken);
    else {
      // (a stand-in for the broken painting: the same darkened, so where rock broke shows)
      b = new Uint8ClampedArray(w);
      for (let i = 0; i < b.length; i += 4) {
        const n = this.noise[((i >> 2) * 7) & 4095]!;
        b[i] = b[i]! * 0.55 + 40 * n;
        b[i + 1] = b[i + 1]! * 0.5 + 24 * n;
        b[i + 2] = b[i + 2]! * 0.45 + 12 * n;
      }
    }
    if (this.dead) return;
    this.paintWhole = w;
    this.paintBroken = b;
    this.k = -1;
  }

  /**
   * R5.7: the arena's fitted tiles as sprites, laid where they fall on the arena (its rect, taken 4×, is the texture's
   * square), the broken twins in a layer masked to where rock has broken.
   */
  private async loadTiles(a: PaintedArena) {
    const dir = `/art/terrain/To paint/${a.id}/outputs/fitted/`;
    const load = FITTED_SPECS[`${dir}tiles.json`];
    if (!load || !this.paintWhole || this.dead) return;
    const spec = await load();
    const span = this.g.half * 2;
    const sprite = async (name: string) => {
      const url = FITTED[`${dir}${name}.webp`];
      if (!url) return null;
      const image = new Image();
      image.src = await url();
      await image.decode();
      return new Sprite(Texture.from(image));
    };
    const place = (s: Sprite, t: FittedTiles['tiles'][number]) => {
      s.position.set(-this.g.half + (t.x / spec.size.w) * span, -this.g.half + (t.y / spec.size.h) * span);
      s.width = (t.w / spec.size.w) * span;
      s.height = (t.h / spec.size.h) * span;
    };
    const whole = new Container();
    const broken = new Container();
    const made = await Promise.all(
      spec.tiles.map(async (t) => [t, await sprite(t.id), t.broken ? await sprite(`${t.id}-broken`) : null] as const),
    );
    if (this.dead) return;
    for (const [t, ...sprites] of made)
      sprites.forEach((s, i) => {
        if (!s) return;
        place(s, t);
        (i ? broken : whole).addChild(s);
      });
    const mask = overlay(0);
    const cracks = overlay(255);
    for (const o of [mask, cracks]) {
      o.sprite.position.set(-this.g.half, -this.g.half);
      o.sprite.width = o.sprite.height = span;
    }
    cracks.sprite.blendMode = 'multiply';
    broken.mask = mask.sprite;
    this.paint.addChild(whole, broken, mask.sprite, cracks.sprite);
    this.overlay = { mask, cracks };
    // (drawn again, so the mask and the cracks are filled in)
    this.k = -1;
  }

  /** R5.7: the depth study at lean k (about a second, once): the layout's cues, the painting fitted to them, drawn back. */
  private makeStudy(k: number) {
    const t = performance.now();
    const L = studyLayers((x, y) => this.height(x, y), this.g.half, this.g.peak, k, PX);
    const fit = fitStudy(L, this.paintWhole!);
    const drawn = drawStudy(L, fit);
    const score = scoreStudy(L, this.paintWhole!, drawn);
    this.study = { drawn, fit, score, ms: Math.round(performance.now() - t) };
  }

  /** R5.7: the depth study's curves and score, once made (the dev fight's `__rtScene.groundView.studyReport`). */
  get studyReport() {
    return this.study && { fit: this.study.fit, score: this.study.score, ms: this.study.ms };
  }

  /** R5.7: whether the texture is drawn from the painting at lean `k` (only at the tilt it was painted at). */
  private painting(k: number): boolean {
    if (!this.arena || !this.paintWhole || !PAINT.on || this.plain) return false;
    return Math.abs(k - Math.tan((this.arena.tilt * Math.PI) / 180)) < 1e-4;
  }

  /** R5.7: the tilt this ground's painting is worn at, once it has loaded (null: none). */
  get paintedTilt(): number | null {
    return this.arena && this.paintWhole ? this.arena.tilt : null;
  }

  /** Broad fractured stone, with irregular joints rather than repeating image tiles. */
  private stone(x: number, y: number): { tone: number; joint: number; distance: number; facet: number } {
    x += this.grain(x * 1.7, y * 1.3) * 0.35;
    y += this.grain(x * 1.1 + 9, y * 1.8) * 0.3;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let first = Infinity;
    let second = Infinity;
    let tone = 0;
    let polygon = 0;
    let facet = 1;
    const at = (i: number, j: number) => this.noise[(j & 63) * 64 + (i & 63)]!;
    for (let j = iy - 1; j <= iy + 1; j++)
      for (let i = ix - 1; i <= ix + 1; i++) {
        const a = at(i * 7 + j * 3, j * 11 - i);
        const b = at(i * 13 - j, j * 5 + i * 3);
        const dx = x - i - 0.15 - a * 0.7;
        const dy = y - j - 0.15 - b * 0.7;
        const d = dx * dx + dy * dy;
        if (d < first) {
          second = first;
          first = d;
          tone = a;
          polygon = Math.max(Math.abs(dx), Math.abs(dy), (Math.abs(dx) + Math.abs(dy)) * 0.76) ** 2;
          facet = dx + dy < -0.08 ? 1.12 : dx > 0.08 ? 0.82 : 0.99;
        } else if (d < second) second = d;
      }
    return { tone: tone - 0.5, joint: second - first, distance: polygon, facet };
  }

  /** The rules' height at a point, between its cells' middles. */
  private rules(x: number, y: number): number {
    const g = this.g;
    const fx = (x + g.half) / g.cell - 0.5;
    const fy = (y + g.half) / g.cell - 0.5;
    const i = Math.max(0, Math.min(g.n - 2, Math.floor(fx)));
    const j = Math.max(0, Math.min(g.n - 2, Math.floor(fy)));
    const u = Math.max(0, Math.min(1, fx - i));
    const v = Math.max(0, Math.min(1, fy - j));
    const h = g.heights;
    const a = h[j * g.n + i]!;
    const b = h[j * g.n + i + 1]!;
    const c = h[(j + 1) * g.n + i]!;
    const d = h[(j + 1) * g.n + i + 1]!;
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  /** Fills the view's field over cells i0..i1, j0..j1 from the rules' grid, each softened over its neighbours. */
  private fill(i0: number, i1: number, j0: number, j1: number) {
    const g = this.g;
    const fc = (g.half * 2) / FN;
    // Preserve chipped canyon lips instead of rounding them into smooth ribbons.
    const d = g.cell * (g.kind === 'canyon' && !this.original ? 0.18 : 0.6);
    // The rules' grid steps in squares 0.37 m across. Where the view reads it is pushed about by a little noise
    // fixed to the world, so a canyon lip's staircase comes out as a ragged rock edge finer than the grid.
    const ragged = g.kind === 'canyon' && !this.original;
    const amp = g.cell * 0.55;
    const w1 = g.cell * 2.6;
    const w2 = g.cell * 0.9;
    for (let j = j0; j <= j1; j++) {
      const y = -g.half + (j + 0.5) * fc;
      for (let i = i0; i <= i1; i++) {
        let x = -g.half + (i + 0.5) * fc;
        let yy = y;
        if (ragged) {
          x += (wobble(x / w1, y / w1, 11) * 0.7 + wobble(x / w2, y / w2, 29) * 0.3) * amp;
          yy += (wobble(x / w1, y / w1, 53) * 0.7 + wobble(x / w2, y / w2, 71) * 0.3) * amp;
        }
        this.field[j * FN + i] =
          (this.rules(x, yy) * 2 +
            this.rules(x + d, yy) +
            this.rules(x - d, yy) +
            this.rules(x, yy + d) +
            this.rules(x, yy - d)) /
          6;
      }
    }
  }

  /** The view's height under a point. */
  height(x: number, y: number): number {
    const fc = (this.g.half * 2) / FN;
    const fx = (x + this.g.half) / fc - 0.5;
    const fy = (y + this.g.half) / fc - 0.5;
    const i = Math.max(0, Math.min(FN - 2, Math.floor(fx)));
    const j = Math.max(0, Math.min(FN - 2, Math.floor(fy)));
    const u = Math.max(0, Math.min(1, fx - i));
    const v = Math.max(0, Math.min(1, fy - j));
    const f = this.field;
    const a = f[j * FN + i]!;
    const b = f[j * FN + i + 1]!;
    const c = f[(j + 1) * FN + i]!;
    const d = f[(j + 1) * FN + i + 1]!;
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  /** Smooth value noise, −0.5 to 0.5. */
  private grain(x: number, y: number): number {
    const n = this.noise;
    const at = (i: number, j: number) => n[(((j % 64) + 64) % 64) * 64 + (((i % 64) + 64) % 64)]!;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    const su = u * u * (3 - 2 * u);
    const sv = v * v * (3 - 2 * v);
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * su;
    const bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
    return top + (bot - top) * sv - 0.5;
  }

  /**
   * A worn chunk's cracks as brushwork (Jan: "a painterly looking terrain... cracks that suit deatruction of
   * terrain while also supporting that painterly look", and fewer of them): not a web of hairlines but one bold
   * split through the block, and two more branching off it as it nears breaking. Each is a stroke of a loaded
   * brush: thick in its middle and thinning to a point, its edge uneven, dark at its heart with a soft shade round
   * it and a pale lip of fresh stone on the side away from the sun. Returns how much it darkens (or lifts) the
   * pixel at (x, y); `m` is a pixel's metres.
   */
  private split(c: RtChunk, x: number, y: number, worn: number, sx: number, sy: number, m: number): number {
    let strokes = this.strokes.get(c.id);
    if (!strokes) {
      const r = mulberry32(hashSeed(`crack/chunk/${c.id}`));
      const made: { pts: number[]; wide: number; level: number }[] = [];
      const reach = Math.max(c.r, 1.2);
      const run = (x0: number, y0: number, a0: number, len: number, wide: number, level: number) => {
        const pts: number[] = [x0, y0];
        let a = a0;
        let px = x0;
        let py = y0;
        const segs = 3;
        for (let q = 0; q < segs; q++) {
          a += (r() - 0.5) * 0.9;
          px += (Math.cos(a) * len) / segs;
          py += (Math.sin(a) * len) / segs;
          pts.push(px, py);
        }
        made.push({ pts, wide, level });
        return pts;
      };
      // the split: two arms out of a point near the middle, about opposite, right across the block
      const ox = c.x + (r() - 0.5) * reach * 0.4;
      const oy = c.y + (r() - 0.5) * reach * 0.4;
      const a = r() * Math.PI * 2;
      const wide = reach * 0.075;
      const one = run(ox, oy, a, reach * 1.15, wide, 1);
      const two = run(ox, oy, a + Math.PI + (r() - 0.5) * 0.7, reach * 1.15, wide, 1);
      // and near breaking, a branch off each arm
      for (const arm of [one, two]) {
        const side = r() < 0.5 ? 1 : -1;
        const from = Math.atan2(arm[5]! - arm[3]!, arm[4]! - arm[2]!);
        run(arm[2]!, arm[3]!, from + side * (0.7 + r() * 0.5), reach * 0.8, wide * 0.7, 2);
      }
      strokes = made;
      this.strokes.set(c.id, strokes);
    }
    let best = Infinity;
    let side = 0;
    for (const st of strokes) {
      if (st.level > worn) continue;
      const pts = st.pts;
      const n = pts.length / 2 - 1;
      for (let q = 0; q < n; q++) {
        const ax = pts[q * 2]!;
        const ay = pts[q * 2 + 1]!;
        const bx = pts[q * 2 + 2]! - ax;
        const by = pts[q * 2 + 3]! - ay;
        const u = Math.min(1, Math.max(0, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by)));
        const dx = x - ax - bx * u;
        const dy = y - ay - by * u;
        // the brush: full a little way along the stroke, thinning to a point at its far end, never under a pixel
        const along = (q + u) / n;
        const body = Math.min(1, 0.45 + along * 2.2) * (1 - along) ** 0.7;
        const rough = 0.7 + (this.grain(x * 1.7 + c.id, y * 1.7) + 0.5) * 0.6;
        const w = Math.max(m * 0.55, st.wide * body * rough);
        const v = Math.hypot(dx, dy) / w;
        if (v < best) {
          best = v;
          side = dx * sx + dy * sy;
        }
      }
    }
    if (best < 1) return 0.34 + 0.22 * best * best;
    // (the lip: fresh stone catching the light on the far side from the sun; a soft shade on the near)
    if (best < 2.1) return side < 0 ? 1.16 - (best - 1) * 0.14 : 0.8 + (best - 1) * 0.18;
    return 1;
  }

  /** The rules' cell under a point (−1 off the grid). */
  private cellAt(x: number, y: number): number {
    const g = this.g;
    const i = Math.floor((x + g.half) / g.cell);
    const j = Math.floor((y + g.half) / g.cell);
    return i < 0 || j < 0 || i >= g.n || j >= g.n ? -1 : j * g.n + i;
  }

  /** Brings the texture up to the chunks cracked or broken since the last call, and to the view's lean (k). */
  sync(k: number) {
    const g = this.g;
    if (g.kind === 'canyon' && !this.original && this.damageRevision !== g.changed.length) {
      this.damage = groundDamage(g);
      this.damageRevision = g.changed.length;
    }
    let lo = PX;
    let hi = -1;
    const m = (g.half * 2) / PX;
    const fc = (g.half * 2) / FN;
    while (this.applied < g.changed.length) {
      const c = g.chunks[g.changed[this.applied++]!]!;
      let i0 = g.n;
      let i1 = 0;
      let j0 = g.n;
      let j1 = 0;
      for (const q of c.cells) {
        const i = q % g.n;
        const j = Math.floor(q / g.n);
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
      }
      const x0 = -g.half + (i0 - 1.5) * g.cell;
      const x1 = -g.half + (i1 + 2.5) * g.cell;
      const y0 = -g.half + (j0 - 1.5) * g.cell;
      const y1 = -g.half + (j1 + 2.5) * g.cell;
      this.fill(
        Math.max(0, Math.floor((x0 + g.half) / fc)),
        Math.min(FN - 1, Math.ceil((x1 + g.half) / fc)),
        Math.max(0, Math.floor((y0 + g.half) / fc)),
        Math.min(FN - 1, Math.ceil((y1 + g.half) / fc)),
      );
      this.rockBroke(x0, y0, x1, y1);
      // (its columns, and those its shadow reached or reaches to the right)
      const stressRadius = g.kind === 'canyon' && !this.original ? c.r + Math.max(3, g.cell * 2) : 0;
      lo = Math.min(lo, Math.floor((Math.min(x0, c.x - stressRadius) + g.half) / m) - 1);
      hi = Math.max(hi, Math.ceil((Math.max(x1, c.x + stressRadius) + c.top * SUN.k + g.half) / m) + 1);
    }
    if (this.painting(k) && PAINT.study && !this.study) this.makeStudy(k);
    const studying = this.painting(k) && PAINT.study && !!this.study;
    if (this.painting(k) !== this.paintDrawn || studying !== this.studyDrawn) this.k = -1;
    this.syncRock(k);
    // R5.10: drawn live in 3D, the ground's own picture isn't drawn at all (its depth comes from the scene)
    if (this.live && this.rockState?.shown) {
      this.paint.visible = this.rock.visible = false;
      return;
    }
    if (k !== this.k) {
      // The lean changed, a painted material landed, or this is the first picture: the whole texture, which is two
      // seconds and more of work on a wide arena. It was drawn at once and the page stood still for it (Jan:
      // "theres major lag when loading"); now every column waits its turn, FULL_MS of them a frame, so the fight
      // runs while the ground fills in across the screen.
      this.k = k;
      this.paintDrawn = this.painting(k);
      this.studyDrawn = studying;
      this.dirty.fill(1);
      this.waiting = PX;
      this.whole = true;
    }
    for (let c = Math.max(0, lo); c <= Math.min(PX - 1, hi); c++)
      if (!this.dirty[c]) {
        this.dirty[c] = 1;
        this.waiting++;
      }
    if (!this.waiting) return;
    // Redrawn a few milliseconds a frame (Jan: "it also lags massively"): a high realm's blow brings down a hundred
    // chunks in a step, and their columns catch up over the next frames instead of stalling this one.
    const until = performance.now() + (this.whole ? FULL_MS : SYNC_MS);
    let c = 0;
    while (this.waiting && c < PX) {
      if (!this.dirty[c]) {
        c++;
        continue;
      }
      let e = c;
      while (e + 1 < PX && this.dirty[e + 1] && e - c < 7) e++;
      this.render(c, e);
      this.applyRockDepth(c, e);
      this.ctx.putImageData(this.img, 0, 0, c, 0, e - c + 1, PX);
      if (this.overlay)
        for (const o of [this.overlay.mask, this.overlay.cracks]) o.ctx.putImageData(o.img, 0, 0, c, 0, e - c + 1, PX);
      for (let q = c; q <= e; q++) this.dirty[q] = 0;
      this.waiting -= e - c + 1;
      c = e + 1;
      if (performance.now() > until) break;
    }
    if (!this.waiting) this.whole = false;
    this.uploaded();
  }

  private uploaded() {
    this.sprite.texture.source.update();
    if (this.overlay) for (const o of [this.overlay.mask, this.overlay.cracks]) o.sprite.texture.source.update();
    this.paint.visible = !!this.overlay && this.paintDrawn && !this.studyDrawn && !this.rock.visible;
    rockDepth().source.update();
    this.version++;
  }

  /**
   * R5.2: whether rock nearer the eye hides the point (x, y) drawn `z` metres up (its height as the view draws it):
   * the ground drawn on its pixel lies more than `margin` metres south of it. Off the picture nothing is hidden.
   */
  hides(x: number, y: number, z: number, margin: number): boolean {
    if (this.k <= 0.01) return false;
    const m = (this.g.half * 2) / PX;
    const px = Math.floor((x + this.g.half) / m);
    const row = Math.floor((y - z * this.k + this.g.half) / m);
    if (px < 0 || row < 0 || px >= PX || row >= PX) return false;
    return this.depth[row * PX + px]! > y + margin;
  }

  /**
   * R5.7: the rock built from the layout (rockGround.ts, in a worker) and baked (rockBake.ts): started at load, worn
   * over the ground once its pictures are in.
   */
  private startRock() {
    const worker = new Worker(new URL('./rockGround.worker.ts', import.meta.url), { type: 'module' });
    const r: RockState = {
      worker,
      bake: null,
      dress: new Map(),
      tiles: [],
      sprites: dressSprites(),
      bakedK: -1,
      lastK: -1,
      kSince: 0,
      queue: [],
      depth: null,
      applied: false,
      pending: new Set(),
      busy: true,
      job: 0,
      shown: false,
      depthPending: false,
      lastBuildMs: 0,
      pieceMs: 0,
      pieces: [],
    };
    this.rockState = r;
    worker.onmessage = (e: MessageEvent<RockDone>) => void this.rockBuilt(e.data);
    this.postRock(sectorsOf(this.g.half));
  }

  /** Sends sectors to the worker to build, from the view's heights as they are now. */
  private postRock(sectors: [number, number][]) {
    const r = this.rockState!;
    r.busy = true;
    const broken = this.g.chunks.filter((c) => c.broken && !c.solid);
    const rubble = new Float32Array(broken.flatMap((c) => [c.x, c.y, c.r]));
    const job: RockJob = { id: ++r.job, field: this.field.slice(), n: FN, half: this.g.half, peak: this.g.peak, rubble, sectors };
    r.worker?.postMessage(job, [job.field.buffer]);
  }

  private async rockBuilt(done: RockDone) {
    const r = this.rockState;
    if (!r || this.dead || r.kit) return;
    if (this.live) {
      const live = this.live;
      if (!live.painted) {
        const [face, top] = await Promise.all([PAINTINGS[ROCK_PAINT.face]?.(), PAINTINGS[ROCK_PAINT.top]?.()]);
        if (!face || !top || this.dead) return;
        await live.paint(this.g.half, face, top, r.sprites);
        if (this.dead) return;
      }
      for (const b of done.built) live.setSector(b.at, b.mesh);
      if (!r.shown) await live.warm();
      r.busy = false;
      r.lastBuildMs = done.ms;
      r.shown = true;
      // (the 2D layer's depth again: the rock changed)
      r.bakedK = -1;
      return;
    }
    if (!r.bake) {
      const [face, top] = await Promise.all([PAINTINGS[ROCK_PAINT.face]?.(), PAINTINGS[ROCK_PAINT.top]?.()]);
      if (!face || !top || this.dead) return;
      const bake = await RockBake.make(this.g.half, face, top);
      if (this.dead) {
        bake.dispose();
        return;
      }
      for (const b of done.built) bake.setSector(b.at, b.mesh);
      await bake.warm(Math.max(0.1, this.k));
      if (this.dead) {
        bake.dispose();
        return;
      }
      r.bake = bake;
      r.tiles = bake.tiles().map((t) => ({ ...t, canvas: document.createElement('canvas'), sprite: null }));
    }
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const b of done.built) {
      r.bake.setSector(b.at, b.mesh);
      r.dress.set(`${b.at[0]},${b.at[1]}`, b.mesh.dress);
      x0 = Math.min(x0, b.at[0]);
      x1 = Math.max(x1, b.at[0] + SECTOR);
      y0 = Math.min(y0, b.at[1]);
      y1 = Math.max(y1, b.at[1] + SECTOR);
    }
    r.busy = false;
    r.lastBuildMs = done.ms;
    if (r.bakedK > 0) {
      // (a rebuild: the depth again, and the tiles the rebuilt rock can show in: north by its height at most)
      const north = y0 - this.g.peak * r.bakedK - 2;
      const redo: ('depth' | number)[] = ['depth'];
      r.tiles.forEach((t, i) => {
        if (t.x < x1 + 2 && t.x + t.size > x0 - 2 && t.v < y1 + 2 && t.v + t.size > north) redo.push(i);
      });
      r.queue = [...redo, ...r.queue.filter((q) => !redo.includes(q))];
    }
  }

  /** R5.7: rock broke over x0..x1, y0..y1: its sectors (and their neighbours, whose walls face it) are built again. */
  private rockBroke(x0: number, y0: number, x1: number, y1: number) {
    const r = this.rockState;
    if (!r) return;
    const m = 4;
    for (let y = Math.floor((y0 - m) / SECTOR) * SECTOR; y < y1 + m; y += SECTOR)
      for (let x = Math.floor((x0 - m) / SECTOR) * SECTOR; x < x1 + m; x += SECTOR) r.pending.add(`${x},${y}`);
  }

  /** R5.7: the baked rock brought up to the lean and the breaks, one piece a frame, and shown once it is whole. */
  private syncRock(k: number) {
    const r = this.rockState;
    if (!r) return;
    if (!r.busy && r.pending.size) {
      const next = [...r.pending].map((s) => s.split(',').map(Number) as [number, number]);
      r.pending.clear();
      if (r.kit) {
        // R5.10.1: the kit's blocks as the rules stand them, and the 2D layer's depth again
        this.live?.syncKit();
        r.bakedK = -1;
      } else this.postRock(next);
    }
    if (this.live) {
      // R5.10: the rock is drawn live; its depth for the 2D layer is made again when the lean has held a quarter of
      // a second, or the rock changed
      const now = performance.now();
      if (k !== r.lastK) {
        r.lastK = k;
        r.kSince = now;
      }
      if (r.shown && !r.depthPending && k !== r.bakedK && now - r.kSince > 250 && k > 0.01) {
        const at = k;
        r.depthPending = true;
        void this.live.depth(at, PX).then((depth) => {
          r.depthPending = false;
          if (this.dead || this.rockState !== r) return;
          r.bakedK = at;
          r.depth = depth;
          r.applied = true;
          this.k = at;
          this.applyRockDepth(0, PX - 1);
          rockDepth().source.update();
          this.version++;
        });
      }
      return;
    }
    const on = PAINT.rock && !!r.bake;
    if (!on) {
      if (r.applied) {
        // (the column walk's own depth again)
        r.applied = false;
        r.bakedK = -1;
        this.k = -1;
      }
      this.rock.visible = false;
      return;
    }
    const now = performance.now();
    if (k !== r.lastK) {
      r.lastK = k;
      r.kSince = now;
    }
    // a new lean: once it has held a quarter of a second (the tilt eases in), the whole rock again
    if (k !== r.bakedK && now - r.kSince > 250 && k > 0.01) {
      r.bakedK = k;
      r.shown = false;
      r.applied = false;
      r.queue = ['depth', ...r.tiles.map((_, i) => i)];
    }
    // (new rock's buffers go to the GPU a few milliseconds a frame first)
    if (r.bake!.uploadNext(4)) return;
    const piece = r.depthPending ? undefined : r.queue.shift();
    const t = performance.now();
    if (piece === 'depth') {
      const at = r.bakedK;
      r.depthPending = true;
      void r.bake!.bakeDepth(at, PX).then((depth) => {
        r.depthPending = false;
        if (this.dead || this.rockState !== r || r.bakedK !== at) return;
        r.depth = depth;
        r.applied = true;
        this.applyRockDepth(0, PX - 1);
        rockDepth().source.update();
        this.version++;
      });
    } else if (piece !== undefined) this.bakeRockTile(piece);
    if (piece !== undefined) {
      r.pieceMs = Math.max(r.pieceMs, performance.now() - t);
      r.pieces.push(`${piece}:${Math.round(performance.now() - t)}`);
    }
    if (!r.queue.length && !r.depthPending && r.bakedK === k && r.depth) r.shown = true;
    this.rock.visible = r.shown && r.bakedK === k;
    if (this.rock.visible) this.paint.visible = false;
  }

  /** R5.7: the baked rock's timings, for the dev fight's checks (`__rtScene.groundView.rockReport`). */
  get rockReport() {
    const r = this.rockState;
    return r && { buildMs: r.lastBuildMs, worstPieceMs: Math.round(r.pieceMs), pieces: r.pieces.slice(-24), shown: r.shown, queued: r.queue.length };
  }

  /** R5.7: one baked tile, its dressing drawn in where the rock's depth shows its ground. */
  private bakeRockTile(i: number) {
    const r = this.rockState!;
    const t = r.tiles[i]!;
    const k = r.bakedK;
    r.bake!.bakeTile(t, k, t.canvas);
    const c = t.canvas.getContext('2d')!;
    const half = this.g.half;
    const m = (half * 2) / PX;
    const sq = t.canvas.height / t.canvas.width;
    const items: [number, number, number, number, number][] = [];
    for (const d of r.dress.values())
      for (let q = 0; q + 4 < d.length; q += 5) {
        const x = d[q]!;
        const y = d[q + 1]!;
        const v = y - d[q + 2]! * k;
        if (x < t.x - 2 || x > t.x + t.size + 2 || v < t.v - 2 || v > t.v + t.size + 2) continue;
        // seen only where the rock drawn on its spot is its own ground (or behind it)
        const px = Math.floor((x + half) / m);
        const row = Math.floor((v + half) / m);
        if (r.depth && px >= 0 && row >= 0 && px < PX && row < PX) {
          const e = (r.depth[(row * PX + px) * 4]! << 8) | r.depth[(row * PX + px) * 4 + 1]!;
          if ((e / 65535) * 2 * half - half > y + 0.5) continue;
        }
        items.push([x, y, v, d[q + 3]!, d[q + 4]!]);
      }
    items.sort((a, b) => a[1] - b[1]);
    for (const [x, , v, kind, size] of items) {
      const set = r.sprites[kind]!;
      const img = set[Math.floor((((x * 7.3 + v * 3.1) % set.length) + set.length) % set.length)]!;
      const w = size * PPM * 1.1;
      const h = (w * img.height) / img.width;
      c.drawImage(img, (x - t.x) * PPM - w / 2, (v - t.v) * PPM * sq - h * 0.9, w, h);
    }
    if (!t.sprite) {
      t.sprite = new Sprite(Texture.from(t.canvas));
      t.sprite.position.set(t.x, t.v);
      t.sprite.width = t.sprite.height = t.size;
      this.rock.addChild(t.sprite);
    } else t.sprite.texture.source.update();
  }

  /** R5.7: the baked rock's depth over the texture's columns c0..c1, in place of the column walk's. */
  private applyRockDepth(c0: number, c1: number) {
    const r = this.rockState;
    if (!r || !r.applied || !r.depth || r.bakedK !== this.k) return;
    const bytes = rockDepth().data;
    const half = this.g.half;
    for (let row = 0; row < PX; row++)
      for (let c = c0; c <= c1; c++) {
        const q = row * PX + c;
        const hi = r.depth[q * 4]!;
        const lo = r.depth[q * 4 + 1]!;
        bytes[q * 4] = hi;
        bytes[q * 4 + 1] = lo;
        this.depth[q] = (((hi << 8) | lo) / 65535) * 2 * half - half;
      }
  }

  /**
   * The arena's shape as a plain grey picture, for a painter to paint over (Jan: a painted ground that keeps its
   * elevations): the ground at `deg` of tilt as the screen shows it, squashed by the tilt's cosine, fitted and centred
   * on a sheet `w` × `h` (an image model's 3:2). Tops are lighter the higher they stand, faces darker, the sun's
   * shadows cast. `rect` is where the arena lies on the sheet, so the painting can be cut back out.
   */
  blockout(deg: number, w = 1536, h = 1024) {
    const rad = (deg * Math.PI) / 180;
    this.plain = true;
    this.k = Math.tan(rad);
    this.render(0, PX - 1);
    this.ctx.putImageData(this.img, 0, 0);
    this.plain = false;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#2c2c2c';
    c.fillRect(0, 0, w, h);
    const s = Math.min(w / PX, h / (PX * Math.cos(rad)));
    const rect = {
      x: Math.round((w - PX * s) / 2),
      y: Math.round((h - PX * Math.cos(rad) * s) / 2),
      w: Math.round(PX * s),
      h: Math.round(PX * Math.cos(rad) * s),
    };
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.canvas, rect.x, rect.y, rect.w, rect.h);
    // (the next sync() draws the ground again, at the view's own tilt)
    this.k = -1;
    return { canvas, rect, kind: this.g.kind, print: this.print };
  }

  /** A painted material's colour at tile coordinates (metres), into `out`; false when it isn't painted. */
  private texel(m: Material, u: number, v: number, out: number[]): boolean {
    const d = this.painted[m];
    if (!d) return false;
    const i = Math.floor(((((u / TILE) % 1) + 1) % 1) * TEX);
    const j = Math.floor(((((v / TILE) % 1) + 1) % 1) * TEX);
    const o = (j * TEX + i) * 4;
    out[0] = d[o]!;
    out[1] = d[o + 1]!;
    out[2] = d[o + 2]!;
    return true;
  }

  /** Redraws the texture's columns lo to hi. */
  private render(lo: number, hi: number) {
    const g = this.g;
    const pal = this.pal;
    const k = this.k;
    const data = this.img.data;
    const m = (g.half * 2) / PX;
    const fc = (g.half * 2) / FN;
    const e = fc * 1.5;
    const sl = Math.hypot(SUN.x, SUN.y);
    const sx = -SUN.x / sl;
    const sy = -SUN.y / sl;
    const rise = 1 / SUN.k;
    const step = fc * 2;
    const peak = Math.max(g.peak, 1);
    const rgb = [0, 0, 0];
    const tex = [0, 0, 0];
    const depth = this.depth;
    const bytes = rockDepth().data;
    const half = g.half;
    // R5.2 (the R5 talk's call, so a mesa reads as stacked and not as one flat tone): a face in strata bands from each
    // ledge's lip down, each 8% darker than the one over it, a dark lip under the rim; and each ledge down (about a
    // hill's step) a shade darker, ×0.9, at most three.
    const B = this.stratum;
    const ledge = B * 2;
    const canyon = g.kind === 'canyon' && !this.original;
    const plain = this.plain;
    const paint = this.painting(k);
    const paintA = this.studyDrawn && this.study ? this.study.drawn : this.paintWhole!;
    const paintB = this.studyDrawn ? paintA : (this.paintBroken ?? paintA);
    const first = this.firstChunk;
    for (let px = lo; px <= hi; px++) {
      const x = -g.half + (px + 0.5) * m;
      let horizon = PX;
      for (let wy = PX - 1; wy >= 0 && horizon > 0; wy--) {
        const y = -g.half + (wy + 0.5) * m;
        const h = this.height(x, y);
        const row = Math.round(wy - (h * k) / m);
        if (row >= horizon) continue;
        if (paint) {
          // R5.7: the painting, where the code's layout puts it. Each pixel keeps the chunk it showed when first
          // painted; once that chunk has broken, the broken painting shows there (the same patch, painted broken),
          // and while it is worn its cracks are drawn over the paint.
          const q0 = this.cellAt(x, y);
          const id = q0 < 0 ? -1 : g.top[q0]!;
          let crack = 1;
          if (id >= 0) {
            const c = g.chunks[id]!;
            const worn = rtWear(c);
            if (worn > 0) crack = this.split(c, x, y, worn, sx, sy, m);
          }
          const enc = Math.round(Math.min(1, Math.max(0, (y + half) / (2 * half))) * 65535);
          const mk = this.overlay?.mask.img.data;
          const ck = this.overlay?.cracks.img.data;
          for (let r = Math.max(0, row); r < horizon; r++) {
            const q = r * PX + px;
            let oc = first[q]!;
            if (oc === -2) oc = first[q] = id;
            const gone = oc >= 0 && g.chunks[oc]!.broken;
            const src = gone ? paintB : paintA;
            const mul = oc === id ? crack : 1;
            const o = q * 4;
            if (mk && ck) {
              mk[o] = mk[o + 1] = mk[o + 2] = gone ? 255 : 0;
              ck[o] = ck[o + 1] = ck[o + 2] = clamp(255 * mul);
            }
            data[o] = clamp(src[o]! * mul);
            data[o + 1] = clamp(src[o + 1]! * mul);
            data[o + 2] = clamp(src[o + 2]! * mul);
            data[o + 3] = 255;
            depth[q] = y;
            bytes[o] = enc >> 8;
            bytes[o + 1] = enc & 255;
          }
          horizon = row;
          continue;
        }
        // the top's colour here: its height's tone, lit by its slope, shaded by what stands toward the sun
        const gx = (this.height(x + e, y) - this.height(x - e, y)) / (2 * e);
        const gy = (this.height(x, y + e) - this.height(x, y - e)) / (2 * e);
        // Smooth the lighting normal independently: widening the geometry normal
        // would paint a thick false cliff face over the flat lip itself.
        const faceGx = canyon && Math.hypot(gx, gy) > 0.8
          ? (this.height(x + e * 3, y) - this.height(x - e * 3, y)) / (6 * e) : gx;
        const faceGy = canyon && Math.hypot(gx, gy) > 0.8
          ? (this.height(x, y + e * 3) - this.height(x, y - e * 3)) / (6 * e) : gy;
        const nl = Math.hypot(gx, gy, 1);
        const lit = Math.max(0, (-gx * sx * 0.55 - gy * sy * 0.55 + 0.83) / nl);
        let shade = 1;
        const far = Math.min(40 * step, (peak - h) / rise + step);
        for (let d = step; d < far; d += step)
          if (this.height(x + sx * d, y + sy * d) > h + d * rise + 0.05) {
            shade = 0.56;
            break;
          }
        const steep = k > 0 ? 0 : Math.min(1, Math.max(0, (Math.hypot(gx, gy) - 0.9) / 2));
        const t = Math.min(1, Math.max(0, h / peak)) ** 0.6;
        // which chunk this is, how worn, and whether its neighbour here is another (a seam between blocks)
        const q = this.cellAt(x, y);
        const id = q < 0 ? -1 : g.top[q]!;
        const rubble = q >= 0 && g.rubble[q] === 1;
        const stress = canyon && q >= 0 ? (this.damage[q] ?? 0) : 0;
        let mark = 1;
        if (id >= 0) {
          const c = g.chunks[id]!;
          const qx = this.cellAt(x + m * 1.3, y);
          const qy = this.cellAt(x, y + m * 1.3);
          if (
            (qx >= 0 && g.top[qx] !== id && Math.abs(g.heights[qx]! - h) < 0.4) ||
            (qy >= 0 && g.top[qy] !== id && Math.abs(g.heights[qy]! - h) < 0.4)
          )
            mark = canyon ? 1 - stress * 0.38 : 0.9;
          const worn = rtWear(c);
          if (worn > 0) mark *= this.split(c, x, y, worn, sx, sy, m);
        }
        const low = 0.9 ** Math.min(3, Math.max(0, (peak - h) / ledge));
        const light = (0.42 + 0.8 * lit) * shade * mark * low;
        const enc = Math.round(Math.min(1, Math.max(0, (y + half) / (2 * half))) * 65535);
        const eh = enc >> 8;
        const el = enc & 255;
        const n = this.grain(x * 3, y * 3) * pal.grain + this.grain(x + 7, y) * pal.grain;
        const mat: Material = rubble ? 'rubble' : id >= 0 ? 'top' : 'floor';
        if (plain) {
          rgb[0] = rgb[1] = rgb[2] = (112 + 88 * (h / peak)) * (0.78 + 0.3 * lit) * shade;
        } else if (canyon) {
          const wash = this.grain(x * 0.18, y * 0.18) * 19 + this.grain(x * 1.4, y * 1.4) * 5;
          const stone = id >= 0 || rubble ? this.stone(x / 11, y / 11) : null;
          const exposed = stress > 0.08 || this.grain(x * 0.17 + 4, y * 0.17) > 0.2;
          const joint =
            exposed && stone && stone.joint < 0.025 + stress * 0.025 ? 0.73 - stress * 0.18 : 1;
          const variation = (stone?.tone ?? 0) * (16 + stress * 12);
          const base = id >= 0 ? [211, 155, 101] : [179, 139, 99];
          // Worn mineral washes and fine shallow erosion, not more fracture outlines.
          const scuff = this.grain(x * 0.75 + y * 0.3, y * 2.4) * 8
            + this.grain(x * 4, y * 4) * 3;
          for (let c = 0; c < 3; c++)
            rgb[c] = (base[c]! + wash + variation + scuff) * (0.82 + lit * 0.25) * shade * joint * mark;
          if (id < 0) {
            // Shallow dry runoff and exposed bedrock patches break up the lowest floor.
            const flow = Math.sin(x * 0.07 + 1) * 5 + Math.sin(x * 0.19) * 1.6;
            const width = 0.6 + (this.grain(x * 0.08, 7) + 0.5) * 3;
            const split = 1 + Math.max(0, this.grain(x * 0.09, 21)) * 14;
            const meander = this.grain(x * 0.17, y * 0.2) * 2;
            const channel = Math.min(Math.abs(y - flow + meander), Math.abs(y - flow - split + meander)) / width;
            const flowFade = Math.max(0, Math.min(1, (this.grain(x * 0.11, y * 0.07) + 0.1) * 3));
            const bedrock = Math.max(0, this.grain(x * 0.13 + y * 0.04, y * 0.2) - 0.12) * 3;
            for (let c = 0; c < 3; c++) {
              rgb[c] = rgb[c]! + ([12, -2, -9][c]! * bedrock + Math.max(0, 1 - channel) * 7 * flowFade) * shade;
            }
            const gravel = this.grain(x * 3.5, y * 3.5);
            if (channel > 0.7 && channel < 1.5 && gravel > 0.23 && flowFade > 0.45)
              for (let c = 0; c < 3; c++) rgb[c] = ([179, 139, 96][c]! + gravel * 35) * shade;
            // Fallen chips gather at the banks, leaving the middle quiet and readable.
            const nearBank =
              Math.max(
                this.height(x - 2, y),
                this.height(x + 2, y),
                this.height(x, y - 2),
                this.height(x, y + 2),
              ) >
              h + 1;
            const wideBank = Math.max(this.height(x - 4, y), this.height(x + 4, y),
              this.height(x, y - 4), this.height(x, y + 4)) > h + 2;
            const pile = this.grain(x * 0.22 + 3, y * 0.19) > 0.04;
            if (nearBank) for (let c = 0; c < 3; c++) rgb[c] = rgb[c]! * 0.85;
            if ((wideBank && pile) || rubble) {
              // A few larger angular fragments with smaller chips around them,
              // clustered in pockets instead of a dotted border along every bank.
              const block = this.stone(x / 1.5, y / 1.2);
              const chip = this.stone(x * 2.4, y * 2.4);
              const big = block.distance < 0.11 && block.tone > -0.05;
              const small = chip.distance < 0.07 && chip.tone > 0.05;
              if (big || small) {
                const facet = big ? block.tone * 35 : chip.tone * 22;
                for (let c = 0; c < 3; c++) rgb[c] = ([196, 150, 104][c]! + facet) * (big ? block.facet : chip.facet) * shade;
              } else if (block.distance < 0.18 && block.tone > -0.05)
                for (let c = 0; c < 3; c++) rgb[c] = rgb[c]! * 0.76;
            }
          }
        } else if (this.texel(mat, x, y, tex)) {
          const tone = 0.8 + 0.45 * t;
          for (let c = 0; c < 3; c++) rgb[c] = tex[c]! * tone * light;
        } else {
          // rubble: broken stones, each its own tone
          const stones = rubble
            ? 1 + this.grain(x * 5, y * 5) * 0.7 + this.grain(x * 11, y * 11) * 0.4
            : 1;
          for (let c = 0; c < 3; c++) {
            let col = pal.low[c]! + (pal.high[c]! - pal.low[c]!) * t;
            col += (pal.face[c]! * 0.6 - col) * steep * 0.7;
            if (rubble) col += (pal.fresh[c]! * 0.8 - col) * 0.65;
            rgb[c] = col * light * stones + n;
          }
        }
        const span = horizon - row;
        const from = Math.max(0, row);
        for (let r = from; r < horizon; r++) {
          const o = (r * PX + px) * 4;
          const below = r - row;
          if ((span <= 2 || below === 0) && !(canyon && Math.hypot(gx, gy) > 0.8)) {
            // the top; a rim over a face catches the light
            const rim = span > 2 ? (canyon ? 1.2 : 1.22) : 1;
            data[o] = clamp(rgb[0]! * rim);
            data[o + 1] = clamp(rgb[1]! * rim);
            data[o + 2] = clamp(rgb[2]! * rim);
          } else {
            // the face under it: a painted face darker toward its foot, else strata bands (R5.2)
            const zf = h - (below * m) / k;
            const foot = 0.62 + 0.3 * (1 - below / span);
            if (plain) {
              const toSun = Math.max(0, (-faceGx * sx - faceGy * sy) / Math.max(1, Math.hypot(faceGx, faceGy)));
              data[o] = data[o + 1] = data[o + 2] = clamp(78 * (0.72 + toSun * 0.5) * (0.8 + foot * 0.3));
            } else if (canyon) {
              const strata = zf / 6 + this.grain(x * 0.12, zf * 0.1) * 0.45;
              const stone = this.stone(x / 9, strata);
              const exposed = stress > 0.08 || this.grain(x * 0.13, zf * 0.15 + 8) > 0.2;
              const joint = exposed && stone.joint < 0.025 + stress * 0.035 ? 0.73 - stress * 0.22 : 1;
              const band = Math.floor(strata);
              const mineral = this.grain(band * 3.7, x * 0.08) * 10;
              // Uneven sediment beds and eroded vertical flutes catch the light independently.
              // Bands wander and fade rather than drawing an uninterrupted stack of stripes.
              const bed = zf / 1.8 + this.grain(x * 0.18, zf * 0.12) * 1.1
                + this.grain(x * 0.7, zf * 0.2) * 0.3;
              const seam = bed - Math.floor(bed);
              const strataLight = this.grain(x * 0.3, zf * 0.2) > -0.12
                ? seam < 0.08 ? 0.8 : seam < 0.18 ? 1.08 : 1 : 1;
              const flutes = this.grain(x * 0.75, zf * 0.14) * 20
                + this.grain(x * 2.3, zf * 1.8) * 5;
              const top = id >= 0 ? g.chunks[id]!.top : h;
              const underLip = top - zf < 0.55 ? 0.78 : 1;
              const orientation = Math.max(0, (-faceGx * sx - faceGy * sy) / Math.max(1, Math.hypot(faceGx, faceGy)));
              const shadeFace = (0.64 + orientation * 0.18 + Math.min(1, Math.max(0, zf / peak)) * 0.13) * underLip;
              for (let c = 0; c < 3; c++)
                data[o + c] = clamp(
                  ([199, 118, 66][c]! + stone.tone * (20 + stress * 16) + mineral + flutes) * shadeFace * strataLight * joint * mark,
                );
            } else if (this.texel('face', x, -zf, tex)) {
              for (let c = 0; c < 3; c++) data[o + c] = clamp(tex[c]! * foot * mark);
            } else {
              // (bands counted from this ledge's lip, their edges wandering a little along the face)
              const down = h - zf;
              const lip = down < B * 0.22;
              const n = Math.floor((down + this.grain(x * 0.15, h * 0.2) * B * 0.5) / B);
              const tone = lip
                ? 0.42
                : Math.max(0.5, 1.12 - 0.08 * n) *
                  (1 + pal.strata * 0.5 * this.grain(n * 3.7, x * 0.04));
              const fn = this.grain(x * 2.5, zf * 6) * pal.grain;
              for (let c = 0; c < 3; c++)
                data[o + c] = clamp(pal.face[c]! * tone * low * mark + fn);
            }
          }
          data[o + 3] = 255;
          const q = r * PX + px;
          depth[q] = y;
          bytes[q * 4] = eh;
          bytes[q * 4 + 1] = el;
        }
        horizon = row;
      }
      // anything left above the last row drawn is past the map's far edge
      for (let r = 0; r < horizon; r++) {
        const o = (r * PX + px) * 4;
        data[o] = data[o + 1] = data[o + 2] = 0;
        data[o + 3] = 0;
        depth[r * PX + px] = -half;
        bytes[(r * PX + px) * 4] = bytes[(r * PX + px) * 4 + 1] = 0;
      }
    }
  }

  destroy() {
    this.dead = true;
    if (this.rockState) {
      this.rockState.worker?.terminate();
      this.rockState.bake?.dispose();
      this.rockState = null;
    }
    this.rock.destroy({ children: true, texture: true, textureSource: true });
    this.sprite.destroy({ texture: true, textureSource: true });
    this.paint.destroy({ children: true, texture: true, textureSource: true });
  }
}

/** R5.7: a canvas the texture's size, as a sprite, every pixel at `fill` (opaque). */
type Overlay = { sprite: Sprite; ctx: CanvasRenderingContext2D; img: ImageData };
function overlay(fill: number): Overlay {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(PX, PX);
  img.data.fill(fill);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
  ctx.putImageData(img, 0, 0);
  return { sprite: new Sprite(Texture.from(canvas)), ctx, img };
}

/** Smooth noise fixed to the world, −1 to 1 (a hash on a unit grid, eased between its corners). */
function wobble(x: number, y: number, seed: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const h = (a: number, b: number) => {
    let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 2147483647);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  const top = h(i, j) * (1 - su) + h(i + 1, j) * su;
  const low = h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su;
  return top * (1 - sv) + low * sv;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/**
 * R5.2: whether rock nearer the eye hides the point (x, y) drawn z metres up, give or take `margin` metres
 * (GroundView.hides); the things, debris and fire drawn as Graphics skip what it hides, piece by piece.
 */
export type Hidden = (x: number, y: number, z: number, margin: number) => boolean;
const NONE: Hidden = () => false;

// ── Debris ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** A chunk thrown by a break: it flies, lands, skips once and lies there. */
interface Chunk {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  rot: number;
  spin: number;
  colour: number;
  bounced: boolean;
  rest: boolean;
  /** A leaf or a splinter: it drifts down slowly. */
  light: boolean;
}

/** Everything thrown up by breaking the ground and what stands on it: flying chunks, then pebbles where they lie. */
export class Debris {
  /** The pebbles lying where they landed, drawn once each. */
  readonly resting = new Graphics();
  private rested = 0;
  private restK = -1;
  private chunks: Chunk[] = [];
  private readonly rnd: () => number;
  constructor(seed: number) {
    this.rnd = mulberry32(hashSeed(`debris/${seed >>> 0}`));
  }

  /**
   * Throws `count` chunks from (x, y, z): out all round, or back along −dir in a fan when `dir` is given (a shot's
   * bite spits rock back the way it came). `size` is a chunk's radius, `speed` metres a second.
   */
  burst(
    x: number,
    y: number,
    z: number,
    count: number,
    size: number,
    speed: number,
    colours: readonly number[],
    dir: number | null = null,
    light = false,
  ) {
    const r = this.rnd;
    for (let i = 0; i < count; i++) {
      const a = dir === null ? r() * Math.PI * 2 : dir + Math.PI + (r() - 0.5) * 2.2;
      const sp = speed * (0.3 + r() * 0.9);
      this.chunks.push({
        x: x + Math.cos(a) * size * 2 * r(),
        y: y + Math.sin(a) * size * 2 * r(),
        z: z + r() * size * 2,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        vz: speed * (0.5 + r() * 0.9) * (light ? 0.5 : 1),
        r: size * (0.35 + r() * r() * 1.4),
        rot: r() * Math.PI,
        spin: (r() - 0.5) * 14,
        colour: colours[Math.floor(r() * colours.length)]!,
        bounced: false,
        rest: false,
        light,
      });
    }
    // the oldest pebbles go once there are too many
    // (each is drawn again every frame: a few hundred is what a frame has room for)
    if (this.chunks.length > 260) this.chunks.splice(0, this.chunks.length - 260);
  }

  step(dt: number, ground: (x: number, y: number) => number, scale: number) {
    const grav = 30 * scale;
    for (const c of this.chunks) {
      if (c.rest) continue;
      c.vz -= grav * dt * (c.light ? 0.25 : 1);
      if (c.light) {
        c.vx *= 1 - 2.5 * dt;
        c.vy *= 1 - 2.5 * dt;
        c.vz = Math.max(c.vz, -2.5 * scale);
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.rot += c.spin * dt;
      const h = ground(c.x, c.y);
      if (c.z > h) continue;
      c.z = h;
      if (!c.bounced && !c.light && c.vz < -3 * scale) {
        c.bounced = true;
        c.vz *= -0.32;
        c.vx *= 0.45;
        c.vy *= 0.45;
        c.spin *= 0.5;
      } else c.rest = true;
    }
  }

  /**
   * Draws the chunks at their height (k up the screen a metre), each with its shadow on the ground under it. Only
   * what flies is redrawn each frame: a chunk that comes to rest is added once to `resting`, which is kept.
   */
  draw(
    gr: Graphics,
    shadow: Graphics,
    k: number,
    ground: (x: number, y: number) => number,
    hidden: Hidden = NONE,
  ) {
    gr.clear();
    shadow.clear();
    if (k !== this.restK || this.rested > 1600) {
      this.restK = k;
      this.rested = 0;
      this.resting.clear();
    }
    let flying = 0;
    for (const c of this.chunks) {
      const sy = c.y - c.z * k;
      // (R5.2: one behind rock nearer the eye isn't drawn; a pebble that comes to rest there never is)
      const behind = hidden(c.x, c.y, c.z, c.r + 0.1);
      if (c.rest) {
        if (behind) continue;
        const rc = Math.cos(c.rot) * c.r;
        const rs = Math.sin(c.rot) * c.r;
        this.resting
          .poly([
            c.x + rc,
            sy + rs,
            c.x - rs * 0.7,
            sy + rc * 0.7,
            c.x - rc * 0.8,
            sy - rs * 0.8,
            c.x + rs * 0.55,
            sy - rc * 0.55,
          ])
          .fill({ color: c.colour });
        this.rested++;
        continue;
      }
      this.chunks[flying++] = c;
      if (behind) continue;
      {
        const h = ground(c.x, c.y);
        const up = c.z - h;
        shadow
          .ellipse(c.x + SUN.x * up * SUN.k, c.y - h * k + SUN.y * up * SUN.k, c.r, c.r * 0.7)
          .fill({ color: 0x000000, alpha: 0.3 });
      }
      const cs = Math.cos(c.rot) * c.r;
      const sn = Math.sin(c.rot) * c.r;
      // an uneven four-sided chip
      gr.poly([
        c.x + cs,
        sy + sn,
        c.x - sn * 0.7,
        sy + cs * 0.7,
        c.x - cs * 0.8,
        sy - sn * 0.8,
        c.x + sn * 0.55,
        sy - cs * 0.55,
      ]).fill({ color: c.colour });
    }
    this.chunks.length = flying;
  }

  clear() {
    this.chunks = [];
    this.resting.clear();
    this.rested = 0;
  }
}

// ── Things ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** A thing's seeded roughness, so each boulder is its own shape. */
function lobes(t: RtThing, n: number, rough: number): number[] {
  const r = mulberry32(hashSeed(`thing/${t.id}/${t.was}`));
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(1 + (r() - 0.5) * 2 * rough);
  return out;
}

function roughCircle(gr: Graphics, x: number, y: number, rad: number, ks: number[]) {
  const n = ks.length;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(x + Math.cos(a) * rad * ks[i]!, y + Math.sin(a) * rad * ks[i]!);
  }
  gr.poly(pts);
}

/** A box's corners, grown by `grow`, moved by (ox, oy). */
function boxPts(t: RtThing, grow = 0, ox = 0, oy = 0): number[] {
  const c = Math.cos(t.ang);
  const s = Math.sin(t.ang);
  const hw = t.w / 2 + grow;
  const hd = t.d / 2 + grow;
  const pts: number[] = [];
  for (const [a, b] of [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ] as const)
    pts.push(t.x + ox + a * c - b * s, t.y + oy + a * s + b * c);
  return pts;
}

/** A box's walls between its foot (moved by oyB) and its top (by oyT): each side a quad, the near ones drawn last. */
function walls(gr: Graphics, t: RtThing, oyB: number, oyT: number, colour: number, dark: number) {
  if (Math.abs(oyB - oyT) < 0.01) return;
  const b = boxPts(t, 0, 0, oyB);
  const u = boxPts(t, 0, 0, oyT);
  const sides = [0, 1, 2, 3].sort(
    (p, q) =>
      b[p * 2 + 1]! + b[((p + 1) % 4) * 2 + 1]! - (b[q * 2 + 1]! + b[((q + 1) % 4) * 2 + 1]!),
  );
  for (const i of sides) {
    const j = (i + 1) % 4;
    const facesLeft = b[i * 2]! + b[j * 2]! < 2 * t.x;
    gr.poly([
      b[i * 2]!,
      b[i * 2 + 1]!,
      b[j * 2]!,
      b[j * 2 + 1]!,
      u[j * 2]!,
      u[j * 2 + 1]!,
      u[i * 2]!,
      u[i * 2 + 1]!,
    ]).fill({
      color: facesLeft ? colour : dark,
    });
  }
}

export const STONE = 0x6e675a;
export const STONE_LIT = 0x9a917e;
export const STONE_DARK = 0x3e3a32;
export const WOOD = 0x5a4028;
const WOOD_LIT = 0x8a6a44;
const PLASTER = 0x9a8c74;
const PLASTER_DARK = 0x6a5e4c;
const ROOF = 0x3c3a40;
const ROOF_LIT = 0x5c5866;
export const LEAF = 0x2c4a26;
export const LEAF_LIT = 0x4c7038;

/** What a thing breaks into, by what it was. */
export function chunkColours(kind: string): number[] {
  if (kind === 'tree' || kind === 'ancient') return [WOOD, WOOD_LIT, LEAF, LEAF_LIT];
  if (kind === 'cart') return [WOOD, WOOD_LIT];
  if (kind === 'house' || kind === 'hall' || kind === 'tower' || kind === 'pagoda')
    return [WOOD, PLASTER, PLASTER_DARK, ROOF, ROOF_LIT];
  return [STONE, STONE_LIT, STONE_DARK];
}

/** How far a leaning or falling thing has tipped, 0 standing to π/2 down. */
function tip(t: RtThing): number {
  if (t.state === 'lean') return 0.06 + 0.05 * Math.min(1, t.t / leanSeconds(t));
  if (t.state === 'falling') {
    const u = Math.min(1, t.t / fallSeconds(t));
    return 0.11 + (Math.PI / 2 - 0.11) * u * u;
  }
  return 0;
}

/**
 * Draws every thing, far ones first: shadows into `shadow`, bodies into `body`, tree crowns into `crowns` (over the
 * figures, faded where a fighter stands under one), and the landing strip of anything about to fall into `warn`. A
 * thing's foot sits base × k up the screen and its top its height more, so a house shows its near walls. R5.2: one
 * wholly behind rock nearer the eye is skipped, and a crown behind it too (`hidden`, which changes when the rock
 * does: `rockRev`).
 */
export function drawThings(
  g: RtGround,
  shadow: Graphics,
  body: Graphics,
  crowns: Graphics,
  warn: Graphics,
  near: (x: number, y: number, r: number) => boolean,
  now: number,
  k: number,
  hidden: Hidden = NONE,
  rockRev = 0,
) {
  // Nothing is redrawn while nothing changed (Jan: "it also lags massively"): the things only move while one leans
  // or falls, and a crown only fades as a fighter walks under or out from under it.
  let moving = false;
  let under = '';
  for (const t of g.things) {
    if (t.state === 'lean' || t.state === 'falling') moving = true;
    else if (
      t.crown > 0 &&
      t.state === 'whole' &&
      (near(t.x, t.y - (t.base + t.h) * k, t.crown / 2) || near(t.x, t.y, t.crown / 2))
    )
      under += `${t.id},`;
  }
  for (const t of g.dress)
    if (
      t.crown > 0 &&
      t.state === 'whole' &&
      (near(t.x, t.y - (t.base + t.h) * k, t.crown / 2) || near(t.x, t.y, t.crown / 2))
    )
      under += `${t.id},`;
  const key = `${g.thingRev}|${k}|${rockRev}|${under}`;
  const cache = body as Graphics & { thingsKey?: string; thingsOf?: RtGround };
  if (!moving && cache.thingsKey === key && cache.thingsOf === g) return;
  cache.thingsKey = moving ? '' : key;
  cache.thingsOf = g;
  shadow.clear();
  body.clear();
  crowns.clear();
  warn.clear();
  const sk = SUN.k;
  const order = (g.dress.length ? g.things.concat(g.dress) : g.things.slice()).sort(
    (a, b) => a.y - b.y,
  );
  for (const t of order) {
    const lean = tip(t);
    const oyB = -t.base * k;
    const gy = t.y + oyB;
    {
      // (its foot's near edge, its middle and its top all behind rock: not drawn)
      const r = Math.max(t.w, t.d) / 2;
      const up = t.kind === 'rubble' || t.kind === 'fallen' ? t.d : Math.cos(lean) * t.h;
      const out = Math.sin(lean) * t.h;
      const tx = t.x + Math.cos(t.dir) * out;
      const ty = t.y + Math.sin(t.dir) * out;
      if (
        hidden(t.x, t.y + r, t.base, r * 0.3) &&
        hidden(t.x, t.y, t.base + up * 0.5, r) &&
        hidden(tx, ty, t.base + up, r)
      )
        continue;
    }
    if (t.state === 'lean' || t.state === 'falling') {
      // where it will land: a strip from its foot, its height long, pulsing as it comes down
      const ux = Math.cos(t.dir);
      const uy = Math.sin(t.dir);
      const nx = -uy * (t.w / 2);
      const ny = ux * (t.w / 2);
      const L = t.h;
      const pulse = 0.18 + 0.12 * Math.sin(now * 14);
      warn
        .poly([
          t.x + nx,
          gy + ny,
          t.x + ux * L + nx,
          gy + uy * L + ny,
          t.x + ux * L - nx,
          gy + uy * L - ny,
          t.x - nx,
          gy - ny,
        ])
        .fill({ color: 0x000000, alpha: 0.25 + pulse * (t.state === 'falling' ? 1.5 : 1) });
    }
    if (t.kind === 'rubble') {
      const r = mulberry32(hashSeed(`rubble/${t.id}`));
      const big = Math.max(t.w, t.d) / 2;
      const count = Math.min(46, 10 + Math.round(big * 4));
      const cols = t.charred ? CHAR : chunkColours(t.was);
      for (let i = 0; i < count; i++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * big;
        const s = (0.12 + r() * 0.32) * Math.max(1, big / 4);
        const x = t.x + Math.cos(a) * d;
        const y = gy + Math.sin(a) * d;
        shadow.circle(x + s * 0.3, y + s * 0.4, s).fill({ color: 0x000000, alpha: 0.25 });
        const rot = r() * Math.PI;
        const cs = Math.cos(rot) * s;
        const sn = Math.sin(rot) * s;
        body
          .poly([
            x + cs,
            y + sn,
            x - sn * 0.7,
            y + cs * 0.7,
            x - cs * 0.8,
            y - sn * 0.8,
            x + sn * 0.6,
            y - cs * 0.6,
          ])
          .fill({ color: cols[Math.floor(r() * cols.length)]! });
      }
      continue;
    }
    if (t.kind === 'fallen') {
      const tree = (t.was === 'tree' || t.was === 'ancient') && !t.charred;
      const oyT = -(t.base + t.h) * k;
      shadow
        .poly(boxPts(t, 0, SUN.x * t.h * sk, oyB + SUN.y * t.h * sk))
        .fill({ color: 0x000000, alpha: 0.3 });
      walls(body, t, oyB, oyT, tree ? 0x4a3420 : STONE_DARK, tree ? 0x3a2818 : 0x2e2a24);
      body.poly(boxPts(t, 0, 0, oyT)).fill({ color: tree ? WOOD : STONE });
      body
        .poly(boxPts(t, -t.d * 0.25, 0, oyT))
        .fill({ color: tree ? 0x6e5034 : STONE_LIT, alpha: 0.6 });
      if (tree) {
        // its crown, lying at the far end
        const far = t.w / 2;
        const cx = t.x + Math.cos(t.ang) * far;
        const cy = t.y + oyT + Math.sin(t.ang) * far;
        body.circle(cx, cy, Math.max(1.5, t.d * 3)).fill({ color: LEAF, alpha: 0.85 });
        body
          .circle(cx - t.d, cy - t.d, Math.max(1, t.d * 1.8))
          .fill({ color: LEAF_LIT, alpha: 0.6 });
      } else {
        // broken where it struck: gaps across it
        const c = Math.cos(t.ang);
        const s = Math.sin(t.ang);
        for (const u of [-0.18, 0.2]) {
          const mx = t.x + c * t.w * u;
          const my = t.y + oyT + s * t.w * u;
          body
            .moveTo(mx - s * t.d * 0.5, my + c * t.d * 0.5)
            .lineTo(mx + s * t.d * 0.5, my - c * t.d * 0.5)
            .stroke({ color: 0x14100c, width: Math.max(0.08, t.d * 0.12) });
        }
      }
      continue;
    }
    // a standing (or tipping) thing: its top moves out along `dir` as it tips, and stands its height up the screen
    const reach = Math.sin(lean) * t.h;
    const tz = Math.cos(lean) * t.h;
    const tx = t.x + Math.cos(t.dir) * reach;
    const tgy = gy + Math.sin(t.dir) * reach;
    const ty = tgy - tz * k;
    const sx = SUN.x * tz * sk;
    const sy = SUN.y * tz * sk;
    switch (t.kind) {
      case 'tree':
      case 'ancient': {
        shadow
          .moveTo(t.x, gy)
          .lineTo(tx + sx, tgy + sy)
          .stroke({ color: 0x000000, width: t.w, alpha: 0.3, cap: 'round' });
        shadow.circle(tx + sx, tgy + sy, t.crown / 2).fill({ color: 0x000000, alpha: 0.28 });
        body.moveTo(t.x, gy).lineTo(tx, ty).stroke({ color: WOOD, width: t.w, cap: 'round' });
        body
          .moveTo(t.x - t.w * 0.2, gy)
          .lineTo(tx - t.w * 0.2, ty)
          .stroke({ color: WOOD_LIT, width: t.w * 0.25, alpha: 0.6 });
        const ks = lobes(t, 14, 0.12);
        const r = t.crown / 2;
        const under = near(tx, ty, r) || near(t.x, t.y, r);
        const a = under ? 0.3 : 0.95;
        if (hidden(tx, tgy, t.base + tz, r)) break;
        roughCircle(crowns, tx, ty, r, ks);
        crowns.fill({ color: LEAF, alpha: a });
        roughCircle(crowns, tx - r * 0.18, ty - r * 0.22, r * 0.62, ks);
        crowns.fill({ color: LEAF_LIT, alpha: a * 0.7 });
        break;
      }
      case 'house':
      case 'hall': {
        const oyT = oyB - t.h * k;
        shadow.poly(boxPts(t, 0, sx, oyB + sy)).fill({ color: 0x000000, alpha: 0.35 });
        walls(body, t, oyB, oyT, PLASTER, PLASTER_DARK);
        // a hipped roof: two slopes either side of the ridge along its length, the lit one up and to the left
        body.poly(boxPts(t, 0.35, 0, oyT)).fill({ color: ROOF });
        const c = Math.cos(t.ang);
        const s = Math.sin(t.ang);
        const hw = t.w / 2 + 0.35;
        const hd = t.d / 2 + 0.35;
        const ridge = hw - hd * 0.8;
        const cy = t.y + oyT;
        const half = [-hw, -hd, hw, -hd, ridge, 0, -ridge, 0];
        const pts: number[] = [];
        for (let i = 0; i < half.length; i += 2)
          pts.push(t.x + half[i]! * c - half[i + 1]! * s, cy + half[i]! * s + half[i + 1]! * c);
        body.poly(pts).fill({ color: ROOF_LIT });
        body
          .moveTo(t.x - ridge * c, cy - ridge * s)
          .lineTo(t.x + ridge * c, cy + ridge * s)
          .stroke({ color: 0x8a7a5a, width: 0.25 });
        // the tiles' rows
        for (let q = -hd + 0.6; q < hd; q += 0.6) {
          const w = hw - Math.abs(q) * 0.8;
          body
            .moveTo(t.x - w * c - q * s, cy - w * s + q * c)
            .lineTo(t.x + w * c - q * s, cy + w * s + q * c);
        }
        body.stroke({ color: 0x24222a, width: 0.06, alpha: 0.7 });
        cracks(body, t, t.x, cy);
        break;
      }
      case 'tower':
      case 'pagoda': {
        shadow
          .moveTo(t.x, gy)
          .lineTo(tx + sx, tgy + sy)
          .stroke({ color: 0x000000, width: t.w, alpha: 0.35, cap: 'butt' });
        const tiers = t.kind === 'pagoda' ? 5 : 3;
        for (let i = 0; i <= tiers; i++) {
          const u = i / tiers;
          const x = t.x + (tx - t.x) * u;
          const y = gy + (ty - gy) * u;
          const w = (t.w / 2) * (1.3 - 0.55 * u);
          body
            .rect(x - w, y - w, w * 2, w * 2)
            .fill({ color: i % 2 ? ROOF_LIT : ROOF })
            .stroke({ color: 0x8a6a3a, width: 0.12 });
        }
        body.circle(tx, ty, t.w * 0.12).fill({ color: 0xc8a050 });
        cracks(body, t, tx, ty);
        break;
      }
      case 'wall':
      case 'cart': {
        const oyT = oyB - t.h * k;
        const cart = t.kind === 'cart';
        shadow.poly(boxPts(t, 0, sx, oyB + sy)).fill({ color: 0x000000, alpha: 0.32 });
        walls(body, t, oyB, oyT, cart ? 0x4a3420 : STONE_DARK, cart ? 0x3a2818 : 0x2e2a24);
        body.poly(boxPts(t, 0, 0, oyT)).fill({ color: cart ? WOOD : STONE });
        body
          .poly(boxPts(t, -0.15, 0, oyT))
          .stroke({ color: cart ? WOOD_LIT : STONE_LIT, width: 0.1 });
        cracks(body, t, t.x, t.y + oyT);
        break;
      }
      case 'well': {
        shadow.circle(t.x + sx, gy + sy, t.w / 2).fill({ color: 0x000000, alpha: 0.3 });
        body.circle(t.x, gy, t.w / 2).fill({ color: STONE_DARK });
        body.circle(t.x, ty, t.w / 2).fill({ color: STONE });
        body.circle(t.x, ty, t.w * 0.3).fill({ color: 0x0c1418 });
        break;
      }
      default: {
        // stone: a boulder, a crag, an outcrop, a standing stone, a spire, a peak
        const tall = t.h > t.w * 1.5;
        const ks = lobes(t, tall ? 9 : 13, tall ? 0.18 : 0.22);
        const r = t.w / 2;
        if (tall)
          shadow
            .moveTo(t.x, gy)
            .lineTo(tx + sx, tgy + sy)
            .stroke({ color: 0x000000, width: t.w * 0.9, alpha: 0.35, cap: 'round' });
        else {
          roughCircle(shadow, t.x + sx, gy + sy, r, ks);
          shadow.fill({ color: 0x000000, alpha: 0.35 });
        }
        // its side, from its foot to its top
        const dx = tx - t.x;
        const dy = ty - gy;
        const len = Math.hypot(dx, dy);
        if (len > 0.02) {
          const nx = (-dy / len) * r * 0.92;
          const ny = (dx / len) * r * 0.92;
          roughCircle(body, t.x, gy, r, ks);
          body.fill({ color: 0x2e2a24 });
          body
            .poly([t.x + nx, gy + ny, tx + nx, ty + ny, tx - nx, ty - ny, t.x - nx, gy - ny])
            .fill({ color: STONE_DARK });
        }
        roughCircle(body, tx, ty, r, ks);
        body.fill({ color: STONE });
        roughCircle(body, tx - r * 0.2, ty - r * 0.25, r * 0.65, ks);
        body.fill({ color: STONE_LIT, alpha: 0.55 });
        roughCircle(body, tx + r * 0.25, ty + r * 0.3, r * 0.55, ks);
        body.fill({ color: STONE_DARK, alpha: 0.35 });
        if (tall) body.circle(tx, ty, r * 0.35).fill({ color: STONE_LIT, alpha: 0.5 });
        cracks(body, t, tx, ty);
      }
    }
  }
}

/**
 * A crack as one stroke of a loaded brush: a filled shape along the points, `wide` across at its fullest and
 * thinning to a point at its end (and a little at its start), in place of a line of one width.
 */
function brush(gr: Graphics, pts: readonly number[], wide: number) {
  const n = pts.length / 2;
  const left: number[] = [];
  const right: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2]!;
    const y = pts[i * 2 + 1]!;
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    const dx = pts[i1 * 2]! - pts[i0 * 2]!;
    const dy = pts[i1 * 2 + 1]! - pts[i0 * 2 + 1]!;
    const l = Math.hypot(dx, dy) || 1;
    const along = i / (n - 1);
    const w = (wide / 2) * Math.min(1, 0.4 + along * 2.4) * (1 - along) ** 0.7;
    left.push(x - (dy / l) * w, y + (dx / l) * w);
    right.unshift(x + (dy / l) * w, y - (dx / l) * w);
  }
  gr.poly([...left, ...right]);
}

/** Cracks across a thing's top as it is worn down: one split below half its integrity, three with a fifth left. */
function cracks(gr: Graphics, t: RtThing, cx: number, cy: number) {
  if (t.hpMax <= 0 || t.hp > t.hpMax * 0.5 || t.state !== 'whole') return;
  const n = t.hp <= t.hpMax * 0.2 ? 3 : 1;
  const r = mulberry32(hashSeed(`crack/${t.id}`));
  const size = Math.min(t.w, t.d) / 2;
  const a0 = r() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    // (the first right across the top, the others out from the middle between its arms)
    for (const arm of i === 0 ? [0, Math.PI] : [Math.PI / 2 + (i - 1) * Math.PI]) {
      let a = a0 + arm + (r() - 0.5) * 0.6;
      let x = cx;
      let y = cy;
      const pts = [x, y];
      for (let q = 0; q < 3; q++) {
        a += (r() - 0.5) * 0.9;
        x += Math.cos(a) * size * 0.32;
        y += Math.sin(a) * size * 0.32;
        pts.push(x, y);
      }
      brush(gr, pts, Math.max(0.12, size * 0.16));
    }
  }
  gr.fill({ color: 0x14100c, alpha: 0.8 });
}

/** A scar on the ground (a blast's, a hard landing's): a dark burn and a few broad cracks running out, kept in a decal layer. */
export function scarMark(
  gr: Graphics,
  x: number,
  y: number,
  r: number,
  lift: (x: number, y: number) => number,
  seed: number,
) {
  const rnd = mulberry32(hashSeed(`scar/${seed}`));
  const cy = lift(x, y);
  for (const [k, a] of [
    [1, 0.1],
    [0.7, 0.12],
    [0.4, 0.14],
  ] as const)
    gr.circle(x, cy, r * k).fill({ color: 0x0c0906, alpha: a });
  const arms = 3 + Math.floor(rnd() * 2);
  const turn = rnd() * Math.PI * 2;
  for (let i = 0; i < arms; i++) {
    let a = turn + (i / arms) * Math.PI * 2 + (rnd() - 0.5) * 0.7;
    let px = x + Math.cos(a) * r * 0.3;
    let py = y + Math.sin(a) * r * 0.3;
    const pts = [px, lift(px, py)];
    const segs = 3;
    const long = r * (0.7 + rnd() * 0.6);
    for (let q = 0; q < segs; q++) {
      a += (rnd() - 0.5) * 0.8;
      px += (Math.cos(a) * long) / segs;
      py += (Math.sin(a) * long) / segs;
      pts.push(px, lift(px, py));
    }
    brush(gr, pts, Math.max(0.1, r * 0.13));
  }
  gr.fill({ color: 0x120e0a, alpha: 0.5 });
}

// ── R5: fire, ash and water ──────────────────────────────────────────────────────────────────────────────────────

const ASH = 0x16120e;
const WATER = 0x2c5a78;
const WATER_LIT = 0x6aa6c4;
const FLAME = 0xff7a1c;
const FLAME_HOT = 0xffd76a;
/** What fire leaves of wood. */
export const CHAR = [0x1c1814, 0x2a231c, 0x120f0c];

/**
 * R5: what the fire grid shows. `stain` holds what stays (water, ash, wet ground), redrawn a few times a second while
 * it changes; `flames` is redrawn every frame while anything burns, a couple of soft marks a burning cell, thinned
 * when a whole field is alight. Nothing here blurs or loops when nothing burns (Jan: paint cost).
 */
export class FireView {
  readonly stain = new Graphics();
  readonly flames = new Graphics();
  private rev = -1;
  private k = -1;
  private rock = -1;
  private wait = 0;
  private lit = false;
  /** R5.2: whether rock nearer the eye hides a fire cell (its middle, on the ground). */
  private hid: (cell: number) => boolean = () => false;

  constructor(private readonly g: RtGround) {}

  /** Runs of cells along each row that pass `on`, as rectangles lifted by the ground's height. */
  private rows(
    on: (k: number) => boolean,
    lift: (x: number, y: number) => number,
    grow: number,
    fill: () => void,
  ) {
    const g = this.g;
    const n = g.fn;
    for (let j = 0; j < n; j++) {
      let from = -1;
      for (let i = 0; i <= n; i++) {
        const hit = i < n && on(j * n + i) && !this.hid(j * n + i);
        if (hit && from < 0) from = i;
        else if (!hit && from >= 0) {
          const x0 = -g.half + from * g.fcell - grow;
          const x1 = -g.half + i * g.fcell + grow;
          const y = -g.half + j * g.fcell;
          // (rows never overlap, or their alphas would stripe)
          const top = lift((x0 + x1) / 2, y + g.fcell / 2) - g.fcell / 2;
          if (x1 > x0) this.stain.rect(x0, top, x1 - x0, g.fcell);
          from = -1;
        }
      }
    }
    fill();
  }

  /**
   * `lift` gives a ground point's y on the screen; `k` the view's lean; `now` seconds, for the flicker. R5.2: `hidden`
   * says what rock nearer the eye hides, and changes when the rock does (`rockRev`).
   */
  sync(
    dt: number,
    now: number,
    k: number,
    lift: (x: number, y: number) => number,
    hidden: Hidden = NONE,
    ground: (x: number, y: number) => number = () => 0,
    rockRev = 0,
  ) {
    const g = this.g;
    const m = g.fcell * 0.75;
    this.hid = (cell) => {
      const x = fireX(g, cell);
      const y = fireY(g, cell);
      return hidden(x, y, ground(x, y), m);
    };
    this.wait -= dt;
    // (R5.10.8: a change in the rock waits its turn as the fire's does: in a brawl rock breaks nearly every frame, and
    // with water on the ground the five passes below took up to 8 ms of every frame)
    if (((g.fireRev !== this.rev || rockRev !== this.rock) && this.wait <= 0) || k !== this.k) {
      this.rev = g.fireRev;
      this.k = k;
      this.rock = rockRev;
      this.wait = 0.2;
      const st = this.stain;
      st.clear();
      const c = g.fcell;
      this.rows(
        (q) => g.water[q] === 1,
        lift,
        c * 0.35,
        () => st.fill({ color: WATER, alpha: 0.85 }),
      );
      this.rows(
        (q) => g.water[q] === 1,
        lift,
        -c * 0.3,
        () => st.fill({ color: WATER_LIT, alpha: 0.22 }),
      );
      this.rows(
        (q) => g.ash[q] === 1,
        lift,
        c * 0.3,
        () => st.fill({ color: ASH, alpha: 0.3 }),
      );
      this.rows(
        (q) => g.ash[q] === 1,
        lift,
        -c * 0.1,
        () => st.fill({ color: ASH, alpha: 0.25 }),
      );
      this.rows(
        (q) => g.wetUntil[q]! > g.clock && g.water[q] === 0,
        lift,
        0,
        () => st.fill({ color: 0x0c1a26, alpha: 0.22 }),
      );
    }
    const fl = this.flames;
    const burning = g.burning.length;
    const things =
      burning || this.lit
        ? g.things.some((t) => t.fire > 0) || g.dress.some((t) => t.fire > 0)
        : false;
    if (!burning && !things) {
      if (this.lit) fl.clear();
      this.lit = false;
      return;
    }
    this.lit = true;
    fl.clear();
    const stride = Math.max(1, Math.ceil(burning / 150));
    const r = g.fcell * 0.75 * Math.sqrt(stride);
    const shown: number[] = [];
    for (let q = 0; q < burning; q += stride)
      if (!this.hid(g.burning[q]!)) shown.push(g.burning[q]!);
    for (const cell of shown) {
      const x = fireX(g, cell);
      const y = fireY(g, cell);
      const f = Math.sin(now * 9 + cell * 1.7);
      const sy = lift(x, y);
      fl.circle(x + f * r * 0.15, sy, r * (0.9 + 0.15 * f));
    }
    fl.fill({ color: FLAME, alpha: 0.5 });
    for (const cell of shown) {
      const x = fireX(g, cell);
      const y = fireY(g, cell);
      const f = Math.sin(now * 13 + cell * 2.3);
      fl.circle(x - f * r * 0.2, lift(x, y) - r * (0.35 + 0.2 * f), r * 0.45);
    }
    fl.fill({ color: FLAME_HOT, alpha: 0.7 });
    if (!things) return;
    // what stands and burns: fire up its height
    for (const list of [g.things, g.dress])
      for (const t of list) {
        if (t.fire <= 0) continue;
        const wide = Math.max(Math.min(t.w, t.d) * 0.6, t.crown * 0.4, 0.6);
        const n = Math.max(2, Math.min(7, Math.round(t.h / 2.5)));
        for (let i = 0; i <= n; i++) {
          const u = i / n;
          const f = Math.sin(now * 10 + t.id * 3.1 + i * 1.9);
          if (hidden(t.x, t.y, t.base + t.h * u, wide)) continue;
          const y = t.y - (t.base + t.h * u) * k;
          fl.circle(t.x + f * wide * 0.2, y, wide * (0.75 + 0.25 * u + 0.1 * f)).fill({
            color: FLAME,
            alpha: 0.42,
          });
          fl.circle(t.x - f * wide * 0.15, y - wide * 0.3, wide * 0.4).fill({
            color: FLAME_HOT,
            alpha: 0.6,
          });
        }
      }
  }

  /** A burning cell picked by `u` (0 to 1) for a wisp of smoke, or null when nothing burns. */
  smokeAt(u: number): { x: number; y: number } | null {
    const g = this.g;
    if (!g.burning.length) return null;
    const cell = g.burning[Math.min(g.burning.length - 1, Math.floor(u * g.burning.length))]!;
    return { x: fireX(g, cell), y: fireY(g, cell) };
  }
}
