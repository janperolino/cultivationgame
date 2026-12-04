// `npm run sim -- realtime`: the real-time fight prototype run headless (plan.md, R0 to R2c, RA1's parts and RA2's kits). AI against AI across
// realm pairs on R2b's and R2c's feel, R2c's switches one at a time, the loops against the Focus bar, the realm gap
// and Foundation against a crowd, the AI by skill, the duel records Jan and friends saved (docs/playtests/realtime),
// then the rules' cost of a step with 30 and 100 fighters.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createFight,
  lineUp,
  noControls,
  rtCanAfford,
  rtCooldown,
  rtSlotOf,
  stepFight,
  RT_DT,
  type RtControls,
  type RtFight,
} from '../src/core/realtime/fight.ts';
import { controlsFor, runHeadless, thinkAll } from '../src/core/realtime/run.ts';
import {
  feelName,
  parseRecord,
  replayMatches,
  replayRecord,
} from '../src/core/realtime/record.ts';
import type { RealmId } from '../src/content/realms.ts';
import { RT_GROUNDS } from '../src/content/realtimeGround.ts';
import {
  RT_FEEL_R2B,
  RT_FEEL_R2C,
  type RtArtId,
  type RtFeel,
  type RtSlot,
} from '../src/content/realtime.ts';

const SEEDS = 20;

interface Side {
  realm: RealmId;
  stage: number;
  count?: number;
  skill?: number;
  /** Its bar (a kit, RA2); R2c's when unset. */
  bar?: (RtSlot | null)[];
}

/** Runs SEEDS fights of side a against side b and averages them. */
function batch(feel: RtFeel, a: Side, b: Side, max = 300) {
  let wins = 0;
  let open = 0;
  let time = 0;
  let hits = 0;
  let casts = 0;
  let broken = 0;
  let staggered = 0;
  let clashes = 0;
  let firstFell = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const f = runHeadless(
      createFight(
        seed,
        lineUp([
          { realm: a.realm, stage: a.stage, count: a.count ?? 1, ai: true, mastery: 0, skill: a.skill, bar: a.bar },
          { realm: b.realm, stage: b.stage, count: b.count ?? 1, ai: true, mastery: 0, skill: b.skill, bar: b.bar },
        ]),
        'ground',
        feel,
      ),
      max,
    );
    if (f.winner === 0) wins++;
    if (f.winner === -1) open++;
    time += f.time;
    // side b's losses before the fight ended (a crowd's fallen)
    firstFell += f.fighters.filter((x) => x.side === 1 && !x.alive).length;
    for (const x of f.fighters) {
      hits += x.hits;
      casts += x.casts;
      broken += x.broken;
      staggered += x.staggered;
      clashes += x.clashWon + x.clashEven / 2;
    }
  }
  return {
    wins,
    open,
    time: time / SEEDS,
    hitRate: Math.round((100 * hits) / Math.max(1, casts)),
    broken: broken / SEEDS,
    staggered: staggered / SEEDS,
    clashes: clashes / SEEDS,
    bFell: firstFell / SEEDS,
  };
}

const pairs: [Side, Side][] = [
  [{ realm: 'qi-condensation', stage: 5 }, { realm: 'qi-condensation', stage: 5 }],
  [{ realm: 'qi-condensation', stage: 9 }, { realm: 'qi-condensation', stage: 3 }],
  [{ realm: 'foundation-establishment', stage: 1 }, { realm: 'qi-condensation', stage: 9 }],
  [{ realm: 'foundation-establishment', stage: 2 }, { realm: 'foundation-establishment', stage: 2 }],
  [{ realm: 'core-formation', stage: 1 }, { realm: 'foundation-establishment', stage: 4 }],
];
const name = (s: Side) => `${s.realm} ${s.stage}${s.count && s.count > 1 ? ` ×${s.count}` : ''}`;

