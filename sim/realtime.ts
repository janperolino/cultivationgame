// `npm run sim -- realtime`: the real-time fight prototype run headless (plan.md, R0). AI against
// AI across realm pairs, how long each fight runs and who wins, then the rules' cost of a step
// with 30 and 100 fighters, which the screen's frame-time readout adds rendering to.
import { createFight, lineUp, stepFight, RT_DT } from '../src/core/realtime/fight.ts';
import { controlsFor, runHeadless, thinkAll } from '../src/core/realtime/run.ts';
import type { RealmId } from '../src/content/realms.ts';
import { RT_FEEL_R2, RT_FEEL_R2B, type RtFeel } from '../src/content/realtime.ts';

// R2b's switches: R2 as it was, and every one on (shorter windups and faster feet, a recovery after a cast,
// dodges paying focus by their length).
const feels: [string, RtFeel][] = [
  ['R2 feel', RT_FEEL_R2],
  ['R2b switches on (the dev screen default)', RT_FEEL_R2B],
];

const pairs: [RealmId, number, RealmId, number][] = [
  ['qi-condensation', 5, 'qi-condensation', 5],
  ['qi-condensation', 9, 'qi-condensation', 3],
  ['foundation-establishment', 1, 'qi-condensation', 9],
  ['foundation-establishment', 2, 'foundation-establishment', 2],
  ['core-formation', 1, 'foundation-establishment', 4],
];

for (const [feelName, feel] of feels) {
console.log(`Duels, AI against AI, 20 seeds each (${feelName}):`);
for (const [ra, sa, rb, sb] of pairs) {
  let wins = 0;
  let total = 0;
  let open = 0;
  let hits = 0;
  let casts = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const f = runHeadless(
      createFight(
        seed,
        lineUp([
          { realm: ra, stage: sa, count: 1, ai: true, mastery: 0 },
          { realm: rb, stage: sb, count: 1, ai: true, mastery: 0 },
        ]),
        'ground',
        feel,
      ),
      300,
    );
    if (f.winner === 0) wins++;
    if (f.winner === -1) open++;
    total += f.time;
    hits += f.fighters[0]!.hits + f.fighters[1]!.hits;
    casts += f.fighters[0]!.casts + f.fighters[1]!.casts;
  }
  console.log(
    `  ${ra} ${sa} vs ${rb} ${sb}: first side wins ${wins}/20, ${(total / 20).toFixed(1)} s a fight, ` +
      `${Math.round((100 * hits) / Math.max(1, casts))} hits per 100 casts${open ? `, ${open} unfinished at 300 s` : ''}`,
  );
}
}

console.log(
  "\nThe AI by skill (R2b): Qi Condensation 5 against R2's AI (skill 0.5), 20 seeds, switches off:",
);
for (const skill of [0, 0.25, 0.75, 1]) {
  let wins = 0;
  let total = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const f = runHeadless(
      createFight(
        seed,
        lineUp([
          { realm: 'qi-condensation', stage: 5, count: 1, ai: true, mastery: 0, skill },
          { realm: 'qi-condensation', stage: 5, count: 1, ai: true, mastery: 0, skill: 0.5 },
        ]),
      ),
      300,
    );
    if (f.winner === 0) wins++;
    total += f.time;
  }
  console.log(`  skill ${skill}: wins ${wins}/20, ${(total / 20).toFixed(1)} s a fight`);
}

console.log("\nThe rules' cost per step (no rendering):");
for (const n of [30, 100]) {
  const fight = createFight(
    99,
    lineUp([
      { realm: 'foundation-establishment', stage: 2, count: n / 2, ai: true, mastery: 0.5 },
      { realm: 'foundation-establishment', stage: 2, count: n / 2, ai: true, mastery: 0.5 },
    ]),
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
      `over ${times.length} steps; ${fight.shots.length} shots pooled, ${fight.runes.length} runes pooled`,
  );
}
