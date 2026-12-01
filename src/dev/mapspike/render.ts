// The busy-map spike's drawing (plan.md, RS): PixiJS 8 reading the groups straight out of the
// shared arrays. The same class runs in the render worker (on an OffscreenCanvas) or on the main
// thread. One ParticleContainer holds every group, culled to the view each frame; places, the
// zone and meeting flashes go on a screen-space layer redrawn each frame.
import {
  Application,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Text,
  type Texture,
} from 'pixi.js';
import { F, RING, RING_W, Samples, posX, posY, type Spike } from './sim.ts';
import { KINDS } from './world.ts';

export const STAGE_W = 1920;
export const STAGE_H = 1080;
const ICON_PX = 9;

export class SpikeRenderer {
  private app = new Application();
  private worldLayer = new Container();
  private overlay = new Graphics();
  private pc!: ParticleContainer;
  private particles: Particle[] = [];
  private labels: Text[] = [];
  private draws = new Samples(120);
  private frames = new Samples(120);
  private last = 0;
  private frameNo = 0;
  private stopped = false;
  private ready = false;

  constructor(private s: Spike) {}

  async init(canvas: HTMLCanvasElement | OffscreenCanvas) {
    await this.app.init({
      canvas: canvas as HTMLCanvasElement,
      width: STAGE_W,
      height: STAGE_H,
      background: 0x0a0c10,
      antialias: true,
      autoStart: false,
      sharedTicker: false,
      resolution: 1,
      preference: 'webgl',
    });
    this.ready = true;
    // Torn down while starting (React's StrictMode runs effects twice): finish the job now.
    if (this.stopped) {
      this.app.destroy({ removeView: false }, { children: true, texture: true });
      return;
    }
    const { s, app } = this;
    // The region, drawn once in world units.
    const land = new Graphics();
    for (const poly of s.world.outline) {
      land.poly(poly[0]!.flat() as number[]).fill({ color: 0x161b22 });
    }
    for (const poly of s.world.outline) {
      land.poly(poly[0]!.flat() as number[]).stroke({ color: 0x3a4658, width: 1, pixelLine: true });
    }
    this.worldLayer.addChild(land);

    const tri = new Graphics()
      .poly([16, 8, 0, 0, 3, 8, 0, 16])
      .fill({ color: 0xffffff })
      .stroke({ color: 0x000000, width: 1, alpha: 0.6 });
    const tex: Texture = app.renderer.generateTexture({ target: tri, resolution: 2 });
    this.pc = new ParticleContainer({
      dynamicProperties: { position: true, rotation: true, vertex: true, color: false, uvs: false },
    });
    for (let i = 0; i < s.n; i++) {
      this.particles.push(
        new Particle({ texture: tex, anchorX: 0.5, anchorY: 0.5, tint: KINDS[s.kind[i]!]!.color }),
      );
    }
    this.worldLayer.addChild(this.pc);
    app.stage.addChild(this.worldLayer, this.overlay);
    for (const p of s.world.places) {
      const t = new Text({
        text: p.name,
        style: { fontFamily: 'sans-serif', fontSize: 13, fill: 0xb9c2cf },
      });
      t.anchor.set(0.5, -0.6);
      this.labels.push(t);
      app.stage.addChild(t);
    }
  }

