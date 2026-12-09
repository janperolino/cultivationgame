// How well a body gets about on the hybrid ground's rock (R5.10.13): walkers set on rock tops, each run a few seconds
// one way, and how far they got, with the walking surface smoothed (RT_GROUND.walkFill, walkCut) and the step up
// (stepUp) each on or off. `npx tsx sim/walk-stats.ts [walkers]`.
import {
  createFight,
  lineUp,
  noControls,
  stepFight,
  type RtControls,
} from '../src/core/realtime/fight.ts';
import { CANYON_SHAPE, tierAt } from '../src/core/realtime/ground.ts';
import { RT_FEEL_NOW } from '../src/content/realtime.ts';
import { RT_GROUND } from '../src/content/realtimeGround.ts';
import { Rng } from '../src/core/rng.ts';

CANYON_SHAPE.hybrid = true;
const WALKERS = Number(process.argv[2] ?? 200);
const base = { walkFill: RT_GROUND.walkFill, walkCut: RT_GROUND.walkCut, stepUp: RT_GROUND.stepUp };
const cases: [string, Partial<typeof base>][] = [
  ['before (neither)', { walkFill: 0, walkCut: 0, stepUp: RT_GROUND.step }],
  ['smoothed only', { stepUp: RT_GROUND.step }],
  ['step up only', { walkFill: 0, walkCut: 0 }],
  ['both', {}],
];
for (const [label, set] of cases) {
  Object.assign(RT_GROUND, base, set);
  let went = 0;
  let stuck = 0;
  let snag = 0;
  let ran = 0;
  let jolt = 0;
  let along = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const fight = createFight(
      seed,
      lineUp([
        { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
        { realm: 'qi-condensation', stage: 5, count: 1, ai: false, mastery: 0.5 },
      ]),
      'ground',
      RT_FEEL_NOW,
      undefined,
      'canyon',
    );
    const g = fight.ground!;
    const rng = new Rng(seed * 977);
    const f = fight.fighters[0]!;
    for (let w = 0; w < WALKERS / 4; w++) {
      // a rock top: well over the rolling ground, and level enough to stand
      let x = 0;
      let y = 0;
      for (let t = 0; t < 200; t++) {
        // (well inside the arena's ring, so a walker doesn't leave it and end the fight)
        const r = fight.radius * 0.7 * Math.sqrt(rng.next());
        const b = rng.next() * Math.PI * 2;
        x = Math.cos(b) * r;
        y = Math.sin(b) * r;
        const i = Math.floor((x + g.half) / g.cell);
        const j = Math.floor((y + g.half) / g.cell);
        if (g.heights[j * g.n + i]! > g.roll![j * g.n + i]! + 1.5) break;
      }
      const z = tierAt(g, x, y);
      // (fresh each time: a fall off a ledge can hurt, and a walker that died or fled would stand still)
      Object.assign(f, {
        x,
        y,
        z,
        fallFrom: z,
        air: false,
        vx: 0,
        vy: 0,
        kx: 0,
        ky: 0,
        fled: false,
        alive: true,
        hp: f.hpMax,
        rise: 0,
      });
      fight.winner = -1;
      const a = rng.next() * Math.PI * 2;
      const hands: RtControls[] = [
        { ...noControls(), moveX: Math.cos(a), moveY: Math.sin(a) },
        noControls(),
      ];
      for (let s = 0; s < 120; s++) {
        const [px, py, pz] = [f.x, f.y, f.z];
        stepFight(fight, hands);
        // (the feet's ride on foot: how much they go up and down for each metre walked)
        if (!f.air) {
          jolt += Math.abs(f.z - pz);
          along += Math.hypot(f.x - px, f.y - py);
        }
      }
      const d = Math.hypot(f.x - x, f.y - y);
      went += d;
      ran++;
      if (d < 1.5) stuck++;
      // (stopped by something low, under 3 m: what a body should get over or round, not a cliff)
      if (d < 1.5 && f.rise < 3) snag++;
    }
  }
  console.log(
    `${label.padEnd(18)} ${(went / ran).toFixed(1)} m in 2 s on average, ${((stuck / ran) * 100).toFixed(0)}% stuck within 1.5 m, ${((snag / ran) * 100).toFixed(0)}% of them on something under 3 m; the feet rise and fall ${(jolt / along).toFixed(2)} m a metre walked`,
  );
}
