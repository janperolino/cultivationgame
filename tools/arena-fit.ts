// R5.7: fits a painted arena's close-up tiles to its master, the way the travel map's tiles are (docs/art-pipeline.md
// § The travel map, step 6), so the fight can lay them over the master and they meet without seams:
//  - shape: GPT squashes and shifts; each tile is scaled and shifted (a little, found by search) onto its crop of the
//    master, compared softened and in grey;
//  - colour: the tile's broad colour is made the master's (a blurred ratio), keeping its own fine detail, so where two
//    tiles overlap they agree;
//  - edges: a tile fades in over its left and upper neighbours across their overlap, and where the fit pulled its
//    edge in, so the next tile (or the master under them all) shows through.
//   npx tsx tools/arena-fit.ts <arena id>        (e.g. canyon-190m; run tools/arena-tiles.ts first)
// Reads `art/terrain/To paint/<id>/tiles/` (tiles.json, the master crops) and `outputs/tiles/<tile>[-broken].png`.
// Writes `outputs/fitted/<tile>[-broken].webp` and `outputs/fitted/tiles.json` (each tile's place, its fit, and which
// have broken twins), which the fight reads (src/ui/realtime/groundView.ts).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const id = process.argv[2];
if (!id) throw new Error('usage: npx tsx tools/arena-fit.ts <arena id>');
const dir = `art/terrain/To paint/${id}`;
const spec = JSON.parse(readFileSync(`${dir}/tiles/tiles.json`, 'utf8')) as {
  size: { w: number; h: number };
  tiles: { id: string; x: number; y: number; w: number; h: number }[];
};
const out = `${dir}/outputs/fitted`;
mkdirSync(out, { recursive: true });

type Raw = { data: Float32Array; w: number; h: number; c: number };
const raw = async (img: ReturnType<typeof sharp>, c = 3): Promise<Raw> => {
  const { data, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const f = new Float32Array(data.length);
  for (let i = 0; i < f.length; i++) f[i] = data[i]!;
  return { data: f, w: info.width, h: info.height, c: info.channels ?? c };
};
/** A soft grey copy at 1/n size, zero-mean, to compare shapes by. */
const grey = async (file: string | Buffer, w: number, h: number, sigma: number) => {
  const r = await raw(sharp(file).resize(w, h, { kernel: 'lanczos3' }).greyscale().blur(sigma), 1);
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = r.data[i * r.c]!;
  return d;
};

/** Samples image `a` (w × h, c channels) at (x, y), bilinear; false off the image. */
function sample(a: Raw, x: number, y: number, o: number[]): boolean {
  if (x < 0 || y < 0 || x > a.w - 1 || y > a.h - 1) return false;
  const x0 = Math.min(a.w - 2, Math.floor(x));
  const y0 = Math.min(a.h - 2, Math.floor(y));
  const fx = x - x0;
  const fy = y - y0;
  for (let k = 0; k < a.c; k++) {
    const i = (y0 * a.w + x0) * a.c + k;
    const top = a.data[i]! * (1 - fx) + a.data[i + a.c]! * fx;
    const bot = a.data[i + a.w * a.c]! * (1 - fx) + a.data[i + a.w * a.c + a.c]! * fx;
    o[k] = top * (1 - fy) + bot * fy;
  }
  return true;
}

/** The fit: the painting's point for the tile's (x, y) is c + (p − c − d) / s. */
type Fit = { s: number; dx: number; dy: number };

/** How far apart the warped painting `p` is from the master `m` (both w × h grey), over where they meet. */
function cost(p: Float32Array, m: Float32Array, w: number, h: number, f: Fit, stride: number): number {
  const cx = w / 2;
  const cy = h / 2;
  let sum = 0;
  let n = 0;
  let mp = 0;
  let mm = 0;
  // (means over the overlap, so a broad tone difference costs nothing: colour is fitted after)
  const xs: number[] = [];
  for (let y = 4; y < h - 4; y += stride)
    for (let x = 4; x < w - 4; x += stride) {
      const sx = cx + (x - cx - f.dx) / f.s;
      const sy = cy + (y - cy - f.dy) / f.s;
      if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue;
      const a = p[Math.round(sy) * w + Math.round(sx)]!;
      const b = m[y * w + x]!;
      xs.push(a, b);
      mp += a;
      mm += b;
      n++;
    }
  if (n < (w * h) / stride / stride / 2) return Infinity;
  mp /= n;
  mm /= n;
  for (let i = 0; i < xs.length; i += 2) {
    const e = xs[i]! - mp - (xs[i + 1]! - mm);
    sum += e * e;
  }
  return sum / n;
}

/** The best fit of painting `file` onto `master` (both 1536 × 1024): coarse, then fine. */
async function fitShape(file: string, master: string): Promise<Fit> {
  let best: Fit = { s: 1, dx: 0, dy: 0 };
  // coarse at 1/8 (192 × 128): scale ±6%, shift ±96 px
  {
    const w = 192;
    const h = 128;
    const p = await grey(file, w, h, 1.5);
    const m = await grey(master, w, h, 1.5);
    let lo = Infinity;
    for (let s = 0.94; s <= 1.0601; s += 0.02)
      for (let dy = -12; dy <= 12; dy++)
        for (let dx = -12; dx <= 12; dx++) {
          const c = cost(p, m, w, h, { s, dx, dy }, 2);
          if (c < lo) {
            lo = c;
            best = { s, dx: dx * 8, dy: dy * 8 };
          }
        }
  }
  // fine at 1/2 (768 × 512): scale ±1.5%, shift ±8 px around it
  {
    const w = 768;
    const h = 512;
    const p = await grey(file, w, h, 1.2);
    const m = await grey(master, w, h, 1.2);
    const b = best;
    let lo = Infinity;
    for (let s = b.s - 0.015; s <= b.s + 0.0151; s += 0.005)
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          const f = { s, dx: b.dx / 2 + dx, dy: b.dy / 2 + dy };
          const c = cost(p, m, w, h, f, 4);
          if (c < lo) {
            lo = c;
            best = { s, dx: f.dx * 2, dy: f.dy * 2 };
          }
        }
  }
  return { s: +best.s.toFixed(4), dx: Math.round(best.dx), dy: Math.round(best.dy) };
}

