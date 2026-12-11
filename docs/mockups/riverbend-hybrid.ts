import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { fbm, rockyRidge, paintedRockMaterial } from './painted-relief';

// Regional art experiment: invented local geography, deterministic and independent of saves.
const canvas = document.querySelector<HTMLCanvasElement>('#valley')!;
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
const haze = '#839ba0';
scene.background = new T.Color(haze);
scene.fog = new T.FogExp2(haze, .00055);
const camera = new T.PerspectiveCamera(35, 1, 1, 2200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.minDistance = 65;
controls.maxDistance = 1050;
controls.minPolarAngle = .15;
controls.maxPolarAngle = 1.22;
scene.add(new T.HemisphereLight('#b6d2df', '#5a5942', 1.55));
const sun = new T.DirectionalLight('#ffdb99', 3.1);
sun.position.set(-230, 240, 160);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left:-340, right:340, top:290, bottom:-290, near:1, far:900 });
sun.shadow.normalBias = .18;
sun.shadow.bias = -.0002;
scene.add(sun);
let seed = 92831;
function rand() { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; }
function riverZ(x:number){return -8+28*Math.sin(x/102)+15*Math.sin(x/51);}
function riverWidth(x:number){return 6.3+1.5*Math.sin(x*.017);}
function height(x:number,z:number){
  const mountain = Math.max(
    rockyRidge(x,z,-40,-82,300,16,43,.12),
    rockyRidge(x,z,0,-127,320,22,86,.10),
    rockyRidge(x,z,10,-184,305,25,133,.08),
    rockyRidge(x,z,-35,-236,275,27,114,.11),
    rockyRidge(x,z,-280,15,90,18,42,1.25),
    rockyRidge(x,z,270,60,85,20,47,1.1),
    rockyRidge(x,z,170,185,90,17,29,-.15)
  );  const valley=2.4+1.7*fbm(x*.025,z*.025);
  let h=valley+mountain;
  // Broad alluvial floor supports a metropolis rather than a single village platform.
  const floor=T.MathUtils.smoothstep(z-riverZ(x),13,27)*(1-T.MathUtils.smoothstep(z,132,174))*(1-T.MathUtils.smoothstep(Math.abs(x+10),125,200));
  h=T.MathUtils.lerp(h,valley,floor*.98);
  const d=Math.abs(z-riverZ(x));
  return T.MathUtils.lerp(-2,h,T.MathUtils.smoothstep(d,riverWidth(x)-.8,riverWidth(x)+6));
}
function cityDensity(x:number,z:number){
  const dz=z-riverZ(x),main=Math.exp(-(((x+10)/105)**4)-((dz-66)/52)**4);
  const east=.75*Math.exp(-(((x-128)/49)**2)-((dz-27)/23)**2);
  const west=.65*Math.exp(-(((x+142)/47)**2)-((dz-32)/28)**2);
  const north=.75*Math.exp(-(((x-23)/89)**4)-((dz+25)/18)**4);
  return Math.max(main,east,west,north);
}
const terrain = new T.PlaneGeometry(650,520,420,336);
terrain.rotateX(-Math.PI/2);
const positions=terrain.attributes.position;
const colors:number[]=[];
const meadow=new T.Color('#7d8b6b'),cliff=new T.Color('#7a8793'),ridge=new T.Color('#c4a372'),silt=new T.Color('#b9a580');
for(let i=0;i<positions.count;i++){
  const x=positions.getX(i),z=positions.getZ(i),y=height(x,z);positions.setY(i,y);
  const dx=height(x+1,z)-height(x-1,z),dz=height(x,z+1)-height(x,z-1),slope=Math.hypot(dx,dz);
  const n=fbm(x*.08,z*.08),c=meadow.clone();
  c.lerp(cliff,T.MathUtils.smoothstep(slope,1.3,5)*.9);
  c.lerp(ridge,T.MathUtils.smoothstep(y,55,150)*(.4+.4*n));
  if(Math.abs(z-riverZ(x))<riverWidth(x)+8)c.lerp(silt,.6);
  c.multiplyScalar(.80+n*.37);
  colors.push(c.r,c.g,c.b);
}
terrain.setAttribute('color',new T.Float32BufferAttribute(colors,3));terrain.computeVertexNormals();
const groundMaterial=paintedRockMaterial();
const ground=new T.Mesh(terrain,groundMaterial);ground.receiveShadow=true;scene.add(ground);
const mat=(color:string)=>new T.MeshStandardMaterial({color,roughness:.95});
const stone=mat('#a59a80'),timber=mat('#655541'),plaster=mat('#bdb294');

