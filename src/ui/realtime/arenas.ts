// R5.10.6, the arenas made by hand (plan.md; core/realtime/arena.ts): content/arenas/<name>.json. The dev server reads
// and writes them fresh (vite.config.ts's /__arenas, so a save never reloads the page); the published build carries
// the ones saved, loaded only when a fight asks for one.
import { readArena, type RtArena } from '../../core/realtime/arena.ts';

const BUILT = import.meta.glob<unknown>('../../../content/arenas/*.json', { import: 'default' });
const nameOf = (path: string) => path.replace(/^.*\//, '').replace(/\.json$/, '');

/** The arenas saved, by name. */
export async function listArenas(): Promise<string[]> {
  if (import.meta.env.DEV) {
    const res = await fetch('/__arenas');
    if (res.ok) return (await res.json()) as string[];
  }
  return Object.keys(BUILT).map(nameOf).sort();
}

/** An arena by name (throws when there is none, or it isn't an arena). */
export async function loadArena(name: string): Promise<RtArena> {
  if (import.meta.env.DEV) {
    const res = await fetch(`/__arenas/${encodeURIComponent(name)}`);
    if (!res.ok) throw new Error(await res.text());
    return readArena(await res.json());
  }
  const load = Object.entries(BUILT).find(([p]) => nameOf(p) === name)?.[1];
  if (!load) throw new Error(`no arena ${name}`);
  return readArena(await load());
}

/** Saves an arena under its name (the dev server only). */
export async function saveArena(a: RtArena): Promise<void> {
  if (!import.meta.env.DEV) throw new Error('arenas are saved from the dev server (npm run dev)');
  const res = await fetch(`/__arenas/${encodeURIComponent(a.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(a),
  });
  if (!res.ok) throw new Error(await res.text());
}
