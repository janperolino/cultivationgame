// R5.10.17: a terrain kind's variants and modifiers seen from straight above, side by side, as the rules lay them:
// the heights shaded, standing water blue, ash grey, rubble brown, the arena's edge a ring.
// `npx tsx sim/variant-map.ts [kind] [seed] [out.png] [look ...]`, each look `variant` or `variant+mod+mod`, and
// `@seed` after it for a seed of its own (`gorge@1 gorge@2 ...`: a planned variant's layouts, each panel named by its own)
// (by default the canyon's terraces and basin, bare, flooded, burnt and after a beast tide).
import sharp from 'sharp';
import { makeGround } from '../src/core/realtime/ground.ts';
import type { RtGroundKind } from '../src/content/realtimeGround.ts';
import { RT_TERRAIN, type RtModId } from '../src/content/realtimeHybrid.ts';
import { planOf } from '../src/core/realtime/plan.ts';

const [kind = 'canyon', seedArg = '1', out = 'variant-map.png', ...asked] = process.argv.slice(2);
const looks = asked.length
  ? asked
  : [
      'terraces',
      'basin',
      'terraces+flooded',
      'basin+burnt',
      'basin+after-tide',
      'terraces+after-tide',
    ];
const R = 95;
const S = 360;

const panels = looks.map((spec) => {
  const [look, seedOwn] = spec.split('@');
  const [variant, ...mods] = look!.split('+');
  const seed = Number(seedOwn ?? seedArg);
  const t0 = performance.now();
  const g = makeGround(
    kind as Exclude<RtGroundKind, 'none'>,
    seed,
    R,
    0,
    () => 10,
    undefined,
    undefined,
    {
      variant: variant!,
      mods: mods as RtModId[],
    },
  )!;
  const px = Buffer.alloc(S * S * 3);
  const at = (x: number, y: number) => {
    const i = Math.max(0, Math.min(g.n - 1, Math.floor((x + g.half) / g.cell)));
    const j = Math.max(0, Math.min(g.n - 1, Math.floor((y + g.half) / g.cell)));
    return j * g.n + i;
  };
  const top = Math.max(1, ...Array.from(g.heights));
  for (let v = 0; v < S; v++)
    for (let u = 0; u < S; u++) {
      const x = -g.half + ((u + 0.5) / S) * g.half * 2;
      const y = -g.half + ((v + 0.5) / S) * g.half * 2;
      const k = at(x, y);
      const h = g.heights[k]!;
      // (lit from the north-west)
      const dh = h - g.heights[at(x - g.cell, y - g.cell)]!;
      const shade = Math.max(0.35, Math.min(1.3, 0.85 + dh * 0.12));
      const lift = 0.45 + 0.55 * Math.min(1, h / top);
      let c = [196, 150, 104].map((ch) => ch * lift * shade);
      const fk = Math.floor((y + g.half) / g.fcell) * g.fn + Math.floor((x + g.half) / g.fcell);
      if (g.water[fk]) c = [70, 120, 170];
      else if (g.ash[fk]) c = [70 * shade, 66 * shade, 62 * shade];
      else if (g.rubble[k]) c = [120 * shade, 92 * shade, 70 * shade];
      if (Math.abs(Math.hypot(x, y) - R) < g.cell * 0.6) c = [240, 240, 240];
      const o = (v * S + u) * 3;
      px[o] = Math.max(0, Math.min(255, c[0]!));
      px[o + 1] = Math.max(0, Math.min(255, c[1]!));
      px[o + 2] = Math.max(0, Math.min(255, c[2]!));
    }
  const broken = g.chunks.filter((c) => c.broken).length;
  console.log(
    `${spec.padEnd(22)} ${g.look.variant} [${g.look.mods.join(',')}]  models ${g.props.length}, broken ${broken}, ` +
      `water ${g.water.reduce((a, b) => a + b, 0)}, ash ${g.ash.reduce((a, b) => a + b, 0)} cells`,
  );
  const v = RT_TERRAIN[kind as Exclude<RtGroundKind, 'none'>].variants.find(
    (v) => v.id === g.look.variant,
  );
  const P = v?.plan
    ? planOf(v.plan, seed, g.half, [
        [-0.35 * R, 0],
        [0.35 * R, 0],
      ])
    : null;
  console.log(
    `  ${Math.round(performance.now() - t0)} ms${P ? `, layout ${P.layout}${P.mirror ? ' (mirrored)' : ''}` : ''}`,
  );
  return { spec: P ? `${spec}  ${P.layout}${P.mirror ? ' mirrored' : ''}` : spec, px };
});

const pad = 8;
const cols = Math.min(3, panels.length);
const rows = Math.ceil(panels.length / cols);
const W = cols * (S + pad) + pad;
const H = rows * (S + pad + 22) + pad;
const label = (t: string) =>
  Buffer.from(
    `<svg width="${S}" height="20"><text x="2" y="15" font-family="sans-serif" font-size="15" fill="#ddd">${t}</text></svg>`,
  );
await sharp({ create: { width: W, height: H, channels: 3, background: '#15171c' } })
  .composite(
    panels.flatMap((p, i) => {
      const left = pad + (i % cols) * (S + pad);
      const top = pad + Math.floor(i / cols) * (S + pad + 22);
      return [
        { input: label(p.spec), left, top },
        { input: p.px, raw: { width: S, height: S, channels: 3 as const }, left, top: top + 22 },
      ];
    }),
  )
  .png()
  .toFile(out);
console.log(`wrote ${out}`);
