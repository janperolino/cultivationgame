import { describe, expect, it } from 'vitest';
import {
  buildPlaceMap,
  discoverPlaceNodes,
  hasPlaceMap,
  hiddenNodesInDistrict,
} from '../core/map/placeMap.ts';
import { placeById } from '../core/map/region.ts';
import { MapLifeSchema } from '../core/map/schema.ts';
import { ensureMap, mapOf } from '../core/map/travel.ts';
import { newLife } from '../core/state.ts';
import { doorsOf } from './placeDoors.ts';

function riverBendSetup() {
  const s = ensureMap(
    newLife({ name: 'Han Li', seed: 'pm-test', origin: { id: 'cave-orphan', choice: 'along' } }),
  );
  const map = mapOf(s)!;
  const place = placeById(map, 'qm-hewan-cheng')!;
  const doors = doorsOf(s, map, place);
  return { s, map, place, doors };
}

describe('River-Bend City map prototype', () => {
  it('registers River-Bend City as having an interactive nested city map', () => {
    expect(hasPlaceMap('qm-hewan-cheng')).toBe(true);
    expect(hasPlaceMap('qm-shoukou-cheng')).toBe(false);
  });

  it('builds 4 districts and expands every door and market shop into positioned nodes', () => {
    const { s, map, place, doors } = riverBendSetup();
    const pm = buildPlaceMap(s, map, place, doors);
    expect(pm).not.toBeNull();
    expect(pm!.districts.map((d) => d.id)).toEqual(['wharves', 'market', 'muster', 'quarter']);

    // Every door from doorsOf is represented by at least one node
    for (const d of doors) {
      expect(pm!.nodes.some((n) => n.doorId === d.id)).toBe(true);
    }

    // Specific River-Bend shops are individually addressable
    const bendStall = pm!.nodes.find((n) => n.shopId === 'bend-stall');
    const bendRefiner = pm!.nodes.find((n) => n.shopId === 'bend-refiner');
    const bendGuild = pm!.nodes.find((n) => n.shopId === 'bend-guild');
    expect(bendStall?.districtId).toBe('market');
    expect(bendRefiner?.districtId).toBe('muster');
    expect(bendGuild?.districtId).toBe('wharves');
    expect(bendGuild?.tier).toBe('landmark');
  });

  it('keeps hidden local spots undiscovered until their district is explored and persists in schema', () => {
    const { s, map, place, doors } = riverBendSetup();
    const pm0 = buildPlaceMap(s, map, place, doors)!;
    const wharfHidden = hiddenNodesInDistrict(pm0, 'wharves');
    expect(wharfHidden.length).toBeGreaterThan(0);
    expect(wharfHidden.every((n) => !n.discovered)).toBe(true);

    const discoveredState = discoverPlaceNodes(
      s,
      place.id,
      wharfHidden.map((n) => n.id),
    );
    expect(() => MapLifeSchema.parse(discoveredState.map)).not.toThrow();

    const pm1 = buildPlaceMap(discoveredState, map, place, doors)!;
    expect(hiddenNodesInDistrict(pm1, 'wharves')).toHaveLength(0);
    for (const h of wharfHidden) {
      expect(pm1.nodes.find((n) => n.id === h.id)?.discovered).toBe(true);
    }
  });

  it('reflects settlement decline and ruin on the city map nodes', () => {
    const { s, map, place, doors } = riverBendSetup();
    const ruinedState = {
      ...s,
      map: { ...s.map!, placeStates: { [place.id]: 'ruined' as const } },
    };
    const pm = buildPlaceMap(ruinedState, map, place, doors)!;
    expect(pm.state).toBe('ruined');
    expect(pm.nodes.some((n) => n.state === 'ruined')).toBe(true);
  });
});
