// Seeing the cast (People and ties' N3; design § Professions, people and powers, The regional cast:
// Six ways you see them, Being there when it happens, Mortals who age while you don't, Street time
// and Around you). The numbers and the words, as data: where the cast sits by a door's standing,
// the lists, the gatherings and their telling, the mortal keepers' families, and the lines the cast
// puts into Around you and a place's word. The lines are drafted for Jan's review.
import type { DoorKindId } from './doorKinds.ts';
import type { RealmId } from './realms.ts';

// ── Where they sit: a door's standing (N3's talk, Jan's "for now", 2026-10-26) ──────────────────

/**
 * A door seats up to the place's strongest realm (its `top`) less its kind's step, never under Qi
 * Condensation; anyone above it only passes through on business. A power's hall and a trading
 * house's upper room seat the place's top; a teahouse, an inn and the craft shops a realm under; the
 * markets, boards, changers and yards two under.
 */
export const STANDING_STEP: Readonly<Record<DoorKindId, number>> = {
  hall: 0,
  trading: 0,
  abode: 0,
  inn: 1,
  teahouse: 1,
  'wine-house': 1,
  'flower-house': 1,
  craft: 1,
  ground: 1,
  temple: 1,
  bathhouse: 1,
  market: 2,
  bounty: 2,
  gate: 2,
  den: 2,
  yard: 2,
  home: 2,
};

/** A trading door's pieces that are no upper room: the changer, the map seller, guides, the broker. */
export const STANDING_PIECE_STEP: Readonly<Record<string, number>> = {
  changer: 2,
  maps: 2,
  guides: 2,
  broker: 2,
  caravans: 2,
};

/** A place with no written top seats by its kind: a village Qi Condensation, a city Core. */
export const STANDING_TOP: Readonly<
  Record<'city' | 'town' | 'village' | 'seat' | 'wilds', RealmId>
> = {
  city: 'core-formation',
  town: 'foundation-establishment',
  village: 'qi-condensation',
  seat: 'foundation-establishment',
  wilds: 'qi-condensation',
};

/** Where a cast member's act takes them inside a place, by the act's want: the kinds they go to. */
export const DOORS_BY_WANT: Readonly<Record<string, readonly DoorKindId[]>> = {
  greed: ['trading', 'bounty', 'market', 'craft'],
  ambition: ['hall', 'ground', 'teahouse'],
  revenge: ['ground', 'teahouse', 'market'],
  family: ['market', 'teahouse', 'temple'],
  curiosity: ['teahouse', 'inn', 'trading'],
  home: ['hall', 'ground', 'teahouse', 'market', 'craft', 'inn'],
};

// ── Here now ─────────────────────────────────────────────────────────────────────────────────

/** Seals shown along the banner before "+N more". */
export const HERE_NOW_SHOWN = 7;

// ── The lists (design § Six ways you see them, The lists) ───────────────────────────────────────

export const LISTS = {
  /** The Hidden Dragon list 潜龙榜: a region's 50 strongest at Qi Condensation. */
  hidden: {
    size: 50,
    realm: 'qi-condensation' as RealmId,
    hanzi: '潜龙榜',
    name: 'Hidden Dragon list',
  },
  /** The Earth list 地榜: its 30 strongest at Foundation. */
  earth: {
    size: 30,
    realm: 'foundation-establishment' as RealmId,
    hanzi: '地榜',
    name: 'Earth list',
  },
} as const;
export type ListId = keyof typeof LISTS;

/** The yardstick each list's sheets are measured against: a roster cultivator at a fixed stage. */
export const LIST_YARDSTICK: Readonly<Record<ListId, { template: string; stage: number }>> = {
  hidden: { template: 'rogue-cultivator', stage: 5 },
  earth: { template: 'rogue-cultivator', stage: 2 },
};

// ── Traces, where they compete ───────────────────────────────────────────────────────────────

/** A cast buy is read on a shop's empty lot for this many days. */
export const SHOP_TRACE_DAYS = 90;
/** The goals of a board's postings a cast hunter takes. */
export const TAKEN_GOALS = ['bounty', 'core-hunt'] as const;
/** Days after the month opens (or the hunt's day) that a posting is taken, seeded: 3 to 20. */
export const TAKEN_AFTER: readonly [number, number] = [3, 20];

