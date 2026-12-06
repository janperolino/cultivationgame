// R5.10, the fight drawn in 3D: the painterly look (docs/mockups/r5-10-look.md). The way stylized 3D games with a
// fixed camera get a painted look rather than a CG one (Tunic, Death's Door, Diablo IV, HD-2D; the survey in the
// mockup's notes): painted textures carry the detail, and the light is a painter's, not a physicist's.
//
// - **A light ramp.** Three.js lights the surface as usual (sun, sky, its shadows), then how lit a point is is read
//   back and remapped through a painted ramp: deep shadow a cool violet, the half-light a dusty neutral, the sun a
//   warm gold. So shadows are coloured, never grey, and the turn from light to shade is soft and wide.
// - **A brushed terminator.** The ramp is read at a point nudged by noise fixed to the world, so the edge between
//   light and shade wanders like a brush's, not a CG line.
// - **The painter's cues** (R5.7's depth study, rockGround.ts's cues): a warm lit lip, a cool dark foot, a warm rim
//   on the tops, the canyon floor darker and cooler.
// - **Mist** lying in the low ground, in drifting wisps, as the painted canyon has it.
// - **A colour grade and a vignette** (gradePass): the anchors' dark edges and their warm-cool split.
//
// Kept from R5.7 (rockBake.ts): the painted face strip laid across the walls by world height, its broad light
// taken out; the painted ground on the tops; the procedural strata relief.
import * as THREE from 'three';

/** The look's switches and numbers (the study's flags; the fight takes the defaults). */
export interface LookOptions {
  /** The painted ramp in place of plain light. */
  ramp: boolean;
  /** Mist in the low ground. */
  mist: boolean;
  /** How much the noise moves the light's edge (0 none). */
  brush: number;
  /** Below this height (metres) mist gathers, thickest at `mistFloor`. */
  mistTop: number;
  mistFloor: number;
}

export const LOOK: LookOptions = { ramp: true, mist: true, brush: 0.22, mistTop: 6, mistFloor: 0 };

/** The ramp, as colours a lit amount maps to (linear light; the sun's full light is about 1.6 of it). */
export const RAMP = {
  deep: new THREE.Color(0.2, 0.17, 0.2),
  shade: new THREE.Color(0.46, 0.4, 0.42),
  half: new THREE.Color(0.95, 0.82, 0.68),
  sun: new THREE.Color(1.5, 1.22, 0.86),
  mist: new THREE.Color(0.66, 0.68, 0.74),
  /** The canyon floor's cool slate (the painting's floor is grey-blue under warm walls). */
  floor: new THREE.Color(0.66, 0.72, 0.84),
};

