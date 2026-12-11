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
import { CLOUD_GLSL, SKY } from './light.ts';
import { MARKS, MARKS_GLSL } from './marks.ts';
import { STYLE_U } from './style.ts';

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

/**
 * R5.10.7, the light setups (light.ts): every rock material's share of them. `gain` scales how lit a point reads, so
 * flat ground in the sun stays lit however low the sun stands (a painter keeps sunlit ground bright at golden hour;
 * only the faces turned away go dark), and `mist` how thick the low ground's mist lies.
 */
export const LIGHT_K = { gain: { value: 1 }, mist: { value: 1 } };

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
  /** The look study's take A (docs/mockups/r5-10-1-kit-look.md): the kit's tiers in metres (an n × n float texture),
   *  so the paint knows each wall's foot and crown and each top's level and lips. */
  tiers?: { tex: THREE.Texture; half: number; cell: number; n: number; tier: number };
}

/** The painted ramp a lit amount is read through (RAMP's colours as uDeep, uShade, uHalf, uSun). */
const RAMP_GLSL = /* glsl */ `
        vec3 rampOf(float l) {
          vec3 c = mix(uDeep, uShade, smoothstep(0.0, 0.25, l));
          c = mix(c, uHalf, smoothstep(0.25, 0.6, l));
          return mix(c, uSun, smoothstep(0.6, 1.3, l));
        }`;

/**
 * The effects' own lights (the VFX library's point lights, vfx/vfx3d.ts), apart from the sun's: the ramp turns light
 * into one brightness, which took a fire's orange off the ground. Inside main, after three's lights: `fxLit` is what
 * the point lights alone gave the diffuse (over the albedo, as directDiffuse is), taken out of the ramp's light and
 * added back after it in its own colour.
 */
const FX_LIGHT_GLSL = /* glsl */ `
        vec3 fxLit = vec3(0.0);
        #if NUM_POINT_LIGHTS > 0
        {
          PointLight fxPl;
          IncidentLight fxIl;
          #pragma unroll_loop_start
          for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
            fxPl = pointLights[ i ];
            getPointLightInfo( fxPl, geometryPosition, fxIl );
            fxLit += saturate( dot( geometryNormal, fxIl.direction ) ) * fxIl.color;
          }
          #pragma unroll_loop_end
          fxLit *= RECIPROCAL_PI;
        }
        #endif`;

/**
 * Lazy-loaded seamless painted textures for the unified painterly style (`public/style/`):
 * watercolor washes for broad smooth brush planes, and painted sedimentary strata for cliff walls.
 * Starts with 1x1 neutral grey textures so rendering & Node unit tests never block.
 */
function neutralTex(v = 128): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

export const PAINT_TEX = {
  tWashStone: { value: neutralTex(140) as THREE.Texture },
  tWashDirt: { value: neutralTex(120) as THREE.Texture },
  tPaintStrata: { value: neutralTex(140) as THREE.Texture },
  tRockTop: { value: neutralTex(140) as THREE.Texture },
  tRockChisel: { value: neutralTex(136) as THREE.Texture },
  tGroundEarth: { value: neutralTex(140) as THREE.Texture },
  tGroundMeadow: { value: neutralTex(132) as THREE.Texture },
};

/** Village Street ground-zoning shader uniforms (roads, mossy courtyards, curbs, rural meadow edge). */
export const VILLAGE_GROUND_U = {
  tVillageZone: { value: neutralTex(0) as THREE.Texture },
  tVillageCobble: { value: neutralTex(140) as THREE.Texture },
  tVillageCourtyard: { value: neutralTex(140) as THREE.Texture },
  uVillageOn: { value: 0 },
  uVillageHalf: { value: 100 },
};

let villageGroundTexLoaded = false;
export function setVillageGround(zoneTex: THREE.Texture | null, half = 100) {
  VILLAGE_GROUND_U.uVillageOn.value = zoneTex ? 1 : 0;
  VILLAGE_GROUND_U.uVillageHalf.value = half;
  VILLAGE_GROUND_U.tVillageZone.value = zoneTex ?? neutralTex(0);
  if (!zoneTex || villageGroundTexLoaded || typeof window === 'undefined' || typeof document === 'undefined') return;
  villageGroundTexLoaded = true;
  const loader = new THREE.TextureLoader();
  const base = `${import.meta.env.BASE_URL}village/`;
  const load = (file: string, slot: { value: THREE.Texture }) => {
    loader.load(
      `${base}${file}`,
      (tex) => {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        slot.value = tex;
      },
      undefined,
      () => {},
    );
  };
  load('V_road_cobble.png', VILLAGE_GROUND_U.tVillageCobble);
  load('V_courtyard_pave.png', VILLAGE_GROUND_U.tVillageCourtyard);
}

let paintTexLoaded = false;
export function loadPaintTextures() {
  if (paintTexLoaded || typeof window === 'undefined' || typeof document === 'undefined') return;
  paintTexLoaded = true;
  const loader = new THREE.TextureLoader();
  const base = `${import.meta.env.BASE_URL}style/`;
  const load = (file: string, slot: { value: THREE.Texture }) => {
    loader.load(
      `${base}${file}`,
      (tex) => {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        slot.value = tex;
      },
      undefined,
      () => {},
    );
  };
  load('wash-stone.webp', PAINT_TEX.tWashStone);
  load('wash-dirt.webp', PAINT_TEX.tWashDirt);
  load('strata.webp', PAINT_TEX.tPaintStrata);
  load('rock-top.webp', PAINT_TEX.tRockTop);
  load('rock-chisel.webp', PAINT_TEX.tRockChisel);
  load('ground-earth.webp', PAINT_TEX.tGroundEarth);
  load('ground-meadow.webp', PAINT_TEX.tGroundMeadow);
}

/**
 * R5.10.7's painting styles on the clay (style.ts):
 * - In legacy dramatic/soft: stand-in sandstone by slope + sharp edge highlights.
 * - In unified painted/sacred: broad watercolor washes (zero noisy grit), horizontal warm ochre & cool slate-blue
 *   sedimentary strata bands on vertical faces, rock-to-floor base contact AO (vCue.y), sunlit top lip warmth,
 *   optional upward-facing snow/frost (uSnow), and low-lying valley recess mist.
 */
