// R5.7, the rock drawn (rockGround.ts builds it): three.js renders the mesh under the fight's camera into pictures
// the ground wears, baked rather than drawn live (Jan's pick: the rock doesn't move, so it costs nothing a frame and
// the figures' own three.js layer is left alone). Baked again when the view's lean changes or rock breaks, a piece
// at a time.
//
// The pictures are in the ground's own frame, the frame the rock's texture is drawn in (groundView.ts): x across, and
// down the picture y − h·k, the lean done by the view's squash. Each tile is TILE px across at the duel's zoom
// (PPM, as sharp as the painted tiles and the figures). A depth pass writes, for every texel of the rock's depth
// (depth.ts), the y of the rock drawn there: hiding behind rock follows the mesh itself.
//
// The light is the painter's (the depth study's numbers, depthStudy.ts): a warm sun from the front left, a cool sky,
// cast shadows faint (the painting's are 6% darker), occlusion in the corners (GTAO), and a ramp on what each vertex
// is: the top metre and a half of a wall warm and lighter, its foot darker and cooler, a top's rim warm, the canyon
// floor a third darker and cooler (in the tints). The paint: the painted face strip with its broad light taken out,
// laid across the walls by world height, a per-pixel strata relief, and the painted ground on the tops (stand-ins
// until Codex paints the strata material, art/terrain/To paint/canyon-kit/request.md).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { RockMesh } from './rockGround.ts';

/** Pixels a metre across the baked rock (the painted tiles' 24.5). */
export const PPM = 24.5;
/** Pixels across a tile. */
export const TILE = 2048;

/** The strata's relief, per pixel: a procedural normal map (each layer a lit ledge over an undercut, cracks). */
const RELIEF = /* glsl */ `
float rh(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float rn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rh(i.x + i.y * 57.0), rh(i.x + 1.0 + i.y * 57.0), f.x), mix(rh(i.x + (i.y + 1.0) * 57.0), rh(i.x + 1.0 + (i.y + 1.0) * 57.0), f.x), f.y);
}
vec4 relief(vec3 wp, vec3 n) {
  vec2 t = normalize(vec2(-n.z, n.x) + 1e-5);
  float u = dot(wp.xz, t);
  float cu = u / 2.6 + (rn(vec2(wp.y / 3.0, 5.0)) - 0.5) * 0.5;
  float ci = floor(cu);
  float cf = fract(cu) - 0.5;
  float drift = (rn(vec2(u / 7.0, 3.0)) - 0.5) * 0.6 + (rh(ci + 31.0) - 0.5) * 0.35;
  float y = wp.y + drift;
  float k = floor(y / 1.1);
  float th = 0.7 + 1.0 * rh(k + 3.0);
  float s = fract((y - k * 1.1) / th);
  float A = 0.18 + 0.16 * rh(k + 11.0);
  float slope = A * (2.0 * s * (1.0 - smoothstep(0.8, 1.0, s)) - s * s * 6.0 * smoothstep(0.8, 1.0, s)) / th;
  vec3 nb = normalize(n - vec3(0.0, 1.0, 0.0) * slope * 1.6);
  float on = step(0.35, rh(ci + 17.0 + floor(y / 2.8) * 3.0));
  float e = 0.5 - abs(cf);
  float g = on * exp(-e * e * 200.0);
  nb = normalize(nb + vec3(t.x, 0.0, t.y) * sign(cf) * g * 0.9);
  float dark = (0.72 + 0.28 * smoothstep(0.0, 0.55, s)) * (1.0 - 0.55 * g);
  return vec4(nb, dark);
}
`;

/**
 * An image, loaded. (R5.10: by its load event, not decode(), which a hidden page can hold back for good: a fight
 * opened in a background tab waited on its rock forever.)
 */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`could not load ${url}`));
    image.src = url;
  });
}

