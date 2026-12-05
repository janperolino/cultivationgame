// R5.6, the figure in 3D (plan.md): real light (Jan, on the spike's first take: "Add shaders and realistic
// lighting"). A VRoid model comes with MToon, which ignores most of a scene's light. Here each of its materials is
// swapped for a physically lit one that keeps its painted texture: cloth with a soft sheen, skin a little glossy,
// hair glossier, each catching a warm rim where it turns from the eye. The scene gets a low warm sun from up and
// to the left behind the figure (the painting's light, and the side the fight's own shadows fall from), the sky's
// cool light from above with the ground's warm bounce from below, and a real shadow: cast by the figure onto the
// ground and onto itself. MToon's ink line is kept as it came, turned ink brown.
import type { VRM } from '@pixiv/three-vrm';
import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  type Material,
  type Mesh,
  MeshPhysicalMaterial,
  type Object3D,
  PCFSoftShadowMap,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { SUN } from '../view.ts';

export const LIT = {
  /** The sun: its colour and strength, where it stands from the figure (east, up, south: the fight's own sun,
   *  view.ts, so a figure's shadow falls as a boulder's does), the shadow's softness. */
  sun: 0xffe0b8,
  sunPower: 2.5,
  sunFrom: [-SUN.x * SUN.k, 1, -SUN.y * SUN.k] as const,
  shadowSoft: 5,
  /** The sky's light from above and the ground's bounce from below, and their strength. */
  sky: 0xc9dcff,
  bounce: 0x8f7a5e,
  skyPower: 1.25,
  exposure: 0.9,
  /** The warm rim where a surface turns from the eye. */
  rim: 0xffd9a8,
  rimPower: 0.35,
  ink: 0x2a221c,
};

interface MToonLike extends Material {
  isMToonMaterial?: boolean;
  isOutline?: boolean;
  color: Color;
  map: Texture | null;
  normalMap: Texture | null;
  outlineColorFactor: Color;
  outlineLightingMixFactor: number;
}

/** How each kind of surface takes the light (by VRoid's material names: _SKIN, _HAIR, _CLOTH, the face's parts). */
function surface(name: string) {
  if (/HAIR/i.test(name)) return { roughness: 0.42, sheen: 0.35, rim: 1.2 };
  if (/SKIN/i.test(name)) return { roughness: 0.55, sheen: 0, rim: 0.8 };
  if (/CLOTH/i.test(name)) return { roughness: 0.82, sheen: 0.7, rim: 1 };
  return { roughness: 0.6, sheen: 0, rim: 0 };
}

/** Swaps a VRM's MToon materials for lit ones, and has it cast and take shadows. */
export function relight(vrm: VRM) {
  const made = new Map<Material, Material>();
  vrm.scene.traverse((o: Object3D) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const swap = (m0: Material): Material => {
      const m = m0 as MToonLike;
      if (!m.isMToonMaterial) return m0;
      if (m.isOutline) {
        m.outlineColorFactor = new Color(LIT.ink);
        m.outlineLightingMixFactor = 0;
        return m;
      }
      let lit = made.get(m);
      if (!lit) {
        const s = surface(m.name);
        const p = new MeshPhysicalMaterial({
          name: m.name,
          map: m.map,
          color: m.color.clone(),
          normalMap: m.normalMap,
          roughness: s.roughness,
          metalness: 0,
          sheen: s.sheen,
          sheenRoughness: 0.55,
          sheenColor: new Color(0xffffff),
          transparent: m.transparent,
          alphaTest: m.alphaTest,
          depthWrite: m.depthWrite,
          side: m.side === DoubleSide ? DoubleSide : m.side,
        });
        if (s.rim > 0) {
          const rim = new Color(LIT.rim).multiplyScalar(LIT.rimPower * s.rim);
          p.onBeforeCompile = (shader) => {
            shader.uniforms.uRim = { value: rim };
            shader.fragmentShader = shader.fragmentShader
              .replace('void main() {', 'uniform vec3 uRim;\nvoid main() {')
              .replace(
                '#include <opaque_fragment>',
                `float rimF = pow(1.0 - saturate(dot(geometryViewDir, normal)), 3.0);
                outgoingLight += uRim * rimF * (0.35 + 0.65 * saturate(normal.y)) * diffuseColor.rgb * 3.0;
                #include <opaque_fragment>`,
              );
          };
        }
        made.set(m, p);
        lit = p;
      }
      return lit;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
}

/** What a scene's light is made with. */
export interface SunOptions {
  /** How far from its middle the shadow covers, in the scene's own units (metres on the stage, px in a fight). */
  reach: number;
  /** The shadow map's side in texels. */
  res?: number;
  normalBias?: number;
  sunPower?: number;
  skyPower?: number;
  /** The ground's colour, for the light that bounces up off it. */
  bounce?: number;
  soft?: number;
}

/** A scene's light, and the renderer's part of it. `aim` moves the shadow to cover a place (a fight's figures). */
export function sunlight(renderer: WebGLRenderer, scene: Scene, o: SunOptions) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = LIT.exposure;
  const sun = new DirectionalLight(LIT.sun, o.sunPower ?? LIT.sunPower);
  sun.castShadow = true;
  const res = o.res ?? 2048;
  sun.shadow.mapSize.set(res, res);
  sun.shadow.radius = o.soft ?? LIT.shadowSoft;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = o.normalBias ?? 0.02;
  const sky = new HemisphereLight(LIT.sky, o.bounce ?? LIT.bounce, o.skyPower ?? LIT.skyPower);
  scene.add(sun, sun.target, sky);
  const n = Math.hypot(...LIT.sunFrom);
  const aim = (x: number, y: number, z: number, reach: number) => {
    const far = reach * 6;
    sun.target.position.set(x, y, z);
    sun.position.set(
      x + (LIT.sunFrom[0] / n) * far,
      y + (LIT.sunFrom[1] / n) * far,
      z + (LIT.sunFrom[2] / n) * far,
    );
    const c = sun.shadow.camera;
    c.left = c.bottom = -reach;
    c.right = c.top = reach;
    c.near = far * 0.1;
    c.far = far * 2;
    c.updateProjectionMatrix();
  };
  aim(0, 0, 0, o.reach);
  return { sun, sky, aim };
}
