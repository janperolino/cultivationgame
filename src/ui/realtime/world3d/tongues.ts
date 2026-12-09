// R5.11, fire as real 3D flame meshes (Jan, of every fire so far: "Why is our fire like 2d all the time"; they were
// all pictures on cards turned to the eye; his pick: 3D flame meshes). Each flame piece is a tongue of geometry, a
// tapered, twisted shape with a rounded foot, standing in the scene at its true place and height, turning and leaning
// as it rises, shaded across its form so it has volume, writing depth so figures and rock sort with it. One instanced
// draw for all of them. Its colour by its age, from a pale yellow heart to orange to a deep red; its own light.
import * as THREE from 'three';
import { UPRIGHT } from './upright.ts';

/** A flame tongue, 1 m tall and about 0.5 m across at its widest, its foot at the origin: a twisted, tapered spindle. */
function tongueGeometry(): THREE.BufferGeometry {
  const rings = 10;
  const sides = 14;
  const pos: number[] = [];
  const idx: number[] = [];
  // the foot's centre, then the rings up the tongue, then the tip
  pos.push(0, 0, 0);
  for (let r = 1; r <= rings; r++) {
    const t = r / (rings + 1);
    // (a round foot, widest a quarter of the way up, easing to a rounded tip that never comes to a point)
    const radius = 0.34 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 2.0) * 0.5), 0.5) * Math.pow(1 - t * 0.92, 0.9);
    const twist = t * 1.1;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + twist;
      pos.push(Math.cos(a) * radius, t, Math.sin(a) * radius);
    }
  }
  pos.push(0.03, 0.97, 0);
  const ring = (r: number, k: number) => 1 + (r - 1) * sides + (k % sides);
  for (let k = 0; k < sides; k++) idx.push(0, ring(1, k + 1), ring(1, k));
  for (let r = 1; r < rings; r++)
    for (let k = 0; k < sides; k++) {
      idx.push(ring(r, k), ring(r, k + 1), ring(r + 1, k));
      idx.push(ring(r, k + 1), ring(r + 1, k + 1), ring(r + 1, k));
    }
  const tip = pos.length / 3 - 1;
  for (let k = 0; k < sides; k++) idx.push(ring(rings, k), ring(rings, k + 1), tip);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const VERT = /* glsl */ `
attribute float aAge;
varying float vAge;
varying vec3 vN;
varying vec3 vV;
varying float vY;
void main() {
  vAge = aAge;
  vY = position.y;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `
varying float vAge;
varying vec3 vN;
varying vec3 vV;
varying float vY;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  float u = vAge;
  vec3 c = mix(vec3(1.0, 0.9, 0.55), vec3(1.0, 0.62, 0.16), smoothstep(0.0, 0.4, u));
  c = mix(c, vec3(0.9, 0.28, 0.06), smoothstep(0.4, 0.95, u));
  // its form: what faces the eye is the hot heart, its turned edges cooler and darker, its top cooler than its foot
  float facing = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  c = mix(c * vec3(0.85, 0.5, 0.35), c, smoothstep(0.05, 0.7, facing));
  c = mix(c, c * vec3(0.9, 0.6, 0.45), smoothstep(0.4, 1.0, vY) * 0.6);
  c += vec3(1.0, 0.85, 0.5) * pow(facing, 6.0) * (1.0 - u) * 0.35;
  gl_FragColor = vec4(lin(c) * 1.15, 1.0);
}`;

/** The flame tongues, laid each frame from the fire's pieces. */
export class Tongues {
  readonly mesh: THREE.InstancedMesh;
  private readonly age: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly lean = new THREE.Quaternion();
  private readonly x = new THREE.Vector3(1, 0, 0);
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(cap: number) {
    const geo = tongueGeometry();
    this.age = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAge', this.age);
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG });
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** Starts a frame's tongues. */
  begin() {
    this.mesh.count = 0;
  }

  /** A tongue standing at (x, h + lift, y), `size` metres tall, turned and leaning by `seed` and the time `t`. */
  add(x: number, h: number, y: number, lift: number, size: number, seed: number, age: number, t: number) {
    const i = this.mesh.count;
    if (i >= this.mesh.instanceMatrix.count) return;
    this.mesh.count = i + 1;
    const lean = 0.22 * Math.sin(t * 3.1 + seed * 17);
    this.e.set(lean, seed * 6.283 + t * (0.6 + seed), 0.22 * Math.cos(t * 2.7 + seed * 11));
    this.q.setFromEuler(this.e);
    // (leaning back toward the eye by the figures' own angle, as everything upright here does, so the camera nearly
    // overhead sees a flame's height and not only its top)
    this.lean.setFromAxisAngle(this.x, UPRIGHT.value);
    this.q.premultiply(this.lean);
    this.p.set(x, h + lift, y);
    this.s.set(size * 0.75, size, size * 0.75);
    this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
    this.age.setX(i, age);
  }

  /** Sends the frame's tongues. */
  end() {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.age.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
