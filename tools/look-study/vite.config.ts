// R5.10, the look study (docs/mockups/r5-10-look.md): the dev server with one more route, a POST that writes a
// study's picture or data into docs/mockups/r5-10-look/ (names only, no paths), so a page in the browser can
// export what it renders (R5.10.1's kit study: into docs/mockups/r5-10-1-kit/ with `&dir=r5-10-1-kit`). Not part of the game.
//   node node_modules/vite/bin/vite.js --config tools/look-study/vite.config.ts --port 5187
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const OUT = fileURLToPath(new URL('../../docs/mockups/', import.meta.url));
const DIRS = ['r5-10-look', 'r5-10-1-kit'];
const NAME = /^[a-z0-9][a-z0-9-]{0,60}\.(png|webp|bin|json)$/;

const save: Plugin = {
  name: 'look-study-save',
  configureServer: (server) =>
    void server.middlewares.use('/__study/save', (req, res) => {
      const sp = new URL(req.url ?? '', 'http://x').searchParams;
      const name = sp.get('name') ?? '';
      const dir = sp.get('dir') ?? DIRS[0]!;
      if (req.method !== 'POST' || !NAME.test(name) || !DIRS.includes(dir)) {
        res.statusCode = 400;
        res.end('bad');
        return;
      }
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => {
        mkdirSync(`${OUT}${dir}/`, { recursive: true });
        writeFileSync(`${OUT}${dir}/${name}`, Buffer.concat(parts));
        res.end('saved');
      });
    }),
};

export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  plugins: [react(), save],
  server: { watch: { ignored: ['**/docs/mockups/r5-10-look/**', '**/docs/mockups/r5-10-1-kit/**'] } },
});
