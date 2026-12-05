// R5.6: the 3D figures' picture inside the fight's own scene (Jan: "make the character render under the fog so it
// looks like actual fog. Also make it able to hide behind other stuff too"). The figures are drawn by three.js on a
// canvas of their own (fig3d/layer.ts); it was laid over the fight's, so a figure stood over the fog, the effects
// and every rock. Here that canvas is a texture, and each figure a piece of it drawn in the scene's order (over the
// ground and the things on it, under the fog and the looks' upper layer), with the figure's depth, so rock nearer
// the eye hides it by the pixel as it does the drawn rig (depth.ts); your own shows through as a faint silhouette.
import {
  Buffer,
  BufferUsage,
  CanvasSource,
  Container,
  Geometry,
  GlProgram,
  Mesh,
  Shader,
} from 'pixi.js';
import { ROCK_FRAG, ROCK_VERT, rockDepth } from './depth.ts';

const FLOATS = 8; // x, y, u, v, depth (y, floor), alpha, ghost
const VERTEX = `
in vec2 aPosition;
in vec2 aUV;
in vec2 aDepth;
in vec2 aShow;
out vec2 vUV;
out vec2 vDepth;
out vec2 vShow;
out vec2 vRockUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;
${ROCK_VERT}
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
  vDepth = aDepth;
  vShow = vec2(aShow.x * uColor.a, aShow.y);
  vRockUV = rockUV(aPosition);
}`;
// (the canvas is premultiplied, and so is what comes out)
const FRAGMENT = `
in vec2 vUV;
in vec2 vDepth;
in vec2 vShow;
in vec2 vRockUV;
uniform sampler2D uTexture;
${ROCK_FRAG}
void main() {
  vec4 t = texture(uTexture, vUV);
  if (rockHides(vRockUV, vDepth) > 0.5) {
    if (vShow.y < 0.5 || t.a < 0.6) discard;
    t = vec4(vec3(0.78, 0.86, 1.0) * 0.26, 0.26);
  }
  gl_FragColor = t * vShow.x;
}`;

export interface FigurePiece {
  /** The piece's rectangle on the canvas (CSS px). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** The figure's y with its margin and the ground it stands over with one (depth.ts), how it shows (0 to 1), and
   *  whether it shows through rock as a silhouette. */
  depthY: number;
  floor: number;
  alpha: number;
  ghost: boolean;
}

export class FigurePicture {
  /** Its children are in the canvas's px: the scene sets its transform to undo the world's. */
  readonly container = new Container();
  private readonly program = GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'fig3d-picture' });
  private data = new Float32Array(6 * FLOATS * 8);
  private vbuf: Buffer;
  private geometry: Geometry;
  private mesh: Mesh<Geometry, Shader> | null = null;
  private source: CanvasSource | null = null;
  private w = 0;
  private h = 0;

  constructor() {
    this.container.eventMode = 'none';
    const n = this.data.length / FLOATS;
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    this.vbuf = new Buffer({ data: this.data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    const stride = FLOATS * 4;
    this.geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.vbuf, format: 'float32x2', stride, offset: 0 },
        aUV: { buffer: this.vbuf, format: 'float32x2', stride, offset: 8 },
        aDepth: { buffer: this.vbuf, format: 'float32x2', stride, offset: 16 },
        aShow: { buffer: this.vbuf, format: 'float32x2', stride, offset: 24 },
      },
      indexBuffer: new Buffer({ data: idx, usage: BufferUsage.INDEX | BufferUsage.COPY_DST }),
    });
  }

  /**
   * This frame's picture: the canvas the figures were just drawn on (W × H CSS px across the screen) and the pieces
   * of it to show; none, or no canvas, shows nothing.
   */
  show(canvas: HTMLCanvasElement | null, W: number, H: number, pieces: readonly FigurePiece[]) {
    const count = Math.min(pieces.length, this.data.length / FLOATS / 6);
    if (!canvas || count === 0 || canvas.width === 0 || canvas.height === 0) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    // (the canvas changes size with the figures' resolution: a texture source is made for each size)
    if (!this.source || this.w !== canvas.width || this.h !== canvas.height) {
      this.source?.destroy();
      this.w = canvas.width;
      this.h = canvas.height;
      this.source = new CanvasSource({
        resource: canvas,
        alphaMode: 'premultiplied-alpha',
        scaleMode: 'nearest',
      });
      if (this.mesh) this.mesh.shader!.resources.uTexture = this.source;
    }
    if (!this.mesh) {
      const rock = rockDepth();
      const shader = new Shader({
        glProgram: this.program,
        resources: { uTexture: this.source, uDepth: rock.source, rock: rock.uniforms },
      });
      this.mesh = new Mesh({ geometry: this.geometry, shader });
      this.mesh.eventMode = 'none';
      this.container.addChild(this.mesh);
    }
    this.source.update();
    const d = this.data;
    let o = 0;
    const put = (p: FigurePiece, x: number, y: number) => {
      d[o++] = x;
      d[o++] = y;
      d[o++] = x / W;
      d[o++] = y / H;
      d[o++] = p.depthY;
      d[o++] = p.floor;
      d[o++] = p.alpha;
      d[o++] = p.ghost ? 1 : 0;
    };
    for (let i = 0; i < count; i++) {
      const p = pieces[i]!;
      const x0 = Math.max(0, p.x0);
      const y0 = Math.max(0, p.y0);
      const x1 = Math.min(W, p.x1);
      const y1 = Math.min(H, p.y1);
      if (x1 <= x0 || y1 <= y0) continue;
      put(p, x0, y0);
      put(p, x1, y0);
      put(p, x1, y1);
      put(p, x0, y0);
      put(p, x1, y1);
      put(p, x0, y1);
    }
    const n = o / FLOATS;
    this.mesh.visible = n > 0;
    this.geometry.indexCount = n;
    if (n > 0) this.vbuf.update(o * 4);
  }

  destroy() {
    this.source?.destroy();
    this.container.destroy({ children: true });
  }
}