/** The painted face strip with its broad light taken out (divided by itself blurred), so the planes carry the light. */
export async function detail(url: string, blur: number): Promise<THREE.Texture> {
  const image = await loadImage(url);
  const cv = document.createElement('canvas');
  cv.width = image.width;
  cv.height = image.height;
  const x = cv.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(image, 0, 0);
  const src = x.getImageData(0, 0, cv.width, cv.height);
  x.filter = `blur(${blur}px)`;
  x.drawImage(image, 0, 0);
  const bl = x.getImageData(0, 0, cv.width, cv.height);
  for (let i = 0; i < src.data.length; i += 4) {
    const l = (bl.data[i]! + bl.data[i + 1]! + bl.data[i + 2]!) / 3 + 1;
    for (let k = 0; k < 3; k++) src.data[i + k] = Math.min(255, (src.data[i + k]! / l) * 0.5 * 255 * 0.9);
  }
  x.filter = 'none';
  x.putImageData(src, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A tile's place: its north-west corner in the ground's frame (metres), its size, and its picture. */
export type RockTile = { x: number; v: number; size: number; canvas: HTMLCanvasElement };

export class RockBake {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly group = new THREE.Group();
  private readonly sectors = new Map<string, THREE.Mesh>();
  private readonly material: THREE.MeshLambertMaterial;
  private readonly depthMaterial: THREE.ShaderMaterial;
  private readonly sun: THREE.DirectionalLight;
  private composer: EffectComposer | null = null;
  private ao: GTAOPass | null = null;
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  private depthTarget: THREE.WebGLRenderTarget | null = null;
  /** Sectors whose buffers aren't on the GPU yet (uploadNext), and the tiny target they're drawn into for it. */
  private readonly fresh = new Set<THREE.Mesh>();
  private probeTarget: THREE.WebGLRenderTarget | null = null;

  private constructor(
    readonly half: number,
    faceTex: THREE.Texture,
    topTex: THREE.Texture,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x000000, 0);
    this.scene.add(this.group);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.tFace = { value: faceTex };
      sh.uniforms.tTop = { value: topTex };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 cue;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying vec4 vCue;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normal;\nvCue = cue;');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform sampler2D tFace;\nuniform sampler2D tTop;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying vec4 vCue;\n' + RELIEF,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          vec3 nn = normalize(vWN);
          if (vCue.w < 0.5) {
            // a top: the painted ground, a warm rim at the lip
            diffuseColor.rgb *= texture2D(tTop, vWP.xz / 16.0).rgb * 1.3;
            diffuseColor.rgb *= mix(vec3(1.0), vec3(1.14, 1.08, 0.96), vCue.z);
          } else if (vCue.w < 1.5) {
            // a wall: the painted strip by world height, the relief's recesses, the painter's ramp
            vec2 w2 = pow(abs(nn.xz) + 0.05, vec2(4.0));
            w2 /= (w2.x + w2.y);
            vec3 dx = texture2D(tFace, vec2(vWP.z / 30.0, vWP.y / 6.5)).rgb;
            vec3 dz = texture2D(tFace, vec2(vWP.x / 30.0, vWP.y / 6.5)).rgb;
            vec3 d = pow((dx * w2.x + dz * w2.y) * 2.2, vec3(1.6));
            diffuseColor.rgb *= mix(vec3(1.0), d, 0.6);
            // (the relief only on faces that stand: a ledge or a chamfer facing up keeps its own normal)
            if (abs(nn.y) < 0.6) diffuseColor.rgb *= relief(vWP, nn).w;
            diffuseColor.rgb *= mix(vec3(1.0), vec3(1.26, 1.16, 0.98), vCue.x);
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.64, 0.66, 0.76), vCue.y);
          }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
          if (vCue.w > 0.5 && vCue.w < 1.5 && abs(normalize(vWN).y) < 0.6) {
            vec3 nw = normalize(vWN);
            normal = normalize((viewMatrix * vec4(relief(vWP, nw).xyz, 0.0)).xyz);
          }`,
        );
    };
    this.material = mat;
    this.depthMaterial = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uHalf: { value: half } },
      vertexShader: /* glsl */ `
        varying float vY;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vY = w.z;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uHalf;
        varying float vY;
        void main() {
          // the ground's y in 16 bits over the map, red high and green low (depth.ts putDepth)
          float e = floor(clamp((vY + uHalf) / (2.0 * uHalf), 0.0, 1.0) * 65535.0 + 0.5);
          float hi = floor(e / 256.0);
          gl_FragColor = vec4(hi / 255.0, (e - hi * 256.0) / 255.0, 0.0, 1.0);
        }`,
    });
    // the painter's light: a warm low sun from the front left, a cool sky
    const L = new THREE.Vector3(-0.62, 0.74, 0.28).normalize();
    this.sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.8, 0.58), 3.4);
    this.sun.position.copy(L.multiplyScalar(300));
    this.sun.target.position.set(0, 0, 0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -half * 1.25;
    sc.right = sc.top = half * 1.25;
    sc.near = 1;
    sc.far = 900;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.intensity = 0.3;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(new THREE.HemisphereLight(new THREE.Color(0.55, 0.6, 0.95), new THREE.Color(0.38, 0.3, 0.26), 0.75));
  }

  /** Makes a baker for a map `half` metres each side, its paint from the stand-in pictures at these urls. */
  static async make(half: number, faceUrl: string, topUrl: string): Promise<RockBake> {
    const face = await detail(faceUrl, 18);
    const image = await loadImage(topUrl);
    const top = new THREE.Texture(image);
    top.wrapS = top.wrapT = THREE.RepeatWrapping;
    top.colorSpace = THREE.SRGBColorSpace;
    top.anisotropy = 8;
    top.needsUpdate = true;
    return new RockBake(half, face, top);
  }

  /** Puts a sector's rock in (replacing what it had). */
  setSector(at: [number, number], m: RockMesh) {
    const id = `${at[0]},${at[1]}`;
    const old = this.sectors.get(id);
    if (old) {
      this.group.remove(old);
      old.geometry.dispose();
    }
    if (!m.position.length) {
      this.sectors.delete(id);
      return;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(m.color, 3));
    g.setAttribute('cue', new THREE.BufferAttribute(m.cue, 4));
    const mesh = new THREE.Mesh(g, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.sectors.set(id, mesh);
    this.fresh.add(mesh);
  }

  /**
   * Puts sectors' buffers on the GPU (by drawing them into a target 4 px square), `budget` milliseconds' worth, so
   * the first tile doesn't upload the whole rock in one frame. True while some are left.
   */
  uploadNext(budget: number): boolean {
    if (!this.fresh.size) return false;
    this.probeTarget ??= new THREE.WebGLRenderTarget(4, 4);
    const until = performance.now() + budget;
    const shadows = this.renderer.shadowMap.enabled;
    this.renderer.shadowMap.enabled = false;
    this.renderer.setRenderTarget(this.probeTarget);
    const all = [...this.sectors.values()];
    for (const m of all) m.visible = false;
    for (const m of this.fresh) {
      m.visible = true;
      this.renderer.render(this.scene, this.camera);
      m.visible = false;
      this.fresh.delete(m);
      if (performance.now() > until) break;
    }
    for (const m of all) m.visible = true;
    this.renderer.setRenderTarget(null);
    this.renderer.shadowMap.enabled = shadows;
    return this.fresh.size > 0;
  }

  /** Aims the camera at the ground's frame rect (x across, v = y − h·k down), w × h metres, at lean k. */
  private aim(x: number, v: number, w: number, h: number, k: number) {
    const tilt = Math.atan(k);
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const cam = this.camera;
    cam.left = -w / 2;
    cam.right = w / 2;
    cam.top = (h * cos) / 2;
    cam.bottom = (-h * cos) / 2;
    // on the ground (height 0) the frame's v is y: a point at height h lifts by h·k in v, as the column walk draws it
    const target = new THREE.Vector3(x + w / 2, 0, v + h / 2);
    cam.position.copy(target).add(new THREE.Vector3(0, cos * 800, sin * 800));
    cam.up.set(0, sin, -cos);
    cam.lookAt(target);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** The tiles covering the map, each `size` metres square in the ground's frame. */
  tiles(): { x: number; v: number; size: number }[] {
    const size = TILE / PPM;
    const n = Math.ceil((this.half * 2) / size);
    const out: { x: number; v: number; size: number }[] = [];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) out.push({ x: -this.half + i * size, v: -this.half + j * size, size });
    return out;
  }

  /** Renders one tile at lean k into `into` (made the tile's size: TILE across, squashed down by the lean). */
  bakeTile(t: { x: number; v: number; size: number }, k: number, into: HTMLCanvasElement) {
    const tilt = Math.atan(k);
    const w = TILE;
    const h = Math.round(TILE * Math.cos(tilt));
    if (into.width !== w || into.height !== h) {
      into.width = w;
      into.height = h;
    }
    this.renderer.setSize(w, h, false);
    this.aim(t.x, t.v, t.size, t.size, k);
    if (!this.composer || this.composer.renderTarget1.width !== w || this.composer.renderTarget1.height !== h) {
      this.composer?.dispose();
      const composer = new EffectComposer(this.renderer);
      composer.setSize(w, h);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const ao = new GTAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 2, scale: 1.4, samples: 16 });
      ao.blendIntensity = 0.85;
      composer.addPass(ao);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.ao = ao;
    }
    void this.ao;
    this.composer.render();
    const c = into.getContext('2d')!;
    c.clearRect(0, 0, w, h);
    c.drawImage(this.renderer.domElement, 0, 0);
  }

  /**
   * The rock's depth at lean k, `px` texels square over the whole map in the ground's frame: for each texel (row 0 at
   * the north) the y of the rock drawn there, in depth.ts's 16 bits (red high, green low; 0 where none).
   */
  async bakeDepth(k: number, px: number): Promise<Uint8Array> {
    if (!this.depthTarget || this.depthTarget.width !== px) {
      this.depthTarget?.dispose();
      this.depthTarget = new THREE.WebGLRenderTarget(px, px, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: true,
      });
    }
    this.aim(-this.half, -this.half, this.half * 2, this.half * 2, k);
    const shadows = this.renderer.shadowMap.enabled;
    this.renderer.shadowMap.enabled = false;
    this.scene.overrideMaterial = this.depthMaterial;
    this.renderer.setRenderTarget(this.depthTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.scene.overrideMaterial = null;
    this.renderer.shadowMap.enabled = shadows;
    // (read back without stalling the page: the GPU's copy is awaited, not waited on)
    const raw = new Uint8Array(px * px * 4);
    await this.renderer.readRenderTargetPixelsAsync(this.depthTarget, 0, 0, px, px, raw);
    // (GL's rows run from the bottom; the ground's from the north)
    const out = new Uint8Array(px * px * 4);
    for (let r = 0; r < px; r++) out.set(raw.subarray((px - 1 - r) * px * 4, (px - r) * px * 4), r * px * 4);
    return out;
  }

  /**
   * Compiles the shaders off the page's thread where the browser can (KHR_parallel_shader_compile), with a first
   * tiny render for the passes three.js doesn't list, so the first real tile doesn't stall a frame.
   */
  async warm(k: number) {
    this.aim(-this.half, -this.half, this.half * 2, this.half * 2, k);
    await this.renderer.compileAsync(this.scene, this.camera);
    const probe = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.depthMaterial);
    const s = new THREE.Scene();
    s.add(probe);
    await this.renderer.compileAsync(s, this.camera);
    probe.geometry.dispose();
  }

  dispose() {
    for (const m of this.sectors.values()) m.geometry.dispose();
    this.sectors.clear();
    this.composer?.dispose();
    this.depthTarget?.dispose();
    this.probeTarget?.dispose();
    this.material.dispose();
    this.depthMaterial.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/**
 * Dressing as painted sprites, scattered by rule (rockGround.ts says where): tufts of dry grass at the rims and on
 * the tops, scrub at the cliffs' feet. Brushed in code as stand-ins until Codex paints the sheet
 * (art/terrain/To paint/canyon-kit/request.md); each a small canvas, drawn into the baked tiles where the rock's
 * depth says it can be seen.
 */
export function dressSprites(): HTMLCanvasElement[][] {
  const tuft = (seed: number, scrub: boolean) => {
    let s = seed * 9301 + 49297;
    const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    const W = scrub ? 46 : 38;
    const H = scrub ? 34 : 30;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d')!;
    c.lineCap = 'round';
    if (scrub) {
      // a low bush: dabs, dark olive at its heart, lit from the upper left
      for (let i = 0; i < 70; i++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r());
        const x = W / 2 + Math.cos(a) * d * W * 0.38;
        const y = H * 0.62 + Math.sin(a) * d * H * 0.3 - (1 - d) * H * 0.18;
        const lit = (W / 2 - x) / W + (H * 0.55 - y) / H + r() * 0.4;
        const g = 70 + lit * 60;
        c.fillStyle = `rgba(${Math.round(g * 0.82)}, ${Math.round(g * 0.9)}, ${Math.round(g * 0.48)}, 0.9)`;
        c.beginPath();
        c.ellipse(x, y, 2.2 + r() * 2, 1.6 + r() * 1.4, r() * 3, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      // a tuft of dry grass: blades fanning up from a dark base, gold at their tips
      for (let i = 0; i < 26; i++) {
        const bx = W / 2 + (r() - 0.5) * W * 0.3;
        const lean = (r() - 0.5) * W * 0.9;
        const tall = H * (0.45 + r() * 0.5);
        const gold = r() < 0.7;
        const grad = c.createLinearGradient(bx, H - 2, bx + lean, H - 2 - tall);
        grad.addColorStop(0, 'rgba(70, 64, 34, 0.95)');
        grad.addColorStop(1, gold ? 'rgba(214, 184, 112, 0.95)' : 'rgba(150, 160, 90, 0.95)');
        c.strokeStyle = grad;
        c.lineWidth = 1 + r() * 0.9;
        c.beginPath();
        c.moveTo(bx, H - 2);
        c.quadraticCurveTo(bx + lean * 0.3, H - 2 - tall * 0.6, bx + lean, H - 2 - tall);
        c.stroke();
      }
    }
    return cv;
  };
  return [
    [0, 1, 2, 3].map((i) => tuft(11 + i, false)),
    [0, 1, 2].map((i) => tuft(41 + i, true)),
    [0, 1, 2, 3].map((i) => tuft(71 + i, false)),
  ];
}
