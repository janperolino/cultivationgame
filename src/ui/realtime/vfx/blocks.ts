// The VFX library's building blocks in the 3D scene (docs/vfx/library.md). Each block is one instanced draw of a real
// 3D shape, shaded by one shared set of shader pieces (the "uber shader" of shipped effects: a palette lookup, noise,
// erosion by age, a fresnel; docs/vfx/references.md): a glow (a sphere bright at its heart), a puff (a lumpy sphere lit
// by the sun and eaten by noise), a shard (a small faceted solid), a ring (a band standing round a point), an arc (a
// swept crescent), a mark (a disc on the ground) and a spark (the one card: a point stretched by its speed). Lights
// and flames are not drawn here (vfx3d.ts). What a block is given per piece: its place, turn and size (the instance
// matrix), its age (0 to 1), a seed, its palette, its strength, its shape and its speed.
import * as THREE from 'three';
import { VFX_PALETTE_IDS, VFX_PALETTES, type VfxBlock } from '../../../content/vfx.ts';

/** The palettes as linear colours, three a palette (core, body, edge), in VFX_PALETTE_IDS order. */
const PAL = VFX_PALETTE_IDS.flatMap((id) => VFX_PALETTES[id].map((hex) => new THREE.Color(hex)));

/** The time (s) and the sun's direction, shared by every block. */
export const VFX_U = {
  uTime: { value: 0 },
  uSun: { value: new THREE.Vector3(-0.62, 0.74, 0.28).normalize() },
  uPal: { value: PAL },
};

const HEAD = /* glsl */ `
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uPal[${PAL.length}];
varying vec4 vA;
varying float vB;
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
varying vec3 vW;
// the palette's colour at t: its core at 0, its body at 0.5, its edge at 1
vec3 pal(float i, float t) {
  int k = int(i + 0.5) * 3;
  t = clamp(t, 0.0, 1.0);
  return t < 0.5 ? mix(uPal[k], uPal[k + 1], t * 2.0) : mix(uPal[k + 1], uPal[k + 2], t * 2.0 - 1.0);
}
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.03) + 0.15 * noise(p * 4.1); }
`;

const VERT_HEAD = /* glsl */ `
attribute vec4 aA;
attribute float aB;
attribute vec3 aVel;
`;