for (const [feelName_, feel] of [
  ['R2b', RT_FEEL_R2B],
  ['R2c, every switch on (the dev screen default)', RT_FEEL_R2C],
] as const) {
  console.log(`Duels, AI against AI, ${SEEDS} seeds each (${feelName_}):`);
  for (const [a, b] of pairs) {
    const r = batch(feel, a, b);
    console.log(
      `  ${name(a)} vs ${name(b)}: first side wins ${r.wins}/${SEEDS}, ${r.time.toFixed(1)} s a fight, ` +
        `${r.hitRate} hits per 100 casts, ${r.broken.toFixed(1)} windups broken, ${r.staggered.toFixed(1)} staggers, ` +
        `${r.clashes.toFixed(1)} clashes a fight${r.open ? `, ${r.open} unfinished at 300 s` : ''}`,
    );
  }
}

// R2c's switches one at a time: everything on but one, on the peer duel and across the realm gap.
const switches: [string, Partial<RtFeel>][] = [
  ['all on', {}],
  ['commitment off', { commit: false }],
  ['homing lock-break back on', { dodgeBreaksLock: true }],
  ['clashes off', { clashes: false }],
  ['lunge off', { lunge: false }],
  ['Focus loop off', { focusLoop: false }],
  ['gathering the Shield off', { gather: false }],
  ['Focus loop and gathering off', { focusLoop: false, gather: false }],
  ['the old passive refill instead', { gather: false, shieldRefill: true }],
  ['true hit areas off', { trueAreas: false }],
  ['lighter gap off', { lighterGap: false }],
];
console.log(`\nR2c's switches one at a time (${SEEDS} seeds; the peer duel, then Foundation 1 against Qi Condensation 9):`);
for (const [label, patch] of switches) {
  const feel = { ...RT_FEEL_R2C, ...patch };
  const peer = batch(feel, pairs[0]![0], pairs[0]![1]);
  const gap = batch(feel, pairs[2]![0], pairs[2]![1]);
  console.log(
    `  ${label}: peers ${peer.time.toFixed(1)} s (${peer.hitRate} hits/100 casts, ${peer.broken.toFixed(1)} broken, ` +
      `${peer.clashes.toFixed(1)} clashes); the gap ${gap.time.toFixed(1)} s, Foundation wins ${gap.wins}/${SEEDS}`,
  );
}

/**
 * A loop held against the Focus bar: one fighter repeats `press` whenever its hands are free (a dummy foe far off),
 * up to 30 s of its own. How many times before a press is refused because the bar is full, or the bar's peak.
 */
function loop(feel: RtFeel, press: (f: RtFight, c: RtControls, t: number) => RtArtId | null) {
  const fight = createFight(
    1,
    lineUp([
      { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0 },
      { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0 },
    ]),
    'ground',
    feel,
  );
  const me = fight.fighters[0]!;
  const dummy = fight.fighters[1]!;
  dummy.x = 0; // off to the side, out of the way (inside the arena, so it doesn't count as fled)
  dummy.y = 15;
  dummy.hp = dummy.hpMax = 1e12;
  me.x = 0;
  me.qi = me.qiMax = 1e9; // only Focus limits it
  const none = noControls();
  let peak = 0;
  let count = 0;
  for (let i = 0; i < 30 * 60; i++) {
    const c: RtControls = { ...noControls(), aimX: me.x + 10, aimY: me.y };
    const want = press(fight, c, fight.time);
    if (want && !rtCanAfford(fight, me, want) && rtCooldown(me, want) === 0 && !me.cast && me.recover === 0 && !me.dash)
      return `fills after ${count} (${fight.time.toFixed(1)} s)`;
    stepFight(fight, [c, none]);
    if (
      want &&
      fight.events.some(
        (e) => 'fighter' in e && e.fighter === 0 && (e.kind === 'dash' || (e.kind === 'windup' && e.art === want)),
      )
    )
      count++;
    // keep it in the middle
    me.x = Math.max(-8, Math.min(8, me.x));
    me.y = Math.max(-8, Math.min(8, me.y));
    peak = Math.max(peak, me.focus);
  }
  return `never fills in 30 s (${count} done, the bar peaks at ${peak.toFixed(2)})`;
}
const free = (f: RtFight) => {
  const me = f.fighters[0]!;
  return !me.cast && me.recover === 0 && !me.dash;
};
const ready = (f: RtFight, id: RtArtId) =>
  free(f) && rtCooldown(f.fighters[0]!, id) === 0;
