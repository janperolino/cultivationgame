// R5.11, the first of the effects into 3D: what a fight leaves on the ground, drawn by the ground's own shader (Jan,
// of the 2D marks: Water Escape's wet ground "its just boxes now and is really unnatural"; the fire "isnt that good
// either"). How shipped games do it: a mask over the ground that the terrain's material reads, wetness darkening the
// ground and gathering into puddles, a burn mask charring it (Seb Lagarde's wet surfaces, Gears Tactics' wet
// materials, grid fires that keep fire, fuel and water per cell). The rules' fire grid (core/realtime/ground.ts: wet,
// ash, burning, standing water, fn × fn cells) is packed into a small texture, read smoothly and broken up by world
// noise, so the edges are soft and ragged instead of the grid's squares. Jan's picks at the talk: damp patches with
// puddles; char with dying embers, then grey ash that stays.
import * as THREE from 'three';
import type { RtGround } from '../../../core/realtime/ground.ts';

/** Seconds embers glow on a patch after it burns out, and wet ground takes to dry at the end of its time. */
const MARK = { ember: 4, dry: 3, rate: 1 / 15, light: 2 };

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;

/** The marks' uniforms, shared by every ground material (look.ts clayMaterial, rockMaterial). */
export const MARKS = {
  tMarks: { value: blank as THREE.Texture },
  uMarksOn: { value: 0 },
  uMarksHalf: { value: 100 },
  uMarksTime: { value: 0 },
  /** The sky's tone that water on the ground holds, by the hour (the light's floor colour; World3d.setDay). */
  uMarksSky: { value: new THREE.Color(0.6, 0.68, 0.84) },
};

/**
 * The marks on a ground fragment: `col` its lit colour, `rl` the light it was lit by (the ramp's colour), `wp` its
 * world point, `up` how much it faces the sky (walls take none). Needs the ramp's uShade, uHalf and uSun.
 */
export const MARKS_GLSL = /* glsl */ `
uniform sampler2D tMarks;
uniform float uMarksOn, uMarksHalf, uMarksTime;
uniform vec3 uMarksSky;
float mkH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float mkN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mkH(i), mkH(i + vec2(1.0, 0.0)), f.x), mix(mkH(i + vec2(0.0, 1.0)), mkH(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 groundMarks(vec3 col, vec3 rl, vec3 wp, float up) {
  if (uMarksOn < 0.5 || up < 0.35) return col;
  vec4 m = texture2D(tMarks, wp.xz / (2.0 * uMarksHalf) + 0.5);
  if (m.r + m.g + m.b + m.a < 0.004) return col;
  float lvl = smoothstep(0.35, 0.8, up);
  float n = mkN(wp.xz * 0.9) * 0.6 + mkN(wp.xz * 2.7 + 7.0) * 0.4;
  // wet: the ground a third darker (damp soil, not blue), its edge ragged; it dries back from the edge in
  float wet = smoothstep(0.28, 0.5, m.r + (n - 0.5) * 0.5) * lvl;
  col *= 1.0 - 0.3 * wet;
  // puddles where it is wettest, gathered by a slow noise, and standing water (a stream, a pond) whole: water seen
  // from above holds the sky's tone (the hour's, uMarksSky), darker in the middle, a lighter rim, glints of sun
  float pool = mkN(wp.xz * 0.42 + 31.0) * 0.7 + n * 0.3;
  float pv = max(pool * m.r * 1.08, m.a * (0.75 + 0.5 * n));
  float pud = smoothstep(0.63, 0.66, pv) * lvl;
  float rim = (smoothstep(0.6, 0.63, pv) - pud) * lvl;
  float deep = smoothstep(0.66, 0.8, pv);
  vec3 water = uMarksSky * (0.62 - 0.14 * deep + 0.12 * mkN(wp.xz * 0.8 + 5.0));
  float glint = smoothstep(0.78, 0.95, mkN(wp.xz * vec2(1.3, 3.6) + vec2(uMarksTime * 0.25, 0.0)));
  col = mix(col, col * 0.55 + uMarksSky * 0.35, rim * 0.8);
  col = mix(col, water + uSun * 0.22 * glint, pud);
  // burnt: charred where it burns and just burned, grey ash where the embers have died; its edge ragged
  float burnt = smoothstep(0.3, 0.6, m.g + (n - 0.5) * 0.55) * lvl;
  float ember = m.b;
  float flake = smoothstep(0.35, 0.75, mkN(wp.xz * 1.7 + 3.0));
  vec3 ash = mix(vec3(0.06, 0.05, 0.05), vec3(0.34, 0.32, 0.3) * (0.8 + 0.4 * n), (1.0 - ember) * (0.55 + 0.45 * flake));
  col = mix(col, ash * rl, burnt * 0.92);
  // embers: specks that flicker and fade, and a low glow where it still burns
  float speck = smoothstep(0.68, 0.88, mkN(wp.xz * 4.1 + 11.0));
  float flick = 0.55 + 0.45 * sin(uMarksTime * 4.0 + mkN(wp.xz * 1.3) * 30.0);
  col += vec3(1.0, 0.42, 0.1) * speck * flick * ember * burnt * 1.4;
  // the fire's warm light on the ground round it (and the embers' on their own), brightening what is there
  float warm = ember * (0.85 + 0.15 * sin(uMarksTime * 6.0 + n * 9.0)) * lvl;
  col += col * vec3(0.95, 0.42, 0.12) * warm * 1.3 + vec3(0.32, 0.1, 0.02) * warm * 0.25;
  return col;
}
`;

