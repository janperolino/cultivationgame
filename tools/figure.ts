// `npm run figure` (plan.md, R4.1 the figure in 3D): renders an outfit's actions straight down in Blender and lays
// each action's frames side by side into one strip, public/figure/<outfit>/<action>.webp, with <outfit>.json saying
// how they play. Blender runs headless (tools/blender/figure.py); the body and its clips are Quaternius's (CC0) in
// art/source/3d/, see the README there.
//   npm run figure                      every action of the scholar
//   npm run figure -- scholar punch     one action
// Blender is found under Program Files, or set BLENDER to blender.exe.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '..');
const ACTIONS = ['idle', 'run', 'punch'];

function blender(): string {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:\\Program Files\\Blender Foundation';
  if (existsSync(base)) {
    const v = readdirSync(base)
      .filter((d) => d.startsWith('Blender'))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .pop();
    if (v && existsSync(join(base, v, 'blender.exe'))) return join(base, v, 'blender.exe');
  }
  return 'blender';
}

interface Meta {
  action: string;
  frames: number;
  fps: number;
  loop: boolean;
  size: number;
  view: number;
}

async function main() {
  const [outfit = 'scholar', only] = process.argv.slice(2);
  const spec = join(ROOT, 'tools', 'blender', `${outfit}.json`);
  if (!existsSync(spec)) throw new Error(`no outfit ${spec}`);
  const out = join(ROOT, 'public', 'figure', outfit);
  mkdirSync(out, { recursive: true });
  const manifestPath = join(ROOT, 'public', 'figure', `${outfit}.json`);
  const manifest: Record<string, unknown> = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>)
    : {};
  const exe = blender();
  for (const action of only ? [only] : ACTIONS) {
    const work = join(tmpdir(), `figure-${outfit}-${action}`);
    rmSync(work, { recursive: true, force: true });
    const t0 = Date.now();
    execFileSync(
      exe,
      ['-b', '--factory-startup', '-P', join(ROOT, 'tools', 'blender', 'figure.py'), '--', spec, action, work],
      { stdio: ['ignore', 'ignore', 'inherit'] },
    );
    const meta = JSON.parse(readFileSync(join(work, 'meta.json'), 'utf8')) as Meta;
    const cells = Array.from({ length: meta.frames }, (_, i) => ({
      input: join(work, `${String(i).padStart(3, '0')}.png`),
      left: i * meta.size,
      top: 0,
    }));
    const file = join(out, `${action}.webp`);
    await sharp({
      create: { width: meta.size * meta.frames, height: meta.size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite(cells)
      .webp({ quality: 82, alphaQuality: 90, effort: 6 })
      .toFile(file);
    const kb = (readFileSync(file).length / 1024).toFixed(1);
    manifest[action] = { frames: meta.frames, fps: meta.fps, loop: meta.loop };
    manifest.size = meta.size;
    manifest.view = meta.view;
    console.log(`${outfit} ${action}: ${meta.frames} frames, ${kb} KB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
