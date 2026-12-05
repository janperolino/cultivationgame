// R5.7: cuts a painted arena into the tiles it is painted closer in, the way the travel map's regions are
// (docs/art-pipeline.md § The travel map): one whole painting (the master) fixes the arena's colours and light, and
// each tile is then painted again at full size from its crop of the master and its crop of the blockout, so the
// tiles agree where they meet. The arena's rect on the sheet is taken 4× (about 24 px a metre on the 190 m canyon,
// sharp at the duel's zoom) and cut into a grid of 1536 × 1024 tiles that overlap by about a sixth.
//   npx tsx tools/arena-tiles.ts <arena id>        (e.g. canyon-190m)
// Reads `art/terrain/To paint/<id>/`: its blockout (always), `outputs/<id>.png` and `outputs/<id>-broken.png` (the
// masters, once painted). Writes `tiles/` there (git-ignored, made again at will): for each tile `<tile>-blockout.png`,
// and `<tile>-master.png` and `<tile>-master-broken.png` when the masters are in, and `tiles.json`, each tile's place
// on the 4× arena.
import { mkdirSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const SCALE = 4;
const TW = 1536;
const TH = 1024;
/** The least overlap between neighbours, as a share of a tile. */
const OVERLAP = 0.15;

const id = process.argv[2];
if (!id) throw new Error('usage: npx tsx tools/arena-tiles.ts <arena id>');
const dir = `art/terrain/To paint/${id}`;
const blockout = readdirSync(dir).find((f) => f.startsWith('blockout-') && f.endsWith('.png'));
const m = blockout?.match(/-(\d+)-(\d+)-(\d+)x(\d+)(?:-[\w-]+)?\.png$/);
if (!blockout || !m) throw new Error(`no blockout-…-<x>-<y>-<w>x<h>.png in ${dir}`);
const rect = { left: +m[1]!, top: +m[2]!, width: +m[3]!, height: +m[4]! };
const W = rect.width * SCALE;
const H = rect.height * SCALE;

/** Tile origins along a side n long: as few as overlap by OVERLAP, spread evenly, the last flush with the edge. */
const origins = (n: number, t: number) => {
  const count = Math.max(1, Math.ceil((n - t * OVERLAP) / (t * (1 - OVERLAP))));
  return Array.from({ length: count }, (_, i) => (count === 1 ? 0 : Math.round(((n - t) * i) / (count - 1))));
};
const xs = origins(W, TW);
const ys = origins(H, TH);

const out = `${dir}/tiles`;
mkdirSync(out, { recursive: true });

/** The arena's rect of a sheet, taken 4×, as one raw image to cut from. */
const big = async (file: string) =>
  sharp(await sharp(file).extract(rect).resize(W, H, { kernel: 'lanczos3' }).png().toBuffer());

const sources: [string, string][] = [['blockout', `${dir}/${blockout}`]];
if (existsSync(`${dir}/outputs/${id}.png`)) sources.push(['master', `${dir}/outputs/${id}.png`]);
if (existsSync(`${dir}/outputs/${id}-broken.png`)) sources.push(['master-broken', `${dir}/outputs/${id}-broken.png`]);

const tiles: { id: string; x: number; y: number; w: number; h: number }[] = [];
ys.forEach((y, r) => xs.forEach((x, c) => tiles.push({ id: `r${r + 1}c${c + 1}`, x, y, w: TW, h: TH })));

for (const [name, file] of sources) {
  const image = await big(file);
  for (const t of tiles)
    await image
      .clone()
      .extract({ left: t.x, top: t.y, width: t.w, height: t.h })
      .png()
      .toFile(`${out}/${t.id}-${name}.png`);
  console.log(`${name}: ${tiles.length} tiles`);
}
writeFileSync(
  `${out}/tiles.json`,
  JSON.stringify({ arena: id, scale: SCALE, rect, size: { w: W, h: H }, tiles }, null, 2) + '\n',
);
console.log(`${xs.length} × ${ys.length} tiles of ${TW} × ${TH} over ${W} × ${H}, in ${out}/`);
