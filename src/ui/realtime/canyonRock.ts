const fract = (v: number) => v - Math.floor(v);
const random = (i: number, salt: number) => fract(Math.sin(i * 1.73 + salt) * 13.37);
const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One-dimensional, unevenly spaced fracture columns. Unlike the sediment
 * beds, these continue vertically through the mass of the rock. */
export function cliffFault(x: number, y: number, z: number) {
  const u = (x * 0.83 + y * 0.55) / 6 + Math.sin(z * 0.21) * 0.025;
  const base = Math.floor(u);
  let first = Infinity,
    second = Infinity,
    tone = 0,
    local = 0;
  for (let i = base - 1; i <= base + 1; i++) {
    const centre = i + 0.15 + random(i, 3.1) * 0.7;
    const d = Math.abs(u - centre);
    if (d < first) {
      second = first;
      first = d;
      tone = random(i, 8.7);
      local = u - centre;
    } else second = Math.min(second, d);
  }
  return { edge: second - first, tone, local };
}

/** Sandstone cross-section: an eroded waist under a heavier upper shoulder.
 * The cap and foot are shared with the adjoining top/floor mesh. */
export function cliffFaceOffset(x: number, y: number, z: number, t: number) {
  const fault = cliffFault(x, y, z);
  const envelope = Math.max(0, Math.sin(t * Math.PI)) ** 0.55;
  const fissure = 1 - smooth(0.025, 0.17, fault.edge);
  // Long planar sections with a few angular breaks, not a rounded bulge on
  // every bed. The lower face leans back under a projecting upper shoulder.
  const section =
    t < 0.25
      ? (-0.5 * t) / 0.25
      : t < 0.7
        ? -0.5 + ((t - 0.25) / 0.45) * 0.95
        : t < 0.93
          ? 0.45 - ((t - 0.7) / 0.23) * 0.06
          : (0.39 * (1 - t)) / 0.07;
  const facet = (fault.tone - 0.45) * 0.9 + fault.local * (fault.tone - 0.5) * 0.65;
  const bed = 0.13 * Math.sin(z * 3.1 + Math.sin(x * 0.17 + y * 0.21) * 0.7);
  return section + envelope * (facet + bed - fissure * (0.8 + fault.tone * 0.55));
}

/** Actual small cuts in the silhouette, not an outline painted over a flat cap. */
export function cliffLip(x: number, y: number, z: number) {
  const fault = cliffFault(x, y, z);
  const fissure = 1 - smooth(0.025, 0.16, fault.edge);
  const u = (x * 0.83 + y * 0.55) * 1.3;
  const i = Math.floor(u),
    t = fract(u);
  const chip = random(i, 2.2) * (1 - Math.abs(t * 2 - 1));
  return {
    projection: 0.28 - chip * 0.15 - fissure * 0.1,
    drop: 0.04 + chip * 0.12 + fissure * 0.16,
  };
}

// Same fracture columns in the material, so deep grooves and weathering follow
// the mesh instead of drawing a second, unrelated network of cracks.
export const cliffFaultGLSL = /* glsl */ `
float cliffRandom(float i,float salt){return fract(sin(i*1.73+salt)*13.37);}
vec3 cliffFault(vec3 p){
 float u=(p.x*.83+p.z*.55)/6.+sin(p.y*.21)*.025;
 float base=floor(u),first=10.,second=10.,tone=0.;
 for(int j=-1;j<=1;j++){
  float i=base+float(j),centre=i+.15+cliffRandom(i,3.1)*.7;
  float d=abs(u-centre);
  if(d<first){second=first;first=d;tone=cliffRandom(i,8.7);}else second=min(second,d);
 }
 return vec3(second-first,tone,u);
}
`;
