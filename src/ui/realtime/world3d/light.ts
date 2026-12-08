// R5.10.7, the light (Jan, after the figure looks: "it doesnt make too much differences since its only on the
// character ... should we do lighting first then?"). The fight's whole frame lit as the painted canyon is
// (art/terrain/To paint/canyon-190m/outputs/canyon-190m.png): a low, raking golden sun with long shadows, sunlit tops
// in warm gold, the shade and the canyon floor cool blue-grey under mist, and a bright, high-key frame. A few light
// setups are carried side by side (K steps through them in the fight, &light=<name> opens on one) to judge beside
// the painting at the fight's camera, as the figure looks are (fig3d/shade.ts, L).
//
// A setup is every number the light is made of, since the rock does not take the sun's light as it is: its
// material reads how lit a point is and paints it through a ramp of four colours (look.ts RAMP), so the ramp is part
// of the light. The rest: the sun (where it stands, its colour and strength, how dark its shadows fall), the sky's
// light and the ground's bounce (which is what the figures' shade takes), the dressing cards' tint (they are flat
// pictures, unlit), and the grade over the frame (exposure, saturation, contrast, the split of cool shade and warm
// light, the vignette).
import * as THREE from 'three';

type RGB = readonly [number, number, number];

export interface LightRig {
  name: string;
  /** Where the sun stands from what it lights (east, up, south: south is toward the camera). */
  from: RGB;
  sun: RGB;
  sunPower: number;
  /** How dark the sun's shadows fall (1 none of the sun gets through). */
  shadow: number;
  /** The sky's light from above, the ground's bounce from below, and their strength. */
  sky: RGB;
  ground: RGB;
  skyPower: number;
  /** The rock's painted ramp (look.ts RAMP): the colours a lit amount maps to, the mist's and the canyon floor's. */
  ramp: { deep: RGB; shade: RGB; half: RGB; sun: RGB; mist: RGB; floor: RGB };
  /** How thick the mist lies in the low ground (1 as before). */
  mist: number;
  /** The dressing cards' tint (on the colour each was made with). */
  card: RGB;
  /** Clouds drifting over the sun: how much of the sun a cloud takes (0 a clear sky). */
  clouds: number;
  /** God rays: how bright the sunlit air between the ground and the eye is (0 none), and how high the air reaches (m). */
  shafts: number;
  shaftTop: number;
  /** The grade over the frame. */
  grade: { exposure: number; sat: number; contrast: number; vignette: number; cool: RGB; warm: RGB };
}

/** As the fight was lit before (world.ts's SUN, look.ts's RAMP, the grade's numbers), to compare. */
export const BEFORE: LightRig = {
  name: 'before',
  from: [-0.62, 0.74, 0.28],
  sun: [1.0, 0.8, 0.58],
  sunPower: 1.7,
  shadow: 0.75,
  sky: [0.55, 0.6, 0.95],
  ground: [0.38, 0.3, 0.26],
  skyPower: 0.4,
  ramp: {
    deep: [0.2, 0.17, 0.2],
    shade: [0.46, 0.4, 0.42],
    half: [0.95, 0.82, 0.68],
    sun: [1.5, 1.22, 0.86],
    mist: [0.66, 0.68, 0.74],
    floor: [0.66, 0.72, 0.84],
  },
  mist: 1,
  clouds: 0,
  shafts: 0,
  shaftTop: 12,
  card: [1, 1, 1],
  grade: { exposure: 1, sat: 1.08, contrast: 1.06, vignette: 0.5, cool: [-0.01, 0, 0.035], warm: [0.03, 0.012, -0.03] },
};

