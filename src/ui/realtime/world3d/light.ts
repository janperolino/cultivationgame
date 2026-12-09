// R5.10.7, the light (Jan, after the figure looks: "it doesnt make too much differences since its only on the
// character ... should we do lighting first then?"; then "Maybe add shadows and god rays to make it look more
// cinematic/dramatic", and "it should depend on the time the fight started"). The fight's whole frame lit as the
// painted canyon is (art/terrain/To paint/canyon-190m/outputs/canyon-190m.png) at its hour, and by the hour the fight
// began at otherwise: dawn, golden hour, the painting's morning, noon, dusk and night are keyframes blended by how
// high the sun stands (lightAt). K moves the hour on by one double-hour in the fight, to look through the day;
// &hour= (a clock hour) opens on one, &light=before as it was before this phase.
//
// A light is every number it is made of, since the rock does not take the sun's light as it is: its material reads
// how lit a point is and paints it through a ramp of four colours (look.ts RAMP), so the ramp is part of the light.
// The rest: the sun (where it stands, its colour and strength, how dark its shadows fall), the sky's light and the
// ground's bounce (which is what the figures' shade takes), the mist, the dressing cards' tint (they are flat
// pictures, unlit), clouds and god rays, and the grade over the frame.
import * as THREE from 'three';
import { BRANCHES, HOURS_PER_DAY } from '../../../content/hours.ts';
import { SUN_SIDE, sunAt } from '../../../core/sun.ts';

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

/**
 * The light by the hour (Jan: "it should depend on the time the fight started"). A fight is lit by the world day's
 * moment it began at (RtDuelSetup's `day`), through core/sun.ts, the same sun the cultivation seat draws: it rises on
 * the left mid-卯, stands highest mid-午 and sets on the right mid-酉, and at night a moon takes its place across the
 * sky. Where it stands comes from the hour; everything else (colours, ramp, mist, clouds, god rays, grade) is blended
 * between these keyframes by how high it stands, so dawn and dusk are alike and every hour between is a blend.
 */
const KEYS: readonly { at: number; rig: LightRig }[] = [
  // night: a cool moon, the canyon in deep blue, faint moonbeams in the mist
  {
    at: -0.18,
    rig: {
      name: 'night',
      from: [0, 1, 0],
      sun: [0.55, 0.65, 1.0],
      sunPower: 0.9,
      shadow: 0.7,
      sky: [0.2, 0.25, 0.5],
      ground: [0.1, 0.1, 0.15],
      skyPower: 0.35,
      ramp: {
        deep: [0.06, 0.07, 0.14],
        shade: [0.14, 0.16, 0.3],
        half: [0.35, 0.4, 0.6],
        sun: [0.6, 0.7, 0.95],
        mist: [0.3, 0.34, 0.48],
        floor: [0.4, 0.45, 0.65],
      },
      mist: 1.1,
      clouds: 0.4,
      shafts: 0.6,
      shaftTop: 14,
      card: [0.45, 0.5, 0.7],
      grade: { exposure: 0.95, sat: 0.8, contrast: 1.08, vignette: 0.55, cool: [-0.02, 0, 0.06], warm: [0, 0, 0] },
    },
  },
  // dawn and dusk: the sun on the horizon, red-orange on the high lips only, the canyon in deep blue under heavy mist
  {
    at: -0.02,
    rig: {
      name: 'dusk',
      from: [0, 1, 0],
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
  },
  // golden hour: orange light, violet shade, the longest shadows
  {
    at: 0.22,
    rig: {
      name: 'golden',
      from: [0, 1, 0],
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
  },
  // the painting's hour (about 30° up): gold on the tops, a cool blue-grey shade, high-key, a light vignette
  {
    at: 0.5,
    rig: {
      name: 'painting',
      from: [0, 1, 0],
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
  },
  // noon: the sun high and near white, short shadows, the mist burnt off
  {
    at: 1,
    rig: {
      name: 'noon',
      from: [0, 1, 0],
      sun: [1.0, 0.95, 0.86],
      sunPower: 2.0,
      shadow: 0.8,
      sky: [0.6, 0.7, 1.0],
      ground: [0.5, 0.42, 0.34],
      skyPower: 0.6,
      ramp: {
        deep: [0.24, 0.24, 0.3],
        shade: [0.52, 0.5, 0.56],
        half: [1.0, 0.9, 0.76],
        sun: [1.6, 1.42, 1.1],
        mist: [0.78, 0.8, 0.86],
        floor: [0.66, 0.72, 0.84],
      },
      mist: 0.35,
      clouds: 0.45,
      shafts: 0.3,
      shaftTop: 12,
      card: [1.04, 1.0, 0.94],
      grade: { exposure: 1.0, sat: 1.05, contrast: 1.06, vignette: 0.3, cool: [-0.01, 0, 0.03], warm: [0.03, 0.015, -0.02] },
    },
  },
];

/** A blend of two of the same shape (numbers, and arrays and records of them), `t` of the way from `a` to `b`. */
function blend<T>(a: T, b: T, t: number): T {
  if (typeof a === 'number') return (a + ((b as number) - a) * t) as T;
  if (Array.isArray(a)) return a.map((x, i) => blend(x, (b as unknown[])[i], t)) as T;
  if (a && typeof a === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(a)) out[k] = blend((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], t);
    return out as T;
  }
  return (t < 0.5 ? a : b) as T;
}

/** The morning hour the dev screen opens on when no life is open: the sun about 30° up on the left, the painting's. */
export const DEV_DAY = 4.5 / HOURS_PER_DAY;

/** The light at a moment of the world day. */
export function lightAt(day: number): LightRig {
  const s = sunAt(day);
  const alt = s.altitude;
  let i = KEYS.findIndex((k) => k.at >= alt);
  if (i < 0) i = KEYS.length - 1;
  const rig =
    i === 0 ? KEYS[0]!.rig : blend(KEYS[i - 1]!.rig, KEYS[i]!.rig, (alt - KEYS[i - 1]!.at) / (KEYS[i]!.at - KEYS[i - 1]!.at));
  // where it stands: the sun along its arc (from the left at dawn, a little toward the eye so lit faces show), or
  // under the horizon the moon across the sky from it; just under the horizon the sun still lights from its edge
  const moon = alt < -0.1;
  const phi = moon ? s.phi + Math.PI : s.phi;
  const from: [number, number, number] = [SUN_SIDE * Math.cos(phi), Math.max(moon ? 0.25 : 0.35, Math.sin(phi)), 0.3];
  return { ...rig, name: hourName(day), from };
}

/** The double-hour a moment falls in, as the dev line shows it: "辰 morning (7–9)". */
export function hourName(day: number) {
  const b = BRANCHES[Math.floor(sunAt(day).hour) % HOURS_PER_DAY]!;
  return `${b.hanzi} ${b.time} (${b.clock})`;
}

/** The light the fight shows: the hour's, or as it was before this phase with &light=before, to compare. */
export const BEFORE_ON = typeof location !== 'undefined' && new URLSearchParams(location.search).get('light') === 'before';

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
