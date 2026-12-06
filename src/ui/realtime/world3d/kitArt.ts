// R5.10.1, the canyon kit's paint (art/terrain/To paint/canyon-kit, request.md and done.md): the strata tile and its
// height map for the walls, three ground tiles for the tops, and the rubble and scrub sheets cut into cards by the
// painter's own placements (each piece's box and foot, at 49 px a metre).
import * as THREE from 'three';
import { loadImage } from '../rockBake.ts';
import type { KitPaint } from './look.ts';

const DIR = '/art/terrain/To paint/canyon-kit/outputs/';
const FILES = import.meta.glob<string>('/art/terrain/To paint/canyon-kit/outputs/*.png', {
  query: '?url',
  import: 'default',
});
type Placement = { cell: number; x: number; y: number; width: number; height: number; footY: number };
type Placements = { pixelsPerMetre: number; rubble: Placement[]; scrub: Placement[] };
const PLACEMENTS = import.meta.glob<Placements>('/art/terrain/To paint/canyon-kit/outputs/placements.json', {
  import: 'default',
});

/** A painted card: its picture, and its size in metres (it stands on its foot, facing the camera). */
export interface KitCard {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

/**
 * The kit's paint, or null while it isn't painted. The cards come in the kit's dressing kinds (world3d/kit.ts): 0 the
 * tufts on a lip (the grass), 1 what lies at a wall's foot (the rubble, shrunk, and the two bushes), 2 a few on the tops
 * (the grass and the two moss patches).
 */
export async function loadKitArt(bump = 6): Promise<{ paint: KitPaint; cards: KitCard[][] } | null> {
  const url = (name: string) => FILES[`${DIR}${name}`]?.();
  const names = ['strata.png', 'strata-height.png', 'top-1.png', 'top-2.png', 'top-3.png', 'rubble.png', 'scrub.png'];
  const urls = await Promise.all(names.map(url));
  const place = await PLACEMENTS[`${DIR}placements.json`]?.();
  if (urls.some((u) => !u) || !place) return null;
  const images = await Promise.all(urls.map((u) => loadImage(u!)));
  const tex = (img: HTMLImageElement, color: boolean) => {
    const t = new THREE.Texture(img);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const [strata, height, t1, t2, t3, rubble, scrub] = images as [
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
  ];
  const ppm = place.pixelsPerMetre || 49;
  const cut = (img: HTMLImageElement, p: Placement, scale = 1): KitCard => {
    const canvas = document.createElement('canvas');
    canvas.width = p.width;
    canvas.height = p.height;
    canvas.getContext('2d')!.drawImage(img, p.x, p.y, p.width, p.height, 0, 0, p.width, p.height);
    return { canvas, w: (p.width / ppm) * scale, h: (p.height / ppm) * scale };
  };
  const grass = place.scrub.filter((p) => p.cell < 4).map((p) => cut(scrub, p));
  const bushes = place.scrub.filter((p) => p.cell === 4 || p.cell === 5).map((p) => cut(scrub, p));
  const moss = place.scrub.filter((p) => p.cell >= 6).map((p) => cut(scrub, p));
  // (the rubble is painted 4 to 8 m across, a whole cliff's spill; at a wall module's foot it is a third that)
  const piles = place.rubble.map((p) => cut(rubble, p, 0.35));
  return {
    paint: { strata: tex(strata, true), height: tex(height, false), tops: [tex(t1, true), tex(t2, true), tex(t3, true)], bump },
    cards: [grass, [...piles, ...bushes], [...grass.slice(1), ...moss]],
  };
}