/** The strata's relief, per pixel (rockBake.ts's: each layer a lit ledge over an undercut, cracks). */
export const RELIEF = /* glsl */ `
float rh(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float rn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rh(i.x + i.y * 57.0), rh(i.x + 1.0 + i.y * 57.0), f.x), mix(rh(i.x + (i.y + 1.0) * 57.0), rh(i.x + 1.0 + (i.y + 1.0) * 57.0), f.x), f.y);
}
float fbm(vec2 p) { return rn(p) * 0.5 + rn(p * 2.03 + 7.1) * 0.3 + rn(p * 4.1 + 3.3) * 0.2; }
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

/** R5.10.1: the canyon kit's painted textures (art/terrain/To paint/canyon-kit/outputs), and how hard the height map
 *  bends the light (low: done.md calls it an interpretation, not calibrated relief). */
export interface KitPaint {
  strata: THREE.Texture;
  height: THREE.Texture;
  tops: [THREE.Texture, THREE.Texture, THREE.Texture];
  bump: number;
}

/**
 * The rock's material: Lambert's light (so three's sun, sky and shadows work) under the painter's ramp, on the
 * painted face strip and ground. `face` is the strip with its broad light taken out (rockBake.ts detail()), `top` the
 * ground patch. `time` is a uniform the mist drifts by.
 */
export function rockMaterial(face: THREE.Texture, top: THREE.Texture, o: LookOptions = LOOK, kit?: KitPaint) {
  const time = { value: 0 };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  if (kit) mat.customProgramCacheKey = () => 'rock-kit';
  mat.onBeforeCompile = (sh) => {
    if (kit) {
      sh.uniforms.tStrata = { value: kit.strata };
      sh.uniforms.tHeight = { value: kit.height };
      sh.uniforms.tTop1 = { value: kit.tops[0] };
      sh.uniforms.tTop2 = { value: kit.tops[1] };
      sh.uniforms.tTop3 = { value: kit.tops[2] };
      sh.uniforms.uBump = { value: kit.bump };
    }
    sh.uniforms.tFace = { value: face };
    sh.uniforms.tTop = { value: top };
    sh.uniforms.uTime = time;
    sh.uniforms.uDeep = { value: RAMP.deep };
    sh.uniforms.uShade = { value: RAMP.shade };
    sh.uniforms.uHalf = { value: RAMP.half };
    sh.uniforms.uSun = { value: RAMP.sun };
    sh.uniforms.uMist = { value: RAMP.mist };
    sh.uniforms.uFloor = { value: RAMP.floor };
    sh.uniforms.uBrush = { value: o.brush };
    sh.uniforms.uMistBand = { value: new THREE.Vector2(o.mistFloor, o.mistTop) };
    sh.defines = {
      ...(sh.defines ?? {}),
      ...(o.ramp ? { RAMP: 1 } : {}),
      ...(o.mist ? { MIST: 1 } : {}),
      ...(kit ? { KIT: 1 } : {}),
    };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 cue;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying vec4 vCue;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normal;\nvCue = cue;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D tFace;
        uniform sampler2D tTop;
        uniform float uTime;
        uniform vec3 uDeep, uShade, uHalf, uSun, uMist, uFloor;
        uniform float uBrush;
        uniform vec2 uMistBand;
        varying vec3 vWP;
        varying vec3 vWN;
        varying vec4 vCue;
        #ifdef KIT
        uniform sampler2D tStrata, tHeight, tTop1, tTop2, tTop3;
        uniform float uBump;
        #endif
        ${RELIEF}
        vec3 rampOf(float l) {
          vec3 c = mix(uDeep, uShade, smoothstep(0.0, 0.25, l));
          c = mix(c, uHalf, smoothstep(0.25, 0.6, l));
          return mix(c, uSun, smoothstep(0.6, 1.3, l));
        }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 nn = normalize(vWN);
        #ifdef KIT
        // R5.10.1, the canyon kit painted (art/terrain/To paint/canyon-kit): the three ground tiles blended by noise
        // over the tops, the strata tile round every wall by world height; the pieces' own tints left out
        if (vCue.w < 0.5) {
          vec2 gp = vWP.xz / 16.0;
          vec3 ga = texture2D(tTop1, gp).rgb;
          vec3 gb = texture2D(tTop2, gp * 0.93 + 0.31).rgb;
          vec3 gc = texture2D(tTop3, gp * 1.07 + 0.57).rgb;
          vec3 g = mix(ga, gb, smoothstep(0.38, 0.62, fbm(vWP.xz / 19.0)));
          g = mix(g, gc, smoothstep(0.42, 0.66, fbm(vWP.xz / 27.0 + 9.1)));
          diffuseColor.rgb = g * mix(vec3(1.0), vec3(1.12, 1.06, 0.95), vCue.z);
          float lowG = 1.0 - smoothstep(uMistBand.x, uMistBand.y, vWP.y);
          float gl = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(gl) * uFloor * 1.15, lowG * 0.5);
        } else if (vCue.w < 1.5) {
          vec2 wt = normalize(vec2(-nn.z, nn.x) + 1e-5);
          vec3 st = texture2D(tStrata, vec2(dot(vWP.xz, wt) / 32.0, vWP.y / 16.0)).rgb;
          diffuseColor.rgb = st;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.2, 1.12, 0.98), vCue.x);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.7, 0.72, 0.8), vCue.y);
        } else
        #endif
        if (vCue.w < 0.5) {
          // a top: the painted ground in two scales, so it doesn't tile at 16 m; a warm rim at the lip
          vec3 g1 = texture2D(tTop, vWP.xz / 16.0).rgb;
          vec3 g2 = texture2D(tTop, vWP.xz / 41.0 + 0.37).rgb;
          diffuseColor.rgb *= mix(g1, g2, smoothstep(0.35, 0.65, fbm(vWP.xz / 23.0))) * 1.3;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.14, 1.08, 0.96), vCue.z);
          // the low ground cool slate, the raised ground warm
          float lowG = 1.0 - smoothstep(uMistBand.x, uMistBand.y, vWP.y);
          float gl = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(gl) * uFloor * 1.15, lowG * 0.75);
        } else if (vCue.w < 1.5) {
          vec2 w2 = pow(abs(nn.xz) + 0.05, vec2(4.0));
          w2 /= (w2.x + w2.y);
          vec3 dx = texture2D(tFace, vec2(vWP.z / 30.0, vWP.y / 6.5)).rgb;
          vec3 dz = texture2D(tFace, vec2(vWP.x / 30.0, vWP.y / 6.5)).rgb;
          vec3 d = pow((dx * w2.x + dz * w2.y) * 2.2, vec3(1.6));
          diffuseColor.rgb *= mix(vec3(1.0), d, 0.6);
          if (abs(nn.y) < 0.6) diffuseColor.rgb *= relief(vWP, nn).w;
          // strata by height: a slow band of hue up the walls (ochre, rust, pale) so a layer reads across the canyon
          float band = fbm(vec2(vWP.y / 2.2, 0.5));
          diffuseColor.rgb *= mix(vec3(1.06, 0.95, 0.84), vec3(0.94, 0.98, 1.04), band);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.26, 1.16, 0.98), vCue.x);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.64, 0.66, 0.76), vCue.y);
        } else if (vCue.w > 2.5) {
          // a boulder or a stone on the ground (things.ts): the painted strip from its three sides at its own
          // scale, the painted ground on what faces up, the strata's relief on what stands
          vec3 aw = pow(abs(nn) + 0.05, vec3(4.0));
          aw /= (aw.x + aw.y + aw.z);
          vec3 sx = texture2D(tFace, vec2(vWP.z, vWP.y) / vec2(9.0, 3.2)).rgb;
          vec3 sz = texture2D(tFace, vec2(vWP.x, vWP.y) / vec2(9.0, 3.2)).rgb;
          vec3 st = pow((sx * aw.x + sz * aw.z) / max(aw.x + aw.z, 1e-3) * 2.2, vec3(1.6));
          vec3 up = texture2D(tTop, vWP.xz / 7.0).rgb * 1.2;
          diffuseColor.rgb *= mix(mix(vec3(1.0), st, 0.65), up, smoothstep(0.55, 0.85, nn.y));
          if (abs(nn.y) < 0.6) diffuseColor.rgb *= mix(1.0, relief(vWP * 1.6, nn).w, 0.7);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        #ifdef KIT
        if (vCue.w > 0.5 && vCue.w < 1.5 && abs(normalize(vWN).y) < 0.6) {
          // the painted height map's slope, at a low strength (done.md: an interpretation, not calibrated relief)
          vec3 kn = normalize(vWN);
          vec2 kt = normalize(vec2(-kn.z, kn.x) + 1e-5);
          vec2 kuv = vec2(dot(vWP.xz, kt) / 32.0, vWP.y / 16.0);
          float h0 = texture2D(tHeight, kuv).r;
          float hu = texture2D(tHeight, kuv + vec2(2.0 / 2048.0, 0.0)).r;
          float hv = texture2D(tHeight, kuv + vec2(0.0, 2.0 / 1024.0)).r;
          vec3 kb = normalize(kn - (vec3(kt.x, 0.0, kt.y) * (hu - h0) + vec3(0.0, 1.0, 0.0) * (hv - h0)) * uBump);
          normal = normalize((viewMatrix * vec4(kb, 0.0)).xyz);
        }
        #else
        if (vCue.w > 0.5 && vCue.w < 1.5 && abs(normalize(vWN).y) < 0.6) {
          normal = normalize((viewMatrix * vec4(relief(vWP, normalize(vWN)).xyz, 0.0)).xyz);
        }
        #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        #ifdef RAMP
        {
          // how lit the point is (the light over the albedo), nudged by world noise, through the painted ramp
          vec3 lit = outgoingLight / max(diffuseColor.rgb, vec3(1e-3));
          float l = dot(lit, vec3(0.3, 0.55, 0.15));
          l += (fbm(vWP.xz * 0.9 + vWP.y * 0.7) - 0.5) * uBrush * 2.0;
          outgoingLight = diffuseColor.rgb * rampOf(max(l, 0.0));
        }
        #endif
        #ifdef MIST
        {
          // mist lies in the low ground in drifting wisps, lit by the sun
          float low = 1.0 - smoothstep(uMistBand.x, uMistBand.y, vWP.y);
          vec2 p = vWP.xz / 14.0 + vec2(uTime * 0.02, uTime * 0.007);
          float wisp = smoothstep(0.45, 0.9, fbm(p + fbm(p * 0.5 + 3.0) * 1.3));
          float m = clamp(low * wisp * 0.6, 0.0, 0.6);
          outgoingLight = mix(outgoingLight, uMist, m);
        }
        #endif
        #include <opaque_fragment>`,
      );
  };
  return { material: mat, time };
}

/**
 * The colour grade and vignette, after the picture is in display colour: shadows lifted toward a cool blue,
 * the light toward warm, a little more saturation and contrast, and dark edges like the anchors' paintings.
 */
export const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uVignette: { value: 0.55 },
    uSat: { value: 1.08 },
    uContrast: { value: 1.06 },
    uAspect: { value: 16 / 9 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette, uSat, uContrast, uAspect;
    varying vec2 vUv;
    void main() {
      vec4 t = texture2D(tDiffuse, vUv);
      vec3 c = t.rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // split tone: cool shadows, warm light
      c += mix(vec3(-0.01, 0.0, 0.035), vec3(0.03, 0.012, -0.03), smoothstep(0.15, 0.75, l));
      c = mix(vec3(l), c, uSat);
      c = (c - 0.5) * uContrast + 0.5;
      vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
      float v = smoothstep(0.35, 1.05, length(q) / (0.5 * uAspect) * 1.25);
      c *= 1.0 - uVignette * v;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), t.a);
    }`,
};
