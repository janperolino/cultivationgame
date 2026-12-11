import manifest from '../../output/map-geography-2026-12-10/manifest.json';
import drafts from '../../output/map-geography-2026-12-10/draft-images.json';
import { MAP_MAX_SCALE } from '../../src/ui/map/camera.ts';

export const geography = manifest;
export const geoLayers = manifest.layers;
export type GeoLayerId = keyof typeof drafts;
export const toGeoPixel = (p: readonly [number, number]): [number, number] =>
  [(p[0] - manifest.frame.x0) * manifest.frame.k, (p[1] - manifest.frame.y0) * manifest.frame.k];
export const fromGeoPixel = (p: readonly [number, number]): [number, number] =>
  [manifest.frame.x0 + p[0] / manifest.frame.k, manifest.frame.y0 + p[1] / manifest.frame.k];
export function coversLayer(id: GeoLayerId, p: readonly [number, number], inset = 0) {
  const w = geoLayers.find(l => l.id === id)!.world;
  return p[0] >= w.x0 + w.width * inset && p[0] <= w.x0 + w.width * (1 - inset)
    && p[1] >= w.y0 + w.height * inset && p[1] <= w.y0 + w.height * (1 - inset);
}
export function detailAt(p: readonly [number, number]): GeoLayerId {
  if (coversLayer('close', p, .1)) return 'close';
  if (coversLayer('march', p, .1)) return 'march';
  return 'regional';
}
export const draftZoomCeiling = (p: readonly [number, number]) =>
  Math.min(MAP_MAX_SCALE, drafts[detailAt(p)].nativeStageScale * 1.25);

const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
/** Every image and atlas pin uses world coordinates directly; no inherited painting fit. */
export function drawGeoTerrain(
  g: CanvasRenderingContext2D, images: Record<GeoLayerId, CanvasImageSource>,
  stageScale: number, guideVisible: boolean,
) {
  const root = geoLayers[0]!.world;
  const sea = g.createLinearGradient(root.x0, root.y0, root.x0 + root.width, root.y0);
  sea.addColorStop(0, '#082737'); sea.addColorStop(1, '#164855');
  g.fillStyle = sea; g.fillRect(root.x0, root.y0, root.width, root.height);
  const land = new Path2D();
  for (const poly of manifest.land) for (const ring of poly) {
    ring.forEach(([x,y],i)=>i ? land.lineTo(x!,y!) : land.moveTo(x!,y!)); land.closePath();
  }
  g.save(); g.clip(land, 'evenodd');
  for (const layer of geoLayers) {
    const opacity = layer.id === 'overview' ? 1
      : layer.id === 'regional' ? smooth(.0035, .012, stageScale)
      : layer.id === 'march' ? smooth(.012, .032, stageScale)
      : smooth(.03, .09, stageScale);
    if (!opacity) continue;
    const w = layer.world;
    g.globalAlpha = opacity;
    g.drawImage(images[layer.id as GeoLayerId], w.x0, w.y0, w.width, w.height);
  }
  g.restore();
  if (guideVisible) {
    g.save(); g.strokeStyle = '#cde7d7'; g.lineWidth = 1 / stageScale; g.globalAlpha = .75;
    g.stroke(land);
    for (const layer of geoLayers.slice(2)) {
      const w = layer.world;
      g.strokeStyle = layer.id === 'close' ? '#ffe19c' : '#b0ddd2';
      g.strokeRect(w.x0, w.y0, w.width, w.height);
    }
    g.restore();
  }
}
