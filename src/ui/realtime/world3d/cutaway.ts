// R5.10.34, the rock cut away in front of the fighters (Jan, 2026-12-09: a steeper fixed camera, and walls that hide
// a fighter faded). Shipped games do this three ways: a per-object fade (Hades, Diablo's props), a cutaway by height,
// or a hole in the occluder's own shader round the character (Baldur's Gate III's occlusion cutout, and the sphere
// masks its recreations use). The ground here is one big mesh, the hybrid's (hybrid.ts), so there is no object to fade:
// the clay's own shader (look.ts) cuts the hole. For every figure in the scene, a fragment of rock is cut when, on the
// screen, it lies over that figure's body (a capsule from its feet to its head, a little wider) and it stands nearer
// the eye than the body does there. The ground at a figure's feet is never nearer than its feet by much, so it stays;
// the hole's rim is dithered, so it reads as rock thinning away rather than a hard circle. The sun's shadow map and
// the rock-depth picture use their own materials, so the cut rock still casts its shadow.
import * as THREE from 'three';

/**
 * The cut: at most `most` figures; `radius` metres round the body's line on screen (the rim from `inner` of it
 * dithered); a fragment cut only once it is `margin` metres nearer the eye than the body (fully by `margin + soft`)
 * and `above` metres over the figure's feet; a figure `tall` of its scale.
 */
export const CUT = { most: 16, radius: 1.1, inner: 0.55, margin: 0.5, soft: 0.6, above: 0.15, tall: 1.75 };

/** The shader's uniforms, shared by every clay material. `uCutOn` 0 turns the cut off (&nocut). */
export const CUT_U = {
  uCutN: { value: 0 },
  uCut: { value: Array.from({ length: CUT.most }, () => new THREE.Vector4()) },
  uCutRight: { value: new THREE.Vector3(1, 0, 0) },
  uCutUp: { value: new THREE.Vector3(0, 0, -1) },
  uCutBack: { value: new THREE.Vector3(0, 1, 0) },
  /** (the world's up seen by the camera: how far up the screen, and how far toward the eye, a metre of height goes) */
  uCutK: { value: new THREE.Vector2(0, 1) },
  uCutOn: { value: new URLSearchParams(globalThis.location?.search ?? '').has('nocut') ? 0 : 1 },
};

/** Aims the cut: the camera's axes, and each shown figure's feet and height (its spot: fig3d/layer.ts place()). */
export function aimCut(cam: THREE.Camera, figures: THREE.Object3D) {
  const e = cam.matrixWorld.elements;
  CUT_U.uCutRight.value.set(e[0]!, e[1]!, e[2]!).normalize();
  CUT_U.uCutUp.value.set(e[4]!, e[5]!, e[6]!).normalize();
  CUT_U.uCutBack.value.set(e[8]!, e[9]!, e[10]!).normalize();
  CUT_U.uCutK.value.set(CUT_U.uCutUp.value.y, CUT_U.uCutBack.value.y);
  let n = 0;
  for (const spot of figures.children) {
    if (!spot.visible || n >= CUT.most) continue;
    CUT_U.uCut.value[n++]!.set(spot.position.x, spot.position.y, spot.position.z, CUT.tall * spot.scale.y);
  }
  CUT_U.uCutN.value = n;
}

/** The fragment shader's part: `cutAway(worldPos)` discards a cut fragment. */
export const CUT_GLSL = /* glsl */ `
uniform int uCutN;
uniform vec4 uCut[${CUT.most}];
uniform vec3 uCutRight, uCutUp, uCutBack;
uniform vec2 uCutK;
uniform float uCutOn;
// (a 4×4 Bayer threshold: the rim thins in an even screen-door pattern)
float cutBayer(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  int i = int(q.x) + int(q.y) * 4;
  float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (m[i] + 0.5) / 16.0;
}
void cutAway(vec3 p) {
  if (uCutOn < 0.5 || uCutN == 0) return;
  float cut = 0.0;
  for (int i = 0; i < ${CUT.most}; i++) {
    if (i >= uCutN) break;
    vec4 c = uCut[i];
    vec3 d = p - c.xyz;
    float sx = dot(d, uCutRight);
    float sy = dot(d, uCutUp);
    // (the body's line on screen: its feet to its head; the point on it level with this fragment)
    float h = clamp(sy / max(uCutK.x, 1e-3), 0.0, c.w);
    float dy = sy - h * uCutK.x;
    // (narrow under the feet, where the ground in front of a figure lies)
    dy *= dy < 0.0 ? 3.0 : 1.0;
    float dist = length(vec2(sx, dy));
    float nearer = dot(d, uCutBack) - h * uCutK.y;
    float a = (1.0 - smoothstep(${(CUT.radius * CUT.inner).toFixed(3)}, ${CUT.radius.toFixed(3)}, dist))
      * smoothstep(${CUT.margin.toFixed(3)}, ${(CUT.margin + CUT.soft).toFixed(3)}, nearer)
      * smoothstep(${CUT.above.toFixed(3)}, ${(CUT.above * 3).toFixed(3)}, d.y);
    cut = max(cut, a);
  }
  if (cut > cutBayer(gl_FragCoord.xy)) discard;
}
`;
