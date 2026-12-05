// R5.7, the cliff study (docs/mockups/r5-7-cliff-study.md): the dev server with one more route, a POST that writes a
// study's picture or data into docs/mockups/r5-7-cliff-study/ (names only, no paths), so a page in the browser can
// export what it renders. Not part of the game.
//   node node_modules/vite/bin/vite.js --config tools/cliff-study/vite.config.ts --port 5181
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const OUT = fileURLToPath(new URL('../../docs/mockups/r5-7-cliff-study/', import.meta.url));
const NAME = /^[a-z0-9][a-z0-9-]{0,60}\.(png|bin|json)$/;

const save: Plugin = {
  name: 'cliff-study-save',
  configureServer: (server) =>
    void server.middlewares.use('/__study/save', (req, res) => {
      const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? '';
      if (req.method !== 'POST' || !NAME.test(name)) {
        res.statusCode = 400;
        res.end('bad');
        return;
      }
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(OUT + name, Buffer.concat(parts));
        res.end('saved');
      });
    }),
};

export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  plugins: [react(), save],
  server: { watch: { ignored: ['**/docs/mockups/r5-7-cliff-study/**'] } },
});
