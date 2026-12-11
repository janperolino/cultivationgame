// Every arena the real-time fight lays out, timed and hashed: one line for each kind, variant, realm and seed, with
// how long createDuel took and a hash of the ground it built (its models, heights, chunks, things, fuel and water),
// at the size the game's own fights are (RT_FEEL_NOW's maps).
// For ranking where a fight's build time goes, and for checking that a speed-up leaves every arena as it was.
// npx tsx sim/ground-time.ts [--json out.json] (REALMS, SEEDS, KINDS and VARIANTS in the environment narrow it)
import { writeFileSync } from 'node:fs';
import { createDuel } from '../src/core/realtime/record.ts';
import { RT_FEEL_NOW } from '../src/content/realtime.ts';
import { RT_TERRAIN } from '../src/content/realtimeHybrid.ts';
import type { RtGroundKind } from '../src/content/realtimeGround.ts';
import type { RealmId } from '../src/content/realms.ts';

const env = (k: string, d: string) => (process.env[k] ?? d).split(',');
const realms = env('REALMS', 'qi-condensation,foundation-establishment,core-formation') as RealmId[];
const seeds = env('SEEDS', '1,7,42').map(Number);
const kinds = env('KINDS', Object.keys(RT_TERRAIN).join(',')) as Exclude<RtGroundKind, 'none'>[];
const variants = process.env.VARIANTS?.split(',');
const jsonAt = process.argv.indexOf('--json');

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);
function fnv(h: number, v: number) {
  // (floats by their bits, so a last-digit change shows)
  f64[0] = v;
  h = Math.imul(h ^ u32[0]!, 16777619) >>> 0;
  return Math.imul(h ^ u32[1]!, 16777619) >>> 0;
}
const hashAll = (h: number, xs: ArrayLike<number>) => {
  for (let i = 0; i < xs.length; i++) h = fnv(h, xs[i]!);
  return h;
};
const str = (h: number, s: string) => {
  for (let i = 0; i < s.length; i++) h = fnv(h, s.charCodeAt(i));
  return h;
};

const rows: { kind: string; variant: string; realm: string; seed: number; ms: number; hash: string; props: number }[] = [];
for (const kind of kinds)
  for (const v of RT_TERRAIN[kind].variants)
    for (const realm of variants && !variants.includes(v.id) ? [] : realms)
      for (const seed of seeds) {
        const t0 = performance.now();
        const fight = createDuel({
          youRealm: realm,
          youStage: 5,
          foeRealm: realm,
          foeStage: 5,
          map: 'ground',
          ground: kind,
          look: { variant: v.id },
          mastery: 0.3,
          seed,
          foeFights: true,
          skill: 0.5,
          clock: 'mine',
          feel: RT_FEEL_NOW,
        });
        const ms = performance.now() - t0;
        const g = fight.ground!;
        let h = 2166136261;
        for (const p of g.props) {
          h = str(h, p.name);
          h = hashAll(h, [p.x, p.y, p.z, p.yaw, p.s, p.sx, p.sz, p.r, p.top, p.chunk ?? -1, p.tough, +!!p.solid, +!!p.scenery]);
        }
        h = hashAll(h, g.heights);
        h = hashAll(h, g.top);
        h = hashAll(h, g.roll);
        h = hashAll(h, g.fuel);
        h = hashAll(h, g.water);
        h = hashAll(h, g.ash);
        for (const c of g.chunks)
          h = hashAll(h, [c.x, c.y, c.r, c.top, c.hp, c.volume, c.cells.length, +!!c.solid, ...(c.holds ?? [])]);
        for (const t of [...g.things, ...g.dress]) {
          h = str(h, t.kind);
          h = hashAll(h, [t.x, t.y, t.w, t.h, t.hp]);
        }
        for (const f of fight.fighters) h = hashAll(h, [f.x, f.y]);
        const hash = h.toString(16).padStart(8, '0');
        rows.push({ kind, variant: v.id, realm, seed, ms, hash, props: g.props.length });
        console.log(
          `${kind}/${v.id} ${realm} seed ${seed}: r ${g.radius.toFixed(0)} · ${g.props.length} models ${g.chunks.length} chunks ${g.things.length + g.dress.length} things · ${hash} · ${(ms / 1000).toFixed(2)} s`,
        );
      }
if (jsonAt >= 0) writeFileSync(process.argv[jsonAt + 1]!, JSON.stringify(rows, null, 1));
