// R4: what a cultivator wears in the fight, seen from above (Jan, after the standing rig: "try several different
// clothes/styles"). Each outfit is data the rig (rig.ts) reads: the robe's colours and bell, the sleeves, the hair, what
// sits on the head, and ribbons that trail. The side still shows in the trim, the aura and the bars, so two crowds in
// mixed clothes stay apart. Looks only: an outfit never changes the fight. Read off docs/fight-references.md (the
// overhead wuxia tokens: the crown of the head and the garment's footprint carry who someone is from above).

import scholarPng from './rig-art/scholar.png';

export type HairStyle = 'topknot' | 'ponytail' | 'loose' | 'bald' | 'short';
export type Hat = 'none' | 'guan' | 'lotus' | 'douli' | 'headband' | 'hood';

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
  hair: HairStyle;
  hairLen: number;
  hairW: number;
  hairCol: number;
  hat: Hat;
  /** The hat's or crown's colour. */
  hatCol?: number;
  /** Ribbons trailing: from the head (a headband's or a hair ribbon's) or the shoulders (a shawl's), their length. */
  ribbons?: { from: 'head' | 'shoulders'; len: number; col: number };
  /**
   * A painted figure from above (R4's spike, Jan's sheet docs/mockups/r4-outfits-target.webp): the image, its width in
   * metres, and where the figure's middle (the hips) sits in it, as shares of its width and height. The rig warps it
   * with the robe's springs and the lean in place of drawing the robe, sleeves, torso and head.
   */
  painted?: { src: string; width: number; cx: number; cy: number };
}

export const OUTFITS: Outfit[] = [
  {
    id: 'scholar',
    name: 'Scholar in hanfu',
    robe: 0xd8dde6,
    sleeve: 0xc9cfda,
    inner: 0xeef1f5,
    front: 1,
    back: 1,
    side: 1,
    sleeves: 1,
    hair: 'topknot',
    hairLen: 0.34,
    hairW: 0.17,
    hairCol: 0x17120f,
    hat: 'guan',
    hatCol: 0xc9a24a,
    painted: { src: scholarPng, width: 1.2, cx: 0.5, cy: 0.56 },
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
    hat: 'douli',
    hatCol: 0xc8a96a,
    ribbons: { from: 'head', len: 0.5, col: 0x8a2f2a },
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
    hat: 'none',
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
    sleeves: 1,
    hair: 'ponytail',
    hairLen: 0.55,
    hairW: 0.12,
    hairCol: 0x120e0c,
    hat: 'guan',
    hatCol: 0xd8dde6,
    ribbons: { from: 'head', len: 0.45, col: 0x4f7fb8 },
  },
  {
    id: 'daoist',
    name: 'Daoist priest',
    robe: 0x2c2a3a,
    sleeve: 0x24222f,
    inner: 0x4a4660,
    coat: 0x1f1d29,
    front: 1.05,
    back: 1.25,
    side: 1.1,
    sleeves: 1.5,
    hair: 'topknot',
    hairLen: 0.5,
    hairW: 0.2,
    hairCol: 0xbfbab0,
    hat: 'lotus',
    hatCol: 0xd9b24a,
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
    hat: 'headband',
    hatCol: 0xb2342a,
    ribbons: { from: 'head', len: 0.55, col: 0xb2342a },
  },
  {
    id: 'maiden',
    name: 'Immortal maiden',
    robe: 0xf0d4dc,
    sleeve: 0xe8c4cf,
    inner: 0xfff2f5,
    front: 1.05,
    back: 1.6,
    side: 1.15,
    sleeves: 1.4,
    hair: 'loose',
    hairLen: 0.7,
    hairW: 0.3,
    hairCol: 0x16100e,
    hat: 'none',
    hatCol: 0xe0b85a,
    ribbons: { from: 'shoulders', len: 1.0, col: 0xcfe6ef },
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
    hat: 'hood',
    hatCol: 0x24272d,
    ribbons: { from: 'head', len: 0.7, col: 0x24272d },
  },
];

export const outfitOf = (i: number) =>
  OUTFITS[((i % OUTFITS.length) + OUTFITS.length) % OUTFITS.length]!;
