// Read-only source audit and bounded registration for the stylized-map pilot.
// Writes only a new preview manifest/report. Never alters the atlas, guide, shipped art or source images.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import {
  applyMatrix,
  compose,
  liftCorrection,
  fitAffine,
  type Affine,
} from './map-registration-math.ts';
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const folder = 'output/imagegen/map-style-study-2026-12-10/';
const guide = read('art/map/qm-bianhuang/guide.json') as {
  W: number;
  H: number;
  k: number;
  x0: number;
  y0: number;
  fit: Affine;
};
const detailFrame = read(folder + '11-march-detail-frame.json').frame as {
  x: number;
  y: number;
  width: number;
  height: number;
};
const closeFrame = read(folder + '12-riverbend-close-frame.json').frame as typeof detailFrame;
const entries = read('content/atlas/entries.json') as {
  id: string;
  name: string;
  parent?: string;
  kind: string;
  summary?: string;
  lore?: string;
  fromAbove?: string;
  map?: { x?: number; y?: number; path?: [number, number][]; style?: string };
}[];
const W = 192,
  H = 288;
async function rgb(file: string, w = W, h = H, blur = 0) {
  let p = sharp(file).removeAlpha().resize(w, h, { fit: 'fill' });
  if (blur) p = p.blur(blur);
  return (await p.raw().toBuffer({ resolveWithObject: true })).data;
}
function ocean(data: Buffer, w: number, h: number, guideMask = false) {
  const mask = new Uint8Array(w * h),
    seen = new Uint8Array(w * h),
    queue: number[] = [];
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 3]!,
      g = data[i * 3 + 1]!,
      b = data[i * 3 + 2]!;
    mask[i] = Number(
      guideMask
        ? Math.abs(r - 13) < 12 && Math.abs(g - 27) < 12 && Math.abs(b - 46) < 12
        : b > r + 13 && b > g + 1 && r < 100,
    );
  }
  for (let x = 0; x < w; x++) {
    queue.push(x, (h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    queue.push(y * w, y * w + w - 1);
  }
  while (queue.length) {
    const i = queue.pop()!;
    if (seen[i] || !mask[i]) continue;
    seen[i] = 1;
    const x = i % w;
    if (x) queue.push(i - 1);
    if (x < w - 1) queue.push(i + 1);
    if (i >= w) queue.push(i - w);
    if (i < w * (h - 1)) queue.push(i + w);
  }
  return seen;
}
const seaGuide = ocean(await rgb('art/map/qm-bianhuang/guide.png'), W, H, true);
async function coastFit(file: string) {
  const image = ocean(await rgb(file), W, H);
  function metrics(m: Affine) {
    let both = 0,
      union = 0,
      valid = 0,
      matching = 0;
    for (let y = 0; y < H; y += 2)
      for (let x = 0; x < W; x += 2) {
        const p = applyMatrix(guide.fit, [(x * guide.W) / W, (y * guide.H) / H]);
        const q = applyMatrix(m, p);
        const ix = Math.round((q[0] / guide.W) * W),
          iy = Math.round((q[1] / guide.H) * H);
        const actual = ix >= 0 && iy >= 0 && ix < W && iy < H ? image[iy * W + ix]! : 0;
        const expected = seaGuide[y * W + x]!;
        if (actual && expected) both++;
        if (actual || expected) union++;
        matching += Number(actual === expected);
        valid++;
      }
    return { oceanIoU: both / Math.max(1, union), classificationAgreement: matching / valid };
  }
  const fit = fitAffine(
    guide.W,
    guide.H,
    (m) => {
      const s = metrics(m);
      return s.oceanIoU + 0.15 * s.classificationAgreement;
    },
    [0.08, 0.08, 0.035, 55, 55],
    [0.012, 0.012, 0.006, 8, 8],
  );
  return {
    ...fit,
    baseline: metrics([1, 0, 0, 1, 0, 0]),
    registered: metrics(fit.referenceToImage),
    scope: 'Global ocean boundary only; does not verify rivers or interior landforms.',
  };
}
function features(data: Buffer, w: number, h: number) {
  const out = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 3]!,
      g = data[i * 3 + 1]!,
      b = data[i * 3 + 2]!;
    out[i * 3] = r * 0.3 + g * 0.59 + b * 0.11;
    out[i * 3 + 1] = r - b;
    out[i * 3 + 2] = 2 * g - r - b;
  }
  for (let c = 0; c < 3; c++) {
    let mean = 0,
      variance = 0;
    for (let i = c; i < out.length; i += 3) mean += out[i]!;
    mean /= w * h;
    for (let i = c; i < out.length; i += 3) variance += (out[i]! - mean) ** 2;
    const sd = Math.max(8, Math.sqrt(variance / (w * h)));
    for (let i = c; i < out.length; i += 3) out[i] = (out[i]! - mean) / sd;
  }
  return out;
}
async function cropFit(reference: string, image: string) {
  const meta = await sharp(reference).metadata(),
    w = 128,
    h = 96;
  const ref = features(await rgb(reference, w, h, 1.2), w, h),
    candidate = features(await rgb(image, w, h, 1.2), w, h);
  function score(m: Affine) {
    let error = 0,
      n = 0;
    for (let y = 3; y < h - 3; y += 2)
      for (let x = 3; x < w - 3; x += 2) {
        const q = applyMatrix(m, [(x * meta.width!) / w, (y * meta.height!) / h]);
        const fx = (q[0] / meta.width!) * w,
          fy = (q[1] / meta.height!) * h,
          ix = Math.floor(fx),
          iy = Math.floor(fy);
        n++;
        if (ix < 0 || iy < 0 || ix >= w - 1 || iy >= h - 1) {
          error += 9;
          continue;
        }
        const dx = fx - ix,
          dy = fy - iy;
        for (let c = 0; c < 3; c++) {
          const at = (xx: number, yy: number) => candidate[(yy * w + xx) * 3 + c]!;
          const v =
            at(ix, iy) * (1 - dx) * (1 - dy) +
            at(ix + 1, iy) * dx * (1 - dy) +
            at(ix, iy + 1) * (1 - dx) * dy +
            at(ix + 1, iy + 1) * dx * dy;
          error += (ref[(y * w + x) * 3 + c]! - v) ** 2 * (c === 0 ? 0.6 : 0.2);
        }
      }
    return -error / Math.max(1, n);
  }
  const fit = fitAffine(
    meta.width!,
    meta.height!,
    score,
    [0.035, 0.035, 0.018, meta.width! * 0.035, meta.height! * 0.035],
    [0.008, 0.008, 0.004, meta.width! * 0.01, meta.height! * 0.01],
  );
  return {
    ...fit,
    referenceSize: [meta.width!, meta.height!],
    baselineFeatureError: -fit.before,
    registeredFeatureError: -fit.after,
    scope:
      'Bounded blurred-feature fit to the exact parent crop; not feature-perfect geographic validation.',
  };
}
const [overview, regional, march, close] = await Promise.all([
  coastFit(folder + '09-full-border-wilds-small-symbols.png'),
  coastFit(folder + '06-full-border-wilds-regional-scale.png'),
  cropFit(folder + '11-march-detail-reference.png', folder + '11-march-detail.png'),
  cropFit(folder + '12-riverbend-close-reference.png', folder + '12-riverbend-close.png'),
]);
const marchCorrection = compose(
  regional.imageToReference,
  liftCorrection(
    march.imageToReference,
    detailFrame,
    march.referenceSize[0]!,
    march.referenceSize[1]!,
  ),
);
const closeCorrection = compose(
  marchCorrection,
  liftCorrection(
    close.imageToReference,
    closeFrame,
    close.referenceSize[0]!,
    close.referenceSize[1]!,
  ),
);
const wanted = new Set([
  'qm-hewan-cheng',
  'qm-tushou-men',
  'qm-tianyan',
  'qm-shoukou-cheng',
  'qm-anbian-fu',
]);
const anchorData = entries
  .filter((e) => wanted.has(e.id) && e.map?.x != null && e.map.y != null)
  .map((e) => ({
    id: e.id,
    name: e.name,
    world: [e.map!.x!, e.map!.y!] as [number, number],
    sourcePainting: applyMatrix(guide.fit, [
      (e.map!.x! - guide.x0) * guide.k,
      (e.map!.y! - guide.y0) * guide.k,
    ]),
    fromAbove: e.fromAbove ?? '',
  }));
