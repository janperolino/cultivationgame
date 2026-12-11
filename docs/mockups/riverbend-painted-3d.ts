import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import paintingUrl from '../../output/imagegen/riverbend-painted-surface/terrain-paint.png';
import { surfaceHeight, SURFACE_W, SURFACE_D } from './riverbend-surface';

// An authored painting on a real relief mesh. Light is baked into the surface artwork.
// This deliberately limits camera rotation; the painting is not a view-independent material set.
const renderer=new T.WebGLRenderer({canvas:document.querySelector<HTMLCanvasElement>('#surface')!,antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
const scene=new T.Scene();scene.background=new T.Color('#15242d');
const camera=new T.OrthographicCamera(-400,400,320,-320,1,1800);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.09;controls.screenSpacePanning=true;
controls.mouseButtons={LEFT:T.MOUSE.PAN,MIDDLE:T.MOUSE.DOLLY,RIGHT:T.MOUSE.ROTATE};
controls.minPolarAngle=.18;controls.maxPolarAngle=.62;controls.minAzimuthAngle=-.13;controls.maxAzimuthAngle=.13;controls.minZoom=.65;controls.maxZoom=4.5;
const geometry=new T.PlaneGeometry(SURFACE_W,SURFACE_D,320,256);geometry.rotateX(-Math.PI/2);
const position=geometry.attributes.position,originalHeights=new Float32Array(position.count);
// Broad relief preserves the painted faces; excessive geometric detail would double their contours.
for(let i=0;i<position.count;i++){const x=position.getX(i),z=position.getZ(i);originalHeights[i]=(surfaceHeight(x-2,z)+surfaceHeight(x+2,z)+surfaceHeight(x,z-2)+surfaceHeight(x,z+2)+surfaceHeight(x,z)*2)/6;}
let depth=.35,flat=false,meshVisible=false;
const texture=await new T.TextureLoader().loadAsync(paintingUrl);
texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=renderer.capabilities.getMaxAnisotropy();
const material=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide});
// Feather the physical tile perimeter so the artwork settles into the slate surround.
material.transparent=true;
material.onBeforeCompile=shader=>{shader.vertexShader='varying vec2 surfaceUv;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nsurfaceUv=uv;');shader.fragmentShader='varying vec2 surfaceUv;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`float edge=min(min(surfaceUv.x,1.-surfaceUv.x),min(surfaceUv.y,1.-surfaceUv.y));diffuseColor.a*=smoothstep(0.,.018,edge);\n#include <alphatest_fragment>`);};
const terrain=new T.Mesh(geometry,material);scene.add(terrain);
const wireMaterial=new T.MeshBasicMaterial({color:'#e1cb99',wireframe:true,transparent:true,opacity:.24,depthTest:false});
const wire=new T.Mesh(geometry,wireMaterial);wire.position.y=.08;wire.visible=false;wire.renderOrder=2;scene.add(wire);
function applyDepth(){for(let i=0;i<position.count;i++)position.setY(i,flat?0:originalHeights[i]*depth);position.needsUpdate=true;geometry.computeBoundingSphere();}
applyDepth();
const views:Record<string,{target:T.Vector3;zoom:number}>={valley:{target:new T.Vector3(0,9,-5),zoom:1.18},city:{target:new T.Vector3(-5,1,80),zoom:2.05},ridges:{target:new T.Vector3(8,28,-134),zoom:1.9}};
let active='valley';
let transition:{from:T.Vector3;to:T.Vector3;fromPosition:T.Vector3;toPosition:T.Vector3;fromZoom:number;toZoom:number;start:number}|null=null;
function pose(target:T.Vector3){return target.clone().add(new T.Vector3(0,700,245));}
function view(name:string,immediate=false){active=name;const v=views[name],zoom=v.zoom;
 if(immediate){controls.target.copy(v.target);camera.position.copy(pose(v.target));camera.zoom=zoom;camera.updateProjectionMatrix();controls.update();}
 else transition={from:controls.target.clone(),to:v.target.clone(),fromPosition:camera.position.clone(),toPosition:pose(v.target),fromZoom:camera.zoom,toZoom:zoom,start:performance.now()};
 document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view!));
function setFlat(on:boolean){flat=on;applyDepth();document.querySelector('#flat-mode')!.classList.toggle('active',on);document.querySelector('#flat-mode')!.setAttribute('aria-pressed',String(on));document.querySelector('#relief-mode')!.classList.toggle('active',!on);document.querySelector('#relief-mode')!.setAttribute('aria-pressed',String(!on));}
document.querySelector<HTMLButtonElement>('#flat-mode')!.onclick=()=>setFlat(true);
document.querySelector<HTMLButtonElement>('#relief-mode')!.onclick=()=>setFlat(false);
document.querySelector<HTMLInputElement>('#depth')!.oninput=e=>{depth=Number((e.target as HTMLInputElement).value)/100;document.querySelector('#depth-value')!.textContent=`${Math.round(depth*100)}%`;if(flat)setFlat(false);else applyDepth();};
document.querySelector<HTMLInputElement>('#mesh')!.onchange=e=>{meshVisible=(e.target as HTMLInputElement).checked;wire.visible=meshVisible;};
document.querySelector<HTMLInputElement>('#names')!.onchange=e=>{document.querySelector<HTMLDivElement>('#labels')!.hidden=!(e.target as HTMLInputElement).checked;};
document.querySelector<HTMLButtonElement>('#reset')!.onclick=()=>view('valley');
controls.addEventListener('start',()=>transition=null);
function resize(){const aspect=innerWidth/innerHeight;renderer.setSize(innerWidth,innerHeight);const span=Math.max(490,SURFACE_W/aspect)*1.07;camera.left=-span*aspect/2;camera.right=span*aspect/2;camera.top=span/2;camera.bottom=-span/2;camera.updateProjectionMatrix();}addEventListener('resize',resize);resize();view('valley',true);
const label=document.querySelector<HTMLDivElement>('.city-label')!,anchor=new T.Vector3(-3,6,65);
document.querySelector('#status')!.textContent='RIVER-BEND / PAINTED RELIEF STUDY';
renderer.setAnimationLoop(()=>{
 if(transition){const t=Math.min(1,(performance.now()-transition.start)/1000),s=t*t*(3-2*t);controls.target.lerpVectors(transition.from,transition.to,s);camera.position.lerpVectors(transition.fromPosition,transition.toPosition,s);camera.zoom=T.MathUtils.lerp(transition.fromZoom,transition.toZoom,s);camera.updateProjectionMatrix();if(t===1)transition=null;}
 controls.update();renderer.render(scene,camera);const p=anchor.clone().project(camera);label.style.left=`${(p.x*.5+.5)*innerWidth}px`;label.style.top=`${(-p.y*.5+.5)*innerHeight}px`;label.style.display=p.z>1||p.z< -1?'none':'';
});
