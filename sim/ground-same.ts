// The ground a fight lays out, hashed: its models, its rock's heights and chunks, and the same after a run of
// chunks broken. For checking that a speed-up of the ground's build leaves every arena as it was.
// node sim/ground-same.ts [realm ...] (prints one line a realm: its hash and how long it took)
import { createDuel } from '../src/core/realtime/record.ts';
import { breakChunk } from '../src/core/realtime/ground.ts';
import { RT_FEEL_R2C } from '../src/content/realtime.ts';
import type { RealmId } from '../src/content/realms.ts';

const realms = (process.argv.slice(2).length ? process.argv.slice(2) : ['qi-condensation', 'foundation-establishment']) as RealmId[];

function fnv(h: number, v: number) {
  // (floats by their bits, so a last-digit change shows)
  const f = new Float64Array([v]);
  const u = new Uint32Array(f.buffer);
  for (const w of u) {
    h ^= w;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}
const hashAll = (h: number, xs: ArrayLike<number>) => {
  for (let i = 0; i < xs.length; i++) h = fnv(h, xs[i]!);
  return h;
};

for (const realm of realms) {
  for (const seed of (process.env.SEEDS ?? "3,11").split(",").map(Number)) {
    const t0 = performance.now();
    const fight = createDuel({
      youRealm: realm,
      youStage: 5,
      foeRealm: realm,
      foeStage: 5,
      map: 'ground',
      ground: 'canyon',
      mastery: 0.3,
      seed,
      foeFights: true,
      skill: 0.5,
      clock: 'mine',
      feel: RT_FEEL_R2C,
    });
    const built = performance.now() - t0;
    const g = fight.ground!;
    let h = 2166136261;
    for (const p of g.props) h = hashAll(h, [p.x, p.y, p.z, p.yaw, p.s, p.sx, p.sz, p.r, p.top, p.chunk ?? -1, p.name.length, p.name.charCodeAt(p.name.length - 1)]);
    const props = h;
    h = hashAll(h, g.heights);
    h = hashAll(h, g.top);
    for (const c of g.chunks) h = hashAll(h, [c.x, c.y, c.r, c.top, c.hp, c.volume, c.cells.length, ...(c.holds ?? [])]);
    const laid = h;
    // a run of breaks, by a fixed stride through the chunks
    const t1 = performance.now();
    let broke = 0;
    const stride = Math.max(1, Math.floor(g.chunks.length / 61));
    for (let i = 1; i < g.chunks.length && broke < 60; i += stride) {
      const c = g.chunks[i]!;
      if (c.solid || c.broken) continue;
      breakChunk(g, c, 0);
      broke++;
    }
    const brk = performance.now() - t1;
    h = hashAll(h, g.heights);
    h = hashAll(h, g.top);
    h = hashAll(h, g.rubble);
    console.log(
      `${realm} seed ${seed} (${g.look.variant}, r ${g.radius.toFixed(0)}): ${g.props.length} models ${g.chunks.length} chunks · props ${props.toString(16)} laid ${laid.toString(16)} broken ${h.toString(16)} · built ${(built / 1000).toFixed(1)} s, ${broke} breaks ${brk.toFixed(0)} ms`,
    );
  }
}
