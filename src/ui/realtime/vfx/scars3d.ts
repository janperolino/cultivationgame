// The scars a fight leaves on the ground (a blow or a fall struck into it: the rules' 'scar' event), in the 3D scene
// (Jan, 2026-12-09: "Include like the cracks on the ground and whatever else needs to be moved over from 2d to 3d").
// The 2D layer painted each one flat with Pixi (groundView.ts scarMark: a dark burn and three or four tapered cracks),
// lifted by hand to sit on the drawn ground. Here it is a decal the way shipped games lay one on terrain: the same
// recipe painted once into a few variants, each scar a small patch of mesh draped over the ground's heights, turned
// and sized by its seed, laid just over the ground and drawn after it.
import * as THREE from 'three';
import { hashSeed, mulberry32 } from '../../../core/rng.ts';

/** Variants on the atlas, its side in cells, a cell's pixels, a patch's quads a side, and scars kept at most. */
const SCAR = { variants: 16, side: 4, cell: 256, grid: 8, max: 160 };
/** A cell's half-width over the scar's radius: its cracks reach 1.6 r from the middle. */
const REACH = 1.7;

const VERT = /* glsl */ `
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;
const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(uMap, vUv);
  if (t.a < 0.004) discard;
  gl_FragColor = vec4(pow(t.rgb, vec3(2.2)), t.a);
}`;

