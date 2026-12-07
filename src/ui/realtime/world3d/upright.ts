// R5.10.1 (Jan, of a figure against a wall: "its still clipping", and "The character is tilted separately from the
// camera/world on purpose so it is more obvious how they look"): the figures lean back from the eye by their own angle
// (fig3d/layer.ts `lean`, A Link Between Worlds' cheat), which puts a head a metre behind its feet, inside the rock
// the feet stand against. The lean is a way of showing the figure, not where it is, so a figure's depth is taken as if
// it stood upright: each vertex turned back about its figure's feet before its depth is written. The rock then hides a
// figure only when it truly stands in front of its feet.
import type { Material } from 'three';

/** The figures' lean (radians, the spot's turn about x), shared by every figure material's shader. */
export const UPRIGHT = { value: 0 };

const done = new WeakSet<Material>();

/** Writes the material's depth as if its figure stood upright (once a material; it may be shared). */
export function uprightDepth(m: Material) {
  if (done.has(m)) return;
  done.add(m);
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.uUprightLean = UPRIGHT;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float uUprightLean;\nvoid main() {')
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `{
          // (the mesh's origin is its figure's feet: the lean turns about it)
          vec3 uFeet = ( modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
          vec3 uD = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz - uFeet;
          float uC = cos( uUprightLean );
          float uS = sin( uUprightLean );
          vec3 uUp = uFeet + vec3( uD.x, uD.y * uC + uD.z * uS, -uD.y * uS + uD.z * uC );
          vec4 uClip = projectionMatrix * viewMatrix * vec4( uUp, 1.0 );
          gl_Position.z = uClip.z / uClip.w * gl_Position.w;
        }
        #include <worldpos_vertex>`,
      );
  };
  m.customProgramCacheKey = () => `${key()}|upright`;
  m.needsUpdate = true;
}
