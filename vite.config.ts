/// <reference types="vitest/config" />
import { mkdirSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// The busy-map spike (plan.md, RS) shares memory between workers, and SharedArrayBuffer exists only
// on a cross-origin isolated page. The dev server isolates a page opened at ?map-spike and leaves
// the game's own page alone. Every other response (scripts, workers) carries the headers too, which
// a page that isn't isolated ignores. `credentialless` rather than `require-corp`, so Google Fonts
// still load.
const isolate: Connect.NextHandleFunction = (req, res, next) => {
  const doc = req.headers['sec-fetch-dest'] === 'document';
  if (!doc || (req.url ?? '').includes('map-spike')) {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  }
  next();
};
const isolateMapSpike: Plugin = {
  name: 'isolate-map-spike',
  configureServer: (server) => void server.middlewares.use(isolate),
  configurePreviewServer: (server) => void server.middlewares.use(isolate),
};

// The look viewer's Save (plan.md, RA2; design § A studio of our own): the dev server writes a look's sliders to
// src/ui/realtime/ss/saved/<look>.json, which the looks start from. Only `npm run dev` has it: the published build
// carries the saved values and no Save.
const LOOK_FILE = /^[a-z][a-z-]{1,40}$/;
const saveLooks: Plugin = {
  name: 'save-looks',
  configureServer: (server) =>
    void server.middlewares.use('/__looks/save', (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.end();
        return;
      }
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      req.on('end', () => {
        try {
          const { look, values } = JSON.parse(body) as { look: string; values: Record<string, unknown> };
          if (!LOOK_FILE.test(look)) throw new Error('bad look');
          const clean: Record<string, number> = {};
          for (const [k, v] of Object.entries(values))
            if (/^[A-Za-z][A-Za-z0-9]{0,40}$/.test(k) && typeof v === 'number' && Number.isFinite(v))
              clean[k] = Math.round(v * 1e4) / 1e4;
          const file = fileURLToPath(new URL(`./src/ui/realtime/ss/saved/${look}.json`, import.meta.url));
          writeFileSync(file, JSON.stringify(clean, null, 2) + '\n');
          // the folder isn't watched (below), so the viewer keeps its place; the next load reads the new file
          for (const m of server.moduleGraph.getModulesByFile(normalizePath(file)) ?? []) server.moduleGraph.invalidateModule(m);
          res.statusCode = 200;
          res.end('saved');
        } catch (e) {
          res.statusCode = 400;
          res.end(String(e));
        }
      });
    }),
};

// The effects' frame grabs (docs/vfx/library.md, The lab): a page in a hidden window runs throttled and its screenshots
// go stale, so frames are stepped by hand (__rtStep), copied off the canvas and posted here as a PNG, which the dev
// server writes to .shots/<name>.png to be looked at. Only `npm run dev` has it.
const SHOT_NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;
const saveShots: Plugin = {
  name: 'save-shots',
  configureServer: (server) =>
    void server.middlewares.use('/__shots/save', (req, res) => {
      const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? '';
      if (req.method !== 'POST' || !SHOT_NAME.test(name)) {
        res.statusCode = 400;
        res.end();
        return;
      }
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const dir = fileURLToPath(new URL('./.shots/', import.meta.url));
        mkdirSync(dir, { recursive: true });
        writeFileSync(`${dir}${name}.png`, Buffer.concat(chunks));
        res.statusCode = 200;
        res.end('saved');
      });
    }),
};

// The capture tool (tools/capture.mjs, docs/capture.md) asks a running dev server which checkout it serves, so it
// reuses only one of this worktree's, never another session's.
const sayRoot: Plugin = {
  name: 'say-root',
  configureServer: (server) =>
    void server.middlewares.use('/__root', (_req, res) => void res.end(server.config.root)),
};

const HERE = fileURLToPath(new URL('.', import.meta.url));
const otherCheckouts = (file: string) => /^\.(claude|worktrees)[\\/]/.test(relative(HERE, file));

export default defineConfig({
  plugins: [react(), isolateMapSpike, saveLooks, saveShots, sayRoot],
  // (a Save from the look viewer would otherwise reload the page under it)
  // (and the other sessions' checkouts under the main folder, .claude/worktrees and .worktrees: 46k files watched for
  // nothing, whose edits reloaded the main folder's page under it, a capture's too. Relative to this root, since a
  // worktree's own files lie under .claude/ too.)
  server: { watch: { ignored: ['**/src/ui/realtime/ss/saved/**', otherCheckouts] } },
  // The dependency scan starts from the app's one page only. By default it crawls the whole checkout for HTML, which
  // in Jan's main folder (untracked art folders of thousands of files) held the first page load for two minutes.
  optimizeDeps: { entries: ['index.html'] },
  // Module workers, so the map spike's workers can import PixiJS and split chunks.
  worker: { format: 'es' },
  // Relative asset paths, so the build also works under a GitHub Pages subpath.
  base: './',
  test: {
    include: ['src/**/*.test.ts', 'sim/**/*.test.ts', 'tools/**/*.test.ts'],
    environment: 'node',
    // The sims' tests run 2 to 4 s alone; a busy machine (a merge, a build, another session's
    // sims) pushed a dozen past the 5 s default (review 2026-10-21). A real hang still ends.
    testTimeout: 30_000,
  },
});
