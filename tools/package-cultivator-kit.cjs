const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { zipSync, unzipSync, strFromU8 } = require('fflate');
const folder = path.resolve(__dirname, '../art/rig-kits/cultivator-front-v1');
const assert = (condition, message) => { if (!condition) throw new Error(message); };
async function main() {
  const manifest = JSON.parse(await fs.readFile(path.join(folder, 'manifest.json'), 'utf8'));
  assert(manifest.parts.length === 24, 'Expected 8 coarse and 16 segmented parts.');
  for (const part of manifest.parts) {
    const full = await sharp(path.join(folder, part.aligned)).metadata();
    const tight = await sharp(path.join(folder, part.trimmed)).metadata();
    assert(full.width === 1024 && full.height === 1536 && full.hasAlpha, `Bad aligned PNG ${part.name}`);
    assert(tight.width === part.bounds.width && tight.height === part.bounds.height && tight.hasAlpha, `Bad trimmed PNG ${part.name}`);
    assert(part.bounds.left >= 0 && part.bounds.top >= 0 && part.visiblePixels > 0, `Bad bounds ${part.name}`);
  }
  for (const group of ['coarse', 'segmented']) {
    const archive = unzipSync(await fs.readFile(path.join(folder, `cultivator-${group}.ora`)));
    assert(strFromU8(archive.mimetype) === 'image/openraster', 'Bad ORA MIME type');
    const stack = strFromU8(archive['stack.xml']);
    for (const match of stack.matchAll(/src="([^"]+)"/g)) assert(archive[match[1]], `Missing ORA image ${match[1]}`);
    assert(archive['mergedimage.png'] && archive['Thumbnails/thumbnail.png'], 'Missing ORA previews');
  }
  const scene = await fs.readFile(path.join(folder, 'godot-project/Cultivator.tscn'), 'utf8');
  const resources = [...scene.matchAll(/path="res:\/\/([^"]+)"/g)];
  assert(resources.length === 16, 'Expected 16 Godot textures');
  for (const match of resources) await fs.access(path.join(folder, 'godot-project', match[1]));
  assert(scene.includes('type="Skeleton2D"') && !scene.includes('type="Bone2D"'), 'Workbench must be unboned');
  for (const doc of ['README.md', 'RIGGING-RESEARCH.md', 'GENERATION.md']) await fs.access(path.join(folder, doc));
  const report = 'Validated 2026-12-04\n\n24 nonempty painted layers; aligned PNGs are 1024×1536 with alpha.\nTrimmed PNG dimensions match manifest offsets.\nBoth OpenRaster documents contain their layers, merged preview and thumbnail.\nAll 16 Godot scene textures resolve; Skeleton2D contains no bones.\nGodot executable was not available on PATH, so no engine launch test was performed.\n';
  await fs.writeFile(path.join(folder, 'VALIDATION.txt'), report);
  const files = {};
  async function collect(dir, relative = '') {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (entry.name === '.godot') continue;
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await collect(file, rel);
      else files[`cultivator-front-v1/${rel}`] = new Uint8Array(await fs.readFile(file));
    }
  }
  await collect(folder);
  const zip = zipSync(files, { level: 6 });
  const destination = `${folder}.zip`;
  await fs.writeFile(destination, zip);
  assert(Object.keys(unzipSync(zip)).length === Object.keys(files).length, 'ZIP round-trip failed');
  console.log(`${report}\nPackaged ${Object.keys(files).length} files, ${(zip.length / 1048576).toFixed(1)} MB: ${destination}`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
