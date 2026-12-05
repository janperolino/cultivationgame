// R5.7, the cliff study: a render's finish, two steps a game could run once on a baked ground.
//  1. The grade: the render's colours moved to the painting's, by matching each channel's mean and spread in Lab
//     (Reinhard's colour transfer), measured on painted tiles of the same terraces (never the crop being compared), so it is
//     one fixed grade, the painting's palette and contrast, and says nothing about shapes.
//  2. The brush: a Kuwahara filter (each pixel takes the mean of whichever of its four quarter-windows is calmest),
//     which flattens texture into strokes and keeps edges crisp: the usual cheap "painted" filter.
//   npx tsx tools/cliff-study/post.ts <in.png> <out.png> [radius=3] [grade=0.85] [exclude tile=r2c2]
import sharp from 'sharp';

const DIR = 'docs/mockups/r5-7-cliff-study/';
const [inName, outName, rArg, gArg] = process.argv.slice(2);
if (!inName || !outName) throw new Error('usage: post.ts <in.png> <out.png> [radius] [grade]');
const R = Number(rArg ?? 3);
const G = Number(gArg ?? 0.85);

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const fi = (t: number) => (t > 0.206893 ? t ** 3 : (t - 16 / 116) / 7.787);
function toLab(r: number, g: number, b: number): [number, number, number] {
  const R1 = lin(r / 255), G1 = lin(g / 255), B1 = lin(b / 255);
  const x = (0.4124 * R1 + 0.3576 * G1 + 0.1805 * B1) / 0.9505;
  const y = 0.2126 * R1 + 0.7152 * G1 + 0.0722 * B1;
  const z = (0.0193 * R1 + 0.1192 * G1 + 0.9505 * B1) / 1.089;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
function fromLab(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const x = fi(fy + a / 500) * 0.9505, y = fi(fy), z = fi(fy - b / 200) * 1.089;
  const r = 3.2406 * x - 1.5372 * y - 0.4986 * z;
  const g = -0.9689 * x + 1.8758 * y + 0.0415 * z;
  const bl = 0.0557 * x - 0.204 * y + 1.057 * z;
  return [r, g, bl].map((c) => Math.round(Math.max(0, Math.min(1, gam(Math.max(0, c)))) * 255)) as [number, number, number];
}
function stats(px: Buffer, ch: number, keep: (i: number) => boolean) {
  const m = [0, 0, 0], s = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < px.length / ch; i++) {
    if (!keep(i)) continue;
    const l = toLab(px[i * ch]!, px[i * ch + 1]!, px[i * ch + 2]!);
    for (let k = 0; k < 3; k++) {
      m[k] = m[k]! + l[k]!;
      s[k] = s[k]! + l[k]! * l[k]!;
    }
    n++;
  }
  return m.map((v, k) => {
    const mean = v / n;
    return { mean, sd: Math.sqrt(Math.max(1e-6, s[k]! / n - mean * mean)) };
  });
}

// the painting's palette: painted tiles of the same terraces, never the one being compared (`exclude`)
const exclude = process.argv[6] ?? 'r2c2';
const refs = ['r1c2', 'r2c1', 'r2c3', 'r2c4', 'r3c2', 'r3c3'].filter((t) => t !== exclude);
const parts = await Promise.all(
  refs.map((t) => sharp(`art/terrain/To paint/canyon-190m/outputs/tiles/${t}.png`).resize(384, 256).removeAlpha().raw().toBuffer()),
);
const mp = Buffer.concat(parts);
const target = stats(mp, 3, () => true);
const { data, info } = await sharp(`${DIR}${inName}`).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
const source = stats(data, 3, () => true);
const graded = Buffer.alloc(W * H * 3);
for (let i = 0; i < W * H; i++) {
  const l = toLab(data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!);
  const o = l.map((v, k) => {
    const t = ((v - source[k]!.mean) / source[k]!.sd) * target[k]!.sd + target[k]!.mean;
    return v + (t - v) * G;
  });
  const c = fromLab(o[0]!, o[1]!, o[2]!);
  graded.set(c, i * 3);
}

// the brush
const out = Buffer.alloc(W * H * 3);
if (R <= 0) graded.copy(out);
else {
  // summed-area tables of each channel and of luminance squared, so each quarter's mean and spread is O(1)
  const SW = W + 1;
  const sum = [0, 1, 2].map(() => new Float64Array(SW * (H + 1)));
  const lum = new Float64Array(SW * (H + 1));
  const lum2 = new Float64Array(SW * (H + 1));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const q = (y + 1) * SW + x + 1;
      const Y = 0.3 * graded[i]! + 0.59 * graded[i + 1]! + 0.11 * graded[i + 2]!;
      for (let k = 0; k < 3; k++) sum[k]![q] = graded[i + k]! + sum[k]![q - 1]! + sum[k]![q - SW]! - sum[k]![q - SW - 1]!;
      lum[q] = Y + lum[q - 1]! + lum[q - SW]! - lum[q - SW - 1]!;
      lum2[q] = Y * Y + lum2[q - 1]! + lum2[q - SW]! - lum2[q - SW - 1]!;
    }
  const box = (t: Float64Array, x0: number, y0: number, x1: number, y1: number) =>
    t[(y1 + 1) * SW + x1 + 1]! - t[y0 * SW + x1 + 1]! - t[(y1 + 1) * SW + x0]! + t[y0 * SW + x0]!;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let best = Infinity;
      let pick = [0, 0, 0];
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const x0 = Math.max(0, Math.min(x, x + dx * R)), x1 = Math.min(W - 1, Math.max(x, x + dx * R));
        const y0 = Math.max(0, Math.min(y, y + dy * R)), y1 = Math.min(H - 1, Math.max(y, y + dy * R));
        const n = (x1 - x0 + 1) * (y1 - y0 + 1);
        const m = box(lum, x0, y0, x1, y1) / n;
        const v = box(lum2, x0, y0, x1, y1) / n - m * m;
        if (v < best) {
          best = v;
          pick = [0, 1, 2].map((k) => box(sum[k]!, x0, y0, x1, y1) / n);
        }
      }
      out.set(pick.map((v) => Math.round(v)), (y * W + x) * 3);
    }
}
await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${DIR}${outName}`);
console.log(`${DIR}${outName}`);
