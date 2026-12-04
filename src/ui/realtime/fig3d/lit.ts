// R5.6, the figure in 3D (plan.md): real light (Jan, on the spike's first take: "Add shaders and realistic
// lighting"). A VRoid model comes with MToon, which ignores most of a scene's light. Here each of its materials is
// swapped for a physically lit one that keeps its painted texture: cloth with a soft sheen, skin a little glossy,
// hair glossier, each catching a warm rim where it turns from the eye. The scene gets a low warm sun from up and
// to the left behind the figure (the painting's light, and the side the fight's own shadows fall from), the sky's
// cool light from above with the ground's warm bounce from below, and a real shadow: cast by the figure onto the
// ground and onto itself. The material study can soften this finish or preview an ivory/teal palette;
// its Original switch restores the prior finish, including the warm brown outline.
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

export type FigureFinish = 'original' | 'painted' | 'ivory';

/** Swaps a VRM's MToon materials for lit ones, and has it cast and take shadows. */
export function relight(vrm: VRM, finish: FigureFinish = 'painted') {
  const made = new Map<Material, Material>();
  const painted = { value: finish !== 'original' ? 1 : 0 };
  const ivory = { value: finish === 'ivory' ? 1 : 0 };
  const updates: ((soft: boolean) => void)[] = [];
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
        const visible = m.visible;
        updates.push((soft) => (m.visible = visible && !soft));
        return m;
      }
      let lit = made.get(m);
      if (!lit) {
        const s = surface(m.name);
        const cloth = /CLOTH/i.test(m.name);
        const hair = /HAIR/i.test(m.name);
        const skin = /SKIN/i.test(m.name);
        // This model's coat, inner tunic and trousers have separate authored
        // materials. Keep boots, skin, hair and all texture alpha out of the dye.
        const outer = /Tops_01_CLOTH/i.test(m.name);
        const inner =
          /Tops_01_CLOTH/i.test(m.name) === false && /Tops.*CLOTH|Bottoms.*CLOTH/i.test(m.name);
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
          opacity: m.opacity,
          alphaTest: m.alphaTest,
          depthWrite: m.depthWrite,
          side: m.side === DoubleSide ? DoubleSide : m.side,
        });
        updates.push((soft) => {
          p.roughness = soft
            ? cloth
              ? 0.94
              : hair
                ? 0.76
                : skin
                  ? 0.72
                  : s.roughness
            : s.roughness;
          p.sheen = soft ? (cloth ? 0.12 : hair ? 0.08 : 0) : s.sheen;
          p.specularIntensity = soft ? (cloth ? 0.18 : hair ? 0.3 : 0.45) : 1;
          p.sheenRoughness = soft ? 0.9 : 0.55;
        });
        {
          const rim = new Color(LIT.rim).multiplyScalar(LIT.rimPower * s.rim);
          p.onBeforeCompile = (shader) => {
            shader.uniforms.uRim = { value: rim };
            shader.uniforms.uPainted = painted;
            shader.uniforms.uIvory = ivory;
            shader.fragmentShader = shader.fragmentShader
              .replace(
                'void main() {',
                'uniform vec3 uRim;\nuniform float uPainted;\nuniform float uIvory;\nvoid main() {',
              )
              .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
                ${
                  cloth || hair
                    ? `
                // Work on the sampled albedo in linear space, preserving the authored
                // texture and alpha. Open the dark folds without bleaching gold trim.
                vec3 openTone = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(${cloth ? '0.72' : '0.88'}));
                diffuseColor.rgb = mix(diffuseColor.rgb, openTone, uPainted * 0.8);
                ${
                  outer || inner
                    ? `
                // Palette study, not a replacement texture: preserve folds and
                // warm embroidery while remapping the dark ground cloth.
                float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
                float warmThread = smoothstep(0.015, 0.09, diffuseColor.r - diffuseColor.b)
                  * smoothstep(1.15, 1.65, diffuseColor.r / max(diffuseColor.g, 0.001));
                vec3 dye = ${outer ? 'mix(vec3(0.40, 0.43, 0.39), vec3(0.84, 0.79, 0.67), clamp(0.4 + luma * 3.0, 0.0, 1.0))' : 'mix(vec3(0.035, 0.085, 0.083), vec3(0.20, 0.32, 0.29), clamp(0.25 + luma * 3.0, 0.0, 1.0))'};
                vec3 thread = mix(diffuseColor.rgb, vec3(luma) * vec3(1.10, 0.96, 0.72), 0.45);
                diffuseColor.rgb = mix(diffuseColor.rgb, mix(dye, thread, warmThread), uIvory);
                `
                    : ''
                }
                `
                    : ''
                }`,
              )
              .replace(
                '#include <opaque_fragment>',
                `float rimF = pow(1.0 - saturate(dot(geometryViewDir, normal)), 3.0);
                outgoingLight += uRim * rimF * (0.35 + 0.65 * saturate(normal.y)) * diffuseColor.rgb * 3.0 * mix(1.0, 0.15, uPainted);
                // A small diffuse bounce keeps shadowed forms legible. It follows
                // the surface colour rather than adding a bright outline.
                outgoingLight += diffuseColor.rgb * uPainted * ${skin ? '0.16' : hair ? '0.06' : cloth ? '0.10' : '0.0'};
                #include <opaque_fragment>`,
              );
          };
          // The albedo treatment differs between cloth, hair and other surfaces.
          p.customProgramCacheKey = () =>
            `figure-painted-v2-${outer ? 'outer' : inner ? 'inner' : cloth ? 'cloth' : hair ? 'hair' : skin ? 'skin' : 'other'}`;
        }
        made.set(m, p);
        lit = p;
      }
      return lit;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
  const setFinish = (next: FigureFinish) => {
    painted.value = next !== 'original' ? 1 : 0;
    ivory.value = next === 'ivory' ? 1 : 0;
    for (const update of updates) update(next !== 'original');
  };
  setFinish(finish);
  return { setFinish };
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
