// R5.8, the figure painted (Jan, on R5.7's painted canyon: "Is there a way to make it look that painterly style? Cuz
// the arena is actually really good now. I just need to make the figure look consistent enough"). The ground is an
// oil painting in a warm low sun; the figure was a flat cel with an ink line, drawn small and scaled up unsmoothed
// (R5.6, to step as the code-built terrain stepped). Now each figure is drawn at `ss` times its texels into a
// picture of its own and painted from it onto its tile: a Kuwahara filter (each texel takes the calmest of the four
// squares round it, so smooth shading breaks into flat strokes with clean edges, the classic oil-paint filter) at
// `brush` texels of the figure's own size, then graded into the painting's light: the blacks lifted to a warm umber
// (nothing in the painting is black), the colours a little quieter and warmed, and a little of the painting's warm haze laid over. Only when a figure is drawn again,
// a few times a second, so it costs nothing a frame. &fig=cel brings the cel back.
import {
  Color,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Object3D,
  type WebGLRenderer,
} from 'three';

const Q = new URLSearchParams(location.search);

/** The painted figure's numbers (&brush= sets the stroke, in the figure's own texels). */
export const PAINT = {
  on: Q.get('fig') !== 'cel' && Q.get('fig') !== 'lit',
  /** How many times finer the figure is drawn than its tile, before it is painted down. */
  ss: 3,
  /** A stroke's size, in the tile's texels. */
  brush: Q.has('brush') ? Number(Q.get('brush')) : 1.3,
  /** The darkest the figure goes: a warm umber, as the painting's deepest shade. */
  floor: 0x3a2c22,
  /** The painting's light laid over the figure's colours, and how much of their own saturation they keep. */
  warm: 0xffeedd,
  sat: 0.7,
  /** The air between the eye and the figure, as the painting has it: a warm haze laid over by `hazeK`. */
  haze: 0xb7a48b,
  hazeK: 0.14,
  /** The light on the figure: a warm low sun and a warm sky, as the canyon is painted. */
  sun: 0xffdcae,
  sky: 0xd9c3a3,
};

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D tex;
uniform vec2 texel;
uniform float brush;
uniform vec3 floorC;
uniform vec3 warm;
uniform float sat;
uniform vec3 haze;
uniform float hazeK;
varying vec2 vUv;
const int R = 3;
const vec3 LUM = vec3(0.299, 0.587, 0.114);

// one of the four squares round the texel: its mean, and how much its light varies
vec4 square(vec2 dir, out float v) {
  vec4 sum = vec4(0.0);
  float l = 0.0;
  float l2 = 0.0;
  for (int j = 0; j <= R; j++) {
    for (int i = 0; i <= R; i++) {
      vec2 o = dir * vec2(float(i), float(j)) * (brush / float(R));
      vec4 c = texture2D(tex, vUv + o * texel);
      sum += c;
      float L = dot(c.rgb, LUM) + (1.0 - c.a) * 0.5;
      l += L;
      l2 += L * L;
    }
  }
  float n = float((R + 1) * (R + 1));
  float m = l / n;
  v = l2 / n - m * m;
  return sum / n;
}

void main() {
  float v0, v1, v2, v3;
  vec4 c0 = square(vec2(-1.0, -1.0), v0);
  vec4 c1 = square(vec2(1.0, -1.0), v1);
  vec4 c2 = square(vec2(-1.0, 1.0), v2);
  vec4 c3 = square(vec2(1.0, 1.0), v3);
  vec4 c = c0;
  float v = v0;
  if (v1 < v) { c = c1; v = v1; }
  if (v2 < v) { c = c2; v = v2; }
  if (v3 < v) { c = c3; v = v3; }
  if (c.a < 0.01) {
    gl_FragColor = vec4(0.0);
    return;
  }
  vec3 rgb = c.rgb / c.a;
  // into the painting's light: quieter colours, the blacks lifted to umber, warmed
  float L = dot(rgb, LUM);
  rgb = mix(vec3(L), rgb, sat);
  rgb = floorC + rgb * (1.0 - floorC);
  rgb *= warm;
  rgb = mix(rgb, haze, hazeK);
  // (the picture holds linear light; the canvas wants it as the screen shows it)
  rgb = pow(clamp(rgb, 0.0, 1.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(rgb * c.a, c.a);
}
`;

const lin = (hex: number) => new Color(hex).convertSRGBToLinear();
const vec = (c: Color) => [c.r, c.g, c.b];

/** Paints figures onto their tiles: drawn fine into its own picture, then painted down onto the tile. */
export class FigurePaint {
  private target: WebGLRenderTarget | null = null;
  private readonly scene = new Scene();
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mat: ShaderMaterial;

  constructor() {
    this.mat = new ShaderMaterial({
      uniforms: {
        tex: { value: null },
        texel: { value: new Vector2() },
        brush: { value: PAINT.brush * PAINT.ss },
        floorC: { value: vec(lin(PAINT.floor)) },
        warm: { value: vec(lin(PAINT.warm)) },
        sat: { value: PAINT.sat },
        haze: { value: vec(lin(PAINT.haze)) },
        hazeK: { value: PAINT.hazeK },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /** Draws `scene` through `cam` painted into the tile at x, y (T texels a side) of the renderer's canvas. */
  draw(r: WebGLRenderer, scene: Object3D, cam: Camera, x: number, y: number, T: number) {
    const S = T * PAINT.ss;
    if (!this.target || this.target.width !== S) {
      this.target?.dispose();
      this.target = new WebGLRenderTarget(S, S, { depthBuffer: true, stencilBuffer: true });
    }
    r.setRenderTarget(this.target);
    r.setViewport(0, 0, S, S);
    r.setScissor(0, 0, S, S);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, cam);
    r.setRenderTarget(null);
    r.setViewport(x, y, T, T);
    r.setScissor(x, y, T, T);
    r.clear();
    this.mat.uniforms.tex!.value = this.target.texture;
    (this.mat.uniforms.texel!.value as Vector2).set(1 / S, 1 / S);
    r.render(this.scene, this.cam);
  }

  dispose() {
    this.target?.dispose();
    this.mat.dispose();
  }
}
