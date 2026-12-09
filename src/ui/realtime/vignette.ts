// R5.10.7: the style's dark corners (Jan, of the edge fog: "its not affected by the style"). The 3D scene's grade
// darkened them under the 2D layer, so the fog, drawn after it, stayed bright where the frame should darken. Now one
// picture laid over the whole stage does it, fog and all, as look.ts GRADE_SHADER's vignette did (the same curve).
import { Texture } from 'pixi.js';

/** Black, clear in the middle and darkening to the corners, for a frame of this width over height (alpha 0 to 1). */
export function vignetteTexture(aspect: number): Texture {
  const w = 256;
  const h = Math.max(16, Math.round(w / Math.max(0.2, aspect)));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const qx = ((x + 0.5) / w - 0.5) * aspect;
      const qy = (y + 0.5) / h - 0.5;
      const v = smooth(0.35, 1.05, (Math.hypot(qx, qy) / (0.5 * aspect)) * 1.25);
      img.data[(y * w + x) * 4 + 3] = Math.round(255 * v);
    }
  g.putImageData(img, 0, 0);
  return Texture.from(c);
}