/** The variants, painted as groundView.ts scarMark paints a scar, with soft edges. */
function paint(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SCAR.side * SCAR.cell;
  const g = c.getContext('2d')!;
  for (let v = 0; v < SCAR.variants; v++) {
    const rnd = mulberry32(hashSeed(`scar3d/${v}`));
    const s = SCAR.cell;
    const ox = (v % SCAR.side) * s;
    const oy = Math.floor(v / SCAR.side) * s;
    // a unit of the scar's radius, in pixels
    const R = s / 2 / REACH;
    const cx = ox + s / 2;
    const cy = oy + s / 2;
    g.save();
    g.beginPath();
    g.rect(ox, oy, s, s);
    g.clip();
    // the burn: three dark rings stacked, soft at their edges
    for (const [k, a] of [
      [1, 0.1],
      [0.7, 0.12],
      [0.4, 0.14],
    ] as const) {
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * k);
      gr.addColorStop(0, `rgba(12,9,6,${a})`);
      gr.addColorStop(0.75, `rgba(12,9,6,${a})`);
      gr.addColorStop(1, 'rgba(12,9,6,0)');
      g.fillStyle = gr;
      g.fillRect(ox, oy, s, s);
    }
    // the cracks: arms out from near the middle, wandering, thick at the root and thinning to a point
    g.fillStyle = 'rgba(18,14,10,0.5)';
    const arms = 3 + Math.floor(rnd() * 2);
    const turn = rnd() * Math.PI * 2;
    for (let i = 0; i < arms; i++) {
      let a = turn + (i / arms) * Math.PI * 2 + (rnd() - 0.5) * 0.7;
      let px = cx + Math.cos(a) * R * 0.3;
      let py = cy + Math.sin(a) * R * 0.3;
      const pts = [px, py];
      const segs = 6;
      const long = R * (0.7 + rnd() * 0.6);
      for (let q = 0; q < segs; q++) {
        a += (rnd() - 0.5) * 0.55;
        px += (Math.cos(a) * long) / segs;
        py += (Math.sin(a) * long) / segs;
        pts.push(px, py);
      }
      const wide = R * 0.13;
      const n = pts.length / 2;
      const left: number[] = [];
      const right: number[] = [];
      for (let k = 0; k < n; k++) {
        const x = pts[k * 2]!;
        const y = pts[k * 2 + 1]!;
        const k0 = Math.max(0, k - 1);
        const k1 = Math.min(n - 1, k + 1);
        const dx = pts[k1 * 2]! - pts[k0 * 2]!;
        const dy = pts[k1 * 2 + 1]! - pts[k0 * 2 + 1]!;
        const l = Math.hypot(dx, dy) || 1;
        const along = k / (n - 1);
        const w = (wide / 2) * Math.min(1, 0.4 + along * 2.4) * (1 - along) ** 0.7;
        left.push(x - (dy / l) * w, y + (dx / l) * w);
        right.unshift(x + (dy / l) * w, y - (dx / l) * w);
      }
      const all = [...left, ...right];
      g.beginPath();
      g.moveTo(all[0]!, all[1]!);
      for (let k = 2; k < all.length; k += 2) g.lineTo(all[k]!, all[k + 1]!);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
  return c;
}

/** The scars on the ground: one mesh, a draped patch per scar; the oldest is laid over once there are too many. */
export class Scars3d {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly uv: THREE.BufferAttribute;
  private n = 0;

  constructor() {
    const per = (SCAR.grid + 1) ** 2;
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(SCAR.max * per * 3), 3);
    this.uv = new THREE.BufferAttribute(new Float32Array(SCAR.max * per * 2), 2);
    const index = new Uint32Array(SCAR.max * SCAR.grid * SCAR.grid * 6);
    let k = 0;
    for (let s = 0; s < SCAR.max; s++)
      for (let j = 0; j < SCAR.grid; j++)
        for (let i = 0; i < SCAR.grid; i++) {
          const a = s * per + j * (SCAR.grid + 1) + i;
          const b = a + 1;
          const c = a + SCAR.grid + 1;
          const d = c + 1;
          index.set([a, c, b, b, c, d], k);
          k += 6;
        }
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aUv', this.uv);
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.setDrawRange(0, 0);
    const map = new THREE.CanvasTexture(paint());
    map.colorSpace = THREE.NoColorSpace;
    // (the cells counted down from the canvas' top)
    map.flipY = false;
    map.anisotropy = 4;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uMap: { value: map } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  /** A scar at (x, y) m, radius r, `seed` picking its variant and turn; `height` the ground's at a point. */
  add(x: number, y: number, r: number, seed: number, height: (x: number, y: number) => number) {
    const rnd = mulberry32(hashSeed(`scar3d/at/${seed}`));
    const slot = this.n % SCAR.max;
    this.n++;
    const v = Math.floor(rnd() * SCAR.variants);
    const turn = rnd() * Math.PI * 2;
    const cs = Math.cos(turn);
    const sn = Math.sin(turn);
    const half = r * REACH;
    const u0 = (v % SCAR.side) / SCAR.side;
    const v0 = Math.floor(v / SCAR.side) / SCAR.side;
    const cellUv = 1 / SCAR.side;
    const per = (SCAR.grid + 1) ** 2;
    const P = this.pos.array as Float32Array;
    const T = this.uv.array as Float32Array;
    for (let j = 0; j <= SCAR.grid; j++)
      for (let i = 0; i <= SCAR.grid; i++) {
        const o = slot * per + j * (SCAR.grid + 1) + i;
        const lx = (i / SCAR.grid) * 2 - 1;
        const ly = (j / SCAR.grid) * 2 - 1;
        const px = x + (lx * cs - ly * sn) * half;
        const py = y + (lx * sn + ly * cs) * half;
        P[o * 3] = px;
        P[o * 3 + 1] = height(px, py) + 0.03;
        P[o * 3 + 2] = py;
        T[o * 2] = u0 + (i / SCAR.grid) * cellUv;
        T[o * 2 + 1] = v0 + (j / SCAR.grid) * cellUv;
      }
    for (const [b, k] of [
      [this.pos, 3],
      [this.uv, 2],
    ] as const) {
      b.needsUpdate = true;
      b.clearUpdateRanges();
      b.addUpdateRange(slot * per * k, per * k);
    }
    this.mesh.geometry.setDrawRange(0, Math.min(this.n, SCAR.max) * SCAR.grid * SCAR.grid * 6);
  }

  clear() {
    this.n = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  dispose() {
    this.mesh.geometry.dispose();
    const m = this.mesh.material as THREE.ShaderMaterial;
    (m.uniforms.uMap!.value as THREE.Texture).dispose();
    m.dispose();
  }
}
