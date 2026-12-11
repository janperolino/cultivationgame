import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// Deliberately local art study: illustrative geography, no save or atlas mutations.
const canvas = document.querySelector<HTMLCanvasElement>('#valley')!;
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
const scene = new T.Scene();
scene.background = new T.Color('#dce3d8');
scene.fog = new T.Fog('#dce3d8', 380, 950);
const camera = new T.PerspectiveCamera(35, 1, 1, 1800);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.minDistance = 45; controls.maxDistance = 700;
controls.maxPolarAngle = Math.PI * .465;
controls.minPolarAngle = .12;
const sky = new T.HemisphereLight('#e4eee8', '#77805a', 2.5); scene.add(sky);
const sun = new T.DirectionalLight('#fff0cd', 3.2);
sun.position.set(-140, 240, 90); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -250, right: 250, top: 220, bottom: -220, near: 1, far: 650 });
sun.shadow.normalBias = .25; sun.shadow.bias = -.0002; scene.add(sun);
const material = (color: string) => new T.MeshStandardMaterial({ color, roughness: .95 });
const plaster = material('#d8c7a1'), roofMat = material('#365851'), wallMat = material('#a99f83');
const wood = material('#71503b'), darkRoof = material('#294c47');
let seed = 763;
function rand() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function riverZ(x: number) { return -16 + 29 * Math.sin(x / 66) + 8 * Math.sin(x / 30); }
function gaussian(x: number, z: number, cx: number, cz: number, sx: number, sz: number) { return Math.exp(-(((x-cx)/sx)**2) - ((z-cz)/sz)**2); }
const peaks = [ [-145,-85,64,38,42],[-105,-103,91,30,32],[-62,-109,65,35,40],[-14,-111,103,30,32],[32,-99,77,34,36],[83,-102,109,34,31],[130,-90,82,38,36],[168,-57,64,30,45],[-168,30,47,25,49],[149,92,50,44,28],[-122,106,33,45,26] ];
function height(x: number, z: number) {
  const d = Math.abs(z - riverZ(x));
  let h = 2.6 + 1.2 * Math.sin(x*.035) * Math.cos(z*.04);
  let mountain = 0;
  for (const [cx,cz,a,sx,sz] of peaks) mountain += a * gaussian(x,z,cx,cz,sx,sz);
  const ridges = 1 + .12*Math.sin(x*.23+z*.12) + .08*Math.sin(z*.38-x*.11) + .05*Math.cos(x*.54+z*.29);
  h += mountain * ridges;
  const flatten = Math.exp(-(Math.pow((x-8)/47,6)+Math.pow((z-48)/33,6)));
  h = T.MathUtils.lerp(h, 3.2, flatten);
  const channel = T.MathUtils.smoothstep(d, 6.5, 14);
  return T.MathUtils.lerp(-1.8, h, channel);
}
const terrain = new T.PlaneGeometry(400, 310, 240, 186);
terrain.rotateX(-Math.PI/2);
const pos = terrain.attributes.position;
for(let i=0;i<pos.count;i++) pos.setY(i,height(pos.getX(i),pos.getZ(i)));
const groundGeo = terrain.toNonIndexed(); terrain.dispose();
const p = groundGeo.attributes.position, colors: number[] = [];
const grass = new T.Color('#8eaa79'), rock = new T.Color('#879382'), high = new T.Color('#c2c2a5'), sand = new T.Color('#c5bd91');
for(let i=0;i<p.count;i+=3){
  const x=(p.getX(i)+p.getX(i+1)+p.getX(i+2))/3, z=(p.getZ(i)+p.getZ(i+1)+p.getZ(i+2))/3;
  const y=(p.getY(i)+p.getY(i+1)+p.getY(i+2))/3;
  const c=grass.clone().lerp(rock,T.MathUtils.smoothstep(y,12,52)).lerp(high,T.MathUtils.smoothstep(y,65,112));
  if(Math.abs(z-riverZ(x))<16)c.lerp(sand,.65);
  c.multiplyScalar(.94+rand()*.12);
  for(let k=0;k<3;k++)colors.push(c.r,c.g,c.b);
}
groundGeo.setAttribute('color',new T.Float32BufferAttribute(colors,3));groundGeo.computeVertexNormals();
const ground = new T.Mesh(groundGeo,new T.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true}));ground.receiveShadow=true;scene.add(ground);
// A solid cut edge makes this read as a miniature landscape, rather than an infinite plane.
const edgeMat=material('#718270');
function edge(points: T.Vector3[]){ const v:number[]=[];for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];v.push(a.x,a.y,a.z,b.x,b.y,b.z,a.x,-10,a.z,b.x,b.y,b.z,b.x,-10,b.z,a.x,-10,a.z);}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.computeVertexNormals();const m=new T.Mesh(g,edgeMat);m.material.side=T.DoubleSide;scene.add(m); }
for(const z of [-155,155])edge(Array.from({length:201},(_,i)=>new T.Vector3(-200+i*2,height(-200+i*2,z),z)));
for(const x of [-200,200])edge(Array.from({length:156},(_,i)=>new T.Vector3(x,height(x,-155+i*2),-155+i*2)));
const base=new T.Mesh(new T.BoxGeometry(400,3,310),edgeMat);base.position.y=-11.5;scene.add(base);
const backdrop=new T.Mesh(new T.PlaneGeometry(4000,4000),material('#dce3d8'));backdrop.rotation.x=-Math.PI/2;backdrop.position.y=-14;backdrop.receiveShadow=true;scene.add(backdrop);