// The ground painting carries fields, district underpainting, and flecks of vegetation.
const paint=document.createElement('canvas');paint.width=paint.height=2048;
const ctx=paint.getContext('2d')!;
const px=(x:number)=>(x+325)/650*2048,pz=(z:number)=>(z+260)/520*2048;
ctx.clearRect(0,0,2048,2048);
for(let i=0;i<15000;i++){
 const x=-320+rand()*640,z=-255+rand()*510,y=height(x,z);if(y<1)continue;
 ctx.fillStyle=y>25?`rgba(196,176,133,${.03+rand()*.07})`:`rgba(54,82,65,${.03+rand()*.06})`;
 ctx.beginPath();ctx.ellipse(px(x),pz(z),2+rand()*10,1+rand()*3,-.6,0,Math.PI*2);ctx.fill();
}
for(let i=0;i<600;i++){
 const x=-232+rand()*460,z=24+rand()*194;if(height(x,z)>10||Math.abs(z-riverZ(x))<13||cityDensity(x,z)>.24)continue;
 const w=3+rand()*10,d=2+rand()*6;
 ctx.save();ctx.translate(px(x),pz(z));ctx.rotate((rand()-.5)*.3);
 ctx.fillStyle=['#939464','#b0a374','#a89d69','#788a65','#a8a77e'][i%5];ctx.globalAlpha=.7;ctx.fillRect(0,0,w/650*2048,d/520*2048);
 ctx.strokeStyle='#ccc099';ctx.lineWidth=.7;ctx.globalAlpha=.45;
 for(let k=0;k<5;k++){ctx.beginPath();ctx.moveTo(k*w/5/650*2048,0);ctx.lineTo(k*w/5/650*2048,d/520*2048);ctx.stroke();}ctx.restore();
}
for(let x=-190;x<190;x+=3)for(let z=-90;z<150;z+=3){if(cityDensity(x,z)<.25||Math.abs(z-riverZ(x))<11||height(x,z)>12)continue;ctx.fillStyle='#756f60';ctx.globalAlpha=.45;ctx.fillRect(px(x),pz(z),11,13);}ctx.globalAlpha=1;
const paintTexture=new T.CanvasTexture(paint);paintTexture.colorSpace=T.SRGBColorSpace;paintTexture.anisotropy=renderer.capabilities.getMaxAnisotropy();
const overlayGeo=terrain.clone();const a=overlayGeo.attributes.position;for(let i=0;i<a.count;i++)a.setY(i,a.getY(i)+.09);
const overlay=new T.Mesh(overlayGeo,new T.MeshStandardMaterial({map:paintTexture,transparent:true,roughness:1,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));overlay.receiveShadow=true;scene.add(overlay);

const waterV:number[]=[],waterI:number[]=[];
for(let i=0;i<=500;i++){const x=-325+i*1.3,w=riverWidth(x);waterV.push(x,.05,riverZ(x)-w,x,.05,riverZ(x)+w);if(i<500){const j=i*2;waterI.push(j,j+2,j+1,j+1,j+2,j+3);}}
const waterGeo=new T.BufferGeometry();waterGeo.setAttribute('position',new T.Float32BufferAttribute(waterV,3));waterGeo.setIndex(waterI);waterGeo.computeVertexNormals();
scene.add(new T.Mesh(waterGeo,new T.MeshStandardMaterial({color:'#658f91',roughness:.55,metalness:.08,side:T.DoubleSide})));
const rippleV:number[]=[];
for(let i=0;i<900;i++){const x=-320+rand()*640,z=riverZ(x)+(rand()-.5)*riverWidth(x)*1.5,len=.4+rand()*1.7,slope=(riverZ(x+1)-riverZ(x));rippleV.push(x,.12,z,x+len,.12,z+slope*len);}
const rippleGeo=new T.BufferGeometry();rippleGeo.setAttribute('position',new T.Float32BufferAttribute(rippleV,3));scene.add(new T.LineSegments(rippleGeo,new T.LineBasicMaterial({color:'#e1d1a2',transparent:true,opacity:.2})));

function box(w:number,h:number,d:number,m:T.Material,x:number,y:number,z:number,parent:T.Object3D=scene){const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y+h/2,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
function hipRoof(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-.6,0,-.45,.6,0,-.45,.6,0,.45,-.6,0,.45,-.35,.4,0,.35,.4,0],3));g.setIndex([0,4,1,1,4,5,1,5,2,2,5,3,3,5,4,3,4,0]);g.computeVertexNormals();return g;}
const roofGeometry=hipRoof();
const roofMaterial=new T.MeshStandardMaterial({color:'#ffffff',roughness:1,side:T.DoubleSide});
const sites:{x:number;z:number;w:number;d:number;h:number;r:number}[]=[];
for(let x=-190;x<190;x+=1.55)for(let z=-77;z<149;z+=1.45){
 const density=cityDensity(x,z);if(density<.23||rand()>density*.96||height(x,z)>13||Math.abs(z-riverZ(x))<11)continue;
 // Regional avenues and an irregular tributary of side streets.
 if(Math.abs(x+17)<1.8||Math.abs(z-70)<1.5||Math.abs((x+200)%22)<1.3||Math.abs((z+100)%18)<1.1)continue;
 if(Math.abs(x+20)<13&&Math.abs(z-91)<10)continue;
 sites.push({x:x+(rand()-.5)*.35,z:z+(rand()-.5)*.35,w:.72+rand()*.49,d:.66+rand()*.5,h:.45+rand()*.55,r:(rand()-.5)*.13});
}
const walls=new T.InstancedMesh(new T.BoxGeometry(1,1,1),plaster,sites.length),roofs=new T.InstancedMesh(roofGeometry,roofMaterial,sites.length);
const dummy=new T.Object3D();
const roofPalette=['#445352','#555b53','#657069','#6d7060','#58666a','#847b62'].map(c=>new T.Color(c));
sites.forEach((s,i)=>{
 const y=height(s.x,s.z);dummy.position.set(s.x,y+s.h/2,s.z);dummy.rotation.set(0,s.r,0);dummy.scale.set(s.w,s.h,s.d);dummy.updateMatrix();walls.setMatrixAt(i,dummy.matrix);
 dummy.position.y=y+s.h;dummy.scale.set(s.w*1.15,.75,s.d*1.13);dummy.updateMatrix();roofs.setMatrixAt(i,dummy.matrix);roofs.setColorAt(i,roofPalette[Math.floor(rand()*roofPalette.length)]);
});walls.castShadow=true;roofs.castShadow=true;roofs.receiveShadow=true;scene.add(walls,roofs);