/** Presses the slot on the fighter's bar that holds the art. */
const pressArt = (f: RtFight, c: RtControls, id: RtArtId) => c.press.push(rtSlotOf(f.fighters[0]!, id));
const loops: [string, (f: RtFight, c: RtControls, t: number) => RtArtId | null][] = [
  [
    'Wind Step at its cooldown',
    (f, c, t) => {
      if (!ready(f, 'wind-step')) return null;
      c.dash = true;
      c.move = 'wind-step';
      c.aimX = f.fighters[0]!.x + (Math.floor(t * 2) % 2 ? -6 : 6);
      return 'wind-step';
    },
  ],
  [
    'Water Escape at its cooldown',
    (f, c, t) => {
      if (!ready(f, 'water-escape')) return null;
      c.dash = true;
      c.move = 'water-escape';
      c.aimX = f.fighters[0]!.x + (Math.floor(t) % 2 ? -8 : 8);
      return 'water-escape';
    },
  ],
  [
    'the sword string and its finisher',
    (f, c) => {
      const me = f.fighters[0]!;
      if (!free(f)) return null;
      if (me.link === 'crescent' && rtCooldown(me, 'crescent') === 0) {
        pressArt(f, c, 'crescent');
        return 'crescent';
      }
      c.basic = true;
      return null;
    },
  ],
  [
    'Ice Shard at its cooldown',
    (f, c) => {
      if (!ready(f, 'ice-shard')) return null;
      pressArt(f, c, 'ice-shard');
      return 'ice-shard';
    },
  ],
  [
    'the full cut at its cooldown',
    (f, c) => {
      if (!ready(f, 'crescent')) return null;
      pressArt(f, c, 'crescent');
      return 'crescent';
    },
  ],
];
console.log('\nLoops against the Focus bar (Qi Condensation 5, no mastery, qi unlimited):');
for (const [label, press] of loops) {
  console.log(
    `  ${label}: R2b ${loop(RT_FEEL_R2B, press)}; R2c ${loop(RT_FEEL_R2C, press)}`,
  );
}

console.log(`\nThe realm gap and a crowd (${SEEDS} seeds, R2b then R2c):`);
for (const [a, b] of [
  [{ realm: 'foundation-establishment', stage: 1 }, { realm: 'qi-condensation', stage: 9 }],
  [{ realm: 'foundation-establishment', stage: 1 }, { realm: 'qi-condensation', stage: 9, count: 10 }],
  [{ realm: 'foundation-establishment', stage: 1 }, { realm: 'qi-condensation', stage: 9, count: 30 }],
] as [Side, Side][]) {
  const line = (feel: RtFeel) => {
    const r = batch(feel, a, b, 600);
    return `Foundation wins ${r.wins}/${SEEDS} in ${r.time.toFixed(1)} s, ${r.bFell.toFixed(1)} of the juniors fall${r.open ? `, ${r.open} unfinished at 600 s` : ''}`;
  };
  console.log(`  ${name(a)} vs ${name(b)}: R2b ${line(RT_FEEL_R2B)}; R2c ${line(RT_FEEL_R2C)}`);
}
// The junior's sliver: what share of the senior's Vitality and Shield one Qi Condensation 9 dents in a duel.
for (const [label, feel] of [
  ['R2b', RT_FEEL_R2B],
  ['R2c', RT_FEEL_R2C],
] as const) {
  let dent = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const f = runHeadless(
      createFight(
        seed,
        lineUp([
          { realm: 'foundation-establishment', stage: 1, count: 1, ai: true, mastery: 0 },
          { realm: 'qi-condensation', stage: 9, count: 1, ai: true, mastery: 0 },
        ]),
        'ground',
        feel,
      ),
    );
    const s = f.fighters[0]!;
    dent += s.taken / (s.hpMax + s.shieldMax);
  }
  console.log(
    `  the junior's sliver (${label}): Qi Condensation 9 takes ${((100 * dent) / SEEDS).toFixed(2)}% off Foundation 1's Vitality and Shield`,
  );
}

