import terrainUrl from '../../output/imagegen/riverbend-footprint-2026-12-10/03-riverbend-terrain-only.png';
import cityUrl from '../../output/imagegen/riverbend-footprint-2026-12-10/02-dense-city-overlay.png';

type Point = readonly [number, number];
const canvas = document.getElementById('map') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const visible = document.getElementById('city') as HTMLInputElement;
const status = document.getElementById('status')!;
// Local image placement only; the unchanged city raster remains independent of terrain.
function drawCity(img: HTMLImageElement) {
  ctx.save();
  ctx.transform(0.5, 0, 0, 0.44, 360, 340);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}
const load = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed to load'));
    img.src = url;
  });
let terrain: HTMLImageElement, city: HTMLImageElement;
let zoom = 1,
  pan: Point = [0, 0],
  ready = false;
function render() {
  if (!ready) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#10171b';
  ctx.fillRect(0, 0, innerWidth, innerHeight);
  const fit = Math.min(innerWidth / 1448, innerHeight / 1086),
    scale = fit * zoom;
  ctx.translate(innerWidth / 2 + pan[0], innerHeight / 2 + pan[1]);
  ctx.scale(scale, scale);
  ctx.translate(-724, -543);
  ctx.drawImage(terrain, 0, 0, 1448, 1086);
  if (visible.checked) drawCity(city);
  status.textContent = `${visible.checked ? 'City layer visible' : 'Terrain only · city removed'} · ${zoom.toFixed(1)}× · Local placement study`;
}
visible.onchange = render;
window.addEventListener('resize', render);
function changeZoom(factor: number) {
  zoom = Math.max(1, Math.min(5, zoom * factor));
  render();
}
document.getElementById('plus')!.onclick = () => changeZoom(1.3);
document.getElementById('minus')!.onclick = () => changeZoom(1 / 1.3);
document.getElementById('reset')!.onclick = () => {
  zoom = 1;
  pan = [0, 0];
  render();
};
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const old = zoom;
    zoom = Math.max(
      1,
      Math.min(5, zoom * Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * 0.002)),
    );
    const r = zoom / old;
    pan = [
      e.clientX - innerWidth / 2 - (e.clientX - innerWidth / 2 - pan[0]) * r,
      e.clientY - innerHeight / 2 - (e.clientY - innerHeight / 2 - pan[1]) * r,
    ];
    render();
  },
  { passive: false },
);
let drag: { x: number; y: number; pan: Point } | null = null;
canvas.onpointerdown = (e) => {
  drag = { x: e.clientX, y: e.clientY, pan };
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('dragging');
};
canvas.onpointermove = (e) => {
  if (drag) {
    pan = [drag.pan[0] + e.clientX - drag.x, drag.pan[1] + e.clientY - drag.y];
    render();
  }
};
const stop = () => {
  drag = null;
  canvas.classList.remove('dragging');
};
canvas.onpointerup = stop;
canvas.onpointercancel = stop;
Promise.all([load(terrainUrl), load(cityUrl)])
  .then((images) => {
    terrain = images[0]!;
    city = images[1]!;
    ready = true;
    render();
  })
  .catch((error) => {
    status.textContent = String(error);
  });
