// R4: what a cultivator wears in the fight, seen from above (Jan, after the standing rig: "try several different
// clothes/styles"). Each outfit is data the rig (rig.ts) reads: the robe's colours and bell, the sleeves, the hair, what
// sits on the head, and ribbons that trail. The side still shows in the trim, the aura and the bars, so two crowds in
// mixed clothes stay apart. Looks only: an outfit never changes the fight. Read off docs/fight-references.md (the
// overhead wuxia tokens: the crown of the head and the garment's footprint carry who someone is from above).

import type { SheetPiece } from './finish.ts';
import type { Cloth } from './finish.ts';

/**
 * R4.2, mix and match (Jan: a busy map of all kinds of people, so no pattern repeats; as Tale of Immortal does): a
 * piece of the figure's cloth taken from a painted garment sheet (garments/<sheet>.png), dyed when `dye` is set (its
 * cloth takes the colour, its gold and trim stay as painted).
 */
export interface Wear {
  sheet: string;
  dye?: number;
}
export type Wearing = Partial<Record<SheetPiece, Wear>>;

export type HairStyle =
  | 'topknot'
  | 'ponytail'
  | 'loose'
  | 'bald'
  | 'short'
  | 'braid'
  | 'twinTails'
  | 'highTail'
  | 'sideSweep';

/**
 * R4.2, a hairstyle's shape, as 2D rigs build long hair (Live2D cuts it into a back piece painted whole, sides and
 * bangs; Spine hangs each piece on a bone chain): the back piece rooted inside the skull so the crown covers its
 * root, never wider at the nape than the head, widest lower down, tapering to its tip. Widths are shares of the
 * head's breadth.
 */
export interface HairShape {
  /** Where it's tied: at the nape, a bun at the back of the head, the crown (a high tail), or a tail each side. */
  from: 'nape' | 'bun' | 'crown' | 'sides';
  /** Its width at the root, at its widest, and at the tip; and how far down (0 to 1) it's widest. */
  w: [number, number, number];
  widest: number;
  /** Buns on the head: none, one (a topknot or a tail's tie), or two (twin tails). */
  buns: 0 | 1 | 2;
  /** Plaited: pinched every so often down its length. */
  braid?: boolean;
  /** Swept over one shoulder (radians off straight back). */
  sweep?: number;
  /** How light it is: 1 swings like the rest, more trails and swishes further. */
  light?: number;
  /** The painted style it borrows (hair/<style>.png) until it has its own painting. */
  paint?: HairStyle;
}

export const HAIR_SHAPES: Record<Exclude<HairStyle, 'bald'>, HairShape> = {
  topknot: { from: 'nape', w: [0.55, 0.72, 0.22], widest: 0.4, buns: 1 },
  ponytail: { from: 'bun', w: [0.3, 0.44, 0.08], widest: 0.35, buns: 1 },
  loose: { from: 'nape', w: [0.72, 0.95, 0.45], widest: 0.55, buns: 0 },
  short: { from: 'nape', w: [0.78, 0.85, 0.6], widest: 0.4, buns: 0, paint: 'loose' },
  braid: {
    from: 'nape',
    w: [0.48, 0.3, 0.1],
    widest: 0.15,
    buns: 0,
    braid: true,
  },
  twinTails: {
    from: 'sides',
    w: [0.24, 0.34, 0.05],
    widest: 0.35,
    buns: 2,
    light: 1.3,
  },
  highTail: {
    from: 'crown',
    w: [0.28, 0.42, 0.04],
    widest: 0.3,
    buns: 1,
    light: 1.4,
  },
  sideSweep: { from: 'nape', w: [0.6, 0.7, 0.2], widest: 0.4, buns: 0, sweep: 0.55 },
};
export type Hat =
  | 'none'
  | 'guan'
  | 'lotus'
  | 'douli'
  | 'headband'
  | 'hood'
  /** R4.2: a broad hat with a sheer veil hung all round its brim (the veil streams back as it moves). */
  | 'mili'
  /** R4.2: an official's black cap, its two long stiff wings out to the sides. */
  | 'futou'
  /** R4.2: a gold crown with spread wings. */
  | 'phoenix'
  /** R4.2: a thin band round the brow, a jewel at the front. */
  | 'circlet'
  /** R4.2: a war helm, a ridge over it and a guard down the neck. */
  | 'helm';

/** R4.2: what's carried where it shows from above: a sword across the back, a sword box, a sword at the left hip, a
 *  gourd at the right hip, a round mirror plate on the chest. Its colour and a second (fittings, gold). */
