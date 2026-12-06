// Mechanical game-asset export: resize, grayscale data export, alpha crop,
// cell packing and review contact sheets. Artwork is generated with image_gen.
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = __dirname;
const source = name => path.join(root, 'sources', name + '.png');
const output = name => path.join(root, 'outputs', name + '.png');

async function material(name, width, height) {
  let pipeline = sharp(source(name)).resize(width, height, { fit: 'fill' });
  if (name.endsWith('height')) pipeline = pipeline.greyscale();
  await pipeline.png().toFile(output(name));
  const tile = await sharp(output(name)).resize(512, name.startsWith('strata') ? 256 : 512).toBuffer();
  const m = await sharp(tile).metadata();
  await sharp({ create: { width: m.width * 2, height: m.height * 2, channels: 3, background: '#ffffff' } })
    .composite([0, 1, 2, 3].map(i => ({ input: tile, left: (i % 2) * m.width, top: Math.floor(i / 2) * m.height })))
    .png().toFile(path.join(root, 'checks', name + '-2x2.png'));
}

async function sheet(name, cw, ch, widths) {
  const m = await sharp(source(name)).metadata();
  const pieces = [];
  const placements = [];
  const review = [];
  for (let i = 0; i < 8; i++) {
    const left = Math.round((i % 4) * m.width / 4);
    const top = Math.round(Math.floor(i / 4) * m.height / 2);
    const right = Math.round((i % 4 + 1) * m.width / 4);
    const bottom = Math.round((Math.floor(i / 4) + 1) * m.height / 2);
    const cell = await sharp(source(name)).extract({ left, top, width: right-left, height: bottom-top }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let x0 = cell.info.width, y0 = cell.info.height, x1 = -1, y1 = -1;
    for (let y = 0; y < cell.info.height; y++) for (let x = 0; x < cell.info.width; x++) {
      // Ignore almost invisible alpha dust when finding the content bounds.
      // Preserve the original alpha inside the crop, including soft grass edges.
      if (cell.data[(y * cell.info.width + x) * 4 + 3] > 8) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }
    if (x1 < x0) throw new Error(name + ' empty cell ' + i);
    if (x0 === 0 || x1 === cell.info.width - 1) throw new Error(name + ' touches source cell side ' + i);
    const piece = await sharp(cell.data, { raw: cell.info })
      .extract({ left: x0, top: y0, width: x1-x0+1, height: y1-y0+1 })
      .resize({ width: widths[i], height: ch-8, fit: 'inside' }).png().toBuffer();
    const pm = await sharp(piece).metadata();
    const px = i % 4 * cw + Math.floor((cw - pm.width) / 2);
    const py = (Math.floor(i / 4) + 1) * ch - pm.height;
    pieces.push({ input: piece, left: px, top: py });
    placements.push({ cell: i, x: px, y: py, width: pm.width, height: pm.height, footY: (Math.floor(i / 4) + 1) * ch - 1 });
    const enlarged = await sharp(piece).resize({ width: 240, height: 190, fit: 'inside' }).toBuffer();
    const em = await sharp(enlarged).metadata();
    review.push({ input: enlarged, left: i % 4 * 256 + Math.floor((256-em.width)/2), top: Math.floor(i/4)*224+214-em.height });
  }
  await sharp({ create: { width: cw*4, height: ch*2, channels: 4, background: '#00000000' } }).composite(pieces).png().toFile(output(name));
  await sharp({ create: { width: 1024, height: 448, channels: 3, background: '#77716a' } }).composite(review).png().toFile(path.join(root, 'checks', name + '-detail.png'));
  return placements;
}

(async () => {
  await fs.mkdir(path.join(root, 'checks'), { recursive: true });
  await fs.mkdir(path.join(root, 'outputs'), { recursive: true });
  for (const n of ['strata', 'strata-height']) await material(n, 2048, 1024);
  for (const n of ['top-1', 'top-2', 'top-3']) await material(n, 1024, 1024);
  const rubble = await sheet('rubble', 1024, 512, [392,343,294,245,196,196,294,245]);
  const scrub = await sheet('scrub', 512, 512, [25,49,74,98,74,98,74,98]);
  await fs.writeFile(path.join(root, 'outputs', 'placements.json'), JSON.stringify({ pixelsPerMetre: 49, rubble, scrub }, null, 2) + '\n');
  console.log('Exported seven assets, five tile previews, two sprite detail previews, and placements.');
})().catch(e => { console.error(e); process.exitCode = 1; });
