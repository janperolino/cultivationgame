// The real-time fight's effect particles (plan.md, R0): a fixed pool of PixiJS particles over one
// texture atlas drawn at start, soft additive light as in the mod's Studio (no flat cel fills).
// Nothing is created per frame: emitting takes the oldest free slot, and a slot's numbers live in
// typed arrays. Sizes and speeds are in metres, the world container's units.
import { Particle, ParticleContainer, Rectangle, Texture, TextureSource } from 'pixi.js';

/** The atlas's frames: a name, then its cell on a 512 × 512 canvas. */
const FRAMES = {
  dot: [0, 0, 64, 64],
  core: [64, 0, 64, 64],
  star: [128, 0, 64, 64],
  puff: [192, 0, 64, 64],
  flame: [256, 0, 32, 64],
  drop: [288, 0, 16, 32],
  chip: [304, 0, 16, 16],
  ring: [0, 64, 128, 128],
  rune: [128, 64, 128, 128],
  crescent: [256, 64, 128, 128],
  streak: [0, 192, 128, 16],
  shard: [128, 192, 64, 24],
  sigil: [384, 64, 64, 64],
} as const;
export type FxTex = keyof typeof FRAMES;
const TEX_NAMES = Object.keys(FRAMES) as FxTex[];

function drawAtlas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  const cell = (name: FxTex, draw: (w: number, h: number) => void) => {
    const [x, y, w, h] = FRAMES[name];
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    draw(w, h);
    g.restore();
  };
  const radial = (cx: number, cy: number, r: number, stops: [number, string][]) => {
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    for (const [k, col] of stops) grad.addColorStop(k, col);
    g.fillStyle = grad;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
  };
  cell('dot', () =>
    radial(32, 32, 32, [
      [0, 'rgba(255,255,255,1)'],
      [0.25, 'rgba(255,255,255,0.55)'],
      [0.6, 'rgba(255,255,255,0.12)'],
      [1, 'rgba(255,255,255,0)'],
    ]),
  );
  cell('core', () =>
    radial(32, 32, 32, [
      [0, 'rgba(255,255,255,1)'],
      [0.18, 'rgba(255,255,255,0.95)'],
      [0.35, 'rgba(255,255,255,0.3)'],
      [1, 'rgba(255,255,255,0)'],
    ]),
  );
  cell('star', () => {
    radial(32, 32, 10, [
      [0, 'rgba(255,255,255,1)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [w, h] of [
      [30, 2],
      [2, 30],
    ]) {
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(32, 32, w!, h!, 0, 0, Math.PI * 2);
      g.fill();
    }
  });
  cell('puff', () => {
    // A soft lumpy cloud: overlapping blurred blobs.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      radial(32 + Math.cos(a) * 9, 32 + Math.sin(a) * 9, 18, [
        [0, 'rgba(255,255,255,0.35)'],
        [1, 'rgba(255,255,255,0)'],
      ]);
    }
    radial(32, 32, 22, [
      [0, 'rgba(255,255,255,0.5)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
  });
  cell('flame', (w, h) => {
    const grad = g.createRadialGradient(w / 2, h * 0.7, 0, w / 2, h * 0.7, h * 0.6);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(w / 2, 2);
    g.quadraticCurveTo(w, h * 0.65, w / 2, h - 2);
    g.quadraticCurveTo(0, h * 0.65, w / 2, 2);
    g.fill();
  });
  cell('drop', (w, h) => {
    const grad = g.createRadialGradient(w / 2, h * 0.65, 0, w / 2, h * 0.65, h * 0.5);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(w / 2, h / 2, w * 0.35, h * 0.48, 0, 0, Math.PI * 2);
    g.fill();
  });
  cell('chip', () => {
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.moveTo(3, 5);
    g.lineTo(12, 2);
    g.lineTo(14, 11);
    g.lineTo(6, 14);
    g.closePath();
    g.fill();
  });
  cell('ring', () => {
    for (const [w, a] of [
      [10, 0.12],
      [5, 0.35],
      [2, 0.9],
    ] as const) {
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.lineWidth = w;
      g.beginPath();
      g.arc(64, 64, 56, 0, Math.PI * 2);
      g.stroke();
    }
  });
  cell('rune', () => {
    // Two rune rings and a seal, the shape of the mod's renderCircle.
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 2;
    for (const r of [58, 46]) {
      g.beginPath();
      g.arc(64, 64, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const l = i % 3 === 0 ? 8 : 4;
      g.beginPath();
      g.moveTo(64 + Math.cos(a) * 47, 64 + Math.sin(a) * 47);
      g.lineTo(64 + Math.cos(a) * (47 + l), 64 + Math.sin(a) * (47 + l));
      g.stroke();
    }
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2 * 2;
      const x = 64 + Math.cos(a) * 34;
      const y = 64 + Math.sin(a) * 34;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    radial(64, 64, 30, [
      [0, 'rgba(255,255,255,0.3)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
  });
  cell('crescent', () => {
    // The convex side faces +x (toward the foe): an outer arc minus an inner one, soft at the tips.
    g.save();
    g.filter = 'blur(1.5px)';
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.8)');
    grad.addColorStop(0.5, 'rgba(255,255,255,1)');
    grad.addColorStop(0.75, 'rgba(255,255,255,0.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(20, 64, 100, -0.62, 0.62);
    g.arc(-6, 64, 104, 0.58, -0.58, true);
    g.closePath();
    g.fill();
    g.restore();
  });
  cell('streak', (w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.8, 'rgba(255,255,255,0.7)');
    grad.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(w / 2, h / 2, w / 2, h / 2 - 2, 0, 0, Math.PI * 2);
    g.fill();
  });
  cell('shard', (w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(2, h / 2);
    g.lineTo(w * 0.35, 3);
    g.lineTo(w - 1, h / 2);
    g.lineTo(w * 0.35, h - 3);
    g.closePath();
    g.fill();
  });
  cell('sigil', () => {
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(32, 32, 22, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(32, 14);
    g.lineTo(32, 50);
    g.moveTo(18, 26);
    g.lineTo(46, 38);
    g.moveTo(46, 26);
    g.lineTo(18, 38);
    g.stroke();
  });
  return c;
}

export interface FxAtlas {
  source: TextureSource;
  tex: Record<FxTex, Texture>;
}

export function makeAtlas(): FxAtlas {
  const source = TextureSource.from(drawAtlas());
  const tex = {} as Record<FxTex, Texture>;
  for (const name of TEX_NAMES) {
    const [x, y, w, h] = FRAMES[name];
    tex[name] = new Texture({ source, frame: new Rectangle(x, y, w, h) });
  }
  return { source, tex };
}

/** Flags on a slot. */
export const ALIGN = 1; // turn to face its velocity
export const GROW_OUT = 2; // grow by outCubic (rings rolling out and slowing)

/** A pool of particles in one container; `emit` hands back a cursor to set the slot's numbers. */
export class FxPool {
  readonly container: ParticleContainer;
  private readonly parts: Particle[] = [];
  private readonly n: number;
  private next = 0;
  live = 0;
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly drag: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly s0: Float32Array;
  private readonly s1: Float32Array;
  private readonly a: Float32Array;
  private readonly fadeIn: Float32Array;
  private readonly rot: Float32Array;
  private readonly spin: Float32Array;
  private readonly aspect: Float32Array;
  private readonly c0: Uint32Array;
  private readonly c1: Uint32Array;
  private readonly flags: Uint8Array;
  private readonly texW: Float32Array;
  private i = 0;

  constructor(
    private readonly atlas: FxAtlas,
    size: number,
    blend: 'add' | 'normal',
  ) {
    this.n = size;
    this.container = new ParticleContainer({
      dynamicProperties: { position: true, rotation: true, color: true, vertex: true, uvs: true },
    });
    this.container.blendMode = blend;
    const f = () => new Float32Array(size);
    this.x = f();
    this.y = f();
    this.vx = f();
    this.vy = f();
    this.drag = f();
    this.age = f();
    this.life = f();
    this.s0 = f();
    this.s1 = f();
    this.a = f();
    this.fadeIn = f();
    this.rot = f();
    this.spin = f();
    this.aspect = f();
    this.texW = f();
    this.c0 = new Uint32Array(size);
    this.c1 = new Uint32Array(size);
    this.flags = new Uint8Array(size);
    for (let k = 0; k < size; k++) {
      const p = new Particle({
        texture: atlas.tex.dot,
        anchorX: 0.5,
        anchorY: 0.5,
        scaleX: 0,
        scaleY: 0,
        alpha: 0,
      });
      this.parts.push(p);
      this.container.addParticle(p);
    }
  }

  /** Takes a slot (the next free, or the oldest if all are busy) and resets it. */
  emit(tex: FxTex, x: number, y: number): this {
    let k = this.next;
    for (let tries = 0; tries < 64; tries++) {
      if (this.age[k]! >= this.life[k]!) break;
      k = (k + 1) % this.n;
    }
    this.next = (k + 1) % this.n;
    this.i = k;
    const frame = this.atlas.tex[tex];
    this.parts[k]!.texture = frame;
    this.texW[k] = frame.frame.width;
    this.x[k] = x;
    this.y[k] = y;
    this.vx[k] = 0;
    this.vy[k] = 0;
    this.drag[k] = 0;
    this.age[k] = 0;
    this.life[k] = 0.3;
    this.s0[k] = 1;
    this.s1[k] = 1;
    this.a[k] = 1;
    this.fadeIn[k] = 0;
    this.rot[k] = 0;
    this.spin[k] = 0;
    this.aspect[k] = 1;
    this.c0[k] = 0xffffff;
    this.c1[k] = 0xffffff;
    this.flags[k] = 0;
    return this;
  }
  vel(vx: number, vy: number, drag = 0): this {
    this.vx[this.i] = vx;
    this.vy[this.i] = vy;
    this.drag[this.i] = drag;
    return this;
  }
  /** Seconds it lives; `fadeIn` is the share of its life spent rising (nothing appears at once). */
  last(seconds: number, fadeIn = 0.08): this {
    this.life[this.i] = seconds;
    this.fadeIn[this.i] = fadeIn;
    return this;
  }
  /** Metres across, at birth and at death. */
  size(from: number, to = from): this {
    this.s0[this.i] = from;
    this.s1[this.i] = to;
    return this;
  }
  alpha(a: number): this {
    this.a[this.i] = a;
    return this;
  }
  color(from: number, to = from): this {
    this.c0[this.i] = from;
    this.c1[this.i] = to;
    return this;
  }
  turn(rot: number, spin = 0): this {
    this.rot[this.i] = rot;
    this.spin[this.i] = spin;
    return this;
  }
  /** Length over width: >1 stretches along its rotation. */
  stretch(k: number): this {
    this.aspect[this.i] = k;
    return this;
  }
  flag(f: number): this {
    this.flags[this.i] = this.flags[this.i]! | f;
    return this;
  }

  update(dt: number) {
    let live = 0;
    for (let k = 0; k < this.n; k++) {
      const p = this.parts[k]!;
      const life = this.life[k]!;
      let age = this.age[k]!;
      if (age >= life) {
        if (p.alpha !== 0) {
          p.alpha = 0;
          p.scaleX = 0;
          p.scaleY = 0;
        }
        continue;
      }
      live++;
      age += dt;
      this.age[k] = age;
      const u = Math.min(1, age / life);
      const drag = this.drag[k]!;
      if (drag > 0) {
        const d = Math.exp(-drag * dt);
        this.vx[k]! *= d;
        this.vy[k]! *= d;
      }
      const x = (this.x[k]! += this.vx[k]! * dt);
      const y = (this.y[k]! += this.vy[k]! * dt);
      const flags = this.flags[k]!;
      const g = flags & GROW_OUT ? 1 - (1 - u) ** 3 : u;
      const s = this.s0[k]! + (this.s1[k]! - this.s0[k]!) * g;
      const fi = this.fadeIn[k]!;
      const rise = fi > 0 && u < fi ? u / fi : 1;
      const fall = fi > 0 && u < fi ? 1 : (1 - (u - fi) / (1 - fi)) ** 1.4;
      p.x = x;
      p.y = y;
      const tw = this.texW[k]!;
      p.scaleX = (s * this.aspect[k]!) / tw;
      p.scaleY = s / tw;
      if (flags & ALIGN) p.rotation = Math.atan2(this.vy[k]!, this.vx[k]!);
      else p.rotation = this.rot[k]! += this.spin[k]! * dt;
      p.alpha = this.a[k]! * rise * fall;
      const c0 = this.c0[k]!;
      const c1 = this.c1[k]!;
      p.tint = c0 === c1 ? c0 : mix(c0, c1, u);
    }
    this.live = live;
  }

  clear() {
    this.life.fill(0);
    this.age.fill(1);
  }
}

export function mix(a: number, b: number, t: number): number {
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t;
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t;
  const bl = (a & 255) + ((b & 255) - (a & 255)) * t;
  return ((r & 255) << 16) | ((g & 255) << 8) | (bl & 255);
}
