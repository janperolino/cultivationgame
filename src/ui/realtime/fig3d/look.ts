// R5.8, the figure's wardrobe (plan.md): one model, many people. Every fighter is drawn with the same model, its
// meshes and materials shared (layer.ts), so a person's own colours are not new textures but a recolour laid on in
// the shader as each figure is drawn: the robe and the hair each mapped through a two-colour ramp by how light the
// painted texture is there (a gradient map, the way games colour a crowd from one sheet), the skin, face and eyes
// left as painted. The ramp may run either way, so a black robe with amber trim can come out white with dark trim.
// What a person wears is rolled from a seed keyed by who they are, so they look the same in every fight.
import { Color, type Material, type Mesh, type Object3D } from 'three';
import { hashSeed, mulberry32 } from '../../../core/rng.ts';

/** A ramp: the colour the texture's darkest parts take, the colour its lightest take, and how much of it shows. */
export interface Ramp {
  low: number;
  high: number;
  /** 0 leaves the painted colours, 1 is the ramp alone. */
  mix: number;
}

export interface Look {
  robe: Ramp | null;
  hair: Ramp | null;
  /** Pieces taken off, by a fragment of their material's name (the body's own, wardrobe.ts offFor). */
  off: readonly string[];
  /** R5.8, the wardrobe (wardrobe.ts): the body, and the pieces worn on it. */
  body?: 'male' | 'female';
  wear?: readonly string[];
  /** The body's build: its shape keys by name (tools/fig3d-builds.py), each 0 to 1 (weight below 0 is lean). */
  build?: Readonly<Record<string, number>>;
}

/** Which of a model's materials a ramp is for, by VRoid's names (`…_CLOTH`, `…_HAIR`; skin, face and eyes never). */
export function partOf(name: string): 'robe' | 'hair' | null {
  if (name.includes('_CLOTH')) return 'robe';
  if (name.includes('_HAIR')) return 'hair';
  return null;
}

/**
 * Robes, a sect's colours more than a tailor's: the low end is the cloth, the high end the trim (on the cultivator's
 * black robe the amber trim takes it). Muted, dyed colours, as the manhua paint them.
 */
export const ROBES: readonly Ramp[] = [
  { low: 0x1c2433, high: 0xb9c3cf, mix: 1 }, // indigo and silver
  { low: 0xe4e0d6, high: 0x3a3f4a, mix: 1 }, // white with dark trim
  { low: 0x24352c, high: 0xa9c79a, mix: 1 }, // pine and jade
  { low: 0x4a1f1d, high: 0xd6a85a, mix: 1 }, // oxblood and gold
  { low: 0x5c5a52, high: 0xd9cfb2, mix: 1 }, // grey hemp
  { low: 0xcfd9e0, high: 0x4d6e8a, mix: 1 }, // pale sky with blue trim
  { low: 0x2d2433, high: 0xc29bd0, mix: 1 }, // plum and lilac
  { low: 0x3d2f22, high: 0xc49a6c, mix: 1 }, // brown and tan
  { low: 0x101010, high: 0xc8962e, mix: 0 }, // as painted: black and amber
];

/** Hair: mostly black, as xianxia has it, some brown, and an old cultivator's grey or white. */
export const HAIRS: readonly { ramp: Ramp | null; weight: number }[] = [
  { ramp: null, weight: 6 },
  { ramp: { low: 0x2a1c14, high: 0x7a5236, mix: 1 }, weight: 2 },
  { ramp: { low: 0x6f6f72, high: 0xd8d8dc, mix: 1 }, weight: 1 },
  { ramp: { low: 0xb9bcc4, high: 0xf4f4f6, mix: 1 }, weight: 1 },
];

/** What a woman wears (wardrobe.ts PIECES, all made on basebody-f): one of the gowns, one of the hairstyles. */
export const GOWNS: readonly string[] = [
  'black-gold-robe',
  'pink-robe',
  'red-gown',
  'bodysuit-coat',
  'sleeve-dress',
  'tattered-coat',
];
export const HAIRSTYLES: readonly string[] = ['hair1', 'hair2', 'hair3'];
/** What a man wears (all made on basebody-m): one of the outfits, each a set of pieces worn together. No hair is made
 *  for him yet. */
export const OUTFITS_M: readonly (readonly string[])[] = [
  ['trousers'],
  ['trousers', 'long-robe'],
  ['trousers', 'open-robe'],
  ['trousers', 'sheer-hanfu'],
];

/**
 * A look moved `outfit` outfits and `hair` hairstyles along the wardrobe's lists (O and H in the fight, to see every
 * garment on everyone: Jan, "an in game switcher, like O for switching outfits"). A woman's gown and hair are each
 * moved along GOWNS and HAIRSTYLES; a man's outfit along OUTFITS_M (he has no hair to move yet). The rest is kept.
 */
export function shiftLook(look: Look, outfit: number, hair: number): Look {
  const wear = [...(look.wear ?? [])];
  const along = <T>(list: readonly T[], at: number, by: number) => list[(((at + by) % list.length) + list.length) % list.length]!;
  if (look.body === 'male') {
    const at = OUTFITS_M.findIndex((o) => o.length === wear.length && o.every((id) => wear.includes(id)));
    return { ...look, wear: [...along(OUTFITS_M, Math.max(at, 0), outfit)] };
  }
  const g = wear.findIndex((id) => GOWNS.includes(id));
  const h = wear.findIndex((id) => HAIRSTYLES.includes(id));
  if (g >= 0) wear[g] = along(GOWNS, GOWNS.indexOf(wear[g]!), outfit);
  else wear.push(along(GOWNS, 0, outfit));
  if (h >= 0) wear[h] = along(HAIRSTYLES, HAIRSTYLES.indexOf(wear[h]!), hair);
  else wear.push(along(HAIRSTYLES, 0, hair));
  return { ...look, wear };
}