// ── The road ─────────────────────────────────────────────────────────────────────────────────

/** A cast member away from home this season is on the road within this many li of their way. */
export const ROAD_LI = 1500;

// ── Gatherings (design § Being there when it happens) ───────────────────────────────────────

export const GATHERING = {
  /** Announced in the region you stand in, each season: the most notable first. */
  announced: 2,
  /** Heard this many days ahead, seeded. */
  heard: [20, 40] as readonly [number, number],
  /** Its day in the season, seeded: never the season's first days, so it can be heard. */
  dayIn: [24, 84] as readonly [number, number],
  /** Watching a fight at or above your realm pays this many study days' insight (a lecture pays 2). */
  insightDays: 1,
  /** A gathering's record is kept this many days after it, then dropped. */
  keptDays: 90,
} as const;

export type GatheringKind = 'duel' | 'wed' | 'funeral';

export const GATHERING_WORDS: Readonly<
  Record<GatheringKind, { hanzi: string; name: string; heard: string; door: string }>
> = {
  duel: {
    hanzi: '斗',
    name: 'a duel',
    heard: '{a} against {b}',
    door: 'A duel',
  },
  wed: {
    hanzi: '缘',
    name: 'a dao companions’ ceremony',
    heard: '{a} and {b} take the dao companions’ oath',
    door: 'The dao companions’ oath',
  },
  funeral: {
    hanzi: '奠',
    name: 'a funeral',
    heard: '{a} is laid to rest',
    door: 'A funeral',
  },
};

/** Where a gathering stands inside its place, in words: a duel's ring, a ceremony's hall. */
export const GATHERING_WHERE: Readonly<Record<GatheringKind, Record<string, string>>> = {
  duel: {
    city: 'the arena',
    town: 'below the watchtower',
    seat: 'the training ground',
    else: 'the open ground',
  },
  wed: {
    city: 'the ancestral hall',
    town: 'the clan hall',
    seat: 'the sect’s hall',
    else: 'the hall',
  },
  funeral: {
    city: 'the burial hill',
    town: 'the burial hill',
    seat: 'the ancestral peak',
    else: 'the burial ground',
  },
};

/**
 * Watching, engine-told with no key: an opening by the two natures, the turn by the verdict, and
 * the end. {a} and {b} are the two; {art_a} and {art_b} each one's first art.
 */
export const WATCH_LINES = {
  duelOpen: {
    bold: '{a} opens fast with {art_a}, three cuts stacked into one, and the ring steps back.',
    wary: '{a} gives ground a pace at a time and lets {b} spend the first exchanges.',
  },
  duelTurn: {
    clear:
      '{w} reads the other’s rhythm by the tenth exchange and turns {art_w} into the gap; it is never close after that.',
    close:
      'It goes the length of the hour: {w} takes it on a single exchange, and the crowd argues over it after.',
  },
  duelEnd: {
    spared: '{w} stops the blade short. {l} bows, white to the ears, and walks off the ground.',
    sworn: '{w} does not stop the blade. The ring is quiet as {l} falls.',
  },
  wed: [
    '{a} and {b} bow to heaven and earth before {power}’s elders.',
    'They drink from one cup, and the oath is spoken before witnesses: one path, one life.',
  ],
  funeral: [
    '{power} lays {a} to rest, at {realm}, after {years} years on the path.',
    'The elders burn paper and spirit incense; {kin} stays at the grave after the rest have gone.',
  ],
} as const;

// ── Mortals who age while you don't ──────────────────────────────────────────────────────────

export const FAMILY = {
  /** A mortal's span, seeded per generation. */
  span: [60, 80] as readonly [number, number],
  /** An heir is born this many years after their parent, seeded. */
  heirGap: [22, 32] as readonly [number, number],
  /** A holder hands over at this age once their heir is old enough. */
  handOver: 70,
  heirOld: 40,
  /** At the world's first day the holder is this old, seeded. */
  firstAge: [24, 58] as readonly [number, number],
  /** The strongest memory of you passes to the heir at this share, with its story. */
  share: 0.1,
  /** "Old Liu" from this age. */
  oldAt: 60,
  /** Under this age, "Young Liu". */
  youngUnder: 28,
} as const;