const riverVerts:number[]=[],riverIndices:number[]=[];
for(let i=0;i<=320;i++){const x=-200+i*1.25;const width=7.2+1.2*Math.sin(x*.025);riverVerts.push(x,.1,riverZ(x)-width,x,.1,riverZ(x)+width);if(i<320){const j=i*2;riverIndices.push(j,j+2,j+1,j+1,j+2,j+3);}}
const riverGeo=new T.BufferGeometry();riverGeo.setAttribute('position',new T.Float32BufferAttribute(riverVerts,3));riverGeo.setIndex(riverIndices);riverGeo.computeVertexNormals();
const waterMat=new T.MeshStandardMaterial({color:'#519d9b',roughness:.3,metalness:.18,side:T.DoubleSide});
const water=new T.Mesh(riverGeo,waterMat);water.receiveShadow=true;scene.add(water);
// Thin broken strokes follow the current, without a screen-space overlay.
const ripples:number[]=[];
for(let i=0;i<280;i++){const x=-195+rand()*390,z=riverZ(x)+(rand()-.5)*11,len=1+rand()*3;const slope=(riverZ(x+.2)-riverZ(x))/.2;ripples.push(x,.17,z,x+len,.17,z+slope*len);}
const rippleGeo=new T.BufferGeometry();rippleGeo.setAttribute('position',new T.Float32BufferAttribute(ripples,3));scene.add(new T.LineSegments(rippleGeo,new T.LineBasicMaterial({color:'#b4ded2',transparent:true,opacity:.34})));