export interface Gear {
  kind: 'sword' | 'swordbox' | 'waistSword' | 'gourd' | 'mirror';
  col: number;
  col2?: number;
}
/** Where a carried sword's hilt sits, from the torso's centre (forward, right): its tassel hangs from there. */
export const HILT = {
  sword: [0.04, 0.19],
  swordbox: [0.06, 0.17],
  waistSword: [0.12, -0.2],
} as const;
/** R4.2: something light that trails as it moves, a chain like the hair: a ribbon, a sword's tassel, a helm's
 *  plume. From the crown, the nape, the hilt of the sword carried, or a hip; `angle` off straight behind (degrees,
 *  positive to the right); `hang` how much of it hangs straight down at rest (short from above) and only streams out
 *  as it moves. */
export interface Trail {
  at: 'crown' | 'nape' | 'hilt' | 'waistR' | 'waistL';
  kind: 'ribbon' | 'tassel' | 'plume';
  len: number;
  width: number;
  col: number;
  angle?: number;
  hang?: number;
}
/** Where a trail hangs from, in the figure's frame (tX, tY the torso's centre). */
export const trailRoot = (
  o: Outfit,
  t: Trail,
  tX: number,
  tY: number,
  headX: number,
): [number, number] => {
  switch (t.at) {
    case 'crown':
      return [tX + headX - 0.04, tY];
    case 'nape':
      return [tX - 0.07, tY];
    case 'waistR':
      return [tX - 0.03, tY + 0.17];
    case 'waistL':
      return [tX - 0.03, tY - 0.17];
    case 'hilt': {
      const g = o.gear?.find(
        (x) => x.kind === 'sword' || x.kind === 'swordbox' || x.kind === 'waistSword',
      );
      const h = HILT[(g?.kind ?? 'sword') as keyof typeof HILT];
      return [tX + h[0], tY + h[1]];
    }
  }
};

/**
 * R4.2: one panel of a robe's skirt, hanging from the waist over the inner robe. `at` is the direction it hangs toward
 * in degrees (0 ahead, 180 behind, positive to the right), `width` how much of the way round it covers at the waist,
 * `length` its reach as a share of the bell's, `train` how far it draws out behind, its hem cut to a point, rounded or
 * on a slant (longer toward the back) and how deep that cut is. `tone` shades it toward the under colour (0 the robe's
 * own); `inner` wears the inner robe's colour instead. `piece` names its pattern on the garment sheet. A list in any
 * order, any count, needn't be symmetric: the panels are drawn in the order given, each over the ones before.
 */
export interface PanelSpec {
  at: number;
  width: number;
  length: number;
  train?: number;
  hem: 'point' | 'round' | 'slant' | 'torn';
  depth: number;
  tone?: number;
  inner?: boolean;
  piece?: PanelPiece;
  /** Its own colour (a strip of another cloth, a plate of armour), and how see-through it is (1 opaque). */
  col?: number;
  alpha?: number;
  /** R4.3: how many tiers it hangs in, each shorter than the one under it (by its cloth when unset: silk in three,
   *  brocade in two, the rest in one; a piece with its own colour in one). */
  tiers?: number;
}
/** How the edges ripple: the waves' size (a share of the length), how many across a panel, and how far the hem
 *  rolls over to show its underside (a share of the length, at a crest). */
export interface Ripple {
  amp: number;
  count: number;
  roll: number;
  /** R4.3: how much of the wave shows where nothing folds the cloth (Jan: silk ruffles "all around. And folds
   *  deepen"); none when unset, R4's rule. */
  always?: number;
  /** R4.3: how many waves run round a whole skirt (a panel carries its share by its width); `count` a panel when
   *  unset. */
  round?: number;
  /** R4.3: how uneven the outline hangs, in broad lobes (a share of the length). */
  lobe?: number;
}

export type PanelPiece = 'panelL' | 'panelR' | 'back' | 'front' | 'jacket';
/** A panel's pattern on the garment sheet: the one it names, else by where it hangs (ahead the front, behind the back,
 *  the right side panelR, the left panelL). */
export const pieceOf = (s: PanelSpec): PanelPiece =>
  s.piece ??
  (Math.abs(s.at) <= 30
    ? 'front'
    : Math.abs(s.at) >= 150
      ? 'back'
      : s.at > 0
        ? 'panelR'
        : 'panelL');

/** A panel and its mirror across the body (the other side's pattern piece). */
const pair = (s: PanelSpec): PanelSpec[] => [
  s,
  {
    ...s,
    at: -s.at,
    piece: s.piece === 'panelL' ? 'panelR' : s.piece === 'panelR' ? 'panelL' : s.piece,
  },
];

