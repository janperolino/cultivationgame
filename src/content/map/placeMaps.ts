// Authored settlement & POI map layouts (Phase 1: River-Bend City prototype).
// Future procedural settlement generation plugs into core/map/placeMap.ts alongside this table.
import type { Pt } from '../../core/map/geometry.ts';

export type BuildingKind =
  | 'warehouse'
  | 'stall'
  | 'small-shops'
  | 'alchemy'
  | 'refiner'
  | 'talisman'
  | 'parts'
  | 'shop'
  | 'changer'
  | 'teahouse'
  | 'inn'
  | 'courtyard'
  | 'hall'
  | 'board'
  | 'caravan'
  | 'gatehouse'
  | 'pavilion'
  | 'yard'
  | 'fields'
  | 'black-market';

export type FeatureKind = 'river' | 'hill' | 'wall' | 'road' | 'wharf' | 'plaza' | 'beacon';

export interface PlaceMapFeatureSpec {
  id: string;
  kind: FeatureKind;
  pts: readonly Pt[];
  closed?: boolean;
  width?: number;
  label?: string;
}

export interface PlaceDistrictSpec {
  id: string;
  name: string;
  hanzi: string;
  sub: string;
  center: Pt;
  focusZoom: number;
  polygon: readonly Pt[];
  accent: string;
}

export type RevealRule =
  | { kind: 'visit-district'; districtId: string }
  | { kind: 'rumor' }
  | { kind: 'always' };

export interface NodeSlotSpec {
  /** Matches a shopId (for individual shops) or a doorId (for standalone doors). */
  key: string;
  districtId: string;
  x: number;
  y: number;
  buildingKind: BuildingKind;
  tier: 'landmark' | 'shop';
  /** Optional custom name override for hidden/authored spots (falls back to door/shop name). */
  label?: string;
  sub?: string;
  hidden?: boolean;
  revealBy?: RevealRule;
}

export interface PlaceMapSpec {
  placeId: string;
  width: number;
  height: number;
  defaultCenter: Pt;
  defaultZoom: number;
  districtZoomThreshold: number;
  /** Optional painted backdrop art asset key when art catches up. */
  artKey?: string;
  features: readonly PlaceMapFeatureSpec[];
  districts: readonly PlaceDistrictSpec[];
  slots: readonly NodeSlotSpec[];
  /** Default district id by door group or shop kind when an unslotted door appears. */
  fallbackDistrict: Readonly<Record<string, string>>;
}

