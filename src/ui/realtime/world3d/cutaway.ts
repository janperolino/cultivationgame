// R5.10.34, the rock cut away in front of the fighters (Jan, 2026-12-09: a steeper fixed camera, and walls that hide
// a fighter faded). Shipped games do this three ways: a per-object fade (Hades, Diablo's props), a cutaway by height,
// or a hole in the occluder's own shader round the character (Baldur's Gate III's occlusion cutout, and the sphere
// masks its recreations use). The ground here is one big mesh, the hybrid's (hybrid.ts), so there is no object to fade:
// the clay's own shader (look.ts) cuts the hole. For every figure in the scene, a fragment of rock is cut when, on the
// screen, it lies over that figure's body (a capsule from its feet to its head, a little wider) and it stands nearer
// the eye than the body does there. The ground at a figure's feet is never nearer than its feet by much, so it stays.
// The sun's shadow map and the rock-depth picture use their own materials, so the cut rock still casts its shadow.
// (Jan, of a fighter in a pit behind 20 m of rock: "that terrain must be really tall since i can go so deep into it".
// A narrow hole through a deep mass read as sinking into the floor. As the cutouts do for tall occluders, the hole
// widens the nearer the rock is to the eye, a funnel down to the fighter, with a clean edge and a dark line round it
// in place of the first take's dithered rim, so it reads as a cut. A wide funnel round a fighter nothing hides cut
// tree crowns and the floor at its feet for nothing, so a hole opens only for a fighter the rock does hide: lines from
// its feet, middle and head toward the eye are marched over the rules' heights on the page, and the funnel opens as
// deep as the rock found on them, eased open and shut.)
import * as THREE from 'three';
import { tierAt, type RtGround } from '../../../core/realtime/ground.ts';

/**
 * The cut: at most `most` figures; `radius` metres round the body's line on screen where the rock meets the body,
 * growing by `widen` a metre the rock stands nearer the eye, to `wide` at most and never past the deepest rock that
 * hides the figure; a fragment cut only once it is `margin` metres nearer the eye than the body and `above` metres
 * over the figure's feet; a figure `tall` of its scale; the line round the hole `rim` metres wide, darkening the
 * rock by `rimDark`. The test for being hidden: lines marched `reach` metres toward the eye in steps of `step`,
 * hidden where the rock stands `clear` metres over the line; the hole eases open and shut at `ease` a second.
 */
export const CUT = {
  most: 16,
  radius: 1.0,
  widen: 0.1,
  wide: 2.5,
  margin: 0.5,
  above: 0.15,
  tall: 1.75,
  rim: 0.14,
  rimDark: 0.55,
  reach: 60,
  step: 0.5,
  clear: 0.15,
  ease: 10,
};

/**
 * The shader's uniforms, shared by every clay material. `uCutOn` 1 turns the cut on: off by default (Jan, 2026-12-09,
 * of the cut through a 20 m mass: "just stick to the [ghost] and fix this the terrain gen way"), `&cut` to try it.
 */
export const CUT_U = {
  uCutN: { value: 0 },
  uCut: { value: Array.from({ length: CUT.most }, () => new THREE.Vector4()) },
  /** (each figure's widest hole, metres: 0 where nothing hides it) */
  uCutCap: { value: new Array<number>(CUT.most).fill(0) },
  uCutRight: { value: new THREE.Vector3(1, 0, 0) },
  uCutUp: { value: new THREE.Vector3(0, 0, -1) },
  uCutBack: { value: new THREE.Vector3(0, 1, 0) },
  /** (the world's up seen by the camera: how far up the screen, and how far toward the eye, a metre of height goes) */
  uCutK: { value: new THREE.Vector2(0, 1) },
  uCutOn: { value: new URLSearchParams(globalThis.location?.search ?? '').has('cut') ? 1 : 0 },
};

/** Each figure's hole as it eases (by its spot). */
const OPEN = new WeakMap<THREE.Object3D, number>();

