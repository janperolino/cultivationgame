// Pure core model for nested city / POI maps (Phase 1: authored River-Bend City prototype,
// structured so procedural city layouts and changing-world updates share the exact same model).
import { DOOR_KIND_OF } from '../../content/doorKinds.ts';
import {
  PLACE_MAP_SPECS,
  type BuildingKind,
  type NodeSlotSpec,
  type PlaceDistrictSpec,
  type PlaceMapFeatureSpec,
  type RevealRule,
} from '../../content/map/placeMaps.ts';
import { keeperName, shop as shopById, type Shop } from '../../content/shops.ts';
import { capitalize } from '../../content/words.ts';
import { hereNowRow, type Present } from '../castSeen.ts';
import { prosperityOf } from '../markets.ts';
import { hashSeed, mulberry32 } from '../rng.ts';
import type { GameState } from '../state.ts';
import type { MapPlace, RegionMap } from './region.ts';
import type { LandmarkState, MapLife } from './schema.ts';

/** Minimal door shape passed in from ui/placeDoors.ts so src/core never imports UI modules. */
export interface PlaceDoorInput {
  id: string;
  seal: string;
  name: string;
  hanzi?: string;
  sub: string;
  tag?: string;
  later?: boolean;
  group: 'market' | 'hear' | 'work' | 'land' | 'power' | 'hall';
  art: string;
  room: string;
  market?: {
    id: string;
    kind: string;
    name: string;
    shops: readonly string[];
    count: number;
  };
}

export type PlaceNodeState = 'active' | 'declining' | 'ruined' | 'locked';

export interface PlaceNode {
  id: string;
  doorId: string;
  shopId?: string;
  districtId: string;
  x: number;
  y: number;
  name: string;
  hanzi?: string;
  sub: string;
  seal: string;
  tag?: string;
  buildingKind: BuildingKind;
  tier: 'landmark' | 'shop';
  state: PlaceNodeState;
  hidden: boolean;
  discovered: boolean;
  revealBy: RevealRule;
  npcs: readonly Present[];
}

export type PlaceDistrict = PlaceDistrictSpec;
export type PlaceMapFeature = PlaceMapFeatureSpec;

export interface PlaceMap {
  placeId: string;
  name: string;
  hanzi: string;
  state: LandmarkState;
  prosperity: number;
  width: number;
  height: number;
  defaultCenter: readonly [number, number];
  defaultZoom: number;
  districtZoomThreshold: number;
  artKey?: string;
  features: readonly PlaceMapFeature[];
  districts: readonly PlaceDistrict[];
  nodes: readonly PlaceNode[];
}

/** Whether a settlement or POI currently has a nested city/POI map. */
export function hasPlaceMap(placeId: string): boolean {
  return placeId in PLACE_MAP_SPECS;
}

/** Whether a destination node inside a city map is visible to the player. */
export function isNodeDiscovered(
  life: MapLife | null | undefined,
  placeId: string,
  node: { id: string; hidden: boolean },
): boolean {
  if (!node.hidden) return true;
  return !!life?.placeFound?.[placeId]?.includes(node.id);
}

/** Records newly discovered hidden destination nodes inside a place map. */
export function discoverPlaceNodes(
  s: GameState,
  placeId: string,
  nodeIds: readonly string[],
): GameState {
  if (!s.map || nodeIds.length === 0) return s;
  const prevMap = s.map.placeFound ?? {};
  const existing = prevMap[placeId] ?? [];
  const added = nodeIds.filter((id) => !existing.includes(id));
  if (added.length === 0) return s;
  return {
    ...s,
    map: {
      ...s.map,
      placeFound: {
        ...prevMap,
        [placeId]: [...existing, ...added],
      },
    },
  };
}

/** Undiscovered hidden nodes in a district that reveal when the player explores that district. */
export function hiddenNodesInDistrict(placeMap: PlaceMap, districtId: string): PlaceNode[] {
  return placeMap.nodes.filter(
    (n) =>
      n.districtId === districtId &&
      n.hidden &&
      !n.discovered &&
      n.revealBy.kind === 'visit-district',
  );
}

