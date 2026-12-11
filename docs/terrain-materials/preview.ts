import { makeGround, hitChunk } from '../../src/core/realtime/ground.ts';
import { GroundView } from '../../src/ui/realtime/groundView.ts';
let seed = 42;
let ground = makeGround('canyon', seed, 45, 0, () => 1)!;
let hits = 0;
let close = true;
const panels = [['#before', true], ['#after', false]] as const;
let views = panels.map(([, original]) => new GroundView(ground, original));
function render() {
  for (const [index, [id]] of panels.entries()) {
    const view = views[index]!;
    // Drain the game's incremental dirty-column queue before taking the still.
    for (let frame = 0; frame < 100; frame++) view.sync(.85);
    const source = view.sprite.texture.source.resource as HTMLCanvasElement;
    const canvas = document.querySelector<HTMLCanvasElement>(id)!;
    canvas.width = 1000; canvas.height = 720;
    const scale=source.width/720;
    const crop=close ? [170,0,380,360] : [30,0,660,720];
    canvas.getContext('2d')!.drawImage(source, crop[0]!*scale, crop[1]!*scale, crop[2]!*scale, crop[3]!*scale, 0, 0, 1000, 720);
  }
  document.querySelector('#status')!.textContent = ` Seed ${seed} · ${hits ? hits + (hits === 1 ? ' hit' : ' hits') + ' to nearby rock' : 'intact rock'}`;
}
document.querySelector('#zoom')!.addEventListener('click',()=>{
  close=!close;
  document.querySelector('#zoom')!.textContent=close?'Whole canyon':'Close view';
  render();
});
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