/**
 * Metres toward the eye of the furthest rock that hides a figure standing at `f`, `tall` metres, or 0 if none does:
 * lines from its feet, middle and head marched toward the eye (`back`) over the rules' heights.
 */
function hiddenBy(g: RtGround, f: THREE.Vector3, tall: number, back: THREE.Vector3): number {
  let deepest = 0;
  for (const part of [0.15, 0.55, 0.95]) {
    const y0 = f.y + tall * part;
    for (let t = CUT.step; t <= CUT.reach; t += CUT.step) {
      const y = y0 + back.y * t;
      // (the 3D scene's x and z are the rules' x and y)
      if (tierAt(g, f.x + back.x * t, f.z + back.z * t) > y + CUT.clear) deepest = Math.max(deepest, t);
    }
  }
  return deepest;
}

/**
 * Aims the cut: the camera's axes, and each shown figure's feet, height and hole (its spot: fig3d/layer.ts place()),
 * the hole open only while the rock hides it (`ground`, the rules' heights), eased over `dt` seconds.
 */
export function aimCut(cam: THREE.Camera, figures: THREE.Object3D, ground: RtGround | null, dt: number) {
  if (CUT_U.uCutOn.value < 0.5) return;
  const e = cam.matrixWorld.elements;
  CUT_U.uCutRight.value.set(e[0]!, e[1]!, e[2]!).normalize();
  CUT_U.uCutUp.value.set(e[4]!, e[5]!, e[6]!).normalize();
  CUT_U.uCutBack.value.set(e[8]!, e[9]!, e[10]!).normalize();
  CUT_U.uCutK.value.set(CUT_U.uCutUp.value.y, CUT_U.uCutBack.value.y);
  let n = 0;
  for (const spot of figures.children) {
    if (!spot.visible || n >= CUT.most) continue;
    const tall = CUT.tall * spot.scale.y;
    const deep = ground ? hiddenBy(ground, spot.position, tall, CUT_U.uCutBack.value) : 0;
    const want = deep > 0 ? Math.min(CUT.wide, CUT.radius + Math.max(0, deep - CUT.margin) * CUT.widen) : 0;
    const was = OPEN.get(spot) ?? 0;
    const open = was + (want - was) * (1 - Math.exp(-Math.min(dt, 0.1) * CUT.ease));
    OPEN.set(spot, open);
    CUT_U.uCutCap.value[n] = open;
    CUT_U.uCut.value[n++]!.set(spot.position.x, spot.position.y, spot.position.z, tall);
  }
  CUT_U.uCutN.value = n;
}

/** The fragment shader's part: `cutAway(worldPos)` discards a cut fragment. */
export const CUT_GLSL = /* glsl */ `
uniform int uCutN;
uniform vec4 uCut[${CUT.most}];
uniform float uCutCap[${CUT.most}];
uniform vec3 uCutRight, uCutUp, uCutBack;
uniform vec2 uCutK;
uniform float uCutOn;
// (how much of the dark line round a hole this fragment is: cutAway sets it, the light reads it, look.ts)
float cutRim = 0.0;
void cutAway(vec3 p) {
  if (uCutOn < 0.5 || uCutN == 0) return;
  for (int i = 0; i < ${CUT.most}; i++) {
    if (i >= uCutN) break;
    float cap = uCutCap[i];
    if (cap < 0.05) continue;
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
    if (nearer < ${CUT.margin.toFixed(3)} || d.y < ${CUT.above.toFixed(3)}) continue;
    // (a funnel: wider the nearer the rock is to the eye)
    float r = min(${CUT.radius.toFixed(3)} + (nearer - ${CUT.margin.toFixed(3)}) * ${CUT.widen.toFixed(3)}, cap);
    if (dist < r) discard;
    cutRim = max(cutRim, 1.0 - smoothstep(0.0, ${CUT.rim.toFixed(3)}, dist - r));
  }
}
`;
