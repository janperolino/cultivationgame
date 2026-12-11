// Ships a region's stylized map art (WM; docs/art-pipeline.md § The stylized world map) from its
// manifest, art/map/<region>/stylized.json, to public/map/<region>/stylized/: the faint overview
// and the regional relief as webp, and each detail tile, its edges feathered, cut into a pyramid of
// 512 px chunks as tools/map-chunks.ts does for the old tiles, so the map loads only what is on
// screen at the resolution the zoom needs. It records each tile's pyramid back in the manifest,
// which the game reads (src/ui/map/art.ts).
//   npx tsx tools/map-stylized.ts <region-id> [<tile-id> ...]
// With no tile id it ships everything; with ids, the overview, the relief and those tiles only.
//
// The manifest's frames: `space` is the overview's own pixel grid (W×H) and `fit` the matrix from
// the atlas guide's pixels (guide.json) into it, as tools/map-fit.ts writes; a tile's `crop` is
// the part of that grid it paints, in the same pixels. A layer painted straight from guide.png
// has the identity fit.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import sharp, { type Sharp } from 'sharp';
import { shipDir, workDir } from './map-paths.ts';

const CHUNK = 512;
/** The feathered edge, as a share of the tile's short side (the preview's 10%). */
const FEATHER = 0.1;

export interface StylizedTile {
  id: string;
  /** 2: the regional detail, 3: the close detail. */
  level: 2 | 3;
  source: string;
  crop: { x: number; y: number; width: number; height: number };
  pyramid?: { chunk: number; W: number; H: number; levels: { cols: number; rows: number }[] };
}
/**
 * A grade baked into every layer as it ships, so the painted land holds its own against the fog,
 * the marks and the column (Jan, after WM: "the map could use more contrast"): contrast about
 * mid-grey and saturation, as CSS's contrast() and saturate() would apply them.
 */
export interface StylizedGrade {
  contrast: number;
  saturation: number;
}
export interface StylizedManifest {
  region: string;
  note?: string;
  grade?: StylizedGrade;
  space: { W: number; H: number; fit: number[] };
  overview: { source: string };
  relief?: { source: string };
  tiles: StylizedTile[];
}

export const stylizedJson = (region: string) => `${workDir(region)}/stylized.json`;

async function main() {
  const [region, ...ids] = process.argv.slice(2);
  if (!region) throw new Error('usage: tsx tools/map-stylized.ts <region-id> [<tile-id> ...]');
  const manifest = JSON.parse(readFileSync(stylizedJson(region), 'utf8')) as StylizedManifest;
  const out = `${shipDir(region)}/stylized`;
  mkdirSync(out, { recursive: true });

  for (const [name, layer] of [
    ['overview', manifest.overview],
    ['relief', manifest.relief],
  ] as const) {
    if (!layer) continue;
    const { size } = await graded(sharp(layer.source).removeAlpha(), manifest.grade)
      .webp({ quality: 88, effort: 6 })
      .toFile(`${out}/${name}.webp`);
    console.log(`${region}: ${name}.webp, ${(size / 1e6).toFixed(2)} MB`);
  }
  const wanted = ids.length ? manifest.tiles.filter((t) => ids.includes(t.id)) : manifest.tiles;
  for (const id of ids)
    if (!manifest.tiles.some((t) => t.id === id)) throw new Error(`no tile ${id} in the manifest`);
  for (const tile of wanted) tile.pyramid = await cut(tile, `${out}/${tile.id}`, manifest.grade);
  writeFileSync(stylizedJson(region), `${JSON.stringify(manifest, null, 2)}\n`);
}

/** The manifest's grade applied to an image: contrast about mid-grey, then saturation. */
function graded(img: Sharp, grade: StylizedGrade | undefined): Sharp {
  if (!grade) return img;
  const c = grade.contrast;
  return img.linear(c, 128 * (1 - c)).modulate({ saturation: grade.saturation });
}

/** Feathers a tile's edges into its alpha and writes its chunk pyramid; returns the pyramid. */
async function cut(
  tile: StylizedTile,
  dir: string,
  grade?: StylizedGrade,
): Promise<NonNullable<StylizedTile['pyramid']>> {
  if (!existsSync(tile.source)) throw new Error(`${tile.id}: no ${tile.source}`);
  const { data, info } = await graded(sharp(tile.source).removeAlpha(), grade)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const f = Math.min(W, H) * FEATHER;
  const rgba = Buffer.alloc(W * H * 4);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(1, (y + 0.5) / f, (H - y - 0.5) / f);
    for (let x = 0; x < W; x++) {
      const fx = Math.min(1, (x + 0.5) / f, (W - x - 0.5) / f);
      const i = y * W + x;
      rgba[i * 4] = data[i * 3]!;
      rgba[i * 4 + 1] = data[i * 3 + 1]!;
      rgba[i * 4 + 2] = data[i * 3 + 2]!;
      rgba[i * 4 + 3] = Math.round(255 * ease(fx) * ease(fy));
    }
  }
  rmSync(dir, { recursive: true, force: true });
  const levels: { cols: number; rows: number }[] = [];
  let bytes = 0;
  for (let l = 0; ; l++) {
    const w = Math.max(1, Math.round(W / 2 ** l));
    const h = Math.max(1, Math.round(H / 2 ** l));
    const img = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
      .resize(w, h, { kernel: 'lanczos3' })
      .raw()
      .toBuffer();
    const cols = Math.ceil(w / CHUNK);
    const rows = Math.ceil(h / CHUNK);
    mkdirSync(`${dir}/L${l}`, { recursive: true });
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const cw = Math.min(CHUNK, w - c * CHUNK);
        const ch = Math.min(CHUNK, h - r * CHUNK);
        const res = await sharp(img, { raw: { width: w, height: h, channels: 4 } })
          .extract({ left: c * CHUNK, top: r * CHUNK, width: cw, height: ch })
          .webp({ quality: 86, alphaQuality: 90, effort: 5 })
          .toFile(`${dir}/L${l}/${c}-${r}.webp`);
        bytes += res.size;
      }
    levels.push({ cols, rows });
    if (cols === 1 && rows === 1) break;
  }
  console.log(`${tile.id}: ${W}×${H}, ${levels.length} levels, ${(bytes / 1e6).toFixed(2)} MB`);
  return { chunk: CHUNK, W, H, levels };
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/map-stylized.ts')) await main();