/** Their place in the family's line, in words: "third of the ferry". */
export const ORDINALS = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
];

/** How the heir tells the story they were left: {rel} their parent or grandparent. */
export const HEIR_STORY = 'my {rel} said you {what}';
export const HEIR_REL = ['father', 'grandfather', 'great-grandfather'];

// ── Around you and a place's word ────────────────────────────────────────────────────────────

/**
 * A cast member here now going about their act's small parts ({name} named or read). Their realm's
 * own lines for those a street makes way for (Core and above), by the want that brought them.
 */
export const CAST_LINES: Readonly<Record<string, readonly string[]>> = {
  greed: [
    '{name} comes out of the trading hall weighing a pouch of cores.',
    '{name} haggles over a beast hide at the free market’s edge.',
    '{name} reads the bounty board twice and takes nothing.',
  ],
  ambition: [
    '{name} asks the way to the hall of a house greater than their own.',
    '{name} stands a long time in front of a sect’s recruiting notice.',
  ],
  revenge: [
    '{name} walks the street slowly, looking at faces.',
    '{name} sits alone, a hand never far from the hilt.',
  ],
  family: [
    '{name} buys a child’s jade charm and hides it in a sleeve.',
    '{name} walks the market with their companion, in no hurry.',
  ],
  curiosity: [
    '{name} asks an old man about the road north and listens to all of it.',
    '{name} buys a map, then argues with the seller about what is on it.',
  ],
  home: [
    '{name} passes, about some business of their own.',
    '{name} stops at a stall for tea and is gone before it cools.',
    '{name} trains on the open ground until the sweat runs.',
  ],
  high: [
    'The street goes quiet: {name} walks by, and the stalls nearest bow until they have passed.',
    'A sword light crosses the roofs; people look up and say {name}’s name to each other.',
    '{name}’s carriage comes through, and the crowd parts without being told.',
  ],
};

/** What a place's own cast did this season, as its people tell it. */
export const WORD_LINES: Readonly<Record<string, string>> = {
  breakthrough: '{name} broke through to {realm}{when}',
  death: '{name} died {how}{when}',
  duel: '{name} fought {other}{where} and {result}',
  join: '{name} has gone over to {power}',
  wed: '{name} and {other} took the dao companions’ oath',
  birth: '{name} has a child',
  journey: '{name} went off to {place} and hasn’t come back yet',
  disciple: '{name} took a new disciple',
};

export const DEATH_HOW: Readonly<Record<string, string>> = {
  age: 'at the end of their years',
  hunt: 'on a hunt in {place}',
  duel: 'in a duel with {by}',
};

// ── Seals ────────────────────────────────────────────────────────────────────────────────────

/**
 * A surname's hanzi, for a seal on Here now and the lists until faces are painted (the People
 * screen's seal is a written person's own): the region's, the keepers' and the creation screen's.
 */
export const SURNAME_HANZI: Readonly<Record<string, string>> = {
  Bai: '白',
  Cao: '曹',
  Chen: '陈',
  Dong: '董',
  Du: '杜',
  Fang: '方',
  Gao: '高',
  Gu: '顾',
  Guo: '郭',
  Han: '韩',
  Hu: '胡',
  Jiang: '江',
  Lin: '林',
  Liu: '刘',
  Lu: '陆',
  Luo: '罗',
  Ma: '马',
  Meng: '孟',
  Mo: '莫',
  Pan: '潘',
  Qin: '秦',
  Shen: '沈',
  Shi: '石',
  Song: '宋',
  Su: '苏',
  Tang: '唐',
  Tie: '铁',
  Wei: '魏',
  Wen: '温',
  Xie: '谢',
  Xu: '徐',
  Yan: '严',
  Yao: '姚',
  Ye: '叶',
  Zhao: '赵',
  Zhou: '周',
};