/** How much each tile overlaps its left and upper neighbours (0 where it has none). */
const overlap = new Map<string, { left: number; top: number }>();
for (const t of spec.tiles) {
  const left = spec.tiles.find((u) => u.y === t.y && u.x < t.x && u.x + u.w > t.x);
  const top = spec.tiles.find((u) => u.x === t.x && u.y < t.y && u.y + u.h > t.y);
  overlap.set(t.id, { left: left ? left.x + left.w - t.x : 0, top: top ? top.y + top.h - t.y : 0 });
}

const smooth = (v: number) => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};
/** Pixels of fade at an edge the fit pulled in. */
const EDGE = 24;
/** The blur (px) the broad colour is taken at: fine detail under it stays the tile's own. */
const TONE = 40;

/** Fits one painting onto its master crop and writes it. */
async function fitOne(t: (typeof spec.tiles)[number], file: string, master: string, name: string, f: Fit) {
  const p = await raw(sharp(file));
  const w = t.w;
  const h = t.h;
  const cx = w / 2;
  const cy = h / 2;
  const warped = new Float32Array(w * h * 3);
  const valid = new Float32Array(w * h);
  const o = [0, 0, 0];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = cx + (x - cx - f.dx) / f.s;
      const sy = cy + (y - cy - f.dy) / f.s;
      const q = y * w + x;
      if (!sample(p, sx, sy, o)) continue;
      warped.set(o, q * 3);
      // (faded toward an edge of the painting it reached past)
      valid[q] = smooth(Math.min(sx, sy, p.w - 1 - sx, p.h - 1 - sy) / EDGE);
    }
  // the broad colour of each, blurred; where the painting doesn't reach, the master's own stands in, so the ratio is 1
  const m = await raw(sharp(master));
  const filled = Buffer.alloc(w * h * 3);
  for (let q = 0; q < w * h; q++)
    for (let k = 0; k < 3; k++)
      filled[q * 3 + k] = valid[q]! > 0.5 ? warped[q * 3 + k]! : m.data[q * m.c + k]!;
  const blurP = await raw(sharp(filled, { raw: { width: w, height: h, channels: 3 } }).blur(TONE));
  const blurM = await raw(sharp(master).blur(TONE));
  const { left, top } = overlap.get(t.id)!;
  const px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const q = y * w + x;
      for (let k = 0; k < 3; k++) {
        const ratio = Math.min(1.8, Math.max(0.55, (blurM.data[q * blurM.c + k]! + 4) / (blurP.data[q * blurP.c + k]! + 4)));
        px[q * 4 + k] = Math.max(0, Math.min(255, Math.round(warped[q * 3 + k]! * ratio)));
      }
      let a = valid[q]!;
      if (left) a *= smooth(x / left);
      if (top) a *= smooth(y / top);
      px[q * 4 + 3] = Math.round(a * 255);
    }
  await sharp(px, { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality: 90, alphaQuality: 80, effort: 5 })
    .toFile(`${out}/${name}.webp`);
}

const fitted: { id: string; x: number; y: number; w: number; h: number; fit: Fit; broken: boolean }[] = [];
for (const t of spec.tiles) {
  const file = `${dir}/outputs/tiles/${t.id}.png`;
  const master = `${dir}/tiles/${t.id}-master.png`;
  if (!existsSync(file) || !existsSync(master)) {
    console.log(`${t.id}: not painted, skipped`);
    continue;
  }
  const f = await fitShape(file, master);
  await fitOne(t, file, master, t.id, f);
  const bfile = `${dir}/outputs/tiles/${t.id}-broken.png`;
  const bmaster = `${dir}/tiles/${t.id}-master-broken.png`;
  const broken = existsSync(bfile) && existsSync(bmaster);
  // (the broken twin is fitted on its own, since GPT shifts each painting its own way; its colour is the broken master's)
  if (broken) await fitOne(t, bfile, bmaster, `${t.id}-broken`, await fitShape(bfile, master));
  fitted.push({ ...t, fit: f, broken });
  console.log(`${t.id}: scale ${f.s}, shift ${f.dx}, ${f.dy}${broken ? ', and broken' : ''}`);
}
writeFileSync(`${out}/tiles.json`, JSON.stringify({ arena: id, size: spec.size, tiles: fitted }, null, 2) + '\n');
console.log(`${fitted.length} tiles fitted, in ${out}/`);
