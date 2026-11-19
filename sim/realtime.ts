// `npm run sim -- realtime`: the real-time fight prototype run headless (plan.md, R0). AI against
// AI across realm pairs, how long each fight runs and who wins, then the rules' cost of a step
// with 30 and 100 fighters, which the screen's frame-time readout adds rendering to.
import { createFight, lineUp, stepFight, RT_DT } from '../src/core/realtime/fight.ts';
import { controlsFor, runHeadless, thinkAll } from '../src/core/realtime/run.ts';
import type { RealmId } from '../src/content/realms.ts';

const pairs: [RealmId, number, RealmId, number][] = [
  ['qi-condensation', 5, 'qi-condensation', 5],
  ['qi-condensation', 9, 'qi-condensation', 3],
  ['foundation-establishment', 1, 'qi-condensation', 9],
  ['foundation-establishment', 2, 'foundation-establishment', 2],
  ['core-formation', 1, 'foundation-establishment', 4],
];

console.log('Duels, AI against AI, 20 seeds each:');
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
