// R5.7, the cliffs dressed with painted pieces (Jan: "some basic randomizer level design that adds huge rectangular
// doodads on cliff edges would literally fucking fix this shit"; "lets do 1 then": painted pieces, since the camera
// is fixed at 40°). The way 2.5D games with a fixed camera build their cliffs: the layout says where the edges are,
// and a seeded randomizer lays painted chunks of cliff along them, the ground's shader underneath as backing.
//
// Only lips facing the eye (south) are dressed: at 40° a wall turned east or west is edge-on. Each lip is found by
// walking each column of the map north to south for a drop of 3 m or more, its foot where the ground levels out
// below. The lips are taken in a seeded order; one not yet covered by a chunk gets one: a piece whose painted wall
// is nearest its drop (one of the nearest three, by the seed), scaled to the drop (×0.4 to ×1.5), another stacked
// under it if the drop is taller still, centred on the lip, its painted lip on the layout's. Nearer chunks are drawn
// over farther ones.
import { Container, Sprite, Texture } from 'pixi.js';
import { mulberry32 } from '../../core/rng.ts';

/** A painted chunk: its picture, its size (px), the row its lip runs at, and its wall's height (m). */
export type CliffChunk = { texture: Texture; w: number; h: number; lip: number; wall: number };
/** Pixels a metre across the pieces, and down per metre of ground running away from the eye (at 40°). */
export type ChunkScale = { across: number; down: number };

type Lip = { x: number; y: number; top: number; drop: number };

/** The lips facing the eye: columns 0.75 m apart, each walked north to south. */
function findLips(height: (x: number, y: number) => number, half: number): Lip[] {
  const lips: Lip[] = [];
  for (let x = -half + 1; x < half - 1; x += 0.75)
    for (let y = -half + 1; y < half - 2; y += 0.35) {
      const top = height(x, y);
      if (top - height(x, y + 1.2) < 3) continue;
      // (still on the slope above the real lip)
      if (height(x, y - 0.35) - top > 0.6) continue;
      let foot = height(x, y + 1.2);
      for (let fy = y + 0.6; fy < y + 25; fy += 0.5) {
        const a = height(x, fy);
        if (a - height(x, fy + 0.5) < 0.25) {
          foot = a;
          break;
        }
      }
      lips.push({ x, y, top, drop: top - foot });
      y += 1.5;
    }
  return lips;
}

/** The chunks laid along every lip facing the eye, at lean k, in the ground's own coordinates (x, y − h·k). */
export function dressCliffs(
  height: (x: number, y: number) => number,
  half: number,
  k: number,
  seed: number,
  chunks: readonly CliffChunk[],
  px: ChunkScale,
): Container {
  const view = new Container();
  if (!chunks.length) return view;
  const rnd = mulberry32(seed);
  const lips = findLips(height, half);
  for (let i = lips.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [lips[i], lips[j]] = [lips[j]!, lips[i]!];
  }
  const placed: { x: number; y: number; reach: number; sprites: Sprite[] }[] = [];
  for (const lip of lips) {
    if (placed.some((p) => Math.abs(p.y - lip.y) < 2.5 && Math.abs(p.x - lip.x) < p.reach)) continue;
    const sprites: Sprite[] = [];
    let top = lip.top;
    let left = lip.drop;
    let reach = 0;
    // (stacked while the drop is taller than the pieces reach)
    while (left > 2.5 && sprites.length < 3) {
      const near = [...chunks].sort((a, b) => Math.abs(a.wall - left) - Math.abs(b.wall - left)).slice(0, 3);
      const c = near[Math.floor(rnd() * near.length)]!;
      const s = Math.max(0.4, Math.min(1.5, left / c.wall));
      const sp = new Sprite(c.texture);
      sp.width = (c.w / px.across) * s;
      sp.height = (c.h / px.down) * s;
      sp.x = lip.x - sp.width / 2 + (rnd() - 0.5) * 2;
      sp.y = lip.y - top * k - (c.lip / px.down) * s;
      sprites.push(sp);
      reach = Math.max(reach, sp.width * 0.38);
      top -= c.wall * s;
      left -= c.wall * s;
    }
    placed.push({ x: lip.x, y: lip.y, reach, sprites });
  }
  // farther first; a stack's lower chunks over its upper
  placed.sort((a, b) => a.y - b.y);
  for (const p of placed) for (const s of p.sprites) view.addChild(s);
  return view;
}
