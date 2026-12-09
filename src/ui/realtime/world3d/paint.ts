// R5.10.7, the canyon painted: Jan's six textures (art/terrain/To paint/canyon-hybrid, request.md) laid on the clay by
// world position (look.ts styleSurface), so no model needs its own UVs. Rock faces take `face` from the sides, tops
// `top` from above, the floor `floor` with `edge` blended in near every rock (hybrid.ts's floor cue), trees `bark`
// and `leaves`. Shown whenever a style is on; "off" keeps the bare clay, to judge the shapes.
import * as THREE from 'three';

/**
 * Each texture's file, the metres one tile covers (across, up; request.md's sizes), and its tone: a gain and a
 * saturation (1 as painted). The paintings are darker and, in linear light, far more saturated than the stand-in
 * colours the hour's light was tuned on (style.ts SANDSTONE; the floor 2.3 times darker), so each is brought to about
 * its stand-in's brightness and calmed, or dusk sinks to black and a warm noon runs orange.
 */
export const PAINT = {
  face: { file: 'rock-face.webp', size: [12, 12], tone: [1.45, 0.8] },
  top: { file: 'rock-top.webp', size: [8, 8], tone: [1.3, 0.85] },
  floor: { file: 'floor.webp', size: [16, 16], tone: [1.9, 0.85] },
  edge: { file: 'floor-edge.webp', size: [8, 8], tone: [2.05, 0.85] },
  leaves: { file: 'leaves.webp', size: [2.5, 2.5], tone: [2.2, 0.9] },
  bark: { file: 'bark.webp', size: [1, 2], tone: [2.4, 0.8] },
} as const;

type Slot = keyof typeof PAINT;

const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;

/** The clay's paint uniforms (look.ts): a sampler each, and uPaint 1 once all six have come. */
export const PAINT_U = {
  tFace: { value: blank as THREE.Texture },
  tTop: { value: blank as THREE.Texture },
  tFloor: { value: blank as THREE.Texture },
  tEdge: { value: blank as THREE.Texture },
  tLeaves: { value: blank as THREE.Texture },
  tBark: { value: blank as THREE.Texture },
  uPaint: { value: 0 },
};

const KEY: Record<Slot, keyof typeof PAINT_U> = {
  face: 'tFace',
  top: 'tTop',
  floor: 'tFloor',
  edge: 'tEdge',
  leaves: 'tLeaves',
  bark: 'tBark',
};

let loading: Promise<void> | null = null;

/** Loads the six textures once (anisotropy as the renderer allows, for the camera's low look across the ground). */
export function loadPaint(renderer: THREE.WebGLRenderer): Promise<void> {
  if (loading) return loading;
  const loader = new THREE.TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  loading = Promise.all(
    (Object.keys(PAINT) as Slot[]).map(async (slot) => {
      const t = await loader.loadAsync(`${import.meta.env.BASE_URL}world/canyon/${PAINT[slot].file}`);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      PAINT_U[KEY[slot]].value = t;
    }),
  ).then(() => {
    PAINT_U.uPaint.value = 1;
  });
  return loading;
}

const v2 = (a: readonly number[]) => `vec2(${a.map((v) => v.toFixed(3)).join(', ')})`;

/** The shader's share: the tile sizes and tones as constants. */
export const PAINT_GLSL = /* glsl */ `
        uniform sampler2D tFace, tTop, tFloor, tEdge, tLeaves, tBark;
        uniform float uPaint;
        const vec2 S_FACE = ${v2(PAINT.face.size)}, T_FACE = ${v2(PAINT.face.tone)};
        const vec2 S_TOP = ${v2(PAINT.top.size)}, T_TOP = ${v2(PAINT.top.tone)};
        const vec2 S_FLOOR = ${v2(PAINT.floor.size)}, T_FLOOR = ${v2(PAINT.floor.tone)};
        const vec2 S_EDGE = ${v2(PAINT.edge.size)}, T_EDGE = ${v2(PAINT.edge.tone)};
        const vec2 S_LEAVES = ${v2(PAINT.leaves.size)}, T_LEAVES = ${v2(PAINT.leaves.tone)};
        const vec2 S_BARK = ${v2(PAINT.bark.size)}, T_BARK = ${v2(PAINT.bark.tone)};
        // a painting brought to the light's range (PAINT's tones): calmed about its own brightness, then lifted
        vec3 toned(vec3 c, vec2 tone) {
          float l = dot(c, vec3(0.3, 0.55, 0.15));
          return (vec3(l) + (c - l) * tone.y) * tone.x;
        }
        // a texture from the two sides (x and z), blended by how the surface faces; v runs up the world (y)
        vec3 sides(sampler2D t, vec2 size, vec3 p, vec3 n) {
          vec2 w = pow(abs(n.xz) + 1e-3, vec2(4.0));
          w /= w.x + w.y;
          vec3 a = texture2D(t, vec2(p.z, p.y) / size).rgb;
          vec3 b = texture2D(t, vec2(p.x, p.y) / size).rgb;
          return a * w.x + b * w.y;
        }
        // from all three
        vec3 tri(sampler2D t, vec2 size, vec3 p, vec3 n) {
          vec3 w = pow(abs(n) + 1e-3, vec3(4.0));
          w /= w.x + w.y + w.z;
          return texture2D(t, vec2(p.z, p.y) / size).rgb * w.x + texture2D(t, p.xz / size.x).rgb * w.y
            + texture2D(t, vec2(p.x, p.y) / size).rgb * w.z;
        }`;
