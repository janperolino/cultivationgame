// R5.6, the figure in 3D (plan.md): the look. A VRoid model comes with MToon, an anime shader (two flat tones and a
// hard terminator, a thin black outline). R4's drawn rig (removed) was finished in ink and wash: a soft wash lit from up
// and to the left, the shade cool grey-teal, a fine warm ink line. This turns each MToon material toward that: the
// terminator softened, the shade cooled off the cloth's own colour, the line an ink brown and a little heavier, the
// rim and gloss taken off. A first pass by numbers; the spike's own shader, if it is built on, replaces MToon.
import type { VRM } from '@pixiv/three-vrm';
import { Color, type Material, type Mesh } from 'three';

export const WASH3D = {
  /** How soft the turn from light to shade is (MToon's toony: 1 a hard edge, 0 a plain Lambert falloff). */
  toony: 0.35,
  /** Where the shade starts (−1 to 1; lower leaves more of the figure in the light). */
  shift: -0.15,
  /** The shade: the cloth's colour times this (a cool shade, as R4's drawn rig had). */
  shade: [0.56, 0.62, 0.7] as readonly [number, number, number],
  ink: 0x2a221c,
  /** The line's width, as a share of what the model came with, and its least (m). */
  line: 1.6,
  lineMin: 0.0022,
};

interface MToonLike extends Material {
  isMToonMaterial?: boolean;
  isOutline?: boolean;
  color: Color;
  shadeColorFactor: Color;
  shadingToonyFactor: number;
  shadingShiftFactor: number;
  outlineColorFactor: Color;
  outlineWidthFactor: number;
  outlineLightingMixFactor: number;
  parametricRimColorFactor: Color;
  rimLightingMixFactor: number;
  matcapFactor: Color;
}

/** Turns a VRM's materials toward the wash (once, when it loads). `o` overrides WASH3D's numbers (a fight's flat cel). */
export function wash(
  vrm: VRM,
  o: Partial<Pick<typeof WASH3D, 'toony' | 'shift' | 'shade' | 'line' | 'lineMin'>> = {},
) {
  const w = { ...WASH3D, ...o };
  const seen = new Set<Material>();
  vrm.scene.traverse((o) => {
    const mats = (o as Mesh).material;
    if (!mats) return;
    for (const m of (Array.isArray(mats) ? mats : [mats]) as MToonLike[]) {
      if (!m.isMToonMaterial || seen.has(m)) continue;
      seen.add(m);
      m.shadingToonyFactor = w.toony;
      m.shadingShiftFactor = w.shift;
      m.shadeColorFactor = new Color(
        m.color.r * w.shade[0],
        m.color.g * w.shade[1],
        m.color.b * w.shade[2],
      );
      m.outlineColorFactor = new Color(WASH3D.ink);
      m.outlineLightingMixFactor = 0;
      // (a line of 0 takes it off: the painted figure has none)
      if (m.outlineWidthFactor > 0)
        m.outlineWidthFactor = w.line > 0 ? Math.max(w.lineMin, m.outlineWidthFactor * w.line) : 0;
      m.parametricRimColorFactor = new Color(0x000000);
      m.rimLightingMixFactor = 0;
      m.matcapFactor = new Color(0x000000);
      m.needsUpdate = true;
    }
  });
}