console.log("\nThe AI by skill (Qi Condensation 5 against R2's AI, skill 0.5, 20 seeds), R2b then R2c:");
for (const skill of [0, 0.25, 0.75, 1]) {
  const side = (feel: RtFeel) => {
    const r = batch(
      feel,
      { realm: 'qi-condensation', stage: 5, skill },
      { realm: 'qi-condensation', stage: 5, skill: 0.5 },
    );
    return `wins ${r.wins}/${SEEDS}, ${r.time.toFixed(1)} s`;
  };
  console.log(`  skill ${skill}: R2b ${side(RT_FEEL_R2B)}; R2c ${side(RT_FEEL_R2C)}`);
}

// RA2's kits against R2c's (Iron Edge Sword, Ice Shard, the Kindling Ring, Mountain Leap), the AI playing each by role:
// Waxing Moon Edge or Iron Fist (and Mountain Ram) in the blade's place with the same spells, then all-melee kits.
const kit = (...arts: RtArtId[]): (RtSlot | null)[] =>
  [...arts.map((art) => ({ art, form: 0 })), null, null, null, null, null, null].slice(0, 6);
const KITS: [string, (RtSlot | null)[]][] = [
  ['R2c', kit('crescent', 'ice-shard', 'kindling-ring', 'leap')],
  ['sword (Waxing Moon for Iron Edge)', kit('waxing-moon', 'ice-shard', 'kindling-ring', 'leap')],
  ['fist (Iron Fist and Mountain Ram)', kit('iron-fist', 'ice-shard', 'kindling-ring', 'mountain-ram')],
  ['all sword (Waxing Moon, Iron Edge)', kit('waxing-moon', 'crescent', 'leap')],
  ['all fist (Iron Fist, Mountain Ram)', kit('iron-fist', 'mountain-ram')],
];
console.log(`
Kits against R2c's (RA2; Qi Condensation 5 peers, skill 0.5, ${SEEDS} seeds, R2c's feel):`);
for (const [label, bar] of KITS) {
  const peer = { realm: 'qi-condensation', stage: 5 } as const;
  const r = batch(RT_FEEL_R2C, { ...peer, bar }, { ...peer, bar: KITS[0]![1] });
  const mirror = batch(RT_FEEL_R2C, { ...peer, bar }, { ...peer, bar });
  console.log(
    `  ${label}: wins ${r.wins}/${SEEDS} in ${r.time.toFixed(1)} s (${r.hitRate} hits/100 casts, ` +
      `${r.clashes.toFixed(1)} clashes)${r.open ? `, ${r.open} unfinished` : ''}; against itself ${mirror.time.toFixed(1)} s`,
  );
}
{
  const peer = { realm: 'qi-condensation', stage: 5 } as const;
  const r = batch(RT_FEEL_R2C, { ...peer, bar: KITS[3]![1] }, { ...peer, bar: KITS[4]![1] });
  console.log(`  all sword against all fist: sword wins ${r.wins}/${SEEDS} in ${r.time.toFixed(1)} s`);
}