function box(w:number,h:number,d:number,mat:T.Material,x:number,y:number,z:number,parent:T.Object3D=scene){const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y+h/2,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function roofGeometry(w:number,d:number,h:number){
  const v:number[]=[],idx:number[]=[];
  // Raised eave corners, an inset slope, and a narrow ridge give the roofs a swept silhouette.
  const rings=[[-w/2,-d/2,.35],[w/2,-d/2,.35],[w/2,d/2,.35],[-w/2,d/2,.35],[-w*.32,-d*.32,h*.6],[w*.32,-d*.32,h*.6],[w*.32,d*.32,h*.6],[-w*.32,d*.32,h*.6],[-w*.28,0,h],[w*.28,0,h]];
  for(const [x,z,y]of rings)v.push(x,y,z);
  for(let k=0;k<4;k++){const n=(k+1)%4;idx.push(k,n,k+4,n,n+4,k+4);}
  idx.push(4,5,8,5,9,8,5,6,9,6,7,9,7,8,9,7,4,8);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
function building(x:number,z:number,w:number,d:number,h:number,levels=1,parent:T.Object3D=scene,baseY=height(x,z)){
  const group=new T.Group();group.position.set(x,baseY,z);parent.add(group);
  for(let i=0;i<levels;i++){
    const s=1-i*.14;box(w*s,h,d*s,plaster,0,i*(h+1.5),0,group);
    const roof=new T.Mesh(roofGeometry(w*s+2,d*s+2,2.4),i===levels-1?darkRoof:roofMat);roof.position.y=i*(h+1.5)+h;roof.castShadow=true;roof.material.side=T.DoubleSide;group.add(roof);
    // Dark timber facades, with a lintel and recessed door.
    box(w*s,.26,.18,wood,0,i*(h+1.5)+h-.4,d*s/2+.03,group);
    box(.85,h*.68,.16,wood,0,i*(h+1.5),d*s/2+.1,group);
  }return group;
}
// City blocks leave two broad crossing streets and space for courtyards.
for(let row=0;row<7;row++)for(let col=0;col<9;col++){
  const x=-20+col*7,z=29+row*6;
  if(col===4||row===3)continue;
  building(x+(rand()-.5),z+(rand()-.5),3.8+rand()*1.1,3.2+rand()*.8,2+rand()*1.3,rand()>.86?2:1);
}
const cityY=3.25;
// Walls have open gates at the two main roads.
for(const z of [23,72])for(const [x,w]of [[-10,28],[28,28]])box(w,4.2,1.5,wallMat,x,cityY,z);
for(const x of [-25,43])box(1.5,4.2,49,wallMat,x,cityY,47.5);
for(const z of [23,72])for(let x=-24;x<=43;x+=2.6)if(Math.abs(x-9)>5)box(1.25,.9,1.7,wallMat,x,cityY+4.2,z);
for(const x of [-25,43])for(let z=24;z<72;z+=2.6)box(1.7,.9,1.25,wallMat,x,cityY+4.2,z);
for(const x of [-25,43])for(const z of [23,72])building(x,z,5,5,5,1,scene,cityY);
for(const z of [23,72]){box(11,1.4,4,wallMat,9,cityY+4.5,z);building(9,z,7,4,3,1,scene,cityY+5.9);}
building(9,60,9,6,4,2);building(-12,59,7,6,3,2);

// Terrain-conforming roads and small patchwork fields.
function road(points:T.Vector3[],width:number,color='#caba91'){
  const curve=new T.CatmullRomCurve3(points);const vs:number[]=[],ix:number[]=[];
  const samples=curve.getPoints(160);
  for(let i=0;i<samples.length;i++){const a=samples[Math.max(0,i-1)],b=samples[Math.min(samples.length-1,i+1)];const tangent=b.clone().sub(a).normalize();const normal=new T.Vector3(-tangent.z,0,tangent.x).multiplyScalar(width/2);for(const sign of [-1,1]){const q=samples[i].clone().addScaledVector(normal,sign);vs.push(q.x,Math.max(.3,height(q.x,q.z)+.15),q.z);}if(i<samples.length-1){const j=i*2;ix.push(j,j+1,j+2,j+1,j+3,j+2);}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vs,3));g.setIndex(ix);g.computeVertexNormals();scene.add(new T.Mesh(g,new T.MeshStandardMaterial({color,roughness:1,side:T.DoubleSide})));
}
const pt=(x:number,z:number)=>new T.Vector3(x,0,z);
road([pt(9,100),pt(9,72),pt(9,24),pt(25,20),pt(60,47),pt(70,42)],2.8);
road([pt(-110,58),pt(-60,53),pt(-25,47),pt(44,47),pt(90,56),pt(140,71)],2.1);
road([pt(70,4),pt(88,-17),pt(95,-43),pt(78,-59)],2.1);
const fieldColors=['#b4b77a','#a0b381','#b5ac6b','#829b6b','#c4bb83'];
for(let i=0;i<80;i++){
 const x=-112+rand()*242,z=32+rand()*88;if(x>-32&&x<50&&z<80)continue;
 if(height(x,z)>10||Math.abs(z-riverZ(x))<21)continue;
 const w=5+rand()*10,d=4+rand()*7,g=new T.PlaneGeometry(w,d,3,3);g.rotateX(-Math.PI/2);
 const a=g.attributes.position;for(let j=0;j<a.count;j++){const xx=a.getX(j)+x,zz=a.getZ(j)+z;a.setXYZ(j,xx,height(xx,zz)+.13,zz);}g.computeVertexNormals();scene.add(new T.Mesh(g,new T.MeshStandardMaterial({color:fieldColors[i%5],roughness:1,side:T.DoubleSide})));
 for(let k=1;k<4;k++)road([pt(x-w/2,z-d/2+d*k/4),pt(x+w/2,z-d/2+d*k/4)],.12,'#d1c899');
}
// Raised stone bridge, its approach and piers span the actual water channel.
const bridgeX=70,bridgeZ=riverZ(70);
box(5,1,29,wallMat,bridgeX,4,bridgeZ);
for(const x of [bridgeX-2.3,bridgeX+2.3]){box(.4,.9,29,wallMat,x,5,bridgeZ);for(let z=bridgeZ-13;z<=bridgeZ+13;z+=3)box(.65,1.4,.65,wallMat,x,5,z);}
for(const z of [bridgeZ-10,bridgeZ,bridgeZ+10])box(3.5,5,1.8,wallMat,bridgeX,-.3,z);
road([pt(70,bridgeZ+15),pt(70,45),pt(51,48)],4);
road([pt(70,bridgeZ-15),pt(70,4)],4);
// Waterfront jetties and barges.
for(let i=0;i<5;i++){const x=-30+i*9,z=riverZ(x)+10;box(2,.45,8,wood,x,.9,z);for(const dx of [-.7,.7])box(.3,2,.3,wood,x+dx,-1,z+3);}
for(let i=0;i<7;i++){
 const x=-75+i*23,z=riverZ(x)+(i%2?2:-2);const boat=new T.Group();boat.position.set(x,.45,z);boat.rotation.y=-Math.atan2((riverZ(x+1)-riverZ(x)),1);scene.add(boat);
 const hull=new T.Mesh(new T.CapsuleGeometry(.65,3,2,5),wood);hull.rotation.z=Math.PI/2;hull.scale.z=.65;boat.add(hull);box(1.8,.8,1.1,plaster,0,.3,0,boat);
}
// Forests use shared geometry and instancing; no individual tree draw calls.
const trunkGeo=new T.CylinderGeometry(.19,.3,2,5),leafGeo=new T.ConeGeometry(1.6,4.5,6);
const treePoints:T.Vector3[]=[];
for(let i=0;i<7000;i++){
 const x=-194+rand()*388,z=-148+rand()*296,y=height(x,z);
 if(y<3||y>63||Math.abs(z-riverZ(x))<18||(x>-34&&x<51&&z>17&&z<85))continue;
 if(z>25&&Math.abs(x)<130&&rand()>.12)continue;
 if(Math.abs(x-70)<8&&z>-10&&z<50)continue;
 if(Math.abs(x-78)<14&&z>-72&&z<-32)continue;
 if(rand()>.62)continue;treePoints.push(new T.Vector3(x,y,z));
}
const trunks=new T.InstancedMesh(trunkGeo,wood,treePoints.length),trees=new T.InstancedMesh(leafGeo,material('#426b54'),treePoints.length);
const dummy=new T.Object3D();
treePoints.forEach((p,i)=>{const s=.7+rand()*.85;dummy.position.copy(p).add(new T.Vector3(0,s,0));dummy.scale.setScalar(s);dummy.rotation.y=rand()*6;dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);dummy.position.y=p.y+3.2*s;dummy.updateMatrix();trees.setMatrixAt(i,dummy.matrix);trees.setColorAt(i,new T.Color().setHSL(.30+rand()*.06,.17+rand()*.12,.26+rand()*.14));});
trees.castShadow=true;trees.receiveShadow=true;scene.add(trunks,trees);
// A mountain monastery occupies a deliberately leveled stone terrace.
const sectX=78,sectZ=-60,sectY=height(sectX,sectZ)+1;
box(21,5,16,wallMat,sectX,sectY-5,sectZ);
building(sectX,sectZ,10,7,4,3,scene,sectY);
building(sectX-8,sectZ+4,4,4,2.4,1,scene,sectY);
building(sectX+8,sectZ+4,4,4,2.4,1,scene,sectY);
for(let i=0;i<14;i++)box(5,.45,1.3,wallMat,sectX,sectY-i*.55,sectZ+9+i*1.1);
// Rural houses at the edge of the farms.
for(const [x,z]of [[-64,57],[-70,61],[-57,63],[92,61],[101,62],[95,69],[-105,34]])building(x,z,4.5,3.5,2.4);

