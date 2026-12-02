// RA2, the melee kinds (plan.md): a strike, a wave thrown on from a cut and a dash that hits along its path, each proven
// by one of the mod's techniques (Iron Fist, Waxing Moon Edge, Mountain Ram); the seeker and the burst folded into a
// bolt with homing and a blast on yourself; and the port's rule for the numbers.
import { describe, expect, it } from 'vitest';
import {
  createFight,
  lineUp,
  noControls,
  rtUntouchable,
  stepFight,
  type RtControls,
  type RtEvent,
  type RtFight,
  type RtFighter,
} from './fight.ts';
import { rtTags } from './parts.ts';
import {
  RT_ARTS,
  RT_ART_IDS,
  RT_BAR,
  RT_FEEL_R2C,
  RT_PORT,
  type RtArtId,
  type RtSlot,
} from '../../content/realtime.ts';

const steps = (fight: RtFight, n: number, hands: (i: number) => RtControls[]) => {
  const seen: RtEvent[] = [];
  for (let i = 0; i < n; i++) {
    stepFight(fight, hands(i));
    seen.push(...fight.events);
  }
  return seen;
};

/** Hand-driven Qi Condensation fighters: me at x = 0 with `art` on key 1, and foes standing at these x along the line. */
function line(art: RtArtId, foes: number[], foeArt?: RtArtId) {
  const bar: (RtSlot | null)[] = [{ art, form: 0 }, ...RT_BAR.slice(1)];
  const foeBar: (RtSlot | null)[] | undefined = foeArt
    ? [{ art: foeArt, form: 0 }, ...RT_BAR.slice(1)]
    : undefined;
  const fight = createFight(
    5,
    lineUp([
      { realm: 'qi-condensation', stage: 1, count: 1, ai: false, mastery: 0, bar },
      { realm: 'qi-condensation', stage: 1, count: foes.length, ai: false, mastery: 0, bar: foeBar },
    ]),
    'ground',
    RT_FEEL_R2C,
  );
  const [me, ...them] = fight.fighters as [RtFighter, ...RtFighter[]];
  me.x = 0;
  me.y = 0;
  them.forEach((f, k) => {
    f.x = foes[k]!;
    f.y = 0;
  });
  return { fight, me, them };
}
const aimRight = { ...noControls(), aimX: 20, aimY: 0 };
const hitsOn = (seen: RtEvent[], art: string, f: RtFighter) =>
  seen.filter((e) => e.kind === 'hit' && e.art === art && e.fighter === f.index).length;

describe('RA2: the fold to thirteen kinds', () => {
  it('leaves no seeker or burst in the data', () => {
    for (const id of RT_ART_IDS) {
      const art = RT_ARTS[id];
      for (const form of [...art.forms, ...(art.basic?.forms ?? [])])
        for (const p of form.parts) expect(['seeker', 'burst']).not.toContain(p.delivery as string);
    }
    // the Kindling Ring's runes are homing bolts, Mountain Leap's landing a blast on yourself
    expect(rtTags(RT_ARTS['kindling-ring'])).toEqual(expect.arrayContaining(['orbit', 'bolt', 'homing', 'blast']));
    expect(RT_ARTS.leap.forms[0]!.parts[1]).toMatchObject({ delivery: 'blast', self: true });
  });
});

describe('RA2: the strike (Iron Fist)', () => {
  it('lands point-blank on the first foe only, and shoves a peer about 2.5 m', () => {
    // two foes in a line inside the fist's reach: the first takes the blow and the second is untouched
    const { fight, them } = line('iron-fist', [1.5, 2.45]);
    const [near, far] = them as [RtFighter, RtFighter];
    const seen = steps(fight, 20, (i) => [{ ...aimRight, press: i === 0 ? [0] : [] }, noControls(), noControls()]);
    expect(hitsOn(seen, 'iron-fist', near)).toBe(1);
    expect(hitsOn(seen, 'iron-fist', far)).toBe(0);
    expect(rtTags(RT_ARTS['iron-fist'])).toEqual(expect.arrayContaining(['fist', 'strike', 'knockback', 'string']));
  });

  it('shoves a peer about 2.5 m (Jan), the heaviest shove of the kinds', () => {
    // knockback ×2.8 on power 1.77 among peers
    const { fight, them } = line('iron-fist', [1.5]);
    const foe = them[0]!;
    steps(fight, 110, (i) => [{ ...aimRight, press: i === 0 ? [0] : [] }, noControls()]);
    expect(foe.x - 1.5).toBeGreaterThan(2);
    expect(foe.x - 1.5).toBeLessThan(3);
  });

  it('plays its string, left, right and the palm, each punch stepping in', () => {
    const { fight, me, them } = line('iron-fist', [1.6]);
    const seen = steps(fight, 60, (i) => [{ ...aimRight, basic: i % 15 === 0 && i < 45 }, noControls()]);
    expect(hitsOn(seen, 'iron-fist', them[0]!)).toBe(3);
    expect(me.combo).toBe(0);
    // it costs no qi: Focus only (Jan)
    expect(me.qi).toBeCloseTo(me.qiMax, 6);
  });
});

