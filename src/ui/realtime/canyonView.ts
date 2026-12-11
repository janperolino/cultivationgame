import {
  ACESFilmicToneMapping,
  BufferGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  FloatType,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  OrthographicCamera,
  PCFShadowMap,
  RedFormat,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { type RtGround } from '../../core/realtime/ground.ts';
import { canyonBackingGeometry, canyonGeometry, copyCanyonDepth } from './canyonGeometry.ts';
import { groundDamage } from './groundDamage.ts';
import { cliffFaultGLSL } from './canyonRock.ts';

const geologicalNoise = /* glsl */ `
float hash3(vec3 p) { p = fract(p * .1031); p += dot(p, p.yzx + 33.33); return fract((p.x+p.y)*p.z); }
float rockNoise(vec3 p) {
 vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1)),f.x),f.y),f.z);
}
float rockFbm(vec3 p) { return rockNoise(p)*.55+rockNoise(p*2.13)*.27+rockNoise(p*4.37)*.12+rockNoise(p*9.1)*.06; }
vec3 rockCells(vec2 p) {
 vec2 cell=floor(p),f=fract(p);float first=10.,second=10.,tone=0.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++) {
  vec2 q=vec2(float(i),float(j));
  vec2 point=.18+.64*vec2(hash3(vec3(cell+q,3.)),hash3(vec3(cell+q,9.)));
  float d=dot(q+point-f,q+point-f);
  if(d<first){second=first;first=d;tone=hash3(vec3(cell+q,17.));}else second=min(second,d);
 }
 return vec3(first,second-first,tone);
}
`;

/** Offscreen mesh rendering, composited through the game's existing terrain sprite
 * and world-y depth mask. Rebuilds only when terrain changes, not every frame. */
export class CanyonView {
  private renderer = new WebGLRenderer({ alpha: true, antialias: true });
  private scene = new Scene();
  private camera = new OrthographicCamera();
  private terrain = new Group();
  private heightMap: DataTexture;
  private damageMap: DataTexture;
  private material: MeshStandardMaterial;
  private revision = -1;
  private lean = -1;
  private target: WebGLRenderTarget;
  private depthMaterial: ShaderMaterial;
  private pixels: Uint8Array;
  private terrainMesh: Mesh | null = null;
  private coreMesh: Mesh | null = null;

  constructor(
    private g: RtGround,
    private px: number,
  ) {
    // Colour can be sharper than the occlusion mask. Pixi keeps the texture's
    // logical size at px with resolution=2, preserving all existing depth UVs.
    this.renderer.setSize(px * 2, px * 2);
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.heightMap = new DataTexture(g.heights, g.n, g.n, RedFormat, FloatType);
    this.heightMap.minFilter = this.heightMap.magFilter = NearestFilter;
    this.heightMap.needsUpdate = true;
    this.damageMap = new DataTexture(groundDamage(g), g.n, g.n, RedFormat, FloatType);
    this.damageMap.needsUpdate = true;
    this.material = this.makeMaterial();
    this.scene.add(this.terrain);
    this.scene.add(new HemisphereLight(0xe3d9c8, 0x7d7f80, 2.1));
    const sun = new DirectionalLight(0xffe3b5, 2.6);
    sun.position.set(-g.half * 0.9, g.half * 1.5, -g.half * 0.35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const extent = g.half * 1.35;
    Object.assign(sun.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      near: 1,
      far: g.half * 6 + 150,
    });
    sun.shadow.normalBias = 0.12;
    sun.shadow.bias = -0.00015;
    sun.shadow.radius = 3;
    this.scene.add(sun);
    this.target = new WebGLRenderTarget(px, px);
    this.pixels = new Uint8Array(px * px * 4);
    this.depthMaterial = new ShaderMaterial({
      uniforms: { halfWidth: { value: g.half } },
      side: DoubleSide,
      vertexShader: `varying float worldY; void main(){ vec4 p=vec4(position,1.);
        #ifdef USE_INSTANCING
        p=instanceMatrix*p;
        #endif
        p=modelMatrix*p;worldY=p.z;gl_Position=projectionMatrix*viewMatrix*p; }`,
      fragmentShader: `uniform float halfWidth; varying float worldY;
        void main(){float e=floor(clamp((worldY+halfWidth)/(2.*halfWidth),0.,1.)*65535.+.5);
        gl_FragColor=vec4(floor(e/256.)/255.,mod(e,256.)/255.,0.,1.);}`,
    });
  }

  private makeMaterial() {
    const material = new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.97,
      side: DoubleSide,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.groundHeights = { value: this.heightMap };
      shader.uniforms.groundHalf = { value: this.g.half };
      shader.uniforms.groundDamage = { value: this.damageMap };
      shader.vertexShader = `varying vec3 geologicalPosition;\n${shader.vertexShader}`.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
          vec4 geologicalPoint=vec4(transformed,1.);
          #ifdef USE_INSTANCING
          geologicalPoint=instanceMatrix*geologicalPoint;
          #endif
          geologicalPosition=(modelMatrix*geologicalPoint).xyz;`,
      );
      shader.fragmentShader = `varying vec3 geologicalPosition;
        uniform sampler2D groundHeights; uniform sampler2D groundDamage; uniform float groundHalf;
        ${geologicalNoise}\n${cliffFaultGLSL}\n${shader.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 p=geologicalPosition;
          float broad=rockFbm(p*.22), grain=rockNoise(p*17.);
          float warp=rockNoise(vec3(p.x*.19,0.,p.z*.19))*1.1;
          float beds=p.y*.5+warp*.2+rockNoise(p*.6)*.08;
          float seam=fract(beds);
          float layer=rockNoise(vec3(p.x*.025,floor(beds)*3.17,p.z*.025));
          vec3 geologicalNormal=normalize(cross(dFdx(p),dFdy(p)));
          float horizontal=abs(geologicalNormal.y);
          vec3 sandstone=mix(vec3(.23,.12,.06),vec3(.44,.27,.14),broad);
          vec3 fault=cliffFault(p);
          float fissure=1.-smoothstep(.025,.17,fault.x);
          sandstone*=.83+fault.y*.34;
          sandstone*=1.-fissure*.38;
          float weathering=(1.-smoothstep(2.,15.,p.y))*(.3+rockFbm(p*vec3(.2,.045,.2))*.5);
          sandstone=mix(sandstone,sandstone*vec3(.62,.78,.96),weathering);
          // Fracture patches interrupt the sediment, instead of drawing a
          // continuous wood-grain stripe around the entire canyon.
          float faceU=abs(geologicalNormal.x)>.6?p.z:p.x;
          vec3 fragments=rockCells(vec2(faceU/1.8,p.y/1.1+warp*.25));
          float crevice=1.-smoothstep(.012,.065,fragments.y);
          sandstone*=.84+fragments.z*.3;
          sandstone*=1.-crevice*.22*smoothstep(.3,.65,broad);
          sandstone=mix(sandstone,sandstone*vec3(.78,.86,.95),smoothstep(.68,.9,fragments.z)*.55);
          sandstone*=.87+layer*.28;
          sandstone*=.93+rockNoise(p*vec3(.7,8.,.7))*.12;
          sandstone*=1.-.18*(1.-smoothstep(.015,.075,seam));
          sandstone+=vec3(.035,.022,.009)*exp(-pow((seam-.13)/.055,2.));
          float dust=smoothstep(.55,.93,horizontal);
          vec3 dusty=mix(vec3(.15,.12,.075),vec3(.32,.25,.15),broad);
          float floorMask=1.-smoothstep(.1,1.3,p.y);
          vec3 floorColor=mix(vec3(.095,.085,.065),vec3(.235,.18,.11),rockFbm(vec3(p.x*.34,0.,p.z*.34)));
          diffuseColor.rgb=mix(sandstone,dusty,dust);
          diffuseColor.rgb=mix(diffuseColor.rgb,floorColor,floorMask);
          vec3 topFragments=rockCells(p.xz/2.4+vec2(rockNoise(p*.7),rockNoise(p*.7+5.))*.25);
          diffuseColor.rgb*=1.-(1.-smoothstep(.008,.035,topFragments.y))*.22*dust*(1.-floorMask);
          diffuseColor.rgb*=.92+grain*.16;
          // Contact occlusion follows the real bank heights, including damage.
          float bank=0.;
          vec2 uv=(p.xz+groundHalf)/(groundHalf*2.);
          float stress=texture2D(groundDamage,uv).r;
          float fracture=abs(sin(p.x*1.3+p.z*.7+rockNoise(p*.9)*3.));
          diffuseColor.rgb*=1.-stress*.65*(1.-smoothstep(.015,.055,fracture));
          for(int a=0;a<4;a++) {
            float angle=float(a)*1.5707963;
            vec2 dir=vec2(cos(angle),sin(angle));
            float h=texture2D(groundHeights,uv+dir*2.5/(groundHalf*2.)).r;
            bank+=smoothstep(p.y+.6,p.y+6.,h)*.11;
          }
          diffuseColor.rgb*=1.-bank;
        `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          // Fine relief changes the lighting, rather than drawing dark crack outlines.
          float relief=rockFbm(geologicalPosition*vec3(2.,5.,2.));
          vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);
          vec3 s0=cross(q1,normal),s1=cross(normal,q0);
          float det=dot(q0,s0);
          normal=normalize(normal-sign(det)*.12*(dFdx(relief)*s0+dFdy(relief)*s1)/max(abs(det),.00001));
        `,
        );
    };
    return material;
  }

  private rebuild() {
    const g = this.g;
    if (this.terrainMesh) {
      this.terrain.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
    }
    if (this.coreMesh) {
      this.terrain.remove(this.coreMesh);
      this.coreMesh.geometry.dispose();
    }
    const core = new BufferGeometry();
    core.setAttribute('position', new Float32BufferAttribute(canyonBackingGeometry(g), 3));
    core.computeVertexNormals();
    this.coreMesh = new Mesh(core, this.material);
    this.coreMesh.receiveShadow = true;
    this.terrain.add(this.coreMesh);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(canyonGeometry(g), 3));
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.terrain.add(mesh);
    this.terrainMesh = mesh;
    this.heightMap.needsUpdate = true;
    this.damageMap.image.data = groundDamage(g);
    this.damageMap.needsUpdate = true;
  }

  render(k: number, ctx: CanvasRenderingContext2D, depth: Float32Array, bytes: Uint8Array) {
    const changed = this.revision !== this.g.changed.length;
    if (!changed && this.lean === k) return false;
    if (changed) {
      // Integrity changes update the stress material. Re-extract the mesh only
      // when a chunk actually falls, not for every hit on intact stone.
      const broken = this.g.changed
        .slice(Math.max(0, this.revision))
        .some((id) => this.g.chunks[id]!.broken);
      if (this.revision < 0 || broken) this.rebuild();
      else {
        this.damageMap.image.data = groundDamage(this.g);
        this.damageMap.needsUpdate = true;
      }
    }
    const half = this.g.half,
      vertical = half / Math.sqrt(1 + k * k);
    Object.assign(this.camera, {
      left: -half,
      right: half,
      top: vertical,
      bottom: -vertical,
      near: 0.1,
      far: half * 8 + 500,
    });
    this.camera.position.set(0, half * 3 + 150, (half * 3 + 150) * k);
    this.camera.up.set(0, k, -1);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.render(this.scene, this.camera);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.drawImage(this.renderer.domElement, 0, 0);
    this.scene.overrideMaterial = this.depthMaterial;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.readRenderTargetPixels(this.target, 0, 0, this.px, this.px, this.pixels);
    this.scene.overrideMaterial = null;
    this.renderer.setRenderTarget(null);
    copyCanyonDepth(this.pixels, this.px, half, depth, bytes);
    this.revision = this.g.changed.length;
    this.lean = k;
    return true;
  }

  invalidate() {
    this.lean = -1;
  }

  destroy() {
    this.scene.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        if (object.material !== this.material && object.material instanceof MeshStandardMaterial)
          object.material.dispose();
      }
      if (object instanceof DirectionalLight) object.shadow.map?.dispose();
    });
    this.material.dispose();
    this.depthMaterial.dispose();
    this.target.dispose();
    this.heightMap.dispose();
    this.damageMap.dispose();
    this.renderer.dispose();
  }
}