// Duel records from play (R2c): Jan's and friends' duels against the AI, which toughness is tuned on.
const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '..', 'docs', 'playtests', 'realtime');
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
console.log(`\nDuel records in docs/playtests/realtime: ${files.length}`);
for (const file of files) {
  try {
    const rec = parseRecord(readFileSync(join(dir, file), 'utf8'));
    const f = replayRecord(rec);
    const s = rec.summary;
    console.log(
      `  ${file}: ${feelName(rec.setup.feel)}, ${rec.setup.youRealm} ${rec.setup.youStage} vs ${rec.setup.foeRealm} ` +
        `${rec.setup.foeStage} at skill ${rec.setup.skill}: ${s.end} in ${s.time.toFixed(1)} s, you ${s.you.hits} hits ` +
        `of ${s.you.casts}, foe ${s.foe.hits} of ${s.foe.casts}; replays ${replayMatches(rec, f) ? 'as recorded' : 'DRIFTED'}`,
    );
  } catch (e) {
    console.log(`  ${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

console.log("\nThe rules' cost per step (no rendering, R2c):");
for (const n of [30, 100]) {
  const fight = createFight(
    99,
    lineUp([
      { realm: 'foundation-establishment', stage: 2, count: n / 2, ai: true, mastery: 0.5 },
      { realm: 'foundation-establishment', stage: 2, count: n / 2, ai: true, mastery: 0.5 },
    ]),
    'ground',
    RT_FEEL_R2C,
  );
  const controls = controlsFor(fight);
  const times: number[] = [];
  for (let i = 0; i < 60 * 20 && fight.winner === -1; i++) {
    const t0 = performance.now();
    thinkAll(fight, controls, RT_DT, true);
    stepFight(fight, controls);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const mean = times.reduce((s, t) => s + t, 0) / times.length;
  const p95 = times[Math.floor(times.length * 0.95)]!;
  console.log(
    `  ${n} fighters: ${mean.toFixed(3)} ms mean, ${p95.toFixed(3)} ms p95, ${times[times.length - 1]!.toFixed(3)} ms worst ` +
      `over ${times.length} steps; ${fight.bodies.filter((b) => !b.hunts).length} shots and ${fight.bodies.filter((b) => b.hunts).length} runes pooled`,
  );
}

console.log('\nR5a, the grounds (AI duels between peers at stage 5, 6 seeds each; world seconds):');
for (const realm of ['qi-condensation', 'foundation-establishment', 'core-formation'] as const)
  for (const { id } of RT_GROUNDS) {
    const n = 6;
    let time = 0;
    let open = 0;
    let leaps = 0;
    let falls = 0;
    let things = 0;
    let broke = 0;
    let burnt = 0;
    let dress = 0;
    let ms = 0;
    for (let seed = 1; seed <= n; seed++) {
      const fight = createFight(
        seed,
        lineUp([
          { realm, stage: 5, count: 1, ai: true, mastery: 0.5 },
          { realm, stage: 5, count: 1, ai: true, mastery: 0.5 },
        ]),
        'ground',
        RT_FEEL_R2C,
        undefined,
        id,
      );
      const t0 = performance.now();
      runHeadless(fight, 300);
      ms += (performance.now() - t0) / Math.max(1, fight.steps);
      time += fight.time;
      if (fight.winner === -1) open++;
      for (const f of fight.fighters) {
        leaps += f.leaps;
        falls += f.falls;
      }
      things += fight.ground?.things.length ?? 0;
      broke += fight.ground?.things.filter((t) => t.state !== 'whole').length ?? 0;
      burnt += fight.ground?.burnt ?? 0;
      dress += fight.ground?.dress.length ?? 0;
    }
    console.log(
      `  ${realm.padEnd(25)} ${id.padEnd(8)} ${(time / n).toFixed(1).padStart(6)} s` +
        `${open ? ` (${open} open at 300 s)` : ''} · things ${(things / n).toFixed(0)}, ${(broke / n).toFixed(1)} broken, dressing ${(dress / n).toFixed(0)}, ${(burnt / n).toFixed(0)} m² burned` +
        ` · a fight: ${(leaps / n).toFixed(0)} leaps, ${(falls / n).toFixed(1)} falls that hurt` +
        ` · ${(ms / n).toFixed(3)} ms a step`,
    );
  }