function landmark(x:number,z:number,w:number,d:number,levels:number){
 const y=height(x,z);box(w+3,1,d+3,stone,x,y,z);
 for(let i=0;i<levels;i++){const s=1-i*.13,base=y+1+i*2;box(w*s,1.65,d*s,plaster,x,base,z);const r=new T.Mesh(roofGeometry,mat('#354e50'));r.position.set(x,base+1.65,z);r.scale.set(w*s*1.1,3,d*s*1.5);r.castShadow=true;scene.add(r);}
}
landmark(-20,91,10,7,3);landmark(-80,59,5,4,2);landmark(55,102,6,5,2);
for(const [x,z]of [[-27,90],[-12,90],[-20,100]])landmark(x,z,4,3,1);

function road(points:T.Vector3[],width:number,color='#b3a582'){
 const curve=new T.CatmullRomCurve3(points),samples=curve.getPoints(120),vs:number[]=[],ix:number[]=[];
 for(let i=0;i<samples.length;i++){const t=curve.getTangent(i/(samples.length-1)),n=new T.Vector3(-t.z,0,t.x).multiplyScalar(width/2);for(const sign of [-1,1]){const q=samples[i].clone().addScaledVector(n,sign);vs.push(q.x,Math.max(.18,height(q.x,q.z)+.16),q.z);}if(i<samples.length-1){const j=i*2;ix.push(j,j+1,j+2,j+1,j+3,j+2);}}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vs,3));g.setIndex(ix);g.computeVertexNormals();scene.add(new T.Mesh(g,new T.MeshStandardMaterial({color,roughness:1,side:T.DoubleSide})));
}
const pt=(x:number,z:number)=>new T.Vector3(x,0,z);
road([pt(-17,155),pt(-17,100),pt(-17,70),pt(-17,21)],1.8);
road([pt(-210,67),pt(-140,69),pt(-70,70),pt(15,70),pt(100,72),pt(190,100)],1.8);
for(const x of [-110,-66,-22,22,66,110])road([pt(x,riverZ(x)+12),pt(x,40),pt(x,70),pt(x,125)],.75);
// Quays extend through the city; their repetition reads as working waterfront infrastructure.
for(let x=-158;x<166;x+=4){if(cityDensity(x,riverZ(x)+17)<.24)continue;const z=riverZ(x)+8.8;box(2.4,.4,4.2,timber,x,.5,z);box(2.7,1.1,1.8,plaster,x,height(x,z+5),z+5);}
for(let i=0;i<95;i++){const x=-200+rand()*400,z=riverZ(x)+(rand()-.5)*7;const b=box(.45,.28,1.5,timber,x,.2,z);b.rotation.y=Math.PI/2-Math.atan2(riverZ(x+1)-riverZ(x),1);}
for(const x of [-91,35,108]){
 const z=riverZ(x);box(2.2,.55,22,stone,x,2.6,z);
 for(const dx of [-1,1])box(.18,.45,22,stone,x+dx,3.15,z);
 for(const dz of [-7,0,7])box(1.4,3.3,.65,stone,x,-.7,z+dz);
 road([pt(x,z+11),pt(x,z+21)],2);road([pt(x,z-11),pt(x,z-20)],2);
}
// Old-city wall is one district within the greater urban area.
const northWall=(x:number)=>Math.max(35,riverZ(x)+17);
for(const north of [true,false]){
 for(let x=-101;x<101;x+=3){
  if(Math.abs(x+17)<2.5)continue;
  const z=north?northWall(x):116,y=height(x,z);
  const wall=box(3.2,1.8,.9,stone,x,y,z);
  if(north)wall.rotation.y=-Math.atan2(northWall(x+1)-northWall(x-1),2);
  box(.9,.45,1,stone,x,y+1.8,z);
 }
}
for(const x of [-102,100]){for(let z=northWall(x);z<116;z+=3){box(.85,1.8,3.1,stone,x,height(x,z),z);box(1,.4,.9,stone,x,height(x,z)+1.8,z);}}
for(const x of [-102,100])for(const z of [northWall(x),116])landmark(x,z,2.8,2.2,1);