const STYLE_GLSL = /* glsl */ `
        uniform float uStyleOn, uRidge, uRidgeSun, uValley, uEdgePx, uGrit, uFine, uStains, uFloorTop;
        uniform float uPaint, uSnow, uFootAO, uStrata, uMistBand, uDetailFocus, uOpenDetail, uBrushStep, uStyleTime;
        uniform float uRegStrataK, uRegMoss, uRegMeadow, uRegPathWidth, uRegMistK;
        uniform vec3 uRegFloorA, uRegFloorB, uRegTop, uRegFaceWarm, uRegFaceDark, uRegFaceAccent;
        uniform vec3 uRegMeadowTint, uRegSunTint, uRegShadeTint;
        uniform sampler2D tWashStone, tWashDirt, tPaintStrata, tRockTop, tRockChisel, tGroundEarth, tGroundMeadow;
        uniform sampler2D tVillageZone, tVillageCobble, tVillageCourtyard;
        #ifdef CLAY_NO_VILLAGE
          // (no village on this ground: its paving, courtyards and kerbs are compiled out, as uVillageOn at 0 draws
          // them; they were nearly half of this shader's compile, 1.6 of 3.5 s on a GTX 1650)
          #define uVillageOn 0.0
          uniform float uVillageHalf;
        #else
          uniform float uVillageOn, uVillageHalf;
        #endif
        varying vec3 vBary;
        varying vec3 vEdge;
        varying vec4 vCue;
        uniform vec3 uTopTint, uFaceTint, uFloorTint;
        float sh1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        vec2 sh2(vec2 p) {
          return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
        }
        float sn(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(sh1(i), sh1(i + vec2(1, 0)), f.x), mix(sh1(i + vec2(0, 1)), sh1(i + vec2(1, 1)), f.x), f.y);
        }
        // Smooth-beveled 2D Voronoi chiseled stone facets: returns (tiltX, tiltY, seam01) to break flat low-poly planes into carved blocks
        vec3 rockFacet(vec2 p) {
          vec2 i = floor(p);
          float d1 = 8.0, d2 = 8.0;
          vec2 id1 = vec2(0.0);
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec2 c = i + vec2(float(x), float(y));
              vec2 pt = c + 0.16 + 0.68 * sh2(c);
              float d = length(pt - p);
              if (d < d1) {
                d2 = d1;
                d1 = d;
                id1 = c;
              } else if (d < d2) {
                d2 = d;
              }
            }
          }
          float edge = smoothstep(0.0, 0.18, d2 - d1);
          vec2 tilt = (sh2(id1 + vec2(19.3, 7.1)) - 0.5) * 2.0 * edge;
          return vec3(tilt, 1.0 - edge);
        }
        // Sculptural 3D painterly normal relief (runs at normal_fragment_maps BEFORE Three.js directional/shadow lighting):
        // derives clean, non-crunchy bevel normals from chiseled stone fractures, stepped horizontal strata ledges, faceted rock
        // sub-planes, and broad rolling ground brushstrokes so sunlight & shadows genuinely wrap around 3D carved forms.
        void styleNormal(inout vec3 nView) {
          if (uStyleOn < 0.5 || uPaint < 0.5) return;
          vec3 wn = normalize(vWN) * (gl_FrontFacing ? 1.0 : -1.0);
          vec2 wpXZ = vWP.xz;
          float isFloorMesh = step(vCue.w, -0.5);
          float isPlainBlock = step(1.5, vCue.w) * step(vCue.w, 2.5);
          vec3 dNW = vec3(0.0);

          if (isFloorMesh > 0.5) {
            // Rolling ground: sculpted painterly terrain swells, erosion washes, recessed path banks & broad gouache relief (zero gritty noise)
            float eps = 0.026;
            vec2 gUv = wpXZ * 0.095;
            float g0 = dot(texture2D(tGroundEarth, gUv).rgb, vec3(0.3, 0.55, 0.15));
            float gx = dot(texture2D(tGroundEarth, gUv + vec2(eps, 0.0)).rgb, vec3(0.3, 0.55, 0.15));
            float gz = dot(texture2D(tGroundEarth, gUv + vec2(0.0, eps)).rgb, vec3(0.3, 0.55, 0.15));
            vec2 gGrad = clamp(vec2(gx - g0, gz - g0) * 2.85, vec2(-0.34), vec2(0.34));
            if (uRegMeadow > 0.01) {
              vec2 mUv = wpXZ * 0.125;
              float m0 = dot(texture2D(tGroundMeadow, mUv).rgb, vec3(0.3, 0.55, 0.15));
              float mx = dot(texture2D(tGroundMeadow, mUv + vec2(eps, 0.0)).rgb, vec3(0.3, 0.55, 0.15));
              float mz = dot(texture2D(tGroundMeadow, mUv + vec2(0.0, eps)).rgb, vec3(0.3, 0.55, 0.15));
              gGrad = mix(gGrad, clamp(vec2(mx - m0, mz - m0) * 3.15, vec2(-0.36), vec2(0.36)), uRegMeadow * 0.72);
            }
            // Broad rolling earth swells (~12m) & medium sculpted hillocks (~4.5m) so flat ground catches real 3D light & shade
            float s0 = sn(wpXZ * 0.085 + vec2(3.2, 5.1));
            float sx = sn((wpXZ + vec2(1.2, 0.0)) * 0.085 + vec2(3.2, 5.1));
            float sz = sn((wpXZ + vec2(0.0, 1.2)) * 0.085 + vec2(3.2, 5.1));
            float h0 = sn(wpXZ * 0.24 + vec2(1.4, 3.8));
            float hx = sn((wpXZ + vec2(0.55, 0.0)) * 0.24 + vec2(1.4, 3.8));
            float hz = sn((wpXZ + vec2(0.0, 0.55)) * 0.24 + vec2(1.4, 3.8));
            gGrad += vec2(sx - s0, sz - s0) * 2.35 + vec2(hx - h0, hz - h0) * 1.65;
            // Subtle wind/rain erosion wash gullies on rocky canyon & alpine pass floors
            if (uRegMeadow < 0.45) {
              float washFlow = sin(wpXZ.y * 0.22 + sn(wpXZ * 0.075) * 4.2);
              float washSlope = cos(wpXZ.y * 0.22 + sn(wpXZ * 0.075) * 4.2) * 0.16 * (1.0 - uRegMeadow * 1.8);
              gGrad.y += washSlope * smoothstep(0.15, 0.85, abs(washFlow));
            }
            // Carved sunken footpath rim bank where worn dirt trail cuts into raised meadow turf or rocky scree
            if (uRegPathWidth > 0.01 && uVillageOn < 0.5) {
              float meander = sin(wpXZ.x * 0.048) * 6.5 + (sn(wpXZ * 0.032 + vec2(4.2, 1.7)) - 0.5) * 14.0;
              float dSigned = wpXZ.y - meander;
              float halfW = uRegPathWidth * 32.0 + (sn(wpXZ * 0.065 + vec2(9.1, 2.4)) - 0.5) * 9.0;
              float rimBand = smoothstep(halfW * 0.36, halfW * 0.78, abs(dSigned)) * (1.0 - smoothstep(halfW * 0.78, halfW * 1.24, abs(dSigned)));
              gGrad.y -= sign(dSigned) * rimBand * mix(0.24, 0.44, uRegMeadow);
            }
            // Village Street 3D sculptural ground relief: beveled cobblestones, raised limestone courtyard slabs,
            // stepped street curbs / gutter edges, and tactile swept-earth ripples in the open Market Square
            if (uVillageOn > 0.5) {
              vec2 wobN = vec2(sn(wpXZ * 0.26 + vec2(1.3, 4.7)) - 0.5, sn(wpXZ * 0.26 + vec2(8.1, 2.9)) - 0.5) * 1.15;
              vec2 zUvN = clamp((wpXZ + wobN) / (2.0 * uVillageHalf) + 0.5, 0.004, 0.996);
              float zStep = 1.0 / 256.0;
              vec4 z0 = texture2D(tVillageZone, zUvN);
              vec4 zx = texture2D(tVillageZone, zUvN + vec2(zStep, 0.0));
              vec4 zz = texture2D(tVillageZone, zUvN + vec2(0.0, zStep));

              // Individual rounded sandstone cobblestone bevel relief (dual-scale anti-tiling blend!)
              if (z0.r > 0.05) {
                float epsC = 0.013;
                float cBlend = smoothstep(0.28, 0.72, sn(wpXZ * 0.042 + vec2(2.1, 6.3)));
                vec2 cUvA = wpXZ * 0.125;
                float c0A = dot(texture2D(tVillageCobble, cUvA).rgb, vec3(0.3, 0.55, 0.15));
                float cxA = dot(texture2D(tVillageCobble, cUvA + vec2(epsC, 0.0)).rgb, vec3(0.3, 0.55, 0.15));
                float czA = dot(texture2D(tVillageCobble, cUvA + vec2(0.0, epsC)).rgb, vec3(0.3, 0.55, 0.15));
                vec2 cUvB = vec2(wpXZ.x * 0.78 - wpXZ.y * 0.62, wpXZ.x * 0.62 + wpXZ.y * 0.78) * 0.098 + vec2(0.37, 0.61);
                float c0B = dot(texture2D(tVillageCobble, cUvB).rgb, vec3(0.3, 0.55, 0.15));
                float cxB = dot(texture2D(tVillageCobble, cUvB + vec2(epsC, 0.0)).rgb, vec3(0.3, 0.55, 0.15));
                float czB = dot(texture2D(tVillageCobble, cUvB + vec2(0.0, epsC)).rgb, vec3(0.3, 0.55, 0.15));
                vec2 gB = vec2(cxB - c0B, czB - c0B);
                vec2 gBWorld = vec2(gB.x * 0.78 + gB.y * 0.62, -gB.x * 0.62 + gB.y * 0.78);
                vec2 cobGrad = clamp(mix(vec2(cxA - c0A, czA - c0A), gBWorld, cBlend) * 6.2, vec2(-0.62), vec2(0.62));
                gGrad = mix(gGrad, gGrad * 0.55 + cobGrad, clamp(z0.r * 0.92, 0.0, 0.92));
              }
              // Beveled irregular ashlar limestone slab relief rotated to match each angled siheyuan parcel (z0.a)!
              if (z0.g > 0.05) {
                float epsY = 0.013;
                float yAng = z0.a - 0.5;
                float yc = cos(yAng), ys = sin(yAng);
                vec2 yUv = vec2(wpXZ.x * yc + wpXZ.y * ys, -wpXZ.x * ys + wpXZ.y * yc) * 0.125;
                float y0 = dot(texture2D(tVillageCourtyard, yUv).rgb, vec3(0.3, 0.55, 0.15));
                float yx = dot(texture2D(tVillageCourtyard, yUv + vec2(epsY, 0.0)).rgb, vec3(0.3, 0.55, 0.15));
                float yz = dot(texture2D(tVillageCourtyard, yUv + vec2(0.0, epsY)).rgb, vec3(0.3, 0.55, 0.15));
                vec2 yG = vec2(yx - y0, yz - y0);
                vec2 yWorld = vec2(yG.x * yc - yG.y * ys, yG.x * ys + yG.y * yc);
                vec2 yGrad = clamp(yWorld * 6.8, vec2(-0.64), vec2(0.64));
                gGrad = mix(gGrad, gGrad * 0.45 + yGrad, clamp(z0.g * 0.94, 0.0, 0.94));
              }
              // Gentle natural elevation transition between slightly recessed cobblestone lanes & courtyard grounds (no straight curbs)
              float hZ0 = z0.g * 0.25 - z0.r * 0.14;
              float hZx = zx.g * 0.25 - zx.r * 0.14;
              float hZz = zz.g * 0.25 - zz.r * 0.14;
              gGrad += clamp(vec2(hZx - hZ0, hZz - hZ0) * 1.15, vec2(-0.22), vec2(0.22));

              // Subtle swept-earth micro-ripples across open dirt plaza center (gentle, never bumpy potholes)
              float openEarth = (1.0 - max(z0.r, z0.g)) * z0.b;
              if (openEarth > 0.05) {
                float r0 = sn(wpXZ * 0.42 + vec2(2.7, 8.3));
                float rx = sn((wpXZ + vec2(0.45, 0.0)) * 0.42 + vec2(2.7, 8.3));
                float rz = sn((wpXZ + vec2(0.0, 0.45)) * 0.42 + vec2(2.7, 8.3));
                gGrad += vec2(rx - r0, rz - r0) * 0.75 * openEarth;
              }
            }
            dNW = clamp(vec3(-gGrad.x, 0.0, -gGrad.y), vec3(-0.72), vec3(0.72));
          } else {
            // 3D Rocks & Cliff Walls: chiseled gouache fracture relief + stepped horizontal strata ledges + faceted granite sub-planes
            float topMask = smoothstep(0.58, 0.86, wn.y);
            float eps = 0.018;
            float strataAmt = uStrata * uRegStrataK * (1.0 - isPlainBlock);

            vec3 dTop = vec3(0.0);
            if (topMask > 0.01) {
              vec2 rUv = wpXZ * 0.115;
              float t0 = dot(texture2D(tRockChisel, rUv).rgb, vec3(0.3, 0.55, 0.15));
              float tx = dot(texture2D(tRockChisel, rUv + vec2(eps, 0.0)).rgb, vec3(0.3, 0.55, 0.15));
              float tz = dot(texture2D(tRockChisel, rUv + vec2(0.0, eps)).rgb, vec3(0.3, 0.55, 0.15));
              vec2 cGrad = clamp(vec2(tx - t0, tz - t0) * 4.1, vec2(-0.66), vec2(0.66)) * (1.0 - isPlainBlock * 0.65);
              vec3 facTop = rockFacet(wpXZ * (0.28 + 0.16 * (1.0 - strataAmt)));
              float facK = mix(0.34, 0.20, strataAmt) * (1.0 - isPlainBlock * 0.85);
              dTop = vec3(-cGrad.x + facTop.x * facK, 0.0, -cGrad.y + facTop.y * facK);
            }

            vec3 dWall = vec3(0.0);
            if (topMask < 0.99) {
              vec2 along = normalize(vec2(-wn.z, wn.x) + 1e-5);
              vec3 T = vec3(along.x, 0.0, along.y);
              vec3 B = vec3(0.0, 1.0, 0.0);
              float u = dot(wpXZ, along);
              float drift = (sn(vec2(u * 0.055, vWP.y * 0.04)) - 0.5) * 1.6;
              float sy = vWP.y + drift;

              // Broad-eps chiseled fracture gradient along cliff tangent & vertical (sculpted bevels, zero crunchy grit)
              vec2 wUv = vec2(u * 0.095, sy * 0.105);
              float w0 = dot(texture2D(tRockChisel, wUv).rgb, vec3(0.3, 0.55, 0.15));
              float wu = dot(texture2D(tRockChisel, wUv + vec2(eps, 0.0)).rgb, vec3(0.3, 0.55, 0.15));
              float wv = dot(texture2D(tRockChisel, wUv + vec2(0.0, eps)).rgb, vec3(0.3, 0.55, 0.15));
              vec2 wGrad = clamp(vec2(wu - w0, wv - w0) * 4.6, vec2(-0.74), vec2(0.74)) * (1.0 - isPlainBlock * 0.65);

              // Stepped 3D horizontal strata shelves: sunlit upward-tilted top shelf + recessed downward-tilted undercut shadow
              float s1 = fract(sy * 0.68);
              float ledgeUp1 = smoothstep(0.42, 0.78, s1) * (1.0 - smoothstep(0.84, 0.96, s1));
              float undercut1 = smoothstep(0.84, 0.97, s1) + (1.0 - smoothstep(0.0, 0.14, s1));
              float s2 = fract(sy * 0.27 + 0.31);
              float ledgeUp2 = smoothstep(0.55, 0.84, s2) * (1.0 - smoothstep(0.88, 0.98, s2));
              float undercut2 = smoothstep(0.88, 0.99, s2) + (1.0 - smoothstep(0.0, 0.10, s2));
              float shelfTiltY = ((ledgeUp1 * 0.48 - undercut1 * 0.62) + (ledgeUp2 * 0.38 - undercut2 * 0.48)) * (0.24 + 0.76 * strataAmt) * (1.0 - isPlainBlock);

              // Interlocking chiseled rock block sub-facets (breaks flat low-poly cliff triangles into carved stone blocks)
              vec2 facetCoord = vec2(u * 0.24, sy * mix(0.28, 0.40, strataAmt));
              vec3 facWall = rockFacet(facetCoord);
              float wallFacK = mix(0.40, 0.28, strataAmt) * (1.0 - isPlainBlock * 0.85);

              // Vertical fracture cleavage bevels aligned with painted vertical joints
              float jCoord = u * 0.42 + floor(sy * 0.35) * 1.7;
              float j0 = sn(vec2(jCoord, sy * 0.10));
              float ju = sn(vec2(jCoord + 0.12, sy * 0.10));
              float jointTilt = clamp((ju - j0) * 3.0, -0.38, 0.38) * (0.45 + 0.55 * strataAmt) * (1.0 - isPlainBlock);

              dWall = T * (-wGrad.x + facWall.x * wallFacK - jointTilt)
                    + B * (-wGrad.y + shelfTiltY + facWall.y * wallFacK * 0.75);
            }
            dNW = mix(dWall, dTop, topMask);
          }

          // Project perturbation strictly tangential to geometric normal so faces never invert or collapse
          dNW -= wn * dot(dNW, wn);
          dNW = clamp(dNW, vec3(-0.82), vec3(0.82));
          nView = normalize(nView + mat3(viewMatrix) * dNW);
        }
        void styleSurface(inout vec3 c) {
          if (uStyleOn < 0.5) return;
          vec3 wn = normalize(vWN);
          float up = smoothstep(0.48, 0.82, abs(wn.y));
          // (the green of what grows keeps its own colour)
          float green = smoothstep(0.0, 0.06, c.g - max(c.r, c.b));
          if (uPaint > 0.5) {
            vec2 wpXZ = vWP.xz;
            // Broad smooth watercolor washes & directional flat-bristle gouache strokes in world space
            float wStoneA = dot(texture2D(tWashStone, wpXZ * 0.068).rgb, vec3(0.3, 0.55, 0.15));
            float wStoneB = dot(texture2D(tWashStone, wpXZ * 0.15 + vec2(0.41, 0.27)).rgb, vec3(0.3, 0.55, 0.15));
            float wDirt = dot(texture2D(tWashDirt, wpXZ * 0.05 + vec2(0.23, 0.61)).rgb, vec3(0.3, 0.55, 0.15));
            // Directional horizontal sweep (rotated ~28 deg) so calm open areas read as confident gouache brushwork
            vec2 brushUV = vec2(wpXZ.x * 0.88 - wpXZ.y * 0.47, (wpXZ.x * 0.47 + wpXZ.y * 0.88) * 2.5);
            float wStroke = dot(texture2D(tWashStone, brushUV * 0.065 + vec2(0.17, 0.53)).rgb, vec3(0.3, 0.55, 0.15));
            float washRaw = clamp(((wStoneA - 0.5) * 2.1 + (wDirt - 0.15) * 1.25 + (wStoneB - 0.5) * 0.85 + (wStroke - 0.5) * 1.45), -0.5, 0.5);
            // Gouache pigment pooling (controlled by uBrushStep: subtle velvety vs expressive flat-brush stepping)
            float wash = mix(washRaw, floor(washRaw * 4.5 + 0.5) / 4.5, uBrushStep);
            float macro = sn(wpXZ * 0.075) - 0.5;
            float brushBreak = sn(wpXZ * 0.38 + vec2(vWP.y * 0.32, 1.9)) * 0.62 + sn(wpXZ * 1.05 - vec2(vWP.y * 0.85, 4.7)) * 0.38;

            // Tighten horizontal mask so 45-degree cliff faces still show rich sedimentary/cleavage character
            float topMask = smoothstep(0.62, 0.88, wn.y);
            float foot = vCue.y;
            float lip = max(vCue.x, vCue.z);

            // Selective-detail focal mask: concentrates high-frequency fracture/strata brushwork near sharp ridges,
            // concave crevices, cliff lips, slope-transition rims, and rock bases — leaving open planes calm & broad.
            vec3 pxD = vBary / max(fwidth(vBary), vec3(1e-5));
            vec3 edgeHalo = 1.0 - smoothstep(0.0, max(uEdgePx, 1.0) * 6.0, pxD);
            vec3 ridgeHalo = edgeHalo * max(vEdge, 0.0);
            vec3 creaseHalo = edgeHalo * max(-vEdge, 0.0);
            float nearRidge = max(ridgeHalo.x, max(ridgeHalo.y, ridgeHalo.z));
            float nearCrease = max(creaseHalo.x, max(creaseHalo.y, creaseHalo.z));
            float slopeRim = 4.0 * topMask * (1.0 - topMask);
            float focalRaw = clamp(nearRidge * 0.95 + nearCrease * 1.05 + lip * 0.68 + foot * 0.76 + slopeRim * 0.58, 0.0, 1.0);
            float focal = smoothstep(0.08, 0.76, focalRaw * (0.64 + 0.72 * brushBreak));
            float openK = clamp(uOpenDetail, 0.04, 0.65);

            // Subtle facet-orientation hue warmth (warm amber on sun-facing rock cheeks, cool mauve-umber on away faces)
            float sunCheck = dot(wn.xz, vec2(-0.62, 0.28));
            vec3 planeTemp = mix(vec3(0.93, 0.94, 1.05), vec3(1.07, 1.01, 0.92), smoothstep(-0.6, 0.6, sunCheck));

            // Horizontal surfaces: rolling ground mesh (vCue.w < -0.5) always uses hand-painted gouache ground textures
            // regardless of hill elevation; 3D rock props always use chiseled gouache rock tops (even low floor boulders).
            float isFloorMesh = step(vCue.w, -0.5);
            float isPlainBlock = step(1.5, vCue.w) * step(vCue.w, 2.5);
            float floorMix = 1.0 - isFloorMesh;
            float tileBlend = smoothstep(0.28, 0.72, sn(wpXZ * 0.042 + vec2(2.1, 6.3)));

            // Crisp hand-painted chiseled gouache stone texture (tRockChisel, neutral mid-grey ~0.27 linear)
            vec2 rUvA = wpXZ * 0.115;
            vec2 rUvB = vec2(wpXZ.x * 0.82 - wpXZ.y * 0.57, wpXZ.x * 0.57 + wpXZ.y * 0.82) * 0.072 + vec2(0.29, 0.63);
            vec3 chiselTopRaw = mix(texture2D(tRockChisel, rUvA).rgb, texture2D(tRockChisel, rUvB).rgb, tileBlend);
            float chiselTopLum = dot(chiselTopRaw, vec3(0.3, 0.55, 0.15));
            // Preserve dark inked fracture cracks & pale dry-brush mineral scratches cleanly into each region's rock top hue
            float chiselTopDev = clamp((chiselTopLum - 0.27) * 2.55, -0.52, 0.44);
            vec3 topTex = uRegTop * (1.0 + chiselTopDev);

            // Hand-painted gouache earth ground (patch-masked dual-scale rotation keeps brushstrokes crisp with zero grid tiling)
            vec2 gUvA = wpXZ * 0.095;
            vec2 gUvB = vec2(wpXZ.x * 0.76 - wpXZ.y * 0.65, wpXZ.x * 0.65 + wpXZ.y * 0.76) * 0.068 + vec2(0.37, 0.71);
            vec3 earthRaw = mix(texture2D(tGroundEarth, gUvA).rgb, texture2D(tGroundEarth, gUvB).rgb, tileBlend);
            float earthLum = dot(earthRaw, vec3(0.3, 0.55, 0.15));
            // Broad terrain swell height drives warm crest vs cool hollow value pooling across the arena floor
            float swell = sn(wpXZ * 0.085 + vec2(3.2, 5.1)) * 0.65 + sn(wpXZ * 0.24 + vec2(1.4, 3.8)) * 0.35 - 0.5;
            vec3 floorBase = mix(uRegFloorA, uRegFloorB, smoothstep(-0.26, 0.36, macro * 0.75 + swell * 0.68 + wash * 0.26));
            float earthStroke = clamp((earthLum - 0.25) * 2.65, -0.38, 0.40);
            // Keep cool slate scree floors (Mountain Pass) cool instead of inheriting warm ochre dirt chroma
            float coolScree = step(uRegMeadow, 0.05) * (1.0 - smoothstep(0.55, 0.85, uRegStrataK));
            vec3 earthChroma = mix(vec3(1.0), earthRaw / max(earthLum, 0.08), mix(0.58, 0.16, coolScree));
            vec3 earthCol = floorBase * (1.0 + earthStroke) * earthChroma;

            // Organic winding worn dirt clearing / footpath along the duel corridor (matches 01 Field, 04 Forest, 06 Highlands)
            float pathMask = 0.0;
            if (uRegPathWidth > 0.01) {
              float meander = sin(wpXZ.x * 0.048) * 6.5 + (sn(wpXZ * 0.032 + vec2(4.2, 1.7)) - 0.5) * 14.0;
              float distToPath = abs(wpXZ.y - meander);
              float halfW = uRegPathWidth * 32.0 + (sn(wpXZ * 0.065 + vec2(9.1, 2.4)) - 0.5) * 9.0 + wash * 6.0;
              pathMask = 1.0 - smoothstep(halfW * 0.38, halfW * 1.15, distToPath);
            }

            // Hand-painted mossy meadow / woodland loam ground blended organically around the central worn earth path
            vec3 meadowTex = vec3(0.28, 0.34, 0.17);
            vec3 floorCol = earthCol;
            if (uRegMeadow > 0.01 || uRegMoss > 0.01) {
              vec2 mUvA = wpXZ * 0.125;
              vec2 mUvB = vec2(wpXZ.x * 0.94 - wpXZ.y * 0.34, wpXZ.x * 0.34 + wpXZ.y * 0.94) * 0.092 + vec2(0.53, 0.29);
              vec3 meadowRaw = mix(texture2D(tGroundMeadow, mUvA).rgb, texture2D(tGroundMeadow, mUvB).rgb, tileBlend);
              float meadowLum = dot(meadowRaw, vec3(0.3, 0.55, 0.15));
              float meadowStroke = clamp((meadowLum - 0.21) * 2.55, -0.40, 0.44);
              vec3 meadowChroma = mix(vec3(1.0), meadowRaw / max(meadowLum, 0.08), 0.76);
              meadowTex = mix(meadowRaw * 1.40 * uRegMeadowTint, floorBase * uRegMeadowTint * (1.0 + meadowStroke) * meadowChroma, 0.36);
              if (uRegMeadow > 0.01) {
                float turfPatch = smoothstep(0.12, 0.74, uRegMeadow + macro * 0.42 + swell * 0.26 + wash * 0.24) * (1.0 - pathMask * 0.88);
                floorCol = mix(earthCol, meadowTex, turfPatch);
                // Crisp shaded turf-lip rim where the worn dirt trail cuts into raised meadow grass
                float pathRim = 4.0 * pathMask * (1.0 - pathMask);
                floorCol *= 1.0 - pathRim * 0.22 * uRegMeadow;
              }
            }
            // In non-meadow passes, contrast the worn lighter scree center track against deeper rocky borders
            if (uRegMeadow < 0.05 && uRegPathWidth > 0.01) {
              floorCol = mix(floorCol * 0.78, floorCol * 1.14, pathMask);
            }
            // Sculpted hollow cool-pigment pooling vs warm sunlit crest modulation across the rolling arena floor
            vec3 swellTint = mix(vec3(0.84, 0.85, 0.96), vec3(1.14, 1.08, 0.97), smoothstep(-0.38, 0.38, swell));
            floorCol *= swellTint * (1.0 + wash * 0.20);
            // Embedded flat bedrock / gravel scree patches emerging naturally on rocky floors & clearing edges
            float stonePatch = smoothstep(0.14, 0.48, sn(wpXZ * 0.14 + vec2(3.1, 7.4)) - 0.5 + wash * 0.30 - swell * 0.24);
            float stoneAmt = mix(0.36, 0.14, uRegMeadow) * (1.0 - pathMask * 0.45);
            floorCol = mix(floorCol, topTex * 0.76, stonePatch * stoneAmt * (1.0 - uVillageOn * 0.85));

            // Seamless gouache Village Street ground zoning (roads, plaza cobble paths, mossy private courtyards, curbs & rural meadow)
            if (isFloorMesh > 0.5 && uVillageOn > 0.5) {
              vec2 wob = vec2(sn(wpXZ * 0.26 + vec2(1.3, 4.7)) - 0.5, sn(wpXZ * 0.26 + vec2(8.1, 2.9)) - 0.5) * 1.15;
              vec2 zUv = clamp((wpXZ + wob) / (2.0 * uVillageHalf) + 0.5, 0.002, 0.998);
              vec4 zone = texture2D(tVillageZone, zUv);
              float roadM = zone.r;
              float yardM = zone.g;
              float townM = zone.b;

              // Warm hand-painted village cobblestones (dual-scale rotated anti-tiling blend, zero 4x4 repeat!)
              vec2 cUvA = wpXZ * 0.125;
              vec2 cUvB = vec2(wpXZ.x * 0.78 - wpXZ.y * 0.62, wpXZ.x * 0.62 + wpXZ.y * 0.78) * 0.098 + vec2(0.37, 0.61);
              vec3 cobRaw = mix(texture2D(tVillageCobble, cUvA).rgb, texture2D(tVillageCobble, cUvB).rgb, tileBlend);
              float cobLum = dot(cobRaw, vec3(0.3, 0.55, 0.15));
              float cobGroove = 1.0 - smoothstep(0.18, 0.42, cobLum);
              float cobWear = smoothstep(0.08, 0.86, roadM * (0.76 + 0.42 * (wash + 0.5)));
              vec3 cobCol = cobRaw * mix(vec3(0.95, 0.89, 0.79), vec3(1.10, 1.02, 0.90), smoothstep(-0.2, 0.3, wash + macro * 0.45));
              cobCol = mix(cobCol, cobCol * vec3(0.68, 0.64, 0.72), cobGroove * 0.42);
              // Subtle warm sunlit golden earth across the town interior with sculptural swell contrast
              vec3 townEarth = earthCol * (1.04 + wash * 0.16) * mix(vec3(0.90, 0.89, 0.96), vec3(1.08, 1.04, 0.96), smoothstep(-0.35, 0.35, swell));
              floorCol = mix(townEarth, cobCol, clamp(cobWear * 0.86, 0.0, 0.88));

              // Irregular ashlar limestone courtyard paving rotated to match each angled compound (zone.a) + unique world-space moss!
              float yAng = zone.a - 0.5;
              float yc = cos(yAng), ys = sin(yAng);
              vec2 yUvRot = vec2(wpXZ.x * yc + wpXZ.y * ys, -wpXZ.x * ys + wpXZ.y * yc) * 0.125;
              vec3 yardRaw = texture2D(tVillageCourtyard, yUvRot).rgb;
              float yardLum = dot(yardRaw, vec3(0.3, 0.55, 0.15));
              float yardGroove = 1.0 - smoothstep(0.22, 0.46, yardLum);
              float yardBlend = smoothstep(0.10, 0.85, yardM * (0.82 + 0.34 * (wash + 0.5)));
              // Non-repeating world-space stone warmth & organic sage-olive moss creeping through courtyard mortar seams
              float yardTone = sn(wpXZ * 0.21 + vec2(3.1, 7.4)) * 0.6 + sn(wpXZ * 0.53 + vec2(9.2, 1.8)) * 0.4;
              vec3 yardCol = yardRaw * mix(vec3(0.88, 0.88, 0.94), vec3(1.12, 1.05, 0.94), yardTone);
              float mossPatchY = smoothstep(0.42, 0.76, sn(wpXZ * 0.16 + vec2(5.7, 2.3)) * 0.65 + sn(wpXZ * 0.44 - vec2(1.4, 6.2)) * 0.35);
              vec3 seamCol = mix(yardCol * vec3(0.70, 0.68, 0.76), vec3(0.32, 0.38, 0.20), mossPatchY * 0.78);
              yardCol = mix(yardCol, seamCol, yardGroove * (0.38 + 0.42 * mossPatchY));
              floorCol = mix(floorCol, yardCol, clamp(yardBlend * 0.88, 0.0, 0.90));

              // Rural countryside meadow grass blooming smoothly outside the village perimeter
              float rural = (1.0 - townM) * smoothstep(0.12, 0.72, 0.68 + macro * 0.42 + wash * 0.25);
              floorCol = mix(floorCol, meadowTex, clamp(rural * 0.88, 0.0, 0.90));
            }
            // Broad sunlit gouache rock top planes in open areas; crisp chiseled stone cracks blooming in focal zones
            vec3 topBase = uRegTop * (1.0 + wash * 0.36 + macro * 0.14) * planeTemp;
            float topTexMix = mix(0.76, (openK + 0.18) + (0.88 - (openK + 0.18)) * focal, uDetailFocus) * (1.0 - isPlainBlock * 0.55);
            vec3 topCol = mix(topBase, topTex * planeTemp, clamp(topTexMix, 0.0, 0.94));
            // Crisp sunlit pale dry-brush rim lift along plateau & boulder edges
            topCol *= 1.0 + 0.16 * nearRidge * smoothstep(0.26, 0.76, brushBreak) * uDetailFocus;
            vec3 horiz = mix(floorCol, topCol, floorMix);

            // Vertical cliff faces: crisp chiseled gouache planes + bold region-tuned sedimentary/slate bands
            float strataAmt = uStrata * uRegStrataK * (1.0 - isPlainBlock);
            vec2 along = normalize(vec2(-wn.z, wn.x) + 1e-5);
            float u = dot(wpXZ, along);
            float drift = (sn(vec2(u * 0.055, vWP.y * 0.04)) - 0.5) * 1.6;
            float sy = vWP.y + drift;
            float wallStrokeRaw = dot(texture2D(tWashStone, vec2(u * 0.042, sy * 0.14)).rgb, vec3(0.3, 0.55, 0.15)) - 0.5;
            float wallStroke = mix(wallStrokeRaw, floor(wallStrokeRaw * 4.5 + 0.5) / 4.5, uBrushStep);
            // Sample crisp hand-painted chiseled stone crevices along cliff walls (breaks flat CG facets cleanly!)
            vec3 chiselWallRaw = texture2D(tRockChisel, vec2(u * 0.095, sy * 0.105)).rgb;
            float chiselWallLum = dot(chiselWallRaw, vec3(0.3, 0.55, 0.15));
            float chiselWallDev = clamp((chiselWallLum - 0.27) * 2.6, -0.54, 0.42);
            vec3 calmFace = mix(uRegFaceDark, uRegFaceWarm, 0.64) * (1.0 + wallStroke * 0.48);
            vec3 carvedFace = mix(uRegFaceDark, uRegFaceWarm, 0.68) * (1.0 + chiselWallDev);
            float faceTexMix = mix(0.78, (openK + 0.22) + (0.90 - (openK + 0.22)) * focal, uDetailFocus) * (1.0 - isPlainBlock * 0.60);
            vec3 stSoft = mix(calmFace, carvedFace, clamp(faceTexMix, 0.0, 0.94));
            // Geological color bands: region warm rock, deep cleft shadow, and signature slate-blue strata stripes
            float b1 = sn(vec2(sy * 0.58, 1.7));
            float b2 = sn(vec2(sy * 1.25 + 4.3, 6.1));
            float groove = smoothstep(0.82, 0.96, abs(fract(sy * 0.68) - 0.5) * 2.0);
            vec3 band = mix(uRegFaceDark, uRegFaceWarm, smoothstep(0.22, 0.72, b1));
            float shale = smoothstep(0.58, 0.76, b2);
            band = mix(band, uRegFaceAccent, shale * 0.88);
            // Vertical fracture joints & bedding-plane shadow grooves concentrated in focal zones
            float joint = smoothstep(0.72, 0.90, sn(vec2(u * 0.42 + floor(sy * 0.35) * 1.7, sy * 0.10)));
            float crackK = mix(1.0, 0.28 + 0.88 * focal, uDetailFocus);
            vec3 faceCol = mix(stSoft, band * (1.0 + wallStroke * 0.32 + chiselWallDev * 0.52), mix(0.54, 0.68 - 0.16 * focal, uDetailFocus) * strataAmt)
              * planeTemp
              * (1.0 + wash * 0.20)
              * (1.0 - 0.34 * groove * strataAmt * crackK - 0.26 * joint * (0.45 + 0.55 * strataAmt) * crackK * (1.0 - isPlainBlock));

            vec3 rock = mix(faceCol, horiz, topMask);

            // Subtle inked fracture seam tuck along sculpted rock sub-facet borders (reinforces 3D normal-lit bevel blocks!)
            if (isFloorMesh < 0.5 && isPlainBlock < 0.5) {
              vec3 fTop = rockFacet(wpXZ * (0.28 + 0.16 * (1.0 - strataAmt)));
              vec3 fWall = rockFacet(vec2(u * 0.24, sy * mix(0.28, 0.40, strataAmt)));
              float seam = mix(fWall.z, fTop.z, topMask);
              rock = mix(rock, rock * vec3(0.64, 0.64, 0.78), seam * 0.28 * (0.55 + 0.45 * brushBreak));
            }

            // Painterly muted dusty-olive moss / lichen draping over upward-facing boulder crowns & crevices
            if (uRegMoss > 0.01 && isPlainBlock < 0.5) {
              float mossPatch = smoothstep(0.32, 0.76, wn.y + wash * 0.42 + macro * 0.22 + nearCrease * 0.25 - 0.12);
              float mossMask = mossPatch * floorMix * uRegMoss * smoothstep(0.18, 0.78, brushBreak + 0.28);
              vec3 mossBase = mix(vec3(0.24, 0.30, 0.15), vec3(0.37, 0.40, 0.19), smoothstep(-0.2, 0.35, wash + macro * 0.5));
              mossBase = mix(mossBase, meadowTex * 1.12, 0.58);
              rock = mix(rock, mossBase, clamp(mossMask * 0.88, 0.0, 0.90));
            }

            // Deep grounded contact AO at rock bases (vCue.y), cliff-foot cavity grounding, overhang AO & cool crevice ink pooling
            rock = mix(rock, rock * vec3(0.34, 0.35, 0.50), foot * min(uFootAO * 1.15, 0.92));
            float baseWall = (1.0 - topMask) * floorMix * (1.0 - smoothstep(-0.4, 2.5, vWP.y));
            rock = mix(rock, rock * vec3(0.56, 0.56, 0.72), baseWall * 0.44);
            float overhang = smoothstep(0.16, -0.46, wn.y) * floorMix;
            rock = mix(rock, rock * vec3(0.42, 0.44, 0.65), overhang * 0.68);
            rock = mix(rock, rock * vec3(0.58, 0.56, 0.74), nearCrease * 0.46 * uDetailFocus);
            // Sunlit warm gouache lip catch-light on ledges & overhang brows
            rock *= 1.0 + 0.24 * lip * (0.35 + 0.65 * topMask) * (0.78 + 0.44 * brushBreak);

            // Sacred wilderness snow/frost: crisp cool snow on upward-facing planes, warm ochre cliff walls exposed
            if (uSnow > 0.5) {
              float snowMask = smoothstep(0.56, 0.80, wn.y + wash * 0.28 + macro * 0.1);
              vec3 snowCol = vec3(0.54, 0.60, 0.72) * (1.0 + wash * 0.22);
              snowCol = mix(snowCol, vec3(0.48, 0.55, 0.69), (1.0 - floorMix) * 0.25);
              rock = mix(rock, snowCol, snowMask * 0.94);
            }
            c = mix(rock, c * (1.0 + wash * 0.28), green);
            return;
          }
          vec3 tint = mix(uFaceTint, vWP.y < uFloorTop ? uFloorTint : uTopTint, up);
          // (a face's own plane: along it and up it; a top's: the ground's)
          vec2 along = normalize(vec2(-wn.z, wn.x) + 1e-5);
          vec2 p = up > 0.5 ? vWP.xz : vec2(dot(vWP.xz, along), vWP.y);
          // (broad soft shifts, a few metres across, as a painter's wash varies; the fine grit apart)
          float blot = sn(p * 0.12) * 0.65 + sn(p * 0.31 + 7.3) * 0.35;
          float fine = sn(p * 5.3 + 2.1) * 0.6 + sn(p * 13.0) * 0.4;
          tint *= 1.0 + uGrit * (blot - 0.5) * 1.6 + uFine * (fine - 0.5) * 0.7;
          // (drip stains: long dark streaks down the faces, starting under ledges)
          float drip = smoothstep(0.6, 0.92, sn(vec2(p.x * 1.9, p.y * 0.07 + 3.0))) * (0.6 + 0.4 * sn(vec2(p.x * 1.9, p.y * 0.4)));
          tint *= 1.0 - uStains * 0.55 * drip * (1.0 - up);
          c = mix(tint, c * (1.0 + uGrit * (blot - 0.5) * 0.8 + uFine * (fine - 0.5) * 0.7), green);
        }
        void styleEdges(inout vec3 col, float lit) {
          if (uStyleOn < 0.5) return;
          vec3 px = vBary / max(fwidth(vBary), vec3(1e-5));
          if (uPaint > 0.5) {
            // World-space brush break-up so ridges & crevices read as organic hand-brushed gouache strokes (never CG wireframe)
            float eb = sn(vWP.xz * 0.55 + vec2(vWP.y * 0.45, 2.3)) * 0.62 + sn(vWP.xz * 1.45 - vec2(vWP.y * 1.15, 5.7)) * 0.38;
            float wPx = uEdgePx * (0.72 + 1.18 * eb);
            vec3 near = 1.0 - smoothstep(0.0, wPx, px);
            vec3 ridges = near * max(vEdge, 0.0);
            vec3 creases = near * max(-vEdge, 0.0);
            float ridge = max(ridges.x, max(ridges.y, ridges.z));
            float crease = max(creases.x, max(creases.y, creases.z));
            float strokeMask = smoothstep(0.20, 0.74, eb);
            // Sunlit dry-brush pale highlight on top/bevel ridges & cliff brows (warm ochre in canyon, pale silver on granite)
            float ridgeKeep = smoothstep(0.14, 0.68, normalize(vWN).y) * smoothstep(0.28, 0.85, lit);
            vec3 dryBrush = mix(vec3(1.16, 1.04, 0.88), vec3(1.18, 1.18, 1.22), 1.0 - uRegStrataK * 0.75);
            col = mix(col, col * dryBrush * (1.0 + uRidge * 1.25), clamp(ridge * mix(1.0, lit, uRidgeSun) * ridgeKeep * (0.50 + 0.70 * strokeMask), 0.0, 1.0));
            // Cool slate-violet crevice ink-wash occlusion inside concave folds & rock seams
            vec3 creaseTint = vec3(0.46, 0.44, 0.62);
            col = mix(col, col * creaseTint, clamp(crease * uValley * (0.62 + 0.55 * strokeMask), 0.0, 0.82));
            return;
          }
          vec3 near = 1.0 - smoothstep(0.0, uEdgePx, px);
          vec3 ridges = near * max(vEdge, 0.0);
          vec3 creases = near * max(-vEdge, 0.0);
          float ridge = max(ridges.x, max(ridges.y, ridges.z));
          float crease = max(creases.x, max(creases.y, creases.z));
          col *= 1.0 + uRidge * 1.2 * ridge * mix(1.0, lit, uRidgeSun);
          col *= 1.0 - uValley * 0.7 * crease;
        }`;