function buildingKindForDoor(door: PlaceDoorInput): BuildingKind {
  if (door.market) {
    switch (door.market.kind) {
      case 'stall':
        return 'stall';
      case 'alchemy':
        return 'alchemy';
      case 'refiner':
        return 'refiner';
      case 'talisman':
        return 'talisman';
      case 'parts':
        return 'parts';
      case 'house':
      case 'sect':
        return 'warehouse';
      case 'bounty':
        return 'hall';
      case 'black-market':
        return 'black-market';
      default:
        return 'shop';
    }
  }
  switch (door.id) {
    case 'changer':
      return 'changer';
    case 'talk':
      return 'teahouse';
    case 'bed':
      return 'inn';
    case 'broker':
      return 'courtyard';
    case 'board':
      return 'board';
    case 'caravans':
      return 'caravan';
    case 'guides':
      return 'gatehouse';
    case 'maps':
      return 'pavilion';
    case 'fields':
      return 'fields';
    case 'work':
      return 'yard';
    default:
      return 'hall';
  }
}

function settlementState(game: GameState, placeId: string, prosperity: number): LandmarkState {
  const override = game.map?.placeStates?.[placeId];
  if (override) return override;
  if (prosperity >= 7) return 'thriving';
  if (prosperity <= 3) return 'declining';
  return 'normal';
}

function nodeStateFor(
  cityState: LandmarkState,
  door: PlaceDoorInput,
  tier: 'landmark' | 'shop',
  index: number,
): PlaceNodeState {
  if (door.later) return 'locked';
  if (cityState === 'razed') return 'ruined';
  if (cityState === 'ruined') return tier === 'shop' || index % 2 === 1 ? 'ruined' : 'declining';
  if (cityState === 'declining' && tier === 'shop' && index % 3 === 2) return 'declining';
  return 'active';
}

function fallbackPosition(
  spec: (typeof PLACE_MAP_SPECS)[string],
  district: PlaceDistrict,
  key: string,
  used: readonly { x: number; y: number }[],
): { x: number; y: number } {
  const rng = mulberry32(hashSeed(`placemap/${spec.placeId}/${key}`));
  const xs = district.polygon.map((p) => p[0]);
  const ys = district.polygon.map((p) => p[1]);
  const spanX = Math.max(80, (Math.max(...xs) - Math.min(...xs)) * 0.34);
  const spanY = Math.max(60, (Math.max(...ys) - Math.min(...ys)) * 0.34);
  for (let attempt = 0; attempt < 24; attempt++) {
    const x = Math.round(district.center[0] + (rng() * 2 - 1) * spanX);
    const y = Math.round(district.center[1] + (rng() * 2 - 1) * spanY);
    if (used.every((u) => Math.hypot(u.x - x, u.y - y) >= 62)) return { x, y };
  }
  return {
    x: Math.round(district.center[0] + (rng() * 2 - 1) * spanX),
    y: Math.round(district.center[1] + (rng() * 2 - 1) * spanY),
  };
}

function slotByKey(slots: readonly NodeSlotSpec[], key: string): NodeSlotSpec | undefined {
  return slots.find((s) => s.key === key);
}

function shopDisplay(sh: Shop, door: PlaceDoorInput): { name: string; sub: string } {
  if (sh.small) {
    return {
      name: `Small shops (${sh.weight})`,
      sub: `${door.name} · along the street`,
    };
  }
  return {
    name: capitalize(sh.name),
    sub: capitalize(keeperName(sh)),
  };
}

/**
 * Builds the interactive spatial city/POI map for a place from live doors, shops, NPCs,
 * local discovery state, and settlement prosperity/state.
 */