export const LIGHTS: readonly LightRig[] = [
  // the painting: the sun low from the left and a little toward the eye (about 27° up), so every wall's lit face
  // and long shadow read; gold on the tops, a cool blue-grey shade, high-key, a light vignette
  {
    name: 'painting',
    from: [-0.82, 0.5, 0.28],
    sun: [1.0, 0.84, 0.6],
    sunPower: 2.1,
    shadow: 0.85,
    sky: [0.5, 0.6, 0.95],
    ground: [0.5, 0.38, 0.28],
    skyPower: 0.55,
    ramp: {
      deep: [0.2, 0.22, 0.3],
      shade: [0.46, 0.47, 0.55],
      half: [1.08, 0.92, 0.7],
      sun: [1.78, 1.42, 0.96],
      mist: [0.74, 0.78, 0.86],
      floor: [0.6, 0.68, 0.84],
    },
    mist: 0.55,
    clouds: 0.55,
    shafts: 0.5,
    shaftTop: 14,
    card: [1.08, 1.0, 0.88],
    grade: { exposure: 1.0, sat: 1.12, contrast: 1.1, vignette: 0.28, cool: [-0.02, 0.0, 0.05], warm: [0.05, 0.02, -0.04] },
  },
  // golden hour: lower still (about 18°), orange light, violet shade, the longest shadows
  {
    name: 'golden',
    from: [-0.88, 0.33, 0.34],
    sun: [1.0, 0.7, 0.42],
    sunPower: 2.3,
    shadow: 0.88,
    sky: [0.45, 0.5, 0.95],
    ground: [0.55, 0.36, 0.24],
    skyPower: 0.5,
    ramp: {
      deep: [0.2, 0.16, 0.3],
      shade: [0.46, 0.38, 0.55],
      half: [1.12, 0.8, 0.55],
      sun: [1.85, 1.25, 0.72],
      mist: [0.8, 0.72, 0.78],
      floor: [0.64, 0.63, 0.78],
    },
    mist: 0.7,
    clouds: 0.45,
    shafts: 1.1,
    shaftTop: 16,
    card: [1.12, 0.94, 0.78],
    grade: { exposure: 1.05, sat: 1.16, contrast: 1.12, vignette: 0.35, cool: [-0.01, -0.01, 0.06], warm: [0.07, 0.02, -0.05] },
  },
  // overcast: the sun high and soft behind cloud, little shadow, the colours quiet and even (the forms read by the
  // paint alone)
  {
    name: 'overcast',
    from: [-0.35, 0.9, 0.25],
    sun: [0.95, 0.93, 0.88],
    sunPower: 1.4,
    shadow: 0.45,
    sky: [0.75, 0.8, 0.9],
    ground: [0.45, 0.42, 0.38],
    skyPower: 0.9,
    ramp: {
      deep: [0.32, 0.32, 0.36],
      shade: [0.6, 0.6, 0.63],
      half: [0.98, 0.93, 0.85],
      sun: [1.3, 1.22, 1.08],
      mist: [0.78, 0.8, 0.84],
      floor: [0.7, 0.74, 0.8],
    },
    mist: 0.8,
    clouds: 0,
    shafts: 0,
    shaftTop: 12,
    card: [0.98, 0.98, 0.96],
    grade: { exposure: 1.06, sat: 0.92, contrast: 1.0, vignette: 0.3, cool: [0, 0, 0.02], warm: [0.01, 0.005, -0.01] },
  },
  // dusk: the sun on the horizon, red-orange on the high lips only, the canyon in deep blue under heavy mist
  {
    name: 'dusk',
    from: [-0.92, 0.2, 0.33],
    sun: [1.0, 0.55, 0.32],
    sunPower: 2.0,
    shadow: 0.92,
    sky: [0.35, 0.42, 0.85],
    ground: [0.35, 0.25, 0.25],
    skyPower: 0.6,
    ramp: {
      deep: [0.12, 0.12, 0.24],
      shade: [0.3, 0.3, 0.48],
      half: [0.95, 0.62, 0.45],
      sun: [1.7, 1.0, 0.58],
      mist: [0.5, 0.52, 0.7],
      floor: [0.42, 0.46, 0.7],
    },
    mist: 1.1,
    clouds: 0.3,
    shafts: 1.2,
    shaftTop: 16,
    card: [0.85, 0.75, 0.75],
    grade: { exposure: 1.0, sat: 1.1, contrast: 1.12, vignette: 0.45, cool: [-0.02, 0, 0.07], warm: [0.06, 0.01, -0.04] },
  },
  BEFORE,
];

