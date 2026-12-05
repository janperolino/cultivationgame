// The fog at the arena's edge (Jan: the first, a flat tan haze, "reads wrong and should look like actual fog. maybe
// you can borrow shi from the world map"). The travel map's fog (ui/map/fog.ts) is a soft field with painted cloud
// banks heaped where it comes on, each placed, sized and turned by a seed; this is that, round an arena: a pale mist
// that thickens past the edge, and the map's own painted banks (ui/art/map/clouds.webp) heaped along it in rings,
// thin and small at the edge, big and whole further out. Still, as the map's is (Jan's pick there: nothing drifts),
// and drawn once a fight.
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { hashSeed, mulberry32 } from '../../core/rng.ts';
import cloudsUrl from '../art/map/clouds.webp';

/**
 * Shares of the arena's radius: where the mist starts and where it is whole (the ground's map ends at 1.15). The
 * mist's colour. The banks' rings: how far out, how big across, how solid, and how closely they overlap.
 */
export const FOG = {
  from: 0.9,
  full: 1.14,
  mist: [176, 184, 194] as const,
  rings: [
    { at: 0.96, size: 0.5, alpha: 0.6, lap: 0.7 },
    { at: 1.06, size: 0.7, alpha: 0.9, lap: 0.45 },
    { at: 1.2, size: 0.95, alpha: 1, lap: 0.4 },
    { at: 1.42, size: 1.25, alpha: 1, lap: 0.4 },
    { at: 1.72, size: 1.5, alpha: 1, lap: 0.4 },
  ],
};

/** The mist's field reaches this many radii out; past it a flat ring carries on. */
const REACH = 2;

let banks: Promise<Texture[]> | null = null;
/** The map's 8 cloud banks (two across, four down), their brightness made their alpha, lit as day fog. */
function bankTextures(): Promise<Texture[]> {
  banks ??= new Promise((done) => {
    const sheet = new Image();
    sheet.onload = () => {
      const cw = Math.floor(sheet.naturalWidth / 2);
      const ch = Math.floor(sheet.naturalHeight / 4);
      done(
        Array.from({ length: 8 }, (_, n) => {
          const c = document.createElement('canvas');
          c.width = cw;
          c.height = ch;
          const g = c.getContext('2d', { willReadFrequently: true })!;
          g.drawImage(sheet, (n % 2) * cw, Math.floor(n / 2) * ch, cw, ch, 0, 0, cw, ch);
          const px = g.getImageData(0, 0, cw, ch);
          const d = px.data;
          for (let i = 0; i < d.length; i += 4) {
            const lum = 0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!;
            const x = (i / 4) % cw;
            const y = Math.floor(i / 4 / cw);
            const e = Math.min(1, Math.min(x / cw, 1 - x / cw, y / ch, 1 - y / ch) / 0.12);
            // (the sheet is a night cloud on black: its billows kept as light and shade on a pale body)
            const t = Math.min(1, lum / 150) ** 0.8;
            d[i] = 138 + 117 * t;
            d[i + 1] = 148 + 107 * t;
            d[i + 2] = 164 + 91 * t;
            d[i + 3] = Math.min(255, Math.max(0, (lum - 6) * 4.5)) * e * e * (3 - 2 * e);
          }
          g.putImageData(px, 0, 0);
          return Texture.from(c);
        }),
      );
    };
    sheet.src = cloudsUrl;
  });
  return banks;
}

/**
 * The banks drift (Jan: "the fog maybe needs to move around a little to look alive"): each wanders round its place,
 * `reach` of its width out, once in about `seconds`, and thins and thickens by `breath` of its alpha. Only the
 * sprites' places change; nothing is painted again.
 */
const DRIFT = { reach: 0.09, seconds: 26, breath: 0.12 };
interface Drift {
  s: Sprite;
  x: number;
  y: number;
  a: number;
  reach: number;
  rate: number;
  at: number;
}
const drifting = new WeakMap<Container, Drift[]>();
/** Each frame: the banks of the fog built into `into`, where they are at `time` seconds. */
export function driftEdgeFog(into: Container, time: number) {
  const all = drifting.get(into);
  if (!all) return;
  for (const d of all) {
    const t = time * d.rate + d.at;
    d.s.position.set(d.x + Math.cos(t) * d.reach, d.y + Math.sin(t * 0.7 + d.at) * d.reach * 0.6);
    d.s.alpha = d.a * (1 - DRIFT.breath * (0.5 + 0.5 * Math.sin(t * 1.3)));
  }
}

/** The mist under the banks: clear to FOG.from, whole from FOG.full, as one soft round picture. */
function mistTexture(): Texture {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  const [r, gr, b] = FOG.mist;
  const steps = 12;
  grad.addColorStop(0, `rgba(${r},${gr},${b},0)`);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * t * (3 - 2 * t);
    grad.addColorStop((FOG.from + (FOG.full - FOG.from) * t) / REACH, `rgba(${r},${gr},${b},${a})`);
  }
  grad.addColorStop(1, `rgba(${r},${gr},${b},1)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, N, N);
  return Texture.from(c);
}

/**
 * Fills `into` (emptied first) with the fog round an arena of radius R metres, its banks placed by `seed`. The banks
 * come on when their sheet has loaded; `alive` says whether this fog is still the one wanted then.
 */
export function buildEdgeFog(into: Container, R: number, seed: string, alive: () => boolean) {
  for (const c of into.removeChildren()) c.destroy();
  const mist = new Sprite(mistTexture());
  mist.anchor.set(0.5);
  mist.width = mist.height = R * REACH * 2;
  const far = new Graphics();
  const [r, g, b] = FOG.mist;
  const out = R * 10;
  far
    .circle(0, 0, (R * REACH * 0.99 + out) / 2)
    .stroke({ color: (r << 16) | (g << 8) | b, width: out - R * REACH * 0.99 });
  into.addChild(far, mist);
  void bankTextures().then((tex) => {
    if (!alive()) return;
    const rnd = mulberry32(hashSeed(`edge-fog/${seed}`));
    const made: Sprite[] = [];
    for (const ring of FOG.rings) {
      const size = ring.size * R;
      const count = Math.ceil((Math.PI * 2 * ring.at * R) / (size * ring.lap));
      const turn = rnd() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const a = turn + ((i + (rnd() - 0.5) * 0.6) / count) * Math.PI * 2;
        const d = ring.at * R * (0.96 + rnd() * 0.1);
        const t = tex[Math.floor(rnd() * tex.length)]!;
        const s = new Sprite(t);
        s.anchor.set(0.5);
        const w = size * (0.8 + rnd() * 0.5);
        s.width = w;
        s.height = (w * t.height) / t.width;
        if (rnd() < 0.5) s.scale.x = -s.scale.x;
        s.position.set(Math.cos(a) * d, Math.sin(a) * d);
        s.rotation = (rnd() - 0.5) * 0.5;
        s.alpha = ring.alpha;
        made.push(s);
      }
    }
    // nearer the eye over further
    made.sort((p, q) => p.y - q.y);
    for (const s of made) into.addChild(s);
    drifting.set(
      into,
      made.map((s) => ({
        s,
        x: s.x,
        y: s.y,
        a: s.alpha,
        reach: Math.abs(s.width) * DRIFT.reach * (0.6 + rnd() * 0.8),
        rate: ((Math.PI * 2) / DRIFT.seconds) * (0.6 + rnd() * 0.8),
        at: rnd() * Math.PI * 2,
      })),
    );
  });
}
