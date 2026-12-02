// Runs a real-time fight with no one at the keys: every fighter under the AI, stepped to the end or
// a time limit. The tests and `npm run sim -- realtime` use it; the screen steps the same rules itself.
import { rtThink } from './ai.ts';
import { RT_DT, noControls, stepFight, type RtControls, type RtFight } from './fight.ts';

/** Controls for each fighter, made once and written in place every step. */
export function controlsFor(fight: RtFight): RtControls[] {
  return fight.fighters.map(() => noControls());
}

/** Writes the AI fighters' controls for the next step. */
export function thinkAll(fight: RtFight, controls: RtControls[], dt = RT_DT, all = false) {
  for (const f of fight.fighters) if (all || f.ai) rtThink(fight, f, controls[f.index]!, dt);
}

export function runHeadless(fight: RtFight, maxSeconds = 300): RtFight {
  const controls = controlsFor(fight);
  const steps = Math.ceil(maxSeconds / RT_DT);
  for (let i = 0; i < steps && fight.winner === -1; i++) {
    thinkAll(fight, controls, RT_DT, true);
    stepFight(fight, controls);
  }
  return fight;
}