/** The skirt every robe wears unless it lists its own: eight panels, front round to the back. */
export const PANELS: PanelSpec[] = [
  { at: 0, width: 69, length: 0.93, hem: 'round', depth: 0.05, inner: true, piece: 'front' },
  ...pair({
    at: 54,
    width: 57,
    length: 0.98,
    hem: 'round',
    depth: 0.07,
    tone: 0.35,
    piece: 'panelR',
  }),
  ...pair({
    at: 99,
    width: 57,
    length: 1.04,
    train: 0.25,
    hem: 'slant',
    depth: 0.12,
    piece: 'panelL',
  }),
  ...pair({
    at: 140,
    width: 50,
    length: 1.08,
    train: 0.45,
    hem: 'point',
    depth: 0.14,
    tone: 0.15,
    piece: 'panelL',
  }),
  { at: 180, width: 44, length: 1.13, train: 0.6, hem: 'point', depth: 0.18, piece: 'back' },
];

/** One leg's wear: trousers (`wide` for loose ones), shorts or a bare leg, and a boot up from the foot (`bootTo` how
 *  far up the leg). */
export interface LegWear {
  kind: 'trousers' | 'shorts' | 'bare';
  col: number;
  wide?: number;
  boot?: number;
  bootTo?: number;
}
/** Cloth hung from the shoulders: from both (a cloak) or one (a cape, a kasaya), its hem out on the robe's rim across
 *  `span` (degrees, from one to the other: 0 ahead, 180 behind, positive to the right), its reach, train and hem. */
export interface Drape {
  from: 'both' | 'right' | 'left';
  span: [number, number];
  length: number;
  train?: number;
  hem: 'point' | 'round' | 'torn';
  depth: number;
  col: number;
  cloth?: Cloth;
}

/** R4.3: a gown's skirt, six broad panels meeting all the way round, longer and drawn out toward the back; its
 *  tiers come from its cloth. */
const GOWN: PanelSpec[] = [
  { at: 0, width: 100, length: 0.95, hem: 'round', depth: 0.03, piece: 'front' },
  ...pair({
    at: 60,
    width: 100,
    length: 1.0,
    train: 0.1,
    hem: 'round',
    depth: 0.03,
    piece: 'panelR',
  }),
  ...pair({
    at: 120,
    width: 100,
    length: 1.08,
    train: 0.3,
    hem: 'round',
    depth: 0.03,
    piece: 'panelL',
  }),
  { at: 180, width: 100, length: 1.16, train: 0.5, hem: 'round', depth: 0.03, piece: 'back' },
];

export interface Outfit {
  id: string;
  name: string;
  /** The robe's main colour, its sleeves', and the lighter inner cloth showing under the torso. */
  robe: number;
  sleeve: number;
  inner: number;
  /** An open outer coat over the robe (its colour), or none. */
  coat?: number;
  /** A sash across the chest from the right shoulder (its colour), as a monk's kasaya; or none. */
  sash?: number;
  /** The bell's reach in front, behind and to the side, as shares of the rig's (1 the scholar's). */
  front: number;
  back: number;
  side: number;
  /** The sleeves' size, as a share of the rig's (0 tight to the arm), and bare arms (no sleeves at all). */
  sleeves: number;
  bareArms?: boolean;
  /** R4.2: each arm's sleeve as a share of `sleeves`, right then left (0 bares that arm). */
  sleeveSides?: [number, number];
  /** R4.2: a bare arm's wrist wrap, and ink round a bare upper arm (its colour per side, right then left). */
  wrap?: number;
  tattoo?: [number | undefined, number | undefined];
  /** R4.2: armour on the shoulders: its colour, size (1 a soldier's), how many lames, how far they flare out to the
   *  side (1 snug), the gold of their rims, and one side only. */
  pauldrons?: {
    col: number;
    size: number;
    lames: number;
    flare?: number;
    trim?: number;
    only?: 0 | 1;
  };
  /** R4.2: how much the robe trails in the wind of moving (1 the rig's). */
  trail?: number;
  /** R4.2: a hat's second colour (a veil, a ridge, a jewel). */
  hatCol2?: number;
  /** R4.2: what it carries, and what trails off it. */
  gear?: Gear[];
  trails?: Trail[];
  /** R4.2: which painted garment sheets it wears, piece by piece, and their dyes. Without it, an outfit with its own
   *  sheet (garments/<id>.png) wears every piece from that. */
  wear?: Wearing;
  hair: HairStyle;
  hairLen: number;
  hairW: number;
  hairCol: number;
  hat: Hat;
  /** The hat's or crown's colour. */
  hatCol?: number;
  /** R4.2: the cloth its robe and sleeves are woven of (finish.ts), and the gold of its embroidery, if any. */
  cloth: Cloth;
  embroidery?: number;
  /** R4.2: its skirt's panels (PANELS when unset) and how their edges ripple (by its cloth when unset). */
  panels?: PanelSpec[];
  ripple?: Ripple;
  /** The inner robe under the panels: its colour and reach (the robe's dark under-colour, full length, when unset), or
   *  none (over trousers). */
  innerRobe?: { col?: number; length?: number } | false;
  /** Each leg's wear, right then left (none drawn when unset: a long robe hides them). */
  legs?: [LegWear, LegWear];
  /** Cloth over the shoulders: cloaks, capes, a kasaya. */
  drapes?: Drape[];
  /** The under layer's colour (the robe cooled and darkened when unset). */
  under?: number;
  /** Ribbons trailing: from the head (a headband's or a hair ribbon's) or the shoulders (a shawl's), their length. */
  ribbons?: {
    from: 'head' | 'shoulders';
    len: number;
    col: number;
    /** A scarf's end rather than a ribbon: cloth, as wide as given, shown with the decoration off. */
    garment?: boolean;
    width?: number;
    /** Only one of the two (0 the right, 1 the left). */
    only?: 0 | 1;
  };
}

