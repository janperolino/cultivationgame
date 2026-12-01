// The busy-map spike's world (plan.md, RS): the Border Wilds' outline and its places, read from the
// region data, and the kinds of group that move on it. Throwaway: built to measure, not to keep.
import { regionData, HOME_MAP_REGION } from '../../content/map/index.ts';
import { inMulti, type Multi } from '../../core/map/geometry.ts';

export interface SpikePlace {
  name: string;
  x: number;
  y: number;
  /** How many groups it draws as a stop or a home, from its population. */
  weight: number;
  sect: boolean;
}

export interface SpikeWorld {
  bbox: [number, number, number, number];
  outline: Multi;
  places: SpikePlace[];
  /** A coarse land mask over the bbox, 1 where the region is: wander and beast targets read it. */
  mask: Uint8Array;
  maskW: number;
  maskH: number;
  /** The mask's land cells, to pick a spot anywhere in the region. */
  landCells: Int32Array;
}

export const MASK_CELL = 1000; // li

/** The group kinds. Speeds in li a day (a day is ten real seconds at Qi Condensation). */
export const KINDS = [
  { id: 'caravan', name: 'Caravan', share: 0.3, speed: 60, str: 3, color: 0xe8c872 },
  { id: 'patrol', name: 'Patrol', share: 0.12, speed: 150, str: 6, color: 0x6fa8ff },
  { id: 'bandits', name: 'Bandits', share: 0.12, speed: 120, str: 4, color: 0xff5a4e },
  { id: 'hunters', name: 'Hunters', share: 0.1, speed: 160, str: 5, color: 0x7ee08a },
  { id: 'beasts', name: 'Beasts', share: 0.2, speed: 110, str: 5, color: 0xc77dff },
  { id: 'wanderer', name: 'Wanderer', share: 0.12, speed: 240, str: 3, color: 0xdfe6ee },
  { id: 'sect', name: 'Sect fleet', share: 0.04, speed: 500, str: 12, color: 0x55e6e0 },
] as const;

export const K_CARAVAN = 0;
export const K_PATROL = 1;
export const K_BANDITS = 2;
export const K_HUNTERS = 3;
export const K_BEASTS = 4;
export const K_WANDERER = 5;
export const K_SECT = 6;
export const NK = KINDS.length;

/** ATTACKS[a * NK + b] is 1 when a group of kind a falls on one of kind b. */
export const ATTACKS = new Uint8Array(NK * NK);
for (const [a, bs] of [
  [K_PATROL, [K_BANDITS, K_BEASTS]],
  [K_BANDITS, [K_CARAVAN, K_WANDERER]],
  [K_HUNTERS, [K_BEASTS]],
  [K_BEASTS, [K_CARAVAN, K_WANDERER, K_HUNTERS]],
  [K_SECT, [K_BANDITS, K_BEASTS]],
] as const) {
  for (const b of bs) ATTACKS[a * NK + b] = 1;
}

/** The goals a group can hold. */
export const G_TRAVEL = 0;
export const G_PATROL = 1;
export const G_HUNT = 2;
export const G_WANDER = 3;
export const GOAL_NAMES = ['travel', 'patrol', 'hunt', 'wander'];

export function goalOfKind(k: number): number {
  if (k === K_CARAVAN || k === K_SECT) return G_TRAVEL;
  if (k === K_PATROL) return G_PATROL;
  if (k === K_WANDERER) return G_WANDER;
  return G_HUNT;
}

let cached: SpikeWorld | null = null;

export function buildWorld(): SpikeWorld {
  if (cached) return cached;
  const r = regionData(HOME_MAP_REGION)!;
  const places: SpikePlace[] = [];
  const pop = (p: { mortals?: number; qi?: number } | null | undefined) =>
    Math.max(1, Math.log10(1 + (p?.mortals ?? 0) + 50 * (p?.qi ?? 0)));
  for (const p of r.file.places) {
    if (p.x === null || p.y === null) continue;
    places.push({
      name: p.name,
      x: p.x,
      y: p.y,
      weight: pop(p.population),
      sect: p.kind === 'power',
    });
  }
  for (const t of r.content.towns) {
    places.push({ name: t.name, x: t.x, y: t.y, weight: pop(t.population), sect: false });
  }
  const bbox = r.file.bbox;
  const outline = r.file.outline as unknown as Multi;
  const maskW = Math.ceil((bbox[2] - bbox[0]) / MASK_CELL);
  const maskH = Math.ceil((bbox[3] - bbox[1]) / MASK_CELL);
  const mask = new Uint8Array(maskW * maskH);
  for (let j = 0; j < maskH; j++) {
    for (let i = 0; i < maskW; i++) {
      const p = [bbox[0] + (i + 0.5) * MASK_CELL, bbox[1] + (j + 0.5) * MASK_CELL] as const;
      mask[j * maskW + i] = inMulti(p, outline) ? 1 : 0;
    }
  }
  const land: number[] = [];
  mask.forEach((m, k) => m && land.push(k));
  cached = { bbox, outline, places, mask, maskW, maskH, landCells: Int32Array.from(land) };
  return cached;
}