const Q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
/** The setup the fight opens on (&light=<name>, or the first). */
export const LIGHT_START = Math.max(
  0,
  LIGHTS.findIndex((l) => l.name === Q?.get('light')),
);

/** Lays a setup's ramp on the rock's ramp colours (shared by every rock material as its uniforms). */
export function setRamp(ramp: Record<string, THREE.Color>, r: LightRig['ramp']) {
  for (const k of ['deep', 'shade', 'half', 'sun', 'mist', 'floor'] as const) ramp[k]!.setRGB(...r[k]);
}

/** How high the sun stands (the sine of its height over the ground). */
export function sunHeight(l: LightRig) {
  const [x, y, z] = l.from;
  return y / Math.hypot(x, y, z);
}

/** The rock's light gain for a setup (look.ts LIGHT_K): the old sun's height over this one's, times how much stronger
 *  this sun is, so flat sunlit ground reads as lit as it did and only what turns from the sun darkens. */
export function rockGain(l: LightRig) {
  return (sunHeight(BEFORE) / Math.max(0.15, sunHeight(l))) * (l.sunPower / BEFORE.sunPower);
}

/**
 * The sky's share of every shader that takes the sun (the rock, look.ts; the figures, fig3d/shade.ts), set by the
 * setup: the clouds' clock, strength and wind, and where the sun stands (its slant, so a cloud's shadow on a wall
 * lines up with its shadow on the ground); the god rays' strength, colour, height and the sun's shadow matrix.
 */
export const SKY = {
  uCloudT: { value: 0 },
  uCloudK: { value: 0 },
  uCloudWind: { value: new THREE.Vector2(0.012, 0.005) },
  uSunSlant: { value: new THREE.Vector2() },
  uShaftK: { value: 0 },
  uShaftTop: { value: 12 },
  uShaftCol: { value: new THREE.Color() },
  uSunShadowMat: { value: new THREE.Matrix4() },
};

/** Sets the sky's uniforms for a setup. */
export function setSky(l: LightRig) {
  const [x, y, z] = l.from;
  SKY.uSunSlant.value.set(x / Math.max(0.15, y), z / Math.max(0.15, y));
  SKY.uCloudK.value = l.clouds;
  SKY.uShaftK.value = l.shafts;
  SKY.uShaftTop.value = l.shaftTop;
  SKY.uShaftCol.value.setRGB(...l.ramp.sun).multiply(new THREE.Color(...l.sun));
}

/**
 * The clouds' shadow at a world point (metres): 0 clear, up to uCloudK under a cloud. Soft blobs about 40 m across
 * drifting with the wind; a point is shaded by the cloud the sun's ray through it passes, so walls and ground agree.
 */
export const CLOUD_GLSL = /* glsl */ `
uniform float uCloudT, uCloudK;
uniform vec2 uCloudWind, uSunSlant;
float cldH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cldN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cldH(i), cldH(i + vec2(1.0, 0.0)), f.x), mix(cldH(i + vec2(0.0, 1.0)), cldH(i + vec2(1.0, 1.0)), f.x), f.y);
}
float cloudAt(vec3 wp) {
  if (uCloudK <= 0.0) return 0.0;
  vec2 p = (wp.xz - uSunSlant * wp.y) / 38.0 + uCloudWind * uCloudT;
  float n = cldN(p) * 0.62 + cldN(p * 2.13 + 5.2) * 0.38;
  return smoothstep(0.46, 0.7, n) * uCloudK;
}
`;
