/// <reference types="vitest/config" />
import { defineConfig, type Connect, type Plugin } from 'vite';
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

export default defineConfig({
  plugins: [react(), isolateMapSpike],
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