describe('RA2: the wave (Waxing Moon Edge)', () => {
  it('throws a crescent on from the blade’s reach that passes through every foe on its line', () => {
    // both foes are beyond the cut (it ends about 2.7 m out); the crescent flies on and cuts each once
    const { fight, them } = line('waxing-moon', [4.4, 5.4]);
    const seen = steps(fight, 90, (i) => [{ ...aimRight, press: i === 0 ? [0] : [] }, noControls(), noControls()]);
    expect(seen.some((e) => e.kind === 'throw' && e.art === 'waxing-moon')).toBe(true);
    for (const f of them) expect(hitsOn(seen, 'waxing-moon', f)).toBe(1);
  });

  it('cuts down, then up: the swing’s side flips with each press', () => {
    const { fight, me } = line('waxing-moon', [12]);
    const tilts: number[] = [];
    for (let i = 0; i < 200; i++) {
      stepFight(fight, [{ ...aimRight, press: i % 80 === 0 ? [0] : [] }, noControls()]);
      for (const e of fight.events)
        if (e.kind === 'release' && e.fighter === me.index) tilts.push(fight.bodies[e.body]!.tilt);
    }
    expect(tilts).toHaveLength(3);
    expect(Math.sign(tilts[0]!)).toBe(-Math.sign(tilts[1]!));
    expect(Math.sign(tilts[1]!)).toBe(-Math.sign(tilts[2]!));
  });

  it('meets other bodies by weight: two even waves both break, and nobody reels', () => {
    const { fight, me, them } = line('waxing-moon', [8.5], 'waxing-moon');
    const foe = them[0]!;
    const seen = steps(fight, 80, (i) => [
      { ...aimRight, press: i === 0 ? [0] : [] },
      { ...noControls(), aimX: me.x, aimY: me.y, press: i === 0 ? [0] : [] },
    ]);
    const clash = seen.find((e) => e.kind === 'clash');
    expect(clash).toMatchObject({ kind: 'clash', both: true, stagger: false });
    expect(seen.some((e) => e.kind === 'stagger')).toBe(false);
    expect(hitsOn(seen, 'waxing-moon', foe) + hitsOn(seen, 'waxing-moon', me)).toBe(0);
  });

  it('flies on, dented, through a lighter shot', () => {
    const { fight, me } = line('waxing-moon', [8.5], 'ice-shard');
    const seen = steps(fight, 80, (i) => [
      { ...aimRight, press: i === 0 ? [0] : [] },
      { ...noControls(), aimX: me.x, aimY: me.y, press: i === 18 ? [0] : [] },
    ]);
    expect(seen.find((e) => e.kind === 'clash')).toMatchObject({ broke: 'ice-shard', both: false });
    expect(hitsOn(seen, 'ice-shard', me)).toBe(0);
  });
});

describe('RA2: hitting along a dash (Mountain Ram)', () => {
  it('braces, charges, stops on the first foe it meets and rebounds; never untouchable', () => {
    const { fight, me, them } = line('mountain-ram', [3, 4.2]);
    const [near, far] = them as [RtFighter, RtFighter];
    let wasDashing = false;
    let touchable = true;
    const seen: RtEvent[] = [];
    for (let i = 0; i < 60; i++) {
      stepFight(fight, [{ ...aimRight, press: i === 0 ? [0] : [] }, noControls(), noControls()]);
      seen.push(...fight.events);
      if (me.dash) {
        wasDashing = true;
        if (rtUntouchable(fight, me)) touchable = false;
      }
      // the brace is a windup: no dash in its first steps
      if (i < 10) expect(me.dash).toBeNull();
    }
    expect(wasDashing).toBe(true);
    expect(touchable).toBe(true);
    expect(hitsOn(seen, 'mountain-ram', near)).toBe(1);
    expect(hitsOn(seen, 'mountain-ram', far)).toBe(0);
    // it stopped short of its 5.1 m and was thrown back off the blow
    expect(me.x).toBeLessThan(3);
    expect(rtTags(RT_ARTS['mountain-ram'])).toEqual(expect.arrayContaining(['dash', 'charge', 'knockback']));
  });

  it('runs its whole length when it meets no one', () => {
    const { fight, me } = line('mountain-ram', [15]);
    steps(fight, 60, (i) => [{ ...aimRight, press: i === 0 ? [0] : [] }, noControls()]);
    expect(me.x).toBeGreaterThan(5);
  });
});

describe('RA2: the port’s rule for the numbers', () => {
  /** power = K × (cycle ÷ the grade's median cycle) ^ cadence × the kind's make-up, cycle = windup + cooldown. */
  const rule = (id: RtArtId, grade: number, makeUp: number) => {
    const form = RT_ARTS[id].forms[0]!;
    const cycle = form.windup + form.cooldown;
    return RT_PORT.k * (cycle / RT_PORT.medianCycle[grade]!) ** RT_PORT.cadence * makeUp;
  };
  const power = (id: RtArtId) =>
    RT_ARTS[id].forms[0]!.parts.reduce((sum, p) => {
      const pay = p.delivery === 'dash' ? p.charge : 'power' in p ? p : undefined;
      return sum + (pay?.power ?? 0);
    }, 0);

  it.each([
    ['iron-fist', 0, RT_PORT.makeUp.melee],
    ['waxing-moon', 1, RT_PORT.makeUp.melee],
    ['mountain-ram', 2, RT_PORT.makeUp.bolt],
    ['ember-bolt', 0, RT_PORT.makeUp.bolt],
    ['blood-drop-needle', 0, RT_PORT.makeUp.bolt],
    ['ice-shard', 0, RT_PORT.makeUp.bolt],
  ] as const)('%s lands what the rule says', (id, grade, makeUp) => {
    expect(power(id)).toBeCloseTo(rule(id, grade, makeUp), 1);
  });

  it('sets the melee make-up from Iron Edge Sword as R2c tuned it', () => {
    expect(power('crescent')).toBeCloseTo(rule('crescent', 0, RT_PORT.makeUp.melee), 1);
  });
});