/** The marks kept up with the rules' fire grid: the texture rewritten a few times a second while anything changes. */
export class Marks3d {
  readonly tex: THREE.DataTexture;
  private readonly data: Uint8Array;
  /**
   * The fight clock when each cell went to ash (NaN never), for its embers; ash the place had before the fight
   * (R5.10.17's aftermaths) went cold long ago.
   */
  private readonly burntAt: Float32Array;
  private wait = 0;
  private rev = -1;
  /** Whether anything on the grid is still changing on its own (drying, burning, embers). */
  private live = true;

  constructor(private readonly g: RtGround) {
    const n = g.fn;
    this.data = new Uint8Array(n * n * 4);
    this.burntAt = new Float32Array(n * n).fill(NaN);
    for (let q = 0; q < n * n; q++) if (g.ash[q] === 1) this.burntAt[q] = -Infinity;
    this.tex = new THREE.DataTexture(this.data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    MARKS.tMarks.value = this.tex;
    MARKS.uMarksHalf.value = g.half;
    MARKS.uMarksOn.value = 1;
  }

  /** Brings the texture up to the grid (`dt` seconds since the last call). */
  sync(dt: number) {
    MARKS.uMarksTime.value += dt;
    this.wait -= dt;
    const g = this.g;
    if (this.wait > 0 || (!this.live && g.fireRev === this.rev && !g.burning.length)) return;
    this.wait = MARK.rate;
    this.rev = g.fireRev;
    const d = this.data;
    const now = g.clock;
    let live = false;
    for (let q = 0; q < g.fn * g.fn; q++) {
      const o = q * 4;
      const wetFor = g.wetUntil[q]! - now;
      const wet = g.water[q] === 1 ? 1 : Math.max(0, Math.min(1, wetFor / MARK.dry));
      const burning = g.fire[q]! > 0;
      const ash = g.ash[q] === 1;
      if (ash && Number.isNaN(this.burntAt[q]!)) this.burntAt[q] = now;
      const ember = burning ? 1 : ash ? Math.max(0, 1 - (now - this.burntAt[q]!) / MARK.ember) : 0;
      if (wetFor > 0 || burning || ember > 0) live = true;
      d[o] = wet * 255;
      d[o + 1] = ash || burning ? 255 : 0;
      d[o + 2] = ember * 255;
      d[o + 3] = g.water[q] === 1 ? 255 : 0;
    }
    // the fire's light pooled on the ground round it: each burning patch lights its neighbours, fading out
    const n = g.fn;
    const R = MARK.light;
    for (const cell of g.burning) {
      const ci = cell % n;
      const cj = Math.floor(cell / n);
      for (let j = Math.max(0, cj - R); j <= Math.min(n - 1, cj + R); j++)
        for (let i = Math.max(0, ci - R); i <= Math.min(n - 1, ci + R); i++) {
          const k = 1 - Math.hypot(i - ci, j - cj) / (R + 1);
          const o = (j * n + i) * 4 + 2;
          if (k > 0) d[o] = Math.max(d[o]!, k * 150);
        }
    }
    this.live = live;
    this.tex.needsUpdate = true;
  }

  dispose() {
    MARKS.uMarksOn.value = 0;
    MARKS.tMarks.value = blank;
    this.tex.dispose();
  }
}