export function buildPlaceMap(
  game: GameState,
  _map: RegionMap,
  place: MapPlace,
  doors: readonly PlaceDoorInput[],
): PlaceMap | null {
  const spec = PLACE_MAP_SPECS[place.id];
  if (!spec) return null;

  const prosperity = prosperityOf(game.world, place.id, game.calendar.day);
  const state = settlementState(game, place.id, prosperity);
  const nodes: PlaceNode[] = [];
  const usedSpots: { x: number; y: number }[] = [];

  const districtById = (id: string) =>
    spec.districts.find((d) => d.id === id) ?? spec.districts[0]!;

  const pickDistrict = (slot: NodeSlotSpec | undefined, door: PlaceDoorInput): PlaceDistrict => {
    if (slot) return districtById(slot.districtId);
    const key = door.market?.kind ?? door.id;
    const byKey = spec.fallbackDistrict[key] ?? spec.fallbackDistrict[door.group];
    return districtById(byKey ?? spec.districts[0]!.id);
  };

  for (const door of doors) {
    const piece = door.art.replace(/-\d+$/, '');
    const doorKind = DOOR_KIND_OF[door.art] ?? DOOR_KIND_OF[piece] ?? null;
    const npcs = hereNowRow(game, place.id, doorKind).all;

    if (door.market && door.market.shops.length > 1) {
      for (const shopId of door.market.shops) {
        const sh = shopById(shopId);
        const slot = slotByKey(spec.slots, shopId);
        const district = pickDistrict(slot, door);
        const pos = slot
          ? { x: slot.x, y: slot.y }
          : fallbackPosition(spec, district, shopId, usedSpots);
        usedSpots.push(pos);
        const { name, sub } = shopDisplay(sh, door);
        const isBlack = door.market.kind === 'black-market';
        const hidden = slot?.hidden ?? isBlack;
        const id = `node:${shopId}`;
        nodes.push({
          id,
          doorId: door.id,
          shopId,
          districtId: district.id,
          x: pos.x,
          y: pos.y,
          name: slot?.label ?? name,
          hanzi: door.hanzi,
          sub: slot?.sub ?? sub,
          seal: door.seal,
          tag: door.tag,
          buildingKind: slot?.buildingKind ?? (sh.small ? 'small-shops' : buildingKindForDoor(door)),
          tier: slot?.tier ?? 'shop',
          state: nodeStateFor(state, door, slot?.tier ?? 'shop', nodes.length),
          hidden,
          discovered: isNodeDiscovered(game.map, place.id, { id, hidden }),
          revealBy: slot?.revealBy ?? (isBlack ? { kind: 'rumor' } : { kind: 'always' }),
          npcs,
        });
      }
      continue;
    }

    const singleShopId = door.market?.shops[0];
    const slot =
      (singleShopId ? slotByKey(spec.slots, singleShopId) : undefined) ??
      slotByKey(spec.slots, door.id);
    const district = pickDistrict(slot, door);
    const pos = slot
      ? { x: slot.x, y: slot.y }
      : fallbackPosition(spec, district, singleShopId ?? door.id, usedSpots);
    usedSpots.push(pos);
    const isBlack = door.market?.kind === 'black-market';
    const hidden = slot?.hidden ?? isBlack;
    const tier =
      slot?.tier ??
      (door.room === 'teahouse' || door.room === 'trading' || door.room === 'changer'
        ? 'landmark'
        : 'shop');
    const id = `node:${door.id}`;
    nodes.push({
      id,
      doorId: door.id,
      shopId: singleShopId,
      districtId: district.id,
      x: pos.x,
      y: pos.y,
      name: slot?.label ?? door.name,
      hanzi: door.hanzi,
      sub: slot?.sub ?? door.sub,
      seal: door.seal,
      tag: door.tag,
      buildingKind: slot?.buildingKind ?? buildingKindForDoor(door),
      tier,
      state: nodeStateFor(state, door, tier, nodes.length),
      hidden,
      discovered: isNodeDiscovered(game.map, place.id, { id, hidden }),
      revealBy: slot?.revealBy ?? (isBlack ? { kind: 'rumor' } : { kind: 'always' }),
      npcs,
    });
  }

  return {
    placeId: place.id,
    name: place.name,
    hanzi: place.hanzi,
    state,
    prosperity,
    width: spec.width,
    height: spec.height,
    defaultCenter: spec.defaultCenter,
    defaultZoom: spec.defaultZoom,
    districtZoomThreshold: spec.districtZoomThreshold,
    artKey: spec.artKey,
    features: spec.features,
    districts: spec.districts,
    nodes,
  };
}