export const PLACE_MAP_SPECS: Readonly<Record<string, PlaceMapSpec>> = {
  'qm-hewan-cheng': {
    placeId: 'qm-hewan-cheng',
    width: 1600,
    height: 1000,
    defaultCenter: [800, 500],
    defaultZoom: 0.96,
    districtZoomThreshold: 1.32,
    artKey: 'city-qm-hewan-cheng',
    features: [
      {
        id: 'river-bend',
        kind: 'river',
        closed: true,
        pts: [
          [0, 770],
          [260, 790],
          [560, 825],
          [880, 800],
          [1190, 745],
          [1470, 660],
          [1600, 610],
          [1600, 1000],
          [0, 1000],
        ],
      },
      {
        id: 'beacon-hills',
        kind: 'hill',
        closed: true,
        pts: [
          [980, 0],
          [1600, 0],
          [1600, 315],
          [1420, 265],
          [1250, 210],
          [1095, 130],
        ],
      },
      {
        id: 'west-rise',
        kind: 'hill',
        closed: true,
        pts: [
          [0, 0],
          [320, 0],
          [220, 140],
          [115, 240],
          [0, 280],
        ],
      },
      {
        id: 'city-wall',
        kind: 'wall',
        closed: true,
        width: 8,
        pts: [
          [190, 470],
          [230, 200],
          [680, 145],
          [1180, 175],
          [1425, 250],
          [1405, 560],
          [1315, 705],
          [910, 765],
          [520, 755],
          [175, 725],
        ],
      },
      {
        id: 'grain-plaza',
        kind: 'plaza',
        closed: true,
        pts: [
          [430, 310],
          [645, 310],
          [655, 455],
          [420, 455],
        ],
      },
      {
        id: 'muster-yard',
        kind: 'plaza',
        closed: true,
        pts: [
          [980, 265],
          [1330, 270],
          [1330, 480],
          [980, 475],
        ],
      },
      {
        id: 'wharf-piers-1',
        kind: 'wharf',
        width: 10,
        pts: [
          [280, 742],
          [270, 818],
        ],
      },
      {
        id: 'wharf-piers-2',
        kind: 'wharf',
        width: 10,
        pts: [
          [370, 752],
          [362, 830],
        ],
      },
      {
        id: 'wharf-piers-3',
        kind: 'wharf',
        width: 10,
        pts: [
          [470, 758],
          [468, 838],
        ],
      },
      {
        id: 'wharf-piers-4',
        kind: 'wharf',
        width: 10,
        pts: [
          [580, 755],
          [585, 832],
        ],
      },
      {
        id: 'road-north-south',
        kind: 'road',
        width: 12,
        pts: [
          [680, 40],
          [680, 145],
          [615, 340],
          [535, 535],
          [520, 755],
        ],
      },
      {
        id: 'road-east-west',
        kind: 'road',
        width: 12,
        pts: [
          [60, 485],
          [190, 470],
          [440, 445],
          [760, 415],
          [1050, 395],
          [1385, 425],
          [1540, 445],
        ],
      },
      {
        id: 'road-wharf-quarter',
        kind: 'road',
        width: 9,
        pts: [
          [265, 650],
          [535, 640],
          [860, 625],
          [1160, 625],
          [1330, 610],
        ],
      },
      { id: 'beacon-1', kind: 'beacon', pts: [[1195, 112]], label: 'West Beacon' },
      { id: 'beacon-2', kind: 'beacon', pts: [[1355, 162]], label: 'Middle Beacon' },
      { id: 'beacon-3', kind: 'beacon', pts: [[1485, 228]], label: 'East Beacon' },
    ],
    districts: [
      {
        id: 'wharves',
        name: 'Tax Wharves on the Bend',
        hanzi: '税渡',
        sub: 'Qian buying office, levy barges, caravans & river guides',
        center: [435, 665],
        focusZoom: 1.95,
        polygon: [
          [185, 535],
          [720, 545],
          [730, 765],
          [185, 745],
        ],
        accent: '#7fc7d9',
      },
      {
        id: 'market',
        name: 'Grain Market & Trade Strip',
        hanzi: '粮市',
        sub: 'Free stalls, Pill Street, money changer & map sellers',
        center: [565, 365],
        focusZoom: 1.95,
        polygon: [
          [235, 215],
          [910, 210],
          [905, 515],
          [215, 505],
        ],
        accent: '#d9b46a',
      },
      {
        id: 'muster',
        name: 'Muster Yards & Beacon Hill',
        hanzi: '校场',
        sub: 'Refiners’ Row, garrison bounty board & levy muster',
        center: [1155, 365],
        focusZoom: 1.95,
        polygon: [
          [935, 195],
          [1405, 220],
          [1395, 525],
          [935, 515],
        ],
        accent: '#e08a6a',
      },
      {
        id: 'quarter',
        name: 'Travelers’ & Lantern Quarter',
        hanzi: '坊巷',
        sub: 'Teahouses, inns, brokers & quiet back lanes',
        center: [1085, 635],
        focusZoom: 1.95,
        polygon: [
          [765, 540],
          [1375, 545],
          [1325, 715],
          [765, 745],
        ],
        accent: '#d6ab4c',
      },
    ],
    slots: [
      // Tax Wharves on the Bend
      {
        key: 'bend-guild',
        districtId: 'wharves',
        x: 325,
        y: 675,
        buildingKind: 'warehouse',
        tier: 'landmark',
      },
      {
        key: 'bend-mortal',
        districtId: 'wharves',
        x: 470,
        y: 675,
        buildingKind: 'shop',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.mortal-2',
        districtId: 'wharves',
        x: 555,
        y: 695,
        buildingKind: 'shop',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.mortal-3',
        districtId: 'wharves',
        x: 410,
        y: 720,
        buildingKind: 'shop',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.mortal-small',
        districtId: 'wharves',
        x: 635,
        y: 665,
        buildingKind: 'small-shops',
        tier: 'shop',
      },
      {
        key: 'caravans',
        districtId: 'wharves',
        x: 245,
        y: 615,
        buildingKind: 'caravan',
        tier: 'landmark',
      },
      {
        key: 'guides',
        districtId: 'wharves',
        x: 345,
        y: 585,
        buildingKind: 'gatehouse',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.stall-3',
        districtId: 'wharves',
        x: 670,
        y: 735,
        buildingKind: 'stall',
        tier: 'shop',
        label: 'River-Reeds Peddler',
        sub: 'Odd lots tucked below the tax barges',
        hidden: true,
        revealBy: { kind: 'visit-district', districtId: 'wharves' },
      },

      // Grain Market & Trade Strip
      {
        key: 'bend-stall',
        districtId: 'market',
        x: 485,
        y: 370,
        buildingKind: 'stall',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.stall-2',
        districtId: 'market',
        x: 575,
        y: 415,
        buildingKind: 'stall',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.stall-small',
        districtId: 'market',
        x: 410,
        y: 430,
        buildingKind: 'small-shops',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.alchemy-1',
        districtId: 'market',
        x: 685,
        y: 295,
        buildingKind: 'alchemy',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.alchemy-2',
        districtId: 'market',
        x: 785,
        y: 325,
        buildingKind: 'alchemy',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.alchemy-small',
        districtId: 'market',
        x: 735,
        y: 390,
        buildingKind: 'small-shops',
        tier: 'shop',
      },
      {
        key: 'changer',
        districtId: 'market',
        x: 330,
        y: 320,
        buildingKind: 'changer',
        tier: 'landmark',
      },
      {
        key: 'maps',
        districtId: 'market',
        x: 435,
        y: 280,
        buildingKind: 'pavilion',
        tier: 'shop',
      },

      // Muster Yards & Beacon Hill
      {
        key: 'bend-refiner',
        districtId: 'muster',
        x: 1035,
        y: 330,
        buildingKind: 'refiner',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.refiner-2',
        districtId: 'muster',
        x: 1135,
        y: 295,
        buildingKind: 'refiner',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.refiner-3',
        districtId: 'muster',
        x: 1075,
        y: 415,
        buildingKind: 'refiner',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.refiner-small',
        districtId: 'muster',
        x: 1185,
        y: 390,
        buildingKind: 'small-shops',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.bounty-1',
        districtId: 'muster',
        x: 1290,
        y: 315,
        buildingKind: 'hall',
        tier: 'landmark',
      },
      {
        key: 'board',
        districtId: 'muster',
        x: 1300,
        y: 415,
        buildingKind: 'board',
        tier: 'shop',
      },
      {
        key: 'work',
        districtId: 'muster',
        x: 995,
        y: 465,
        buildingKind: 'yard',
        tier: 'shop',
      },

      // Travelers' & Lantern Quarter
      {
        key: 'talk',
        districtId: 'quarter',
        x: 945,
        y: 615,
        buildingKind: 'teahouse',
        tier: 'landmark',
      },
      {
        key: 'bed',
        districtId: 'quarter',
        x: 1085,
        y: 605,
        buildingKind: 'inn',
        tier: 'landmark',
      },
      {
        key: 'broker',
        districtId: 'quarter',
        x: 1215,
        y: 625,
        buildingKind: 'courtyard',
        tier: 'shop',
      },
      {
        key: 'qm-hewan-cheng.alchemy-3',
        districtId: 'quarter',
        x: 1295,
        y: 675,
        buildingKind: 'alchemy',
        tier: 'shop',
        sub: 'Quiet courtyard apothecary off the lantern lane',
        hidden: true,
        revealBy: { kind: 'visit-district', districtId: 'quarter' },
      },
    ],
    fallbackDistrict: {
      stall: 'market',
      alchemy: 'market',
      talisman: 'market',
      parts: 'market',
      changer: 'market',
      maps: 'market',
      house: 'wharves',
      mortal: 'wharves',
      caravans: 'wharves',
      guides: 'wharves',
      refiner: 'muster',
      bounty: 'muster',
      board: 'muster',
      work: 'muster',
      land: 'muster',
      power: 'muster',
      hall: 'muster',
      hear: 'quarter',
      talk: 'quarter',
      bed: 'quarter',
      broker: 'quarter',
      'black-market': 'wharves',
    },
  },
};