  /** Draws one frame; `ms` is the frame's clock. */
  frame(ms: number) {
    if (this.stopped) return;
    if (this.last) this.frames.push(ms - this.last);
    this.last = ms;
    const t0 = performance.now();
    const { s, f } = { s: this.s, f: this.s.f };
    const now = f[F.NOW]!;
    const hx = f[F.CAM_HX]!;
    const hy = f[F.CAM_HY]!;
    const cx = f[F.CAM_X]!;
    const cy = f[F.CAM_Y]!;
    const zoom = STAGE_W / 2 / hx;
    this.worldLayer.scale.set(zoom);
    this.worldLayer.position.set(STAGE_W / 2 - cx * zoom, STAGE_H / 2 - cy * zoom);

    // Groups: those in view, near ones where the tick left them, far ones along their leg.
    const x0 = cx - hx * 1.02;
    const x1 = cx + hx * 1.02;
    const y0 = cy - hy * 1.02;
    const y1 = cy + hy * 1.02;
    const scale = ICON_PX / 16 / zoom;
    const list = this.pc.particleChildren;
    let v = 0;
    for (let i = 0; i < s.n; i++) {
      if (!s.alive[i]) continue;
      const px = posX(s, i, now);
      const py = posY(s, i, now);
      if (px < x0 || px > x1 || py < y0 || py > y1) continue;
      const p = this.particles[i]!;
      p.x = px;
      p.y = py;
      p.scaleX = scale;
      p.scaleY = scale;
      const c = s.chase[i]!;
      p.rotation =
        s.lod[i] && c >= 0
          ? Math.atan2(s.y[c]! - py, s.x[c]! - px)
          : Math.atan2(s.ty[i]! - py, s.tx[i]! - px);
      list[v++] = p;
    }
    list.length = v;
    this.pc.update();

    // Screen-space: places, the zone of full detail, and meetings in the last half day.
    const o = this.overlay;
    o.clear();
    const sx = (x: number) => (x - cx) * zoom + STAGE_W / 2;
    const sy = (y: number) => (y - cy) * zoom + STAGE_H / 2;
    s.world.places.forEach((p, k) => {
      const X = sx(p.x);
      const Y = sy(p.y);
      const label = this.labels[k]!;
      const on = X > -50 && X < STAGE_W + 50 && Y > -50 && Y < STAGE_H + 50;
      label.visible = on && zoom > 0.02;
      if (!on) return;
      label.position.set(X, Y);
      o.circle(X, Y, p.sect ? 5 : 4).stroke({ color: p.sect ? 0x55e6e0 : 0xd9c48a, width: 1.5 });
    });
    if (f[F.LOD_ON]) {
      const zx0 = sx(f[F.ZONE_X0]!);
      const zy0 = sy(f[F.ZONE_Y0]!);
      o.rect(zx0, zy0, sx(f[F.ZONE_X1]!) - zx0, sy(f[F.ZONE_Y1]!) - zy0).stroke({
        color: 0x5a7a9a,
        width: 1,
        alpha: 0.6,
      });
    }
    for (let r = 0; r < RING; r++) {
      const b = r * RING_W;
      const age = now - s.ring[b + 2]!;
      if (age < 0 || age > 0.5 || s.ring[b + 2] === 0) continue;
      const X = sx(s.ring[b]!);
      const Y = sy(s.ring[b + 1]!);
      o.circle(X, Y, 6 + age * 40).stroke({
        color: s.ring[b + 5] ? 0xff4040 : 0xffe080,
        width: 2,
        alpha: 1 - age * 2,
      });
    }

    this.app.renderer.render(this.app.stage);
    this.draws.push(performance.now() - t0);
    if (++this.frameNo % 15 === 0) {
      const d = this.draws.stats();
      const fr = this.frames.stats();
      f[F.DRAW_MEAN] = d.mean;
      f[F.DRAW_P95] = d.p95;
      f[F.FRAME_MEAN] = fr.mean;
      f[F.FRAME_P95] = fr.p95;
      f[F.FRAME_MAX] = fr.max;
      f[F.VISIBLE] = v;
    }
  }

  destroy() {
    if (this.stopped) return;
    this.stopped = true;
    if (this.ready) this.app.destroy({ removeView: false }, { children: true, texture: true });
  }
}

/** Drives a renderer from requestAnimationFrame (in a worker too, where Chrome has it). */
export function runFrames(r: SpikeRenderer): () => void {
  let live = true;
  const raf: (cb: (t: number) => void) => unknown =
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb) => setTimeout(() => cb(performance.now()), 16);
  const loop = (t: number) => {
    if (!live) return;
    r.frame(t);
    raf(loop);
  };
  raf(loop);
  return () => {
    live = false;
  };
}