/** R5.10.7's god rays, at the end of a material's light (vWP its world point; light.ts SKY's uniforms). */
const SHAFTS_GLSL = /* glsl */ `
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
        if (uShaftK > 0.0 && vWP.y < uShaftTop) {
          // God rays (R5.10.7): the air between this point and the eye, up to uShaftTop, marched in steps; each step
          // asks the sun's shadow map whether the sun reaches it. Sunlit air glows warm, air in a wall's shadow
          // doesn't, so where rock breaks the low sun the light falls through the canyon in shafts. Thicker low down,
          // thinned by the clouds, the steps jittered per pixel so ten read as many.
          vec3 toEye = normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
          float len = (uShaftTop - vWP.y) / max(0.2, toEye.y);
          float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float lit = 0.0, air = 0.0;
          for (int i = 0; i < 10; i++) {
            vec3 q = vWP + toEye * len * ((float(i) + j) / 10.0);
            float d = 1.0 - smoothstep(0.0, uShaftTop, q.y);
            vec4 sc = uSunShadowMat * vec4(q, 1.0);
            sc.xyz /= sc.w;
            float sun = 1.0;
            if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0)
              sun = texture(directionalShadowMap[0], vec3(sc.xy, sc.z - 0.002));
            sun *= 1.0 - cloudAt(q);
            lit += sun * d;
            air += d;
          }
          lit /= 10.0;
          air /= 10.0;
          // (sunlit air adds a warm glow; air in shadow cools and dims what is behind it a little)
          outgoingLight += uShaftCol * lit * uShaftK * 0.1;
          outgoingLight *= 1.0 - (air - lit) * uShaftK * 0.32;
        }
        #endif`;