/** The common vertex shader: `shape` may move `p` (the shape's own point) before it is placed. */
function vert(shape = ''): string {
  return /* glsl */ `${HEAD}${VERT_HEAD}
void main() {
  vA = aA;
  vB = aB;
  vec3 p = position;
  vec3 nrm = normal;
  ${shape}
  vP = p;
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * nrm);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
}

/** A glow: a sphere, its heart bright and its rim fading, so it has depth from any side. Additive. */
const GLOW_FRAG = /* glsl */ `${HEAD}
void main() {
  float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float u = vA.x;
  float fade = (1.0 - u) * (1.0 - u) * smoothstep(0.0, 0.04, u + 0.01);
  vec3 c = pal(vA.z, 1.0 - f);
  gl_FragColor = vec4(c * pow(f, 1.8) * fade * vA.w * 1.6, 1.0);
}`;

/** A puff: a lumpy sphere (its vertices pushed by noise), lit by the sun wrapped round it, eaten away by rising noise
 *  as it ages, its rim softened. Smoke, dust, steam; a fire's puffs glow with a strength over 1. */
const PUFF_SHAPE = /* glsl */ `
  // (two sizes of lump, so no two read as the same smooth ball)
  float lump = (noise(position * 2.2 + aA.y * 7.0) - 0.5) * 0.8 + (noise(position * 5.5 + aA.y * 3.0) - 0.5) * 0.3;
  p = position * (1.0 + lump);
`;
const PUFF_FRAG = /* glsl */ `${HEAD}
void main() {
  vec3 n = normalize(vN);
  float u = vA.x;
  float lit = clamp(dot(n, uSun) * 0.6 + 0.4, 0.0, 1.0);
  float rim = clamp(dot(n, normalize(vV)), 0.0, 1.0);
  float nz = fbm(vP * 3.0 + vec3(0.0, -uTime * 0.5, 0.0) + vA.y * 10.0);
  // (eaten by noise as it ages, from its rim in; its silhouette see-through, so a crowd of them reads as one cloud,
  // not a heap of balls: Jan's first look, 2026-12-09, was cream popcorn)
  float er = u * 1.1 - 0.2;
  float a = smoothstep(er, er + 0.2, nz * 0.7 + rim * 0.45 - 0.1);
  a *= smoothstep(0.0, 0.45, rim) * smoothstep(0.0, 0.08, u);
  // (lit in the palette's body, shaded toward its edge: its core, the near white, is for a fire's glow)
  vec3 c = pal(vA.z, clamp(mix(0.3, 0.95, 1.0 - lit) + u * 0.2, 0.0, 1.0)) * vA.w;
  gl_FragColor = vec4(c, a * 0.8);
}`;

/** A shard: a faceted solid, each face lit by the sun (a hard light and a soft one), its edges catching a rim. */
const SHARD_FRAG = /* glsl */ `${HEAD}
void main() {
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  if (dot(n, vV) < 0.0) n = -n;
  float lit = clamp(dot(n, uSun), 0.0, 1.0);
  float rim = pow(1.0 - clamp(dot(n, normalize(vV)), 0.0, 1.0), 3.0);
  vec3 c = mix(pal(vA.z, 0.95), pal(vA.z, 0.35), lit) + pal(vA.z, 0.0) * rim * 0.6;
  gl_FragColor = vec4(c * vA.w, 1.0);
}`;

/** A ring: an open band standing round its middle (a cylinder's wall, 1 across and 1 tall, centred), brightest at its
 *  middle height, broken by noise scrolling round it and eaten as it ages. Additive. */
const RING_FRAG = /* glsl */ `${HEAD}
void main() {
  float u = vA.x;
  float v = vP.y + 0.5;
  float ang = atan(vP.z, vP.x);
  float n = noise(vec3(ang * 4.0 + vA.y * 20.0, v * 2.0 - uTime * 1.6, vA.y * 9.0));
  // (clamped: at the band's very edge sin went a hair below 0, its pow was NaN, and a NaN added into the float picture
  // drew black specks round the ring)
  float band = pow(max(sin(3.14159 * clamp(v, 0.0, 1.0)), 0.0), 1.4);
  float a = band * smoothstep(u - 0.15, u + 0.25, n) * (1.0 - u * u);
  vec3 c = pal(vA.z, clamp(abs(v - 0.5) * 1.4 + u * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(c * a * vA.w * 1.5, 1.0);
}`;

/** An arc: a crescent swept through `aB` radians round its middle (its own +x), widest halfway along and tapering to
 *  its horns, bowed a little out of its plane. Its head runs along it over the first half of its life, bright, and its
 *  tail eats it from behind; its outer edge is its razor. Additive. */
const ARC_SHAPE = /* glsl */ `
  float s = position.x;
  float w = position.y;
  float a = (s - 0.5) * aB;
  float width = 0.24 * pow(sin(3.14159 * s), 0.7);
  float r = 1.0 + w * width;
  p = vec3(cos(a) * r, (1.0 - w * w) * 0.06 * sin(3.14159 * s), sin(a) * r);
  nrm = vec3(0.0, 1.0, 0.0);
`;
const ARC_FRAG = /* glsl */ `${HEAD}
varying vec2 vSW;
void main() {
  float u = vA.x;
  float s = vSW.x;
  float w = vSW.y;
  float head = smoothstep(0.0, 0.5, u) * 1.12;
  float tail = smoothstep(0.2, 1.0, u) * 1.06;
  float inside = smoothstep(tail, tail + 0.06, s) * (1.0 - smoothstep(head - 0.03, head, s));
  float hot = smoothstep(head - 0.4, head, s);
  float n = noise(vec3(s * 18.0 - uTime * 3.0, w * 2.0, vA.y * 11.0));
  float a = inside * (0.3 + 0.7 * hot) * mix(0.35, 1.0, smoothstep(-1.0, 0.85, w)) * (0.75 + 0.5 * n);
  vec3 c = pal(vA.z, 1.0 - hot * smoothstep(0.0, 0.9, w + 0.6));
  gl_FragColor = vec4(c * a * vA.w * 1.5, 1.0);
}`;

/** A spark: the one card, a point stretched along its speed on the screen (`aB` the stretch a metre a second). */
const SPARK_VERT = /* glsl */ `${HEAD}${VERT_HEAD}
varying vec2 vUv;
void main() {
  vA = aA;
  vB = aB;
  vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float s = length(instanceMatrix[0].xyz);
  vec4 cc = viewMatrix * vec4(c, 1.0);
  vec2 d = (viewMatrix * vec4(aVel, 0.0)).xy;
  float sp = length(d);
  vec2 dir = sp > 1e-4 ? d / sp : vec2(1.0, 0.0);
  vec2 side = vec2(-dir.y, dir.x);
  float len = s + sp * aB;
  cc.xy += dir * position.x * len + side * position.y * s;
  vUv = vec2(position.x, position.y);
  vN = vec3(0.0, 0.0, 1.0);
  vV = vN;
  vP = position;
  vW = c;
  gl_Position = projectionMatrix * cc;
}`;
const SPARK_FRAG = /* glsl */ `${HEAD}
varying vec2 vUv;
void main() {
  float u = vA.x;
  float a = (1.0 - smoothstep(0.1, 0.5, abs(vUv.y))) * (1.0 - smoothstep(0.25, 0.5, abs(vUv.x)));
  float flick = 0.75 + 0.25 * sin(uTime * 40.0 + vA.y * 60.0);
  vec3 c = pal(vA.z, u * 0.9);
  gl_FragColor = vec4(c * a * (1.0 - u * u) * flick * vA.w * 2.0, 1.0);
}`;

/** A mark: a disc laid on the ground, its edge ragged by noise, a hot heart cooling over the first third of its life
 *  (a scorch's embers), then the whole fading at its end. */
const MARK_FRAG = /* glsl */ `${HEAD}
void main() {
  float u = vA.x;
  vec2 q = vP.xz * 2.0;
  float r = length(q);
  float n = fbm(vec3(q * 2.5, vA.y * 10.0));
  // (a soft wide falloff: a hard-edged one read as a black hole in the ground)
  float body = 1.0 - smoothstep(0.2, 0.95, r + (n - 0.5) * 0.5);
  float hot = (1.0 - smoothstep(0.0, 0.35, u)) * (1.0 - smoothstep(0.0, 0.55, r + (n - 0.5) * 0.35));
  vec3 c = mix(pal(vA.z, 0.85 - n * 0.3), pal(vA.z, 0.0) * 2.2, hot);
  float a = body * (1.0 - smoothstep(0.7, 1.0, u)) * smoothstep(0.0, 0.03, u) * 0.7;
  gl_FragColor = vec4(c, a);
}`;

/** A shard's shape: a stretched, slightly crooked octahedron, 1 tall. */
function shardGeometry(): THREE.BufferGeometry {
  const g = new THREE.OctahedronGeometry(0.5, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setXYZ(i, p.getX(i) * 0.45 + y * 0.08, y * 1.0, p.getZ(i) * 0.32);
  }
  g.computeVertexNormals();
  return g;
}

/** An arc's strip: s along it (0 to 1), w across it (−1 inner, 1 outer); the vertex shader bends it. */
function arcGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 2, 48, 4);
  g.translate(0.5, 0, 0);
  return g;
}

interface BlockDef {
  geo: () => THREE.BufferGeometry;
  vert: string;
  frag: string;
  blend: 'add' | 'alpha' | 'solid';
  cap: number;
  side?: THREE.Side;
  /** Drawn after the rest (sparks over glows over puffs). */
  order: number;
}

/** The drawn blocks. */
export type DrawnBlock = Exclude<VfxBlock, 'light' | 'flame' | 'beat'>;

const ARC_VERT = vert(ARC_SHAPE).replace('varying vec3 vW;', 'varying vec3 vW;\nvarying vec2 vSW;').replace('vA = aA;', 'vA = aA;\n  vSW = position.xy;');

const DEFS: Record<DrawnBlock, BlockDef> = {
  mark: {
    geo: () => new THREE.CircleGeometry(0.5, 40).rotateX(-Math.PI / 2),
    vert: vert(),
    frag: MARK_FRAG,
    blend: 'alpha',
    cap: 96,
    order: 1,
  },
  shard: { geo: shardGeometry, vert: vert(), frag: SHARD_FRAG, blend: 'solid', cap: 800, order: 2 },
  puff: {
    geo: () => new THREE.IcosahedronGeometry(0.5, 2),
    vert: vert(PUFF_SHAPE),
    frag: PUFF_FRAG,
    blend: 'alpha',
    cap: 600,
    order: 3,
  },
  ring: {
    geo: () => new THREE.CylinderGeometry(1, 1, 1, 64, 1, true),
    vert: vert(),
    frag: RING_FRAG,
    blend: 'add',
    cap: 96,
    side: THREE.DoubleSide,
    order: 4,
  },
  arc: { geo: arcGeometry, vert: ARC_VERT, frag: ARC_FRAG, blend: 'add', cap: 96, side: THREE.DoubleSide, order: 5 },
  glow: {
    geo: () => new THREE.IcosahedronGeometry(0.5, 3),
    vert: vert(),
    frag: GLOW_FRAG,
    blend: 'add',
    cap: 200,
    order: 6,
  },
  spark: {
    geo: () => new THREE.PlaneGeometry(1, 1),
    vert: SPARK_VERT,
    frag: SPARK_FRAG,
    blend: 'add',
    cap: 2000,
    order: 7,
  },
};

export const DRAWN_BLOCKS = Object.keys(DEFS) as DrawnBlock[];

/** One block's pieces this frame: one instanced draw. */
export class BlockDraw {
  readonly mesh: THREE.InstancedMesh;
  private readonly a: THREE.InstancedBufferAttribute;
  private readonly b: THREE.InstancedBufferAttribute;
  private readonly vel: THREE.InstancedBufferAttribute;
  readonly cap: number;

  constructor(kind: DrawnBlock) {
    const d = DEFS[kind];
    this.cap = d.cap;
    const geo = d.geo();
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(d.cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(d.cap), 1).setUsage(THREE.DynamicDrawUsage);
    this.vel = new THREE.InstancedBufferAttribute(new Float32Array(d.cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aA', this.a);
    geo.setAttribute('aB', this.b);
    geo.setAttribute('aVel', this.vel);
    const mat = new THREE.ShaderMaterial({
      uniforms: VFX_U,
      vertexShader: d.vert,
      fragmentShader: d.frag,
      transparent: d.blend !== 'solid',
      depthWrite: d.blend === 'solid',
      side: d.side ?? THREE.FrontSide,
      ...(d.blend === 'add' ? { blending: THREE.AdditiveBlending } : {}),
      ...(kind === 'mark' ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, d.cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10 + d.order;
    this.mesh.count = 0;
  }

  begin() {
    this.mesh.count = 0;
  }

  /** A piece: its matrix, age (0 to 1), seed, palette index, strength, shape, and speed (for a spark's stretch). */
  add(m: THREE.Matrix4, age: number, seed: number, pal: number, strength: number, shape: number, vx: number, vy: number, vz: number) {
    const i = this.mesh.count;
    if (i >= this.cap) return;
    this.mesh.count = i + 1;
    this.mesh.setMatrixAt(i, m);
    this.a.setXYZW(i, age, seed, pal, strength);
    this.b.setX(i, shape);
    this.vel.setXYZ(i, vx, vy, vz);
  }

  end() {
    const n = this.mesh.count;
    this.mesh.visible = n > 0;
    if (!n) return;
    for (const [attr, size] of [
      [this.mesh.instanceMatrix, 16],
      [this.a, 4],
      [this.b, 1],
      [this.vel, 3],
    ] as const) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, n * size);
      attr.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