const labelsRoot=document.querySelector<HTMLDivElement>('#labels')!;
const labels=[{title:'River-Bend City',sub:'河湾城 · THE MARCH’S CROSSROADS',p:new T.Vector3(9,17,47),major:true},{title:'Cloudrest Sect',sub:'THE NORTHERN PASS',p:new T.Vector3(sectX,sectY+27,sectZ)},{title:'Grain Ford',sub:'',p:new T.Vector3(73,8,bridgeZ)},{title:'The Jadewater',sub:'',p:new T.Vector3(-95,1,riverZ(-95))}].map(l=>{const el=document.createElement('div');el.className='map-label'+(l.major?' major':'');el.textContent=l.title;if(l.sub){const small=document.createElement('small');small.textContent=l.sub;el.append(small);}labelsRoot.append(el);return {...l,el};});
const views:Record<string,{target:T.Vector3;offset:T.Vector3}>={
 valley:{target:new T.Vector3(-12,8,5),offset:new T.Vector3(335,317,433)},
 city:{target:new T.Vector3(8,5,44),offset:new T.Vector3(88,95,125)},
 sect:{target:new T.Vector3(sectX,sectY+5,sectZ),offset:new T.Vector3(65,65,95)},
 above:{target:new T.Vector3(0,0,0),offset:new T.Vector3(0,440,80)},
};
let transition:{from:T.Vector3;to:T.Vector3;targetFrom:T.Vector3;targetTo:T.Vector3;start:number}|null=null;
function view(name:string,immediate=false){const v=views[name];const to=v.target.clone().add(v.offset);if(immediate){camera.position.copy(to);controls.target.copy(v.target);controls.update();}else transition={from:camera.position.clone(),to,targetFrom:controls.target.clone(),targetTo:v.target.clone(),start:performance.now()};document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view!));
document.querySelector<HTMLButtonElement>('#reset')!.onclick=()=>view('valley');
controls.addEventListener('start',()=>{transition=null;});
document.querySelector<HTMLButtonElement>('#labels-toggle')!.onclick=e=>{const b=e.currentTarget as HTMLButtonElement;const on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(on));labelsRoot.hidden=!on;};
document.querySelector<HTMLButtonElement>('#light-toggle')!.onclick=e=>{const b=e.currentTarget as HTMLButtonElement;const on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(on));sun.color.set(on?'#ffbf7d':'#fff0cd');sun.intensity=on?3.8:3.2;sun.position.set(-140,on?95:240,90);sky.intensity=on?1.5:2.5;scene.background=new T.Color(on?'#d9d5c5':'#dce3d8');scene.fog=new T.Fog(on?'#d9d5c5':'#dce3d8',380,950);};
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.setViewOffset(innerWidth,innerHeight,innerWidth>850?-innerWidth*.11:0,0,innerWidth,innerHeight);camera.updateProjectionMatrix();}addEventListener('resize',resize);resize();view('valley',true);
document.querySelector('#status')!.textContent='RIVER-BEND / 3D REGIONAL STUDY';
renderer.setAnimationLoop(()=>{
 if(transition){const t=Math.min(1,(performance.now()-transition.start)/1200),s=t*t*(3-2*t);camera.position.lerpVectors(transition.from,transition.to,s);controls.target.lerpVectors(transition.targetFrom,transition.targetTo,s);if(t===1)transition=null;}
 controls.update();renderer.render(scene,camera);
 for(const l of labels){const v=l.p.clone().project(camera);l.el.style.left=`${(v.x*.5+.5)*innerWidth}px`;l.el.style.top=`${(-v.y*.5+.5)*innerHeight}px`;l.el.style.display=v.z>1||v.z< -1?'none':'';}
});