/**
 * The clay (R5.10.13's blank ground, to judge the shapes) lit as the hour lights the rock (Jan's light by the hour,
 * light.ts): its own plain colours, no paint and no mist, but its light read through the same ramp and gain, under
 * the same clouds and god rays. Plain Lambert left a low sun's flat ground in the sky's blue and noon near white.
 */
export function clayMaterial(o: { village?: boolean } = {}): THREE.MeshLambertMaterial {
  loadPaintTextures();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // (a ground that is no village leaves the village's paving out of its shader: STYLE_GLSL's CLAY_NO_VILLAGE)
  const village = o.village ?? true;
  if (!village) mat.defines = { CLAY_NO_VILLAGE: '' };
  mat.customProgramCacheKey = () => `clay-lit-styled-v12${village ? '' : '-no-village'}`;
  // (the builders mark each geometry's sharp edges for it before it is first drawn: edges.ts markEdges)
  mat.userData.edges = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SKY, STYLE_U, PAINT_TEX, VILLAGE_GROUND_U, MARKS);
    sh.uniforms.uLitGain = LIGHT_K.gain;
    sh.uniforms.uMistK = LIGHT_K.mist;
    sh.uniforms.uDeep = { value: RAMP.deep };
    sh.uniforms.uShade = { value: RAMP.shade };
    sh.uniforms.uHalf = { value: RAMP.half };
    sh.uniforms.uSun = { value: RAMP.sun };
    sh.uniforms.uMist = { value: RAMP.mist };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;\nattribute vec3 aEdge;\nattribute vec4 cue;\nvarying vec3 vBary;\nvarying vec3 vEdge;\nvarying vec4 vCue;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nint cIx = gl_VertexID % 3;\nvBary = vec3(cIx == 0, cIx == 1, cIx == 2);\nvEdge = aEdge;\nvCue = cue;',
      )
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvWN = mat3(modelMatrix) * objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uDeep, uShade, uHalf, uSun, uMist;
        uniform float uLitGain, uMistK;
        varying vec3 vWP;
        varying vec3 vWN;
        ${CLOUD_GLSL}
        uniform float uShaftK, uShaftTop;
        uniform vec3 uShaftCol;
        uniform mat4 uSunShadowMat;
        ${RAMP_GLSL}
        ${STYLE_GLSL}
        ${MARKS_GLSL}`,
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\n        styleSurface(diffuseColor.rgb);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n        styleNormal(normal);')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `float lit01;
        ${FX_LIGHT_GLSL}
        {
          // (the effects' own lights taken out: they are added back after the ramp in their colour, FX_LIGHT_GLSL)
          vec3 lit = outgoingLight / max(diffuseColor.rgb, vec3(1e-3)) - fxLit;
          float l = dot(lit, vec3(0.3, 0.55, 0.15)) * uLitGain;
          l = mix(l, min(l, 0.3), cloudAt(vWP));
          // In painted mode, brush the light terminator, apply per-region sun/shadow temperature balance, and preserve 3D sculptural relief in highlights
          float brush = uPaint > 0.5 ? ((sn(vWP.xz * 0.36 + vec2(vWP.y * 0.24, 1.3)) - 0.5) * 0.12 + (sn(vWP.xz * 0.92 - vec2(vWP.y * 0.65, 3.7)) - 0.5) * 0.05) : 0.0;
          float lBrushed = max(l + brush, 0.0);
          vec3 rl = rampOf(lBrushed);
          if (uPaint > 0.5) {
            rl *= mix(uRegShadeTint, uRegSunTint, smoothstep(0.15, 0.88, lBrushed));
            float term = smoothstep(0.16, 0.44, lBrushed) * (1.0 - smoothstep(0.44, 0.80, lBrushed));
            rl *= mix(vec3(1.0), vec3(1.09, 0.99, 0.89), term * 0.58 * uDetailFocus * (0.45 + 0.55 * uRegStrataK));
            // Keep 3D normal-perturbed rock bevels & ground swells sculpted even in bright sun (prevents flat posterized blowout)
            float isRock = step(-0.5, vCue.w);
            float sculptHi = clamp((lBrushed - 0.82) * 0.32, -0.06, 0.26);
            rl *= mix(1.0 + sculptHi * 0.76, 1.0 + sculptHi, isRock);
            // Crisp sunlit catch-rim on upward-tilted carved stone bevels & strata shelves
            vec3 viewUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            float bevelUp = smoothstep(0.30, 0.86, dot(normal, viewUp));
            float rimCatch = smoothstep(0.60, 1.26, lBrushed) * bevelUp * isRock;
            vec3 catchCol = mix(vec3(0.24, 0.19, 0.12), vec3(0.20, 0.22, 0.28), 1.0 - uRegStrataK * 0.72);
            rl += catchCol * rimCatch * 0.36;
            // Subtle vertical 3D depth gradient (cooler deeper hollows, brighter luminous ridge crests)
            float hDepth = clamp((vWP.y + 2.0) / 26.0, 0.0, 1.0);
            rl *= mix(vec3(0.86, 0.87, 0.96), vec3(1.07, 1.04, 0.99), smoothstep(0.0, 1.0, hDepth));
          }
          outgoingLight = diffuseColor.rgb * rl;
          // (R5.11: what the fight left on the ground, marks.ts)
          outgoingLight = groundMarks(outgoingLight, rl, vWP, dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
          // (the effects' lights in their own colour, on top)
          outgoingLight += diffuseColor.rgb * fxLit;
          lit01 = clamp(l, 0.0, 1.0);
        }
        styleEdges(outgoingLight, lit01);
        // Low-lying valley recess mist (pools gently in cliff bases & dramatically in Broken Highlands gorges)
        if (uMistBand > 0.01) {
          float mistTopY = mix(5.5, 11.5, clamp((uRegMistK - 1.0) * 0.85, 0.0, 1.0));
          float mh = 1.0 - smoothstep(-1.0, mistTopY, vWP.y);
          float wisp = sn(vWP.xz * 0.045 + vec2(uStyleTime * 0.03, -uStyleTime * 0.02)) * 0.65 + sn(vWP.xz * 0.11 - vec2(uStyleTime * 0.02, 0.0)) * 0.35;
          float mistA = mh * smoothstep(0.24, 0.84, wisp) * (0.30 + 0.70 * (1.0 - lit01)) * uMistBand * uRegMistK * uMistK * 0.52;
          vec3 mistCol = mix(uMist * 0.92, vec3(0.68, 0.76, 0.88), clamp((uRegMistK - 1.0) * 0.55, 0.0, 0.7));
          outgoingLight = mix(outgoingLight, mistCol, clamp(mistA, 0.0, 0.72));
        }
        ${SHAFTS_GLSL}
        #include <opaque_fragment>`,
      );
  };
  return mat;
}