// Canopy masses: overlapping, tiny crowns replace the miniature's widely spaced cones.
const forestSites:T.Vector3[]=[];
for(let i=0;i<175000;i++){
 const x=-320+rand()*640,z=-250+rand()*500,y=height(x,z),d=Math.abs(z-riverZ(x));
 if(y<3||y>108||d<14||cityDensity(x,z)>.20)continue;
 if(z>20&&Math.abs(x)<210&&rand()>.08)continue;
 const patch=fbm(x*.035,z*.035);if(patch<.38||rand()>.88)continue;
 forestSites.push(new T.Vector3(x,y,z));
}
const forest=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({color:'#ffffff',roughness:1}),forestSites.length);
forestSites.forEach((p,i)=>{const s=1.05+rand()*1.65;dummy.position.copy(p).add(new T.Vector3(0,s*.4,0));dummy.scale.set(s,s*.52,s*.88);dummy.rotation.set(0,rand()*6,0);dummy.updateMatrix();forest.setMatrixAt(i,dummy.matrix);const c=new T.Color(rand()>.82?'#506044':'#294b40').multiplyScalar(.72+rand()*.55);forest.setColorAt(i,c);});forest.castShadow=true;forest.receiveShadow=true;scene.add(forest);

// Soft atmospheric banks sit between the ridges, with no hard cloud silhouettes.
const mistCanvas=document.createElement('canvas');mistCanvas.width=256;mistCanvas.height=128;
const mc=mistCanvas.getContext('2d')!,gradient=mc.createRadialGradient(128,64,0,128,64,120);gradient.addColorStop(0,'rgba(183,205,208,.45)');gradient.addColorStop(.4,'rgba(183,205,208,.18)');gradient.addColorStop(1,'rgba(183,205,208,0)');mc.fillStyle=gradient;mc.fillRect(0,0,256,128);
const mistTexture=new T.CanvasTexture(mistCanvas);mistTexture.colorSpace=T.SRGBColorSpace;
const mist=new T.Group();
for(let i=0;i<32;i++){const x=-300+rand()*600,z=-110-rand()*80,y=height(x,z)*.48+12;const sprite=new T.Sprite(new T.SpriteMaterial({map:mistTexture,transparent:true,depthWrite:false,opacity:.42}));sprite.position.set(x,y,z);sprite.scale.set(90+rand()*90,18+rand()*16,1);mist.add(sprite);}scene.add(mist);