export const OUTFITS: Outfit[] = [
  {
    id: 'scholar',
    name: 'Scholar in hanfu',
    robe: 0xe9e4d8,
    sleeve: 0xe3ddd0,
    inner: 0xf7f4ec,
    front: 1,
    back: 1,
    side: 1,
    sleeves: 1,
    hair: 'topknot',
    hairLen: 0.8,
    hairW: 0.2,
    hairCol: 0x17120f,
    cloth: 'silk',
    embroidery: 0xd4ae5a,
    under: 0x738e91,
    // Courtyard reference: long overlapping hanfu panels, quiet hems and a
    // restrained train, rather than the default many-tiered ceremonial skirt.
    panels: [
      { at: 0, width: 110, length: 0.99, hem: 'round', depth: 0.025, piece: 'front', tiers: 1 },
      { at: 90, width: 100, length: 1.02, hem: 'slant', depth: 0.04, piece: 'panelR', tiers: 1 },
      { at: -90, width: 100, length: 1.02, hem: 'slant', depth: 0.04, piece: 'panelL', tiers: 1 },
      {
        at: 180,
        width: 110,
        length: 1.06,
        train: 0.12,
        hem: 'round',
        depth: 0.035,
        piece: 'back',
        tiers: 1,
      },
    ],
    ripple: { amp: 0.025, count: 1.8, roll: 0.025, always: 0.25, round: 7, lobe: 0.035 },
    ribbons: { from: 'shoulders', len: 0.75, col: 0x8fd0c2 },
    hat: 'none',
    hatCol: 0xc9a24a,
    gear: [{ kind: 'waistSword', col: 0x354b4d, col2: 0xb7a279 }],
  },
  {
    id: 'swordsman',
    name: 'Wandering swordsman',
    robe: 0x39424f,
    sleeve: 0x323a46,
    inner: 0x5a6472,
    front: 0.85,
    back: 0.8,
    side: 0.82,
    sleeves: 0.45,
    hair: 'ponytail',
    hairLen: 0.36,
    hairW: 0.1,
    hairCol: 0x15110e,
    cloth: 'hemp',
    hat: 'douli',
    hatCol: 0xc8a96a,
    // one scarf end streaming off the right shoulder
    ribbons: { from: 'shoulders', len: 0.9, col: 0x8a2f2a, garment: true, width: 0.1, only: 0 },
    // a riding robe split at the sides over trousers and boots: one flap ahead, a wider one behind
    innerRobe: false,
    legs: [
      { kind: 'trousers', col: 0x2a3038, boot: 0x1d1916, bootTo: 0.5 },
      { kind: 'trousers', col: 0x2a3038, boot: 0x1d1916, bootTo: 0.5 },
    ],
    panels: [
      { at: 0, width: 95, length: 0.85, hem: 'round', depth: 0.04 },
      { at: 180, width: 150, length: 0.95, train: 0.25, hem: 'slant', depth: 0.06, tone: 0.1 },
    ],
    gear: [{ kind: 'sword', col: 0x2a2420, col2: 0xb89a5a }],
    trails: [{ at: 'hilt', kind: 'tassel', len: 0.3, width: 0.04, col: 0x9a2a22, hang: 0.5 }],
  },
  {
    id: 'monk',
    name: 'Temple monk',
    robe: 0xc98a2e,
    sleeve: 0xb57a26,
    inner: 0xe0a54a,
    sash: 0x8e2a1f,
    front: 0.95,
    back: 0.9,
    side: 0.95,
    sleeves: 0.8,
    hair: 'bald',
    hairLen: 0,
    hairW: 0,
    hairCol: 0xe3c2a0,
    cloth: 'kasaya',
    hat: 'none',
    // the robe whole, no panels, and the kasaya over the left shoulder, round the back to the right hip
    innerRobe: { col: 0xc98a2e, length: 1 },
    panels: [],
    drapes: [
      {
        from: 'left',
        span: [-30, -200],
        length: 0.9,
        train: 0.2,
        hem: 'round',
        depth: 0.04,
        col: 0x8e2a1f,
        cloth: 'kasaya',
      },
    ],
  },
  {
    id: 'disciple',
    name: 'Sect disciple',
    robe: 0xeef0f2,
    sleeve: 0x4f7fb8,
    inner: 0xffffff,
    coat: 0x3e6fa8,
    front: 1,
    back: 1.1,
    side: 1,
    hair: 'twinTails',
    hairLen: 0.55,
    hairW: 0.12,
    hairCol: 0x120e0c,
    cloth: 'silk',
    embroidery: 0xd8c27a,
    hat: 'guan',
    hatCol: 0xd8dde6,
    ribbons: { from: 'head', len: 0.45, col: 0x4f7fb8 },
    // not a gown: a knee-length robe split front and back over white trousers and boots, the belt's ends behind
    sleeves: 0.7,
    innerRobe: false,
    legs: [
      { kind: 'trousers', col: 0xe6e8ec, boot: 0x2a3446, bootTo: 0.55 },
      { kind: 'trousers', col: 0xe6e8ec, boot: 0x2a3446, bootTo: 0.55 },
    ],
    panels: [
      { at: 0, width: 105, length: 0.72, hem: 'round', depth: 0.04 },
      { at: 180, width: 135, length: 0.82, train: 0.2, hem: 'round', depth: 0.05, tone: 0.1 },
      { at: 168, width: 9, length: 0.95, hem: 'point', depth: 0.15, col: 0x3e6fa8 },
      { at: 190, width: 9, length: 0.85, hem: 'point', depth: 0.15, col: 0x3e6fa8 },
    ],
    gear: [{ kind: 'waistSword', col: 0x2f4f7a, col2: 0xd8dde6 }],
    trails: [{ at: 'hilt', kind: 'tassel', len: 0.28, width: 0.035, col: 0x4f7fb8, hang: 0.5 }],
  },
  {
    id: 'daoist',
    name: 'Daoist priest',
    robe: 0x2c2a3a,
    sleeve: 0x24222f,
    inner: 0x4a4660,
    coat: 0x1f1d29,
    front: 1.05,
    back: 0.94,
    side: 1.1,
    sleeves: 1.5,
    hair: 'topknot',
    hairLen: 0.5,
    hairW: 0.2,
    hairCol: 0xbfbab0,
    cloth: 'brocade',
    embroidery: 0xc9a24a,
    hat: 'lotus',
    hatCol: 0xd9b24a,
    // the open coat over the robe, and two long tails behind
    panels: [
      { at: 0, width: 80, length: 0.95, hem: 'round', depth: 0.04, inner: true, piece: 'front' },
      ...pair({
        at: 163,
        width: 34,
        length: 1.3,
        train: 0.41,
        hem: 'point',
        depth: 0.22,
        piece: 'back',
      }),
    ],
    trail: 0.7,
    gear: [{ kind: 'gourd', col: 0xc49a4a, col2: 0x8a2f2a }],
    trails: [
      { at: 'crown', kind: 'ribbon', len: 0.65, width: 0.03, col: 0xd9b24a, angle: 12 },
      { at: 'crown', kind: 'ribbon', len: 0.6, width: 0.03, col: 0xd9b24a, angle: -12 },
    ],
  },
  {
    id: 'brawler',
    name: 'Body cultivator',
    robe: 0x6e4a2e,
    sleeve: 0x6e4a2e,
    inner: 0x8a6240,
    front: 0.7,
    back: 0.72,
    side: 0.78,
    sleeves: 0,
    bareArms: true,
    hair: 'short',
    hairLen: 0.16,
    hairW: 0.2,
    hairCol: 0x1a1410,
    cloth: 'hemp',
    hat: 'headband',
    hatCol: 0xb2342a,
    ribbons: { from: 'head', len: 0.55, col: 0xb2342a },
    // loose trousers, bare feet, and a sash's two ends hanging behind
    innerRobe: false,
    legs: [
      { kind: 'trousers', col: 0x4a3524, wide: 1.25 },
      { kind: 'trousers', col: 0x4a3524, wide: 1.25 },
    ],
    panels: [
      { at: 172, width: 16, length: 0.75, hem: 'point', depth: 0.12 },
      { at: 194, width: 13, length: 0.62, hem: 'point', depth: 0.12, tone: 0.2 },
    ],
  },
  {
    id: 'maiden',
    name: 'Immortal maiden',
    robe: 0xf0d4dc,
    sleeve: 0xe8c4cf,
    inner: 0xfff2f5,
    front: 1.05,
    back: 1.28,
    side: 1.15,
    sleeves: 1.6,
    hair: 'loose',
    hairLen: 0.7,
    hairW: 0.3,
    hairCol: 0x16100e,
    cloth: 'silk',
    embroidery: 0xe6c983,
    hat: 'phoenix',
    hatCol: 0xe0b85a,
    ribbons: { from: 'shoulders', len: 1.0, col: 0xcfe6ef },
    // a court gown of sheer silk (R4.3, Jan's outfit-concept-01): six broad panels all the way round, each in three
    // tiers, longer toward the back
    panels: GOWN,
    trail: 0.7,
    trails: [
      { at: 'crown', kind: 'ribbon', len: 0.85, width: 0.032, col: 0xf6e3ea, angle: 18 },
      { at: 'crown', kind: 'ribbon', len: 0.8, width: 0.032, col: 0xf6e3ea, angle: -18 },
    ],
  },
  {
    id: 'assassin',
    name: 'Hooded assassin',
    robe: 0x1d1f24,
    sleeve: 0x191b1f,
    inner: 0x2c2f36,
    front: 0.85,
    back: 1.05,
    side: 0.85,
    sleeves: 0.35,
    hair: 'short',
    hairLen: 0,
    hairW: 0,
    hairCol: 0x1d1f24,
    cloth: 'hemp',
    hat: 'hood',
    hatCol: 0x24272d,
    ribbons: { from: 'head', len: 0.7, col: 0x24272d },
    // tight trousers and boots, a short jacket, and a torn cloak off the right shoulder only
    innerRobe: false,
    legs: [
      { kind: 'trousers', col: 0x16181c, boot: 0x0e0f12, bootTo: 0.6 },
      { kind: 'shorts', col: 0x16181c, boot: 0x0e0f12, bootTo: 0.75 },
    ],
    panels: [
      ...pair({ at: 50, width: 95, length: 0.55, hem: 'slant', depth: 0.05, piece: 'jacket' }),
      ...pair({
        at: 135,
        width: 95,
        length: 0.6,
        hem: 'slant',
        depth: 0.05,
        tone: 0.1,
        piece: 'jacket',
      }),
    ],
    drapes: [
      {
        from: 'right',
        span: [95, 215],
        length: 1.05,
        train: 0.45,
        hem: 'torn',
        depth: 0.14,
        col: 0x2b2e35,
      },
    ],
    gear: [{ kind: 'waistSword', col: 0x111216, col2: 0x5a5e66 }],
  },
  // ── R4.2: more arrangements, to stretch the garment kinds (Jan: "make our template broad enough to accept all kinds
  // of clothes"): armour, a bared arm, a torn coat over shorts, a fur mantle, a one-sided scarf, a sheer over-robe ──
  {
    id: 'general',
    name: 'Armoured general',
    robe: 0x2c3140,
    sleeve: 0x7a1e1c,
    inner: 0x8a3a30,
    front: 0.9,
    back: 1,
    side: 1.05,
    sleeves: 0.45,
    hair: 'topknot',
    hairLen: 0.4,
    hairW: 0.16,
    hairCol: 0x120e0c,
    cloth: 'brocade',
    // a cultivation world's armour, not a knight's (Jan): broad flared plates rimmed in gold, a war robe of red under
    // wide lacquered tassets, a mirror on the chest, a plumed helm
    hat: 'helm',
    hatCol: 0x3a4152,
    hatCol2: 0xd4ae5a,
    innerRobe: { col: 0x7a1e1c, length: 0.88 },
    legs: [
      { kind: 'trousers', col: 0x3a1c18, boot: 0x1d1916, bootTo: 0.55 },
      { kind: 'trousers', col: 0x3a1c18, boot: 0x1d1916, bootTo: 0.55 },
    ],
    ripple: { amp: 0, count: 1, roll: 0 },
    panels: [
      { at: 0, width: 80, length: 0.72, hem: 'round', depth: 0.03, col: 0x3a4152 },
      ...pair({ at: 55, width: 75, length: 0.74, hem: 'round', depth: 0.04, col: 0x343a4a }),
      ...pair({ at: 115, width: 80, length: 0.78, hem: 'round', depth: 0.04, col: 0x3a4152 }),
      { at: 180, width: 90, length: 0.8, hem: 'round', depth: 0.04, col: 0x343a4a },
    ],
    pauldrons: { col: 0x3a4152, size: 0.9, lames: 3, flare: 1, trim: 0xd4ae5a },
    gear: [{ kind: 'mirror', col: 0xc9ced8, col2: 0xd4ae5a }],
    trails: [{ at: 'crown', kind: 'plume', len: 0.45, width: 0.05, col: 0xb2241e }],
    drapes: [
      {
        from: 'both',
        span: [135, 225],
        length: 0.5,
        train: 0.2,
        hem: 'round',
        depth: 0.05,
        col: 0xa0221c,
      },
    ],
  },
  {
    id: 'demonic',
    name: 'Demonic cultivator',
    robe: 0x17161b,
    sleeve: 0x141317,
    inner: 0x2c2a32,
    front: 1,
    back: 1.15,
    side: 1,
    sleeves: 1.15,
    // the right arm bared and inked, the left in a wide sleeve
    sleeveSides: [0, 1],
    tattoo: [0x1c2c44, undefined],
    wrap: 0x2c2a32,
    hair: 'sideSweep',
    hairLen: 0.75,
    hairW: 0.26,
    hairCol: 0x0d0b0b,
    cloth: 'silk',
    hat: 'circlet',
    hatCol: 0x6a6f78,
    hatCol2: 0xa0202a,
    // an open robe, slit up the right so the leg shows through
    innerRobe: false,
    legs: [
      { kind: 'trousers', col: 0x0f0e12, boot: 0x0a0a0c, bootTo: 0.45 },
      { kind: 'trousers', col: 0x0f0e12, boot: 0x0a0a0c, bootTo: 0.45 },
    ],
    panels: [
      { at: -25, width: 70, length: 0.98, hem: 'round', depth: 0.04 },
      { at: -95, width: 75, length: 1.05, train: 0.3, hem: 'slant', depth: 0.08, tone: 0.2 },
      { at: 110, width: 60, length: 1.08, train: 0.35, hem: 'slant', depth: 0.1 },
      { at: 180, width: 90, length: 1.18, train: 0.55, hem: 'point', depth: 0.14, tone: 0.15 },
    ],
  },
  {
    id: 'wanderer',
    name: 'Ragged wanderer',
    robe: 0xd9d3c4,
    sleeve: 0xcfc8b8,
    inner: 0x3b3631,
    front: 0.9,
    back: 1.05,
    side: 0.9,
    sleeves: 0.55,
    hair: 'ponytail',
    hairLen: 0.5,
    hairW: 0.14,
    hairCol: 0x1a1512,
    cloth: 'hemp',
    hat: 'headband',
    hatCol: 0x3b3631,
    // a sword box on the back, a worn coat torn ragged behind, shorts with one tall boot and one bare shin, the
    // headband's ends loose
    innerRobe: false,
    legs: [
      { kind: 'shorts', col: 0x2d2925, boot: 0x3a2a1e, bootTo: 0.85 },
      { kind: 'shorts', col: 0x2d2925 },
    ],
    panels: [
      ...pair({ at: 40, width: 80, length: 0.62, hem: 'slant', depth: 0.06, piece: 'jacket' }),
      { at: 180, width: 160, length: 1.05, train: 0.35, hem: 'torn', depth: 0.22, tone: 0.1 },
    ],
    gear: [{ kind: 'swordbox', col: 0x5a3a22, col2: 0x8a8f96 }],
    trails: [
      { at: 'nape', kind: 'ribbon', len: 0.55, width: 0.035, col: 0x3b3631, angle: 10 },
      { at: 'nape', kind: 'ribbon', len: 0.42, width: 0.035, col: 0x3b3631, angle: -14 },
    ],
  },
  {
    id: 'hunter',
    name: 'Fur-mantled hunter',
    robe: 0x5a4834,
    sleeve: 0x4e3f2e,
    inner: 0x6e5a42,
    front: 0.8,
    back: 0.85,
    side: 0.85,
    sleeves: 0.3,
    hair: 'ponytail',
    hairLen: 0.45,
    hairW: 0.16,
    hairCol: 0x1c1612,
    cloth: 'hemp',
    hat: 'none',
    // a short tunic over wide trousers, and a ragged fur mantle round the shoulders
    innerRobe: false,
    legs: [
      { kind: 'trousers', col: 0x3a3026, wide: 1.2, boot: 0x2a2018, bootTo: 0.4 },
      { kind: 'trousers', col: 0x3a3026, wide: 1.2, boot: 0x2a2018, bootTo: 0.4 },
    ],
    panels: [
      { at: 0, width: 130, length: 0.6, hem: 'round', depth: 0.04, piece: 'jacket' },
      { at: 180, width: 170, length: 0.66, hem: 'round', depth: 0.05, tone: 0.15 },
    ],
    drapes: [
      {
        from: 'both',
        span: [40, 320],
        length: 0.62,
        hem: 'torn',
        depth: 0.3,
        col: 0xb39a78,
        cloth: 'brocade',
      },
    ],
    gear: [{ kind: 'gourd', col: 0xb08a4a, col2: 0x3a3026 }],
  },
  {
    id: 'swordswoman',
    name: 'Scarfed swordswoman',
    robe: 0x2b2229,
    sleeve: 0x261e24,
    inner: 0x3e323b,
    front: 0.95,
    back: 1.1,
    side: 0.9,
    sleeves: 0.15,
    hair: 'braid',
    hairLen: 0.65,
    hairW: 0.22,
    hairCol: 0x100c0b,
    cloth: 'silk',
    hat: 'circlet',
    hatCol: 0xc0c4cc,
    hatCol2: 0x8a2a3a,
    // tight sleeves, a long skirt split at both sides, and one wide scarf off the left shoulder
    ribbons: { from: 'shoulders', len: 1.25, col: 0xe8e3d8, garment: true, width: 0.12, only: 1 },
    innerRobe: false,
    legs: [
      { kind: 'trousers', col: 0x17131a, boot: 0x0e0c10, bootTo: 0.6 },
      { kind: 'trousers', col: 0x17131a, boot: 0x0e0c10, bootTo: 0.6 },
    ],
    panels: [
      { at: 0, width: 110, length: 1.0, hem: 'round', depth: 0.04 },
      { at: 180, width: 140, length: 1.12, train: 0.45, hem: 'point', depth: 0.08, tone: 0.15 },
    ],
    gear: [{ kind: 'waistSword', col: 0x1a1418, col2: 0xc0c4cc }],
    trails: [{ at: 'hilt', kind: 'tassel', len: 0.3, width: 0.035, col: 0xe8e3d8, hang: 0.5 }],
  },
  {
    id: 'archer',
    name: 'Veiled archer',
    robe: 0xf3f2ee,
    sleeve: 0xeeede8,
    inner: 0x1b1a1f,
    front: 1,
    back: 1.15,
    side: 1,
    sleeves: 1.2,
    hair: 'highTail',
    hairLen: 0.6,
    hairW: 0.14,
    hairCol: 0x0f0c0b,
    cloth: 'silk',
    hat: 'mili',
    hatCol: 0x3a3238,
    hatCol2: 0xf4f2ee,
    // a black skirt full length, and a sheer white over-robe a little shorter, the black showing through
    innerRobe: { col: 0x141418, length: 1.05 },
    panels: [
      { at: 0, width: 100, length: 0.8, hem: 'round', depth: 0.05, alpha: 0.55 },
      ...pair({ at: 70, width: 80, length: 0.84, hem: 'round', depth: 0.06, alpha: 0.55 }),
      ...pair({
        at: 135,
        width: 75,
        length: 0.9,
        train: 0.3,
        hem: 'slant',
        depth: 0.1,
        alpha: 0.55,
      }),
      { at: 180, width: 60, length: 0.95, train: 0.45, hem: 'point', depth: 0.12, alpha: 0.6 },
    ],
  },
  {
    id: 'official',
    name: 'Court official',
    robe: 0x7a1e22,
    sleeve: 0x6e1a1e,
    inner: 0xe8e2d4,
    front: 1,
    back: 1.05,
    side: 1,
    sleeves: 1.1,
    hair: 'topknot',
    hairLen: 0.3,
    hairW: 0.14,
    hairCol: 0x120e0c,
    cloth: 'brocade',
    // a long plain court robe, and the black hat with its two long wings out to the sides
    hat: 'futou',
    hatCol: 0x141416,
    panels: [
      { at: 0, width: 120, length: 0.95, hem: 'round', depth: 0.03, tone: 0.1 },
      { at: 180, width: 240, length: 1.02, train: 0.2, hem: 'round', depth: 0.04 },
    ],
  },
];

export const outfitOf = (i: number) =>
  OUTFITS[((i % OUTFITS.length) + OUTFITS.length) % OUTFITS.length]!;
