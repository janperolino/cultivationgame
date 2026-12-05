// R5.7, the test chunks (Jan: "Cut test chunks now"): cliff chunks cut out of the painted canyon's close-up tiles, for
// the randomizer that dresses every cliff edge with painted pieces (src/ui/realtime/cliffKit.ts) until Codex paints
// the kit's sheet (art/terrain/To paint/canyon-kit/request.md). Each is a run of cliff picked by eye: its wall, from
// the lip (found in each column of the tile's blockout, where the grey drops from a top to a wall) down to the rect's
// bottom (its foot, picked by eye), with a metre or so of the top above the lip; the sides and foot fade raggedly, so
// where chunks overlap the cut doesn't show.
//   npx tsx tools/chunk-cut.ts        (run tools/arena-tiles.ts canyon-190m first, for the blockout crops)
// Writes `art/terrain/To paint/canyon-190m/outputs/chunks/`: `test-<n>.png` and `chunks.json` (each chunk's size,
// the row its lip runs at, and its wall's height in metres).
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const DIR = 'art/terrain/To paint/canyon-190m';
/** Runs of cliff: tile and rect (px), the rect's top above the lip and its bottom at the foot. */
const PICKS: { tile: string; left: number; top: number; width: number; height: number }[] = [
  { tile: 'r2c3', left: 480, top: 720, width: 360, height: 230 },
  { tile: 'r2c3', left: 1170, top: 80, width: 360, height: 330 },
  { tile: 'r2c3', left: 0, top: 440, width: 480, height: 250 },
  { tile: 'r2c3', left: 140, top: 690, width: 340, height: 230 },
  { tile: 'r2c3', left: 560, top: 300, width: 460, height: 290 },
  { tile: 'r2c3', left: 1270, top: 590, width: 266, height: 320 },
];
/** Pixels of the top kept above the lip (about 1.2 m at 18.8 px a metre of ground). */
const TOP = 22;
const FADE = 34;
/** Tile pixels a metre of wall's height (24.5 px a metre, seen at 40°). */
const WALL_PX = 15.8;

const out = `${DIR}/outputs/chunks`;
mkdirSync(out, { recursive: true });
const hash = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Smooth noise along one axis, 0 to 1. */
const wave = (t: number, seed: number) => {
  const i = Math.floor(t);
  const f = t - i;
  const s = f * f * (3 - 2 * f);
  return hash(i, seed) * (1 - s) + hash(i + 1, seed) * s;
};

const meta: { file: string; w: number; h: number; lip: number; wall: number }[] = [];
for (const [n, p] of PICKS.entries()) {
  const rect = { left: p.left, top: p.top, width: p.width, height: p.height };
  const { data: rgb } = await sharp(`${DIR}/outputs/tiles/${p.tile}.png`).extract(rect).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { data: grey } = await sharp(`${DIR}/tiles/${p.tile}-blockout.png`).extract(rect).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = p.width;
  const H = p.height;
  // each column's lip: the first row where the grey falls 25 or more within 8 rows, onto a wall's dark grey
  const lips: number[] = [];
  for (let x = 0; x < W; x++) {
    let lip = -1;
    for (let y = 0; y + 8 < H && lip < 0; y++)
      if (grey[y * W + x]! - grey[(y + 8) * W + x]! >= 25 && grey[(y + 8) * W + x]! < 85) lip = y + 4;
    lips.push(lip);
  }
  // (a column with no lip found takes its nearest neighbour's)
  for (let x = 0; x < W; x++)
    if (lips[x]! < 0) {
      for (let d = 1; d < W; d++) {
        if ((lips[x - d] ?? -1) >= 0) { lips[x] = lips[x - d]!; break; }
        if ((lips[x + d] ?? -1) >= 0) { lips[x] = lips[x + d]!; break; }
      }
      if (lips[x]! < 0) lips[x] = TOP;
    }
  const px = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const q = y * W + x;
      const lip = lips[x]!;
      // above: the top, cut at TOP rows over the lip with a little raggedness
      const topEdge = lip - TOP * (0.75 + 0.5 * wave(x / 14, n * 7 + 1));
      const a1 = Math.min(1, Math.max(0, (y - topEdge) / 3));
      // the sides and the foot fade over FADE, raggedly
      const side = Math.min(x, W - 1 - x) / (FADE * (0.6 + 0.8 * wave(y / 18, n * 7 + 2)));
      const foot = (H - 1 - y) / (FADE * (0.6 + 0.8 * wave(x / 16, n * 7 + 3)));
      const a = a1 * Math.min(1, side) * Math.min(1, foot);
      for (let k = 0; k < 3; k++) px[q * 4 + k] = rgb[q * 3 + k]!;
      px[q * 4 + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
    }
  const sorted = [...lips].sort((a, b) => a - b);
  const lip = sorted[Math.floor(sorted.length / 2)]!;
  const file = `test-${n + 1}.png`;
  await sharp(px, { raw: { width: W, height: H, channels: 4 } }).png().toFile(`${out}/${file}`);
  meta.push({ file, w: W, h: H, lip, wall: +((H - FADE / 2 - lip) / WALL_PX).toFixed(1) });
  console.log(`${file}: ${W} × ${H}, lip at row ${lip}, wall ${meta.at(-1)!.wall} m`);
}
writeFileSync(`${out}/chunks.json`, JSON.stringify({ across: 24.5, down: 18.8, chunks: meta }, null, 2) + '\n');