/**
 * Wraps a nature asset's material (Quaternius trees, foliage, pebbles, grass tufts) in the exact same painterly
 * lighting ramp, cloud shadows, spell lights, snow dusting (uSnow), root contact AO, and optional wind sway so
 * every prop sits inside the same painting as the terrain and figures.
 */
export function painterlyNatureMaterial(opts: {
  map?: THREE.Texture | null;
  color?: THREE.ColorRepresentation;
  alphaTest?: number;
  foliage?: boolean;
  /** Recolors textured leaves toward a unified painted olive/spruce hue (keeps leaf texture luminance detail). */
  recolor?: THREE.ColorRepresentation;
  /** Enables baked Blender vertex-color canopy AO / root grounding. */
  vertexColors?: boolean;
  /** True for bright neutral-luminance leaf cards (skips dark-evergreen gamma lift). */
  neutralLeaf?: boolean;
  /** Preserves soft ivory-pink courtyard blossom hues instead of olive leaf tinting. */
  blossom?: boolean;
  /** Architectural painterly mode: world-space gouache wash variation + sunlit roof/eave rim lift. */
  arch?: boolean;
  /** Subtle warm interior glow in shadow (for village lattice paper windows). */
  warmGlow?: number;
  sway?: number;
  rootAO?: number;
  snowable?: boolean;
  side?: THREE.Side;
}): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    map: opts.map ?? null,
    color: opts.color ?? 0xffffff,
    alphaTest: opts.alphaTest ?? 0,
    vertexColors: opts.vertexColors ?? false,
    side: opts.side ?? THREE.FrontSide,
  });
  const sway = opts.sway ?? 0;
  const rootAO = opts.rootAO ?? 0.32;
  const foliage = opts.foliage ? 1 : 0;
  const snowable = opts.snowable ?? true ? 1 : 0;
  const hasRecolor = opts.recolor !== undefined ? 1 : 0;
  const neutralLeaf = opts.neutralLeaf ? 1 : 0;
  const blossom = opts.blossom ? 1 : 0;
  const arch = opts.arch ? 1 : 0;
  const warmGlow = opts.warmGlow ?? 0;
  const recolorCol = new THREE.Color(opts.recolor ?? 0xffffff);
  // (one key for them all: what tells a leaf from a roof here is uniforms, not the shader's text, so every material
  // that three itself would give the same program shares it. A key a kind made a village compile some twenty copies
  // of the one shader, a fifth of a second each, where it needs six.)
  mat.customProgramCacheKey = () => 'painterly-nature-v8';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SKY, STYLE_U);
    sh.uniforms.uLitGain = LIGHT_K.gain;
    sh.uniforms.uDeep = { value: RAMP.deep };
    sh.uniforms.uShade = { value: RAMP.shade };
    sh.uniforms.uHalf = { value: RAMP.half };
    sh.uniforms.uSun = { value: RAMP.sun };
    sh.uniforms.uSway = { value: sway };
    sh.uniforms.uRootAO = { value: rootAO };
    sh.uniforms.uFoliage = { value: foliage };
    sh.uniforms.uSnowable = { value: snowable };
    sh.uniforms.uRecolorOn = { value: hasRecolor };
    sh.uniforms.uRecolor = { value: recolorCol };
    sh.uniforms.uNeutralLeaf = { value: neutralLeaf };
    sh.uniforms.uBlossom = { value: blossom };
    sh.uniforms.uArch = { value: arch };
    sh.uniforms.uWarmGlow = { value: warmGlow };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSway, uStyleTime;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vLocalY;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        vLocalY = transformed.y;
        vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp0 = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        // (a part drawn from a batch, things.ts Batches: its own place is the batch's matrix for it)
        #ifdef USE_BATCHING
          wp0 = modelMatrix * batchingMatrix * vec4(transformed, 1.0);
        #endif
        if (uSway > 0.001) {
          float bend = clamp(transformed.y, 0.0, 2.0);
          float ph = wp0.x * 0.7 + wp0.z * 0.5 + uStyleTime * 1.8;
          transformed.x += sin(ph) * uSway * bend * bend;
          transformed.z += cos(ph * 0.83) * uSway * 0.7 * bend * bend;
        }
        vec4 wp1 = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp1 = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        #ifdef USE_BATCHING
          wp1 = modelMatrix * batchingMatrix * vec4(transformed, 1.0);
        #endif
        vWP = wp1.xyz;`,
      )
      .replace(
        '#include <defaultnormal_vertex>',
        /* glsl */ `#include <defaultnormal_vertex>
        vec3 wn0 = objectNormal;
        #ifdef USE_INSTANCING
          wn0 = mat3(instanceMatrix) * wn0;
        #endif
        #ifdef USE_BATCHING
          wn0 = mat3(batchingMatrix) * wn0;
        #endif
        vWN = normalize(mat3(modelMatrix) * wn0);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uDeep, uShade, uHalf, uSun, uRecolor, uRegStoneTint, uRegSunTint, uRegShadeTint;
        uniform float uLitGain, uPaint, uSnow, uRootAO, uFoliage, uSnowable, uRecolorOn, uNeutralLeaf, uBlossom, uArch, uWarmGlow;
        varying vec3 vWP;
        varying vec3 vWN;
        varying float vLocalY;
        ${CLOUD_GLSL}
        uniform float uShaftK, uShaftTop;
        uniform vec3 uShaftCol;
        uniform mat4 uSunShadowMat;
        float fn1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float fn2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(fn1(i), fn1(i + vec2(1.0, 0.0)), f.x), mix(fn1(i + vec2(0.0, 1.0)), fn1(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        ${RAMP_GLSL}`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `${FX_LIGHT_GLSL}
        {
          vec3 base = diffuseColor.rgb;
          vec3 wn = normalize(vWN);
          // Optional painterly hue harmonization (turns crimson autumn leaves into warm sage-olive canopies,
          // and aligns pebble/flagstone scatter to the active region's rock tint)
          if (uRecolorOn > 0.5) {
            float lum = dot(base, vec3(0.299, 0.587, 0.114));
            vec3 rc = uFoliage > 0.5 ? uRecolor : uRecolor * uRegStoneTint;
            base = rc * (0.45 + 1.15 * lum);
          }
          // Luminous sunlit golden-olive crown pads (or soft ivory-pink blossoms) over deep cool-sage shadowed undersides
          if (uFoliage > 0.5) {
            float clump = fn2(vWP.xz * 0.72 + vec2(vWP.y * 0.55, 1.9)) * 0.64 + fn2(vWP.xz * 1.65 - vec2(vWP.y * 1.15, 4.3)) * 0.36;
            float crown = smoothstep(-0.28, 0.74, wn.y + (clump - 0.5) * 0.42);
            if (uBlossom > 0.5) {
              vec3 underB = vec3(0.68, 0.56, 0.66);
              vec3 topB = vec3(1.20, 1.06, 1.10);
              base = mix(base * underB, base * topB, crown);
              base *= 0.88 + 0.24 * clump;
            } else {
              float lumF = dot(base, vec3(0.299, 0.587, 0.114));
              base = mix(vec3(lumF), base, uNeutralLeaf > 0.5 ? 0.80 : 0.68);
              if (uNeutralLeaf < 0.5) base = pow(max(base, vec3(0.01)), vec3(0.76)) * 1.16;
              vec3 underTint = uSnow > 0.5 ? vec3(0.38, 0.52, 0.60) : vec3(0.42, 0.49, 0.44);
              vec3 topTint = uSnow > 0.5 ? vec3(0.84, 0.92, 0.95) : (uNeutralLeaf > 0.5 ? vec3(1.30, 1.18, 0.74) : vec3(1.42, 1.28, 0.70));
              base = mix(base * underTint, base * topTint, crown);
              base *= 0.84 + 0.34 * clump;
            }
          }
          // Architectural painterly variation: broad world-space gouache wash so neighboring buildings
          // feel individually hand-painted rather than cloned, plus subtle height-based roof dust/warmth
          if (uArch > 0.5) {
            float washA = fn2(vWP.xz * 0.24 + vec2(vWP.y * 0.32, 1.7)) * 0.65 + fn2(vWP.xz * 0.72 - vec2(vWP.y * 0.54, 4.1)) * 0.35;
            base *= 0.90 + 0.20 * washA;
          }
          // Ground contact AO near base (roots, grass stems, stone plinths; subtle on pebbles)
          float root = 1.0 - smoothstep(0.0, uArch > 0.5 ? 0.75 : 0.5, vLocalY);
          base *= 1.0 - root * uRootAO;
          // Sacred wilderness snow: sits crisply on upward-facing pine bough tops over dark spruce needles,
          // and softly blankets stones without dark border artifacts
          if (uSnow > 0.5 && uSnowable > 0.5) {
            float dust = uFoliage > 0.5
              ? smoothstep(0.56, 0.88, wn.y)
              : smoothstep(0.18, 0.66, wn.y);
            vec3 snowTint = vec3(0.58, 0.64, 0.76);
            if (uFoliage < 0.5) base = mix(base, vec3(0.36, 0.38, 0.46), 0.35);
            base = mix(base, snowTint, dust * (uFoliage > 0.5 ? 0.76 : 0.72));
          }
          vec3 lit = outgoingLight / max(diffuseColor.rgb, vec3(1e-3)) - fxLit;
          float l = dot(lit, vec3(0.3, 0.55, 0.15)) * uLitGain;
          l = mix(l, min(l, 0.3), cloudAt(vWP));
          // Slightly wrap lighting on foliage so canopies read as lush painted volumes
          if (uFoliage > 0.5) l = l * 0.80 + 0.22;
          vec3 rl = rampOf(max(l, 0.0));
          if (uPaint > 0.5) rl *= mix(uRegShadeTint, uRegSunTint, smoothstep(0.15, 0.88, max(l, 0.0)));
          if (uArch > 0.5) {
            // Crisp sunlit gouache catch-light on upturned curved roof ridges & stone coping tops
            float ridgeLift = smoothstep(0.58, 1.18, l) * smoothstep(0.35, 0.90, wn.y);
            rl *= 1.0 + ridgeLift * 0.14;
          }
          outgoingLight = base * rl + base * fxLit;
          if (uWarmGlow > 0.01) {
            // Gentle warm parchment lantern light inside village lattice windows (strongest in shadow)
            float paper = smoothstep(0.28, 0.62, dot(base, vec3(0.35, 0.50, 0.15)));
            outgoingLight += vec3(0.95, 0.68, 0.30) * paper * uWarmGlow * (1.0 - 0.55 * clamp(l, 0.0, 1.0));
          }
        }
        ${SHAFTS_GLSL}
        #include <opaque_fragment>`,
      );
  };
  return mat;
}

