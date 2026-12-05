// R5.7, the cliff study: lays a study's renders beside the painting's crop of the same place, labelled, for the
// report (docs/mockups/r5-7-cliff-study.md).
//   npx tsx tools/cliff-study/compose.ts <out> <scale> <label=file>... [--crop x,y,w,h]
// Each file is a PNG in docs/mockups/r5-7-cliff-study/ (or `painting:<tile>` for a painted tile), 1536 × 1024 at
// the duel's zoom; `--crop` takes the same rect of each first (a close-up), `scale` shrinks each panel.
import sharp, { type OverlayOptions } from 'sharp';

const DIR = 'docs/mockups/r5-7-cliff-study/';
const PAINT = 'art/terrain/To paint/canyon-190m/outputs/tiles/';
const args = process.argv.slice(2);
const cropAt = args.indexOf('--crop');
const crop = cropAt >= 0 ? args.splice(cropAt, 2)[1]!.split(',').map(Number) : null;
const [out, scaleArg, ...panels] = args;
if (!out || !scaleArg || !panels.length) throw new Error('usage: compose.ts <out> <scale> <label=file>... [--crop x,y,w,h]');
const scale = Number(scaleArg);
const LABEL = 34;
const GAP = 8;

const images = await Promise.all(
  panels.map(async (p) => {
    const [label, file] = p.split('=') as [string, string];
    const path = file.startsWith('painting:') ? `${PAINT}${file.slice(9)}.png` : `${DIR}${file}`;
    let img = sharp(path).removeAlpha();
    if (crop) img = sharp(await img.extract({ left: crop[0]!, top: crop[1]!, width: crop[2]!, height: crop[3]! }).toBuffer());
    const meta = await sharp(await img.clone().png().toBuffer()).metadata();
    const w = Math.round(meta.width! * scale);
    const h = Math.round(meta.height! * scale);
    return { label, buf: await img.resize(w, h, { kernel: 'lanczos3' }).png().toBuffer(), w, h };
  }),
);
const cols = images.length <= 3 ? images.length : 2;
const rows = Math.ceil(images.length / cols);
const cw = Math.max(...images.map((i) => i.w));
const ch = Math.max(...images.map((i) => i.h)) + LABEL;
const W = cols * cw + (cols + 1) * GAP;
const H = rows * ch + (rows + 1) * GAP;
const comps: OverlayOptions[] = [];
images.forEach((im, n) => {
  const x = GAP + (n % cols) * (cw + GAP);
  const y = GAP + Math.floor(n / cols) * (ch + GAP);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${LABEL}"><text x="4" y="${LABEL - 10}" font-family="Segoe UI, sans-serif" font-size="22" fill="#e8e0d0">${im.label}</text></svg>`;
  comps.push({ input: Buffer.from(svg), left: x, top: y }, { input: im.buf, left: x, top: y + LABEL });
});
await sharp({ create: { width: W, height: H, channels: 3, background: '#1d1b19' } })
  .composite(comps)
  .png()
  .toFile(`${DIR}${out}`);
console.log(`${DIR}${out}: ${W} × ${H}`);
