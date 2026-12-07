// R5.6: the 3D figures' pictures inside the fight's own scene (Jan: "make the character render under the fog so it
// looks like actual fog. Also make it able to hide behind other stuff too"). The figures are drawn by three.js on a
// canvas of their own (fig3d/layer.ts); it was laid over the fight's, so a figure stood over the fog, the effects
// and every rock. Here that canvas is a texture of tiles, a figure's body in one and its shadow in another
// (fig3d/layer.ts FigureTiles), and each is a piece of it drawn in the scene's order (over the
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

/** A figure tile this many texels tall or more is drawn smoothly (about a 100 px figure: figurePicture's show). */
const SMOOTH_TILE = 256;

const FLOATS = 8; // x, y, u, v, depth (y, floor), alpha, ghost
/** The most pieces in a frame (a body and a shadow a figure). */
const MOST = 512;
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
  /** Where the piece is drawn on the screen (CSS px), and the part of the canvas it shows (0 to 1). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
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
  private data = new Float32Array(6 * FLOATS * MOST);
  private vbuf: Buffer;
  private geometry: Geometry;
  private mesh: Mesh<Geometry, Shader> | null = null;
  private source: CanvasSource | null = null;
  private w = 0;
  private h = 0;
  private smooth = false;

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
   * This frame's picture: the canvas the figures' tiles are drawn on, whether any tile changed since the last call
   * (the texture is sent again only then), and the pieces to show; none, or no canvas, shows nothing.
   */
  show(canvas: HTMLCanvasElement | null, changed: boolean, pieces: readonly FigurePiece[], smooth = false) {
    const count = Math.min(pieces.length, this.data.length / FLOATS / 6);
    if (!canvas || count === 0 || canvas.width === 0 || canvas.height === 0) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    // (the canvas changes size with the figures' resolution: a texture source is made for each size)
    // (painted tiles are shown smoothed, as the painted ground is; the cel's are stepped)
    if (!this.source || this.w !== canvas.width || this.h !== canvas.height || this.smooth !== smooth) {
      this.smooth = smooth;
      this.source?.destroy();
      this.w = canvas.width;
      this.h = canvas.height;
      // (drawn small, a figure is scaled up unsmoothed, its edge stepping like the terrain's; drawn large, as Jan
      // wants his own bodies, "why does it still look so small and pixelly", it is scaled down smoothly, its mipmaps
      // made each time it is sent, so it neither steps nor shimmers)
      const soft = smooth || canvas.height / 2 >= SMOOTH_TILE;
      this.source = new CanvasSource({
        resource: canvas,
        alphaMode: 'premultiplied-alpha',
        scaleMode: soft ? 'linear' : 'nearest',
        mipmapFilter: soft ? 'linear' : 'nearest',
        autoGenerateMipmaps: soft,
      });
      if (this.mesh) this.mesh.shader!.resources.uTexture = this.source;
      changed = true;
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
    if (changed) this.source.update();
    const d = this.data;
    let o = 0;
    const put = (p: FigurePiece, x: number, y: number, u: number, v: number) => {
      d[o++] = x;
      d[o++] = y;
      d[o++] = u;
      d[o++] = v;
      d[o++] = p.depthY;
      d[o++] = p.floor;
      d[o++] = p.alpha;
      d[o++] = p.ghost ? 1 : 0;
    };
    for (let i = 0; i < count; i++) {
      const p = pieces[i]!;
      put(p, p.x0, p.y0, p.u0, p.v0);
      put(p, p.x1, p.y0, p.u1, p.v0);
      put(p, p.x1, p.y1, p.u1, p.v1);
      put(p, p.x0, p.y0, p.u0, p.v0);
      put(p, p.x1, p.y1, p.u1, p.v1);
      put(p, p.x0, p.y1, p.u0, p.v1);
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