const paths = entries
  .filter(
    (e) =>
      e.map?.path &&
      ['river', 'ridge'].includes(e.map.style ?? '') &&
      e.map.path.some((p) => p[0] > 130000 && p[0] < 250000 && p[1] > 140000 && p[1] < 330000),
  )
  .map((e) => ({ id: e.id, name: e.name, style: e.map!.style!, points: e.map!.path! }));
const report = {
  version: 1,
  date: '2026-12-10',
  region: 'qm-bianhuang',
  guide: 'art/map/qm-bianhuang/guide.json',
  baselineGuideFit: guide.fit,
  corrections: {
    overview: overview.imageToReference,
    regional: regional.imageToReference,
    march: marchCorrection,
    close: closeCorrection,
  },
  fits: { overview, regional, march, close },
  anchors: anchorData,
  paths,
  issues: [
    {
      id: 'riverbend-local-river',
      status: 'unresolved',
      text: 'River-Bend City has a fixed atlas pin and river-bend/wharf lore, but no local river polyline is present in the atlas. The Imperial River is north of this pilot. Do not move the city or invent a canonical tributary to make the painting appear aligned.',
    },
    {
      id: 'internal-relief',
      status: 'review',
      text: 'Coast and parent-crop fits improve measurable alignment, but generated interior landforms and forest boundaries still require visual comparison with atlas geometry.',
    },
    {
      id: 'production',
      status: 'not-ready',
      text: 'Preview corrections only. Atlas, guide fits, source rasters and runtime map files remain unchanged.',
    },
  ],
};
mkdirSync('output/map-registration', { recursive: true });
const json = JSON.stringify(report, null, 2) + '\n';
writeFileSync('docs/mockups/stylized-map-registration.json', json);
writeFileSync('output/map-registration/riverbend-audit.json', json);
for (const [name, result] of Object.entries({ overview, regional }))
  console.log(
    `${name} ocean IoU: ${result.baseline.oceanIoU.toFixed(4)} -> ${result.registered.oceanIoU.toFixed(4)}`,
  );
for (const [name, result] of Object.entries({ march, close }))
  console.log(
    `${name} parent-crop feature error: ${result.baselineFeatureError.toFixed(4)} -> ${result.registeredFeatureError.toFixed(4)}`,
  );
console.log(
  'Wrote preview-only registration manifest; local River-Bend river course remains unresolved.',
);
