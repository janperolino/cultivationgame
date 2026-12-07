/// <reference types="vitest/config" />
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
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

// The arena editor's files (plan.md, R5.10.6): GET /__arenas lists content/arenas/, GET /__arenas/<name> reads one,
// POST /__arenas/<name> writes one. Only `npm run dev` has it, and only this machine's pages may use it: the published
// build carries the saved arenas and no editor.
const ARENA_FILE = /^[a-z0-9][a-z0-9-]{0,47}$/;
const ARENA_DIR = fileURLToPath(new URL('./content/arenas/', import.meta.url));
const saveArenas: Plugin = {
  name: 'save-arenas',
  configureServer: (server) =>
    void server.middlewares.use('/__arenas', (req, res) => {
      const reply = (code: number, text: string, type = 'text/plain') => {
        res.statusCode = code;
        res.setHeader('Content-Type', type);
        res.setHeader('Cache-Control', 'no-store');
        res.end(text);
      };
      // (a page on another host, by DNS rebinding, may not write here)
      const host = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) return reply(403, 'forbidden host');
      const name = decodeURIComponent((req.url ?? '/').replace(/^\//, '').replace(/\?.*$/, ''));
      if (req.method === 'GET' && !name) {
        const names = existsSync(ARENA_DIR)
          ? readdirSync(ARENA_DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()
          : [];
        return reply(200, JSON.stringify(names), 'application/json');
      }
      if (!ARENA_FILE.test(name)) return reply(400, 'bad arena name');
      const file = ARENA_DIR + name + '.json';
      if (req.method === 'GET')
        return existsSync(file) ? reply(200, readFileSync(file, 'utf8'), 'application/json') : reply(404, 'no arena ' + name);
      if (req.method !== 'POST') return reply(405, 'method not allowed');
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      req.on('end', () => {
        try {
          const a = JSON.parse(body) as { version?: unknown; n?: unknown; rows?: unknown };
          if (typeof a.version !== 'number' || typeof a.n !== 'number' || !Array.isArray(a.rows) || a.rows.length !== a.n)
            throw new Error('not an arena');
          mkdirSync(ARENA_DIR, { recursive: true });
          // (one row a line, so a file diffs a row at a time)
          writeFileSync(file, JSON.stringify(a, null, 1) + '\n');
          reply(200, 'saved');
        } catch (e) {
          reply(400, String(e));
        }
      });
    }),
};

export default defineConfig({
  plugins: [react(), isolateMapSpike, saveLooks, saveArenas],
  // (a Save from the look viewer or the arena editor would otherwise reload the page under it)
  server: { watch: { ignored: ['**/src/ui/realtime/ss/saved/**', '**/content/arenas/**'] } },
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
