// World-map modular landmarks (separate from baked terrain paintings so settlements can grow,
// decline, or fall to ruins and drop-in stylized artwork can replace painted terrain crops).
import { hasPlaceMap } from './placeMap.ts';
import { pieceLi } from './footprint.ts';
import type { MapPlace, RegionMap } from './region.ts';
import type { LandmarkState, MapLife } from './schema.ts';

export type WorldLandmarkKind =
  | 'city'
  | 'town'
  | 'village'
  | 'sect'
  | 'fort'
  | 'wall'
  | 'landmark'
  | 'realm'
  | 'site'
  | 'heart';

export type LandmarkSilhouette =
  | 'river-city'
  | 'walled-city'
  | 'fortress'
  | 'sect-peaks'
  | 'town-gate'
  | 'village-roofs'
  | 'wall-bastion'
  | 'crag-landmark'
  | 'secret-realm'
  | 'site-seal'
  | 'heart-seal';

export interface WorldLandmark {
  id: string;
  kind: WorldLandmarkKind;
  silhouette: LandmarkSilhouette;
  tier: 1 | 2 | 3;
  state: LandmarkState;
  prosperity: number | null;
  /** Exaggerated world-map footprint radius in li (separate from baked terrain). */
  radiusLi: number;
  /** Modular sprite key for drop-in painted landmark art (e.g. 'landmark-river-city-normal'). */
  artKey: string;
  /** Specific place art override key (e.g. 'landmark-qm-hewan-cheng'). */
  placeArtKey: string;
  /** Whether entering this place opens an interactive nested city/POI map. */
  hasCityMap: boolean;
  /** Whether this landmark renders as a full architectural emblem (vs compact site seal). */
  prominent: boolean;
}

const STATE_SCALE: Record<LandmarkState, number> = {
  thriving: 1.12,
  normal: 1,
  declining: 0.9,
  ruined: 0.85,
  razed: 0.55,
};

function landmarkKindOf(place: MapPlace): WorldLandmarkKind {
  if (place.kind === 'heart') return 'heart';
  if (place.kind === 'site') return 'site';
  if (place.id === 'qm-duigu-qiang') return 'wall';
  if (place.id === 'pacified-fort' || /\bfort\b/i.test(place.name)) return 'fort';
  if (place.kind === 'town') return place.sub === 'town' ? 'town' : 'village';
  if (place.sub === 'city') return 'city';
  if (place.sub === 'power') return 'sect';
  if (place.sub === 'realm') return 'realm';
  return 'landmark';
}

function silhouetteOf(place: MapPlace, kind: WorldLandmarkKind): LandmarkSilhouette {
  if (place.id === 'qm-hewan-cheng') return 'river-city';
  switch (kind) {
    case 'city':
      return 'walled-city';
    case 'fort':
      return 'fortress';
    case 'sect':
      return 'sect-peaks';
    case 'town':
      return 'town-gate';
    case 'village':
      return 'village-roofs';
    case 'wall':
      return 'wall-bastion';
    case 'realm':
      return 'secret-realm';
    case 'landmark':
      return 'crag-landmark';
    case 'heart':
      return 'heart-seal';
    default:
      return 'site-seal';
  }
}

function tierOf(place: MapPlace, kind: WorldLandmarkKind): 1 | 2 | 3 {
  if (kind === 'city' || kind === 'wall' || (kind === 'sect' && place.famous)) return 3;
  if (kind === 'town' || kind === 'fort' || kind === 'sect' || kind === 'realm' || place.famous)
    return 2;
  return 1;
}

function stateFromProsperity(prosperity: number | null): LandmarkState {
  if (prosperity === null) return 'normal';
  if (prosperity >= 7) return 'thriving';
  if (prosperity <= 3) return 'declining';
  return 'normal';
}

/**
 * Computes the world-map modular landmark descriptor for a place.
 * Landmarks stay decoupled from baked terrain so settlements can grow, decline, or fall to ruins.
 */
export function worldLandmarkOf(
  _map: RegionMap,
  place: MapPlace,
  opts?: { life?: MapLife | null; prosperity?: number | null },
): WorldLandmark {
  const kind = landmarkKindOf(place);
  const silhouette = silhouetteOf(place, kind);
  const tier = tierOf(place, kind);
  const prosperity = opts?.prosperity ?? null;
  const state = opts?.life?.placeStates?.[place.id] ?? stateFromProsperity(prosperity);
  const baseRadius = pieceLi(place) * 0.5;
  const tierFactor = tier === 3 ? 1.08 : tier === 2 ? 0.96 : 0.85;
  const radiusLi =
    place.kind === 'site' || place.kind === 'heart'
      ? 0
      : Math.round(baseRadius * tierFactor * STATE_SCALE[state]);

  return {
    id: place.id,
    kind,
    silhouette,
    tier,
    state,
    prosperity,
    radiusLi,
    artKey: `landmark-${silhouette}-${state}`,
    placeArtKey: `landmark-${place.id}`,
    hasCityMap: hasPlaceMap(place.id),
    prominent: place.kind === 'atlas' || place.kind === 'town',
  };
}
