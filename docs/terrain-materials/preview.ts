import { makeGround, hitChunk } from '../../src/core/realtime/ground.ts';
import { GroundView } from '../../src/ui/realtime/groundView.ts';
let seed = 42;
let ground = makeGround('canyon', seed, 45, 0, () => 1)!;
let hits = 0;
const panels = [['#before', true], ['#after', false]] as const;
let views = panels.map(([, original]) => new GroundView(ground, original));
function render() {
  for (const [index, [id]] of panels.entries()) {
    const view = views[index]!;
    // Drain the game's incremental dirty-column queue before taking the still.
    for (let frame = 0; frame < 100; frame++) view.sync(0.65);
    const source = view.sprite.texture.source.resource as HTMLCanvasElement;
    const canvas = document.querySelector<HTMLCanvasElement>(id)!;
    canvas.width = 1000; canvas.height = 720;
    canvas.getContext('2d')!.drawImage(source, 30, 35, 660, 475, 0, 0, 1000, 720);
  }
  document.querySelector('#status')!.textContent = ` Seed ${seed} · ${hits ? hits + (hits === 1 ? ' hit' : ' hits') + ' to nearby rock' : 'intact rock'}`;
}
document.querySelector('#seed')!.addEventListener('click', () => {
  for (const view of views) view.destroy();
  ground = makeGround('canyon', ++seed, 45, 0, () => 1)!;
  views = panels.map(([, original]) => new GroundView(ground, original));
  hits = 0; render();
});
document.querySelector('#damage')!.addEventListener('click', () => {
  const visible = new Set(ground.top);
  const target = ground.chunks.filter(c => !c.solid && !c.broken && visible.has(c.id))
    .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
  if (!target) return;
  hitChunk(ground, target, target.hpMax * 0.35, target.x, target.y, 0);
  hits++; render();
});
document.querySelector('#compare')!.addEventListener('click', () => {
  const original = document.querySelector<HTMLElement>('#original-panel')!;
  const revised = document.querySelector<HTMLElement>('#new-panel')!;
  original.hidden = !original.hidden;
  revised.hidden = !original.hidden;
  document.querySelector('#compare')!.textContent = original.hidden ? 'Original shading' : 'Revised shading';
});
render();