const labelsRoot=document.querySelector<HTMLDivElement>('#labels')!;
const labels=[{title:'River-Bend City',sub:'河湾城 · THE GREAT RIVER CITY',p:new T.Vector3(-10,13,67),major:true},{title:'The old city',sub:'',p:new T.Vector3(-20,13,102)},{title:'Western markets',sub:'',p:new T.Vector3(-131,9,riverZ(-131)+28)},{title:'The hundred wharves',sub:'',p:new T.Vector3(130,9,riverZ(130)+17)},{title:'The northern ranges',sub:'',p:new T.Vector3(50,140,-160)}].map(l=>{const el=document.createElement('div');el.className='map-label'+(l.major?' major':'');el.textContent=l.title;if(l.sub){const small=document.createElement('small');small.textContent=l.sub;el.append(small);}labelsRoot.append(el);return {...l,el};});
const views:Record<string,{target:T.Vector3;offset:T.Vector3}>={
 valley:{target:new T.Vector3(0,12,-18),offset:new T.Vector3(270,345,500)},
 city:{target:new T.Vector3(-10,4,65),offset:new T.Vector3(105,160,220)},
 harbor:{target:new T.Vector3(88,4,riverZ(88)+10),offset:new T.Vector3(85,75,115)},
 above:{target:new T.Vector3(0,0,20),offset:new T.Vector3(0,600,85)},
};
let transition:{from:T.Vector3;to:T.Vector3;targetFrom:T.Vector3;targetTo:T.Vector3;start:number}|null=null;
let active='valley';
function view(name:string,immediate=false){active=name;const v=views[name],aspect=innerWidth/innerHeight;const factor=name==='valley'?Math.max(1,1.25/aspect):1;const to=v.target.clone().addScaledVector(v.offset,factor);if(immediate){camera.position.copy(to);controls.target.copy(v.target);controls.update();}else transition={from:camera.position.clone(),to,targetFrom:controls.target.clone(),targetTo:v.target.clone(),start:performance.now()};document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view!));
document.querySelector<HTMLButtonElement>('#reset')!.onclick=()=>view('valley');
controls.addEventListener('start',()=>{transition=null;});
document.querySelector<HTMLButtonElement>('#labels-toggle')!.onclick=e=>{const b=e.currentTarget as HTMLButtonElement,on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(on));b.textContent=on?'Names on':'Names off';labelsRoot.hidden=!on;};
document.querySelector<HTMLButtonElement>('#mist-toggle')!.onclick=e=>{const b=e.currentTarget as HTMLButtonElement,on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(on));b.textContent=on?'Mist on':'Mist off';mist.visible=on;scene.fog=new T.FogExp2(haze,on?.00055:.00025);};
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.setViewOffset(innerWidth,innerHeight,innerWidth>1000?-innerWidth*.055:0,0,innerWidth,innerHeight);camera.updateProjectionMatrix();}addEventListener('resize',()=>{resize();view(active,true);});resize();view('valley',true);
document.querySelector('#status')!.textContent='RIVER-BEND / REGIONAL SCALE STUDY';
renderer.setAnimationLoop(()=>{
 if(transition){const t=Math.min(1,(performance.now()-transition.start)/1200),s=t*t*(3-2*t);camera.position.lerpVectors(transition.from,transition.to,s);controls.target.lerpVectors(transition.targetFrom,transition.targetTo,s);if(t===1)transition=null;}
 controls.update();renderer.render(scene,camera);
 for(const l of labels){const v=l.p.clone().project(camera);l.el.style.left=`${(v.x*.5+.5)*innerWidth}px`;l.el.style.top=`${(-v.y*.5+.5)*innerHeight}px`;l.el.style.display=v.z>1||v.z< -1||(!l.major&&camera.position.distanceTo(controls.target)>570&&l.title!=='The northern ranges')?'none':'';}
});


