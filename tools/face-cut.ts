// R5.7, the cliff faces built by rule (the test Jan asked for: "cut them from the painting"): a strip of cliff face
// cut out of the painted canyon's close-up tiles, the body of a face only (no lip, no ground), several runs joined
// end to end and cross-faded, the last into the first, so it repeats sideways without a seam. The ground's shader
// (src/ui/realtime/groundShader.ts) lays it along every cliff, by metres sideways and by height downward.
//   npx tsx tools/face-cut.ts
// The strip keeps the tiles' scale: 24.5 px a metre across, and 15.8 px a metre of height (a face seen at 40°).
import sharp from 'sharp';

const DIR = 'art/terrain/To paint/canyon-190m/outputs';
/** Runs of plain face: tile, and its rect (px). Picked by eye, where a face runs straight across the picture. */
const RUNS: { tile: string; left: number; top: number; width: number }[] = [
  { tile: 'r2c3', left: 500, top: 805, width: 330 },
  { tile: 'r2c3', left: 165, top: 760, width: 320 },
  { tile: 'r2c3', left: 575, top: 445, width: 330 },
];
const H = 110;
/** Pixels each run fades over the next. */
const FADE = 48;

const runs = await Promise.all(
  RUNS.map(async (r) => {
    const { data, info } = await sharp(`${DIR}/tiles/${r.tile}.png`)
      .extract({ left: r.left, top: r.top, width: r.width, height: H })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { data, w: info.width };
  }),
);
// each run overlaps the next by FADE; the strip is as long as the runs less their overlaps (the last fades into the first)
const W = runs.reduce((s, r) => s + r.w - FADE, 0);
const out = new Float32Array(W * H * 3);
const weight = new Float32Array(W * H);
let at = 0;
for (const r of runs) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < r.w; x++) {
      // (a ramp up over the first FADE pixels and down over the last)
      const a = Math.min(1, (x + 0.5) / FADE, (r.w - x - 0.5) / FADE);
      const X = (at + x) % W;
      const q = y * W + X;
      for (let k = 0; k < 3; k++) out[q * 3 + k] = out[q * 3 + k]! + r.data[(y * r.w + x) * 3 + k]! * a;
      weight[q] = weight[q]! + a;
    }
  at += r.w - FADE;
}
const px = Buffer.alloc(W * H * 3);
for (let q = 0; q < W * H; q++) for (let k = 0; k < 3; k++) px[q * 3 + k] = Math.round(out[q * 3 + k]! / weight[q]!);
// (its broad light taken out, so it carries the strata and cracks only and the ground's rules light each wall: each
// pixel divided by the strip blurred, wrapping sideways, and multiplied by the strip's mean)
const SOFT = 14;
const wide = await sharp(px, { raw: { width: W, height: H, channels: 3 } })
  .extend({ left: SOFT * 3, right: SOFT * 3, extendWith: 'repeat' })
  .blur(SOFT)
  .raw()
  .toBuffer({ resolveWithObject: true });
const soft = await sharp(wide.data, { raw: { width: wide.info.width, height: H, channels: 3 } })
  .extract({ left: SOFT * 3, top: 0, width: W, height: H })
  .raw()
  .toBuffer();
const mean = [0, 0, 0];
for (let q = 0; q < W * H; q++) for (let k = 0; k < 3; k++) mean[k] = mean[k]! + px[q * 3 + k]! / (W * H);
const detail = Buffer.alloc(W * H * 3);
for (let q = 0; q < W * H; q++)
  for (let k = 0; k < 3; k++)
    detail[q * 3 + k] = Math.max(0, Math.min(255, Math.round((px[q * 3 + k]! / Math.max(8, soft[q * 3 + k]!)) * mean[k]!)));
await sharp(detail, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${DIR}/face-body.png`);
console.log(`face-body.png: ${W} × ${H} (${(W / 24.5).toFixed(1)} m across, ${(H / 15.8).toFixed(1)} m of height)`);

// The tops: a patch of the painted ground (cracked flat stone, dry grass), wrapped both ways the same way, cross-faded
// over FADE at each edge into the opposite one. Seen at 40°, so 24.5 px a metre across and 18.8 down.
{
  const r = { tile: 'r4c3', left: 1030, top: 300, width: 500, height: 480 };
  const { data } = await sharp(`${DIR}/tiles/${r.tile}.png`)
    .extract({ left: r.left, top: r.top, width: r.width, height: r.height })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = r.width - FADE;
  const h = r.height - FADE;
  const acc = new Float32Array(w * h * 3);
  const wt = new Float32Array(w * h);
  for (let y = 0; y < r.height; y++)
    for (let x = 0; x < r.width; x++) {
      const a =
        Math.min(1, (x + 0.5) / FADE, (r.width - x - 0.5) / FADE) * Math.min(1, (y + 0.5) / FADE, (r.height - y - 0.5) / FADE);
      const q = (y % h) * w + (x % w);
      for (let k = 0; k < 3; k++) acc[q * 3 + k] = acc[q * 3 + k]! + data[(y * r.width + x) * 3 + k]! * a;
      wt[q] = wt[q]! + a;
    }
  const top = Buffer.alloc(w * h * 3);
  for (let q = 0; q < w * h; q++) for (let k = 0; k < 3; k++) top[q * 3 + k] = Math.round(acc[q * 3 + k]! / wt[q]!);
  await sharp(top, { raw: { width: w, height: h, channels: 3 } }).png().toFile(`${DIR}/top-ground.png`);
  console.log(`top-ground.png: ${w} × ${h} (${(w / 24.5).toFixed(1)} m across, ${(h / 18.8).toFixed(1)} m down)`);
}