/**
 * The look of the person a key names (a fighter's id, an NPC's seed). `as` makes them that body whatever it rolls
 * (the fight's switch between the male and female models): its clothes, hair and build then come from that body's
 * own lists, the rest as it would be.
 */
export function lookOf(key: string, as?: 'male' | 'female'): Look {
  const roll = mulberry32(hashSeed(`figure/look/${key}`));
  const robe = ROBES[Math.floor(roll() * ROBES.length)]!;
  const total = HAIRS.reduce((s, h) => s + h.weight, 0);
  let r = roll() * total;
  let hair: Ramp | null = null;
  for (const h of HAIRS) {
    r -= h.weight;
    if (r < 0) {
      hair = h.ramp;
      break;
    }
  }
  // the wardrobe: a body, and what is worn over it
  const rolled = roll() < 0.5 ? 'male' : 'female';
  const body = as ?? rolled;
  const pick = (from: readonly string[]) => from[Math.floor(roll() * from.length)]!;
  // (a man's outfit from a stream of its own, so the rolls after it, his build, stay as they were before he had any)
  const outfit = mulberry32(hashSeed(`figure/outfit/${key}`));
  const wear =
    body === 'female' ? [pick(GOWNS), pick(HAIRSTYLES)] : [...OUTFITS_M[Math.floor(outfit() * OUTFITS_M.length)]!];
  // the build: most people plain, a few strongly built (a square of the roll keeps the big ones rare)
  const strong = (most: number) => most * roll() ** 2;
  const build: Record<string, number> =
    body === 'male'
      ? { muscle: strong(1), weight: -0.4 + strong(1.2) }
      : { muscle: strong(0.6), weight: -0.4 + strong(1), bust: roll(), hips: roll() * 0.8 };
  return { robe: robe.mix > 0 ? robe : null, hair, off: [], body, wear, build };
}

// ---- in the shader ----

interface Rampable extends Material {
  isMToonMaterial?: boolean;
  fragmentShader: string;
  uniforms: Record<string, { value: unknown }>;
}

/** The recolour, laid on the painted texture and the shade's texture as MToon reads them. */
const PARS = `
uniform vec3 figLow;
uniform vec3 figHigh;
uniform float figMix;
vec3 figRamp( vec3 c ) {
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  // (a texture's colours are linear here: lift them so the ramp spreads over what the eye sees as dark to light)
  float k = smoothstep( 0.0, 1.0, pow( l, 0.4545 ) );
  return mix( c, mix( figLow, figHigh, k ), figMix );
}
`;
const AFTER_MAP = 'diffuseColor *= sampledDiffuseColor;';
const AFTER_SHADE = 'material.shadeColor *= texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb;';
const SHADE_RAMPED = 'material.shadeColor *= figRamp( texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb );';

/**
 * Readies a model's robe and hair materials for a ramp (once, when the first copy loads): the shader is given the
 * recolour, off until a figure sets it. Returns the materials by part.
 */
export function rampable(root: Object3D): { robe: Rampable[]; hair: Rampable[] } {
  const out = { robe: [] as Rampable[], hair: [] as Rampable[] };
  const seen = new Set<Material>();
  root.traverse((o) => {
    const mats = (o as Mesh).material;
    if (!mats) return;
    for (const m of (Array.isArray(mats) ? mats : [mats]) as Rampable[]) {
      // (once a material: a material shared by two meshes, or read again, is patched only the first time)
      if (!m.isMToonMaterial || seen.has(m) || m.userData.figRamp) continue;
      seen.add(m);
      m.userData.figRamp = true;
      const part = partOf(m.name);
      if (!part) continue;
      const src = m.fragmentShader;
      if (!src.includes(AFTER_MAP)) continue;
      m.fragmentShader = src
        .replace('void main() {', `${PARS}\nvoid main() {`)
        .replace(AFTER_MAP, `sampledDiffuseColor.rgb = figRamp( sampledDiffuseColor.rgb );\n    ${AFTER_MAP}`)
        .replace(AFTER_SHADE, SHADE_RAMPED);
      m.uniforms.figLow = { value: new Color() };
      m.uniforms.figHigh = { value: new Color() };
      m.uniforms.figMix = { value: 0 };
      m.needsUpdate = true;
      out[part].push(m);
    }
  });
  return out;
}

/** Sets the ramps for the figure about to be drawn (the materials are shared, so each draw sets its own). */
export function setRamps(mats: { robe: Rampable[]; hair: Rampable[] }, look: Look | null) {
  for (const part of ['robe', 'hair'] as const) {
    const ramp = look?.[part] ?? null;
    for (const m of mats[part]) {
      const u = m.uniforms;
      u.figMix!.value = ramp ? ramp.mix : 0;
      if (ramp) {
        (u.figLow!.value as Color).setHex(ramp.low);
        (u.figHigh!.value as Color).setHex(ramp.high);
      }
    }
  }
}

/** Takes off the pieces a look leaves off (each a mesh of its own: three makes one a material). */
export function dress(root: Object3D, look: Look | null) {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.visible = !look?.off.some((piece) => mats.some((m) => m.name.includes(piece)));
  });
}