/**
 * The rock's material: Lambert's light (so three's sun, sky and shadows work) under the painter's ramp, on the
 * painted face strip and ground. `face` is the strip with its broad light taken out (rockBake.ts detail()), `top` the
 * ground patch. `time` is a uniform the mist drifts by.
 */
export function rockMaterial(face: THREE.Texture, top: THREE.Texture, o: LookOptions = LOOK, kit?: KitPaint) {
  const time = { value: 0 };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  if (kit) mat.customProgramCacheKey = () => (kit.tiers ? 'rock-kit-a' : 'rock-kit');
  mat.onBeforeCompile = (sh) => {
    if (kit) {
      sh.uniforms.tStrata = { value: kit.strata };
      sh.uniforms.tHeight = { value: kit.height };
      sh.uniforms.tTop1 = { value: kit.tops[0] };
      sh.uniforms.tTop2 = { value: kit.tops[1] };
      sh.uniforms.tTop3 = { value: kit.tops[2] };
      sh.uniforms.uBump = { value: kit.bump };
      if (kit.tiers) {
        sh.uniforms.tTier = { value: kit.tiers.tex };
        sh.uniforms.uKit = { value: new THREE.Vector4(kit.tiers.half, kit.tiers.cell, kit.tiers.n, kit.tiers.tier) };
      }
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
    sh.uniforms.uLitGain = LIGHT_K.gain;
    Object.assign(sh.uniforms, SKY, MARKS);
    sh.uniforms.uMistK = LIGHT_K.mist;
    sh.uniforms.uMistBand = { value: new THREE.Vector2(o.mistFloor, o.mistTop) };
    sh.defines = {
      ...(sh.defines ?? {}),
      ...(o.ramp ? { RAMP: 1 } : {}),
      ...(o.mist ? { MIST: 1 } : {}),
      ...(kit ? { KIT: 1 } : {}),
      ...(kit?.tiers ? { KITA: 1 } : {}),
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
        uniform float uBrush, uLitGain, uMistK;
        uniform vec2 uMistBand;
        varying vec3 vWP;
        varying vec3 vWN;
        varying vec4 vCue;
        #ifdef KIT
        uniform sampler2D tStrata, tHeight, tTop1, tTop2, tTop3;
        uniform float uBump;
        #endif
        #ifdef KITA
        uniform sampler2D tTier;
        uniform vec4 uKit;
        // the kit's height (metres) at a world point, by its cell
        float tierAt(vec2 p) {
          vec2 c = clamp(floor((p + uKit.x) / uKit.y), 0.0, uKit.z - 1.0);
          return texture2D(tTier, (c + 0.5) / uKit.z).r;
        }
        #endif
        ${RELIEF}
        ${CLOUD_GLSL}
        uniform float uShaftK, uShaftTop;
        uniform vec3 uShaftCol;
        uniform mat4 uSunShadowMat;
        ${RAMP_GLSL}
        ${MARKS_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 nn = normalize(vWN);
        #ifdef KIT
        // R5.10.1, the canyon kit painted (art/terrain/To paint/canyon-kit): the three ground tiles blended by noise
        // over the tops, the strata tile round every wall by world height; the pieces' own tints left out
        #ifdef KITA
        // take A: the paint reads the kit's tiers. A top knows its level (the floor cool and dark, the raised ground
        // warm, light and grassed) and how near it is to a drop (a sunlit lip, a grass fringe) or to a wall above it
        // (the shadow pooled at the wall's foot). A wall knows its own foot and crown from the cells either side, so
        // the darkening runs once down the whole drop, not once per stacked piece, and its strata run along the run.
        if (vCue.w < 0.5) {
          vec2 gp = vWP.xz / 16.0;
          vec3 ga = texture2D(tTop1, gp).rgb;
          vec3 gb = texture2D(tTop2, gp * 0.93 + 0.31).rgb;
          vec3 gc = texture2D(tTop3, gp * 1.07 + 0.57).rgb;
          vec3 g = mix(ga, gb, smoothstep(0.38, 0.62, fbm(vWP.xz / 19.0)));
          g = mix(g, gc, smoothstep(0.42, 0.66, fbm(vWP.xz / 27.0 + 9.1)));
          float gl = dot(g, vec3(0.3, 0.55, 0.15));
          float own = tierAt(vWP.xz);
          vec2 cl = vWP.xz + uKit.x;
          vec2 f = cl / uKit.y - floor(cl / uKit.y);
          // metres to the nearest edge of this cell with lower (drop) or higher (wall) ground beyond it
          float dLow = 9.0, dHigh = 9.0;
          float C = uKit.y;
          float e0 = tierAt(vWP.xz + vec2(C, 0.0)), e1 = tierAt(vWP.xz - vec2(C, 0.0));
          float e2 = tierAt(vWP.xz + vec2(0.0, C)), e3 = tierAt(vWP.xz - vec2(0.0, C));
          float d0 = (1.0 - f.x) * C, d1 = f.x * C, d2 = (1.0 - f.y) * C, d3 = f.y * C;
          if (e0 < own - 0.5) dLow = min(dLow, d0); else if (e0 > own + 0.5) dHigh = min(dHigh, d0);
          if (e1 < own - 0.5) dLow = min(dLow, d1); else if (e1 > own + 0.5) dHigh = min(dHigh, d1);
          if (e2 < own - 0.5) dLow = min(dLow, d2); else if (e2 > own + 0.5) dHigh = min(dHigh, d2);
          if (e3 < own - 0.5) dLow = min(dLow, d3); else if (e3 > own + 0.5) dHigh = min(dHigh, d3);
          // (the faces stand 0.3 m behind the line, so a lip's edge is 0.3 m in from the cell's)
          dLow = max(dLow - 0.3, 0.0);
          float level = smoothstep(0.5, 1.5 * uKit.w, vWP.y);
          float n1 = fbm(vWP.xz / 3.1);
          float n2 = fbm(vWP.xz / 1.3 + 4.7);
          vec3 slate = vec3(gl) * vec3(0.62, 0.68, 0.8);
          vec3 low = mix(g * 0.8, slate, 0.62) * (0.82 + 0.25 * n2);
          vec3 grass = vec3(0.6, 0.56, 0.3) * (0.8 + 0.4 * n2);
          vec3 high = g * vec3(1.14, 1.05, 0.86);
          high = mix(high, grass, smoothstep(0.45, 0.75, n1) * 0.55);
          // grass gathers in a fringe back from the lip, and the lip itself catches the sun
          high = mix(high, grass * 1.05, (1.0 - smoothstep(0.3, 1.4, dLow)) * smoothstep(0.0, 0.25, dLow) * 0.55 * (0.5 + n2));
          vec3 col = mix(low, high, level);
          col *= 1.0 + 0.45 * (1.0 - smoothstep(0.0, 0.35, dLow));
          // the shadow pooled at a wall's foot, cool
          float pool = 1.0 - smoothstep(0.0, 1.6, max(dHigh - 0.3, 0.0));
          col = mix(col, col * vec3(0.5, 0.52, 0.62), pool * 0.75);
          diffuseColor.rgb = col;
        } else if (vCue.w < 1.5) {
          // the wall's axis: its facet's normal snapped to the run's (so every facet of a run shares the strata)
          vec2 ax = abs(nn.x) > abs(nn.z) ? vec2(sign(nn.x), 0.0) : vec2(0.0, sign(nn.z));
          vec2 wt = vec2(-ax.y, ax.x);
          float hi = max(tierAt(vWP.xz - ax * 0.7), tierAt(vWP.xz - ax * 1.4));
          float lo = tierAt(vWP.xz + ax * 0.9);
          float drop = hi - lo;
          vec3 st = texture2D(tStrata, vec2(dot(vWP.xz, wt) / 32.0, vWP.y / 16.0)).rgb;
          vec3 col = st * vec3(1.3, 1.16, 1.0);
          if (drop > 1.0) {
            float y = vWP.y - lo;
            float foot = 1.0 - smoothstep(0.0, 2.2, y);
            float crown = smoothstep(drop - 0.8, drop - 0.1, y);
            // broad vertical joints: columns a metre or two wide, darker in their seams (the painting's
            // jointed cliffs), lighter on their round
            float u = dot(vWP.xz, wt);
            float cu = u / 1.6 + fbm(vec2(vWP.y / 4.0, u / 9.0)) * 0.9;
            float cf = fract(cu) - 0.5;
            float joint = exp(-cf * cf * 60.0) * step(0.3, rh(floor(cu) + 7.0));
            col *= (1.0 - 0.35 * joint) * (0.94 + 0.12 * (0.5 - abs(cf)));
            col *= mix(vec3(1.0), vec3(0.5, 0.5, 0.62), foot * 0.85);
            col *= mix(vec3(1.0), vec3(1.3, 1.18, 0.96), crown);
          } else {
            col *= mix(vec3(1.0), vec3(0.7, 0.72, 0.8), vCue.y);
          }
          diffuseColor.rgb = col;
        } else
        #endif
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
        ${FX_LIGHT_GLSL}
        {
          // how lit the point is (the light over the albedo), nudged by world noise, through the painted ramp
          vec3 lit = outgoingLight / max(diffuseColor.rgb, vec3(1e-3)) - fxLit;
          float l = dot(lit, vec3(0.3, 0.55, 0.15)) * uLitGain;
          l += (fbm(vWP.xz * 0.9 + vWP.y * 0.7) - 0.5) * uBrush * 2.0;
          // (a cloud over the sun takes the lit ground down toward the shade; what was in shade stays)
          l = mix(l, min(l, 0.3), cloudAt(vWP));
          vec3 rl = rampOf(max(l, 0.0));
          outgoingLight = diffuseColor.rgb * rl;
          // (R5.11: what the fight left on the ground, marks.ts)
          outgoingLight = groundMarks(outgoingLight, rl, vWP, dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
          outgoingLight += diffuseColor.rgb * fxLit;
        }
        #endif
        #ifdef MIST
        {
          // mist lies in the low ground in drifting wisps, lit by the sun
          float low = 1.0 - smoothstep(uMistBand.x, uMistBand.y, vWP.y);
          vec2 p = vWP.xz / 14.0 + vec2(uTime * 0.02, uTime * 0.007);
          float wisp = smoothstep(0.45, 0.9, fbm(p + fbm(p * 0.5 + 3.0) * 1.3));
          #ifdef KITA
          float m = clamp(low * wisp * 0.32, 0.0, 0.32);
          #else
          float m = clamp(low * wisp * 0.6, 0.0, 0.6);
          #endif
          outgoingLight = mix(outgoingLight, uMist, m * uMistK);
        }
        #endif
        ${SHAFTS_GLSL}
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
    uExposure: { value: 1 },
    uCool: { value: new THREE.Vector3(-0.01, 0.0, 0.035) },
    uWarm: { value: new THREE.Vector3(0.03, 0.012, -0.03) },
    uSat: { value: 1.08 },
    uContrast: { value: 1.06 },
    uAspect: { value: 16 / 9 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette, uSat, uContrast, uAspect, uExposure;
    uniform vec3 uCool, uWarm;
    varying vec2 vUv;
    void main() {
      vec4 t = texture2D(tDiffuse, vUv);
      vec3 c = t.rgb * uExposure;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // split tone: cool shadows, warm light
      c += mix(uCool, uWarm, smoothstep(0.15, 0.75, l));
      c = mix(vec3(l), c, uSat);
      c = (c - 0.5) * uContrast + 0.5;
      vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
      float v = smoothstep(0.35, 1.05, length(q) / (0.5 * uAspect) * 1.25);
      c *= 1.0 - uVignette * v;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), t.a);
    }`,
};
