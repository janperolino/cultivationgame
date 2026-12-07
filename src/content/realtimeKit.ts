// R5.10.1, the canyon kit's pieces (plan.md; docs/mockups/r5-10-1-kit/pieces.md, the piece sheet): which authored
// pieces the view sets where, by name, and the odds it rolls. The pieces themselves are glTF files under public/kit/,
// geometry only (the look's material paints them); the stand-ins come from tools/kit-blender.py, and Jan's replace
// them one for one, keeping their names, sizes and pivots. A new piece is a name added to its list.

import type { RtGroundKind } from './realtimeGround.ts';

export interface RtKitPieces {
  /** Where the pieces are served, under the site's base. */
  dir: string;
  /** A tier of cliff, two cells wide (4.4 m with its overlap), its pivot the middle of its front foot. */
  wall: readonly string[];
  /** Two tiers of cliff in one piece, set where a drop is two or more tiers, `tallOdds` of the time. */
  tall: readonly string[];
  tallOdds: number;
  /** A convex (outer) corner's chunk, and a concave (inner) corner's buttress, a tier high. */
  outer: readonly string[];
  inner: readonly string[];
  /** A wall's crown: low worn slabs along its top edge, lapping back over the top (the topmost module only). */
  lip: readonly string[];
  /** The end of a stub of rock one cell wide. */
  cap: readonly string[];
  /** Stones at a wall's foot: up to two a module, each `rubbleOdds` of the time. */
  boulder: readonly string[];
  rubbleOdds: number;
  /** A breakable block (2 × 2 cells, a tier high): whole, cracked once it is worn, and its rubble once broken. */
  mesa: readonly string[];
  cracked: readonly string[];
  rubble: readonly string[];
  /** Metres a top stops short of a drop, so the pieces' own crowns make the edge (the look study's take B). */
  topInset?: number;
}

export const CANYON_KIT: RtKitPieces = {
  dir: 'kit/canyon/',
  wall: ['wall_a', 'wall_b', 'wall_c'],
  tall: ['wall_tall'],
  tallOdds: 0.5,
  outer: ['corner_a', 'corner_b'],
  inner: ['corner_in'],
  lip: ['lip_a', 'lip_b'],
  cap: ['cap'],
  boulder: ['boulder_a', 'boulder_b', 'boulder_c'],
  rubbleOdds: 0.45,
  mesa: ['mesa_a', 'mesa_b'],
  cracked: ['mesa_cracked'],
  rubble: ['mesa_rubble'],
};

/** The look study's take B (docs/mockups/r5-10-1-kit-look.md): the same rules on jointed-column stand-ins
 *  (tools/look-study/kit-columns.py), the painting's cliffs' shape: broad rounded columns, a worn crown. */
// (no lips: the columns' bevelled crowns are the rim, and rounded plates on top read as sandbags)
export const CANYON_KIT_COLUMNS: RtKitPieces = { ...CANYON_KIT, dir: 'kit/canyon-columns/', lip: [], topInset: 0.7 };

/**
 * R5.10.6: the terrain kinds that have a kit to build them from, and so may be made by hand in the arena editor. The
 * canyon's is the only one until R5.10.2 on add theirs; a new kit is an entry here.
 */
export const RT_TERRAIN_KITS: Partial<Record<Exclude<RtGroundKind, 'none'>, RtKitPieces>> = {
  canyon: CANYON_KIT,
};
