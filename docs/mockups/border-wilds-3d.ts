import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import regionFile from '../../src/content/generated/regions/qm-bianhuang.json';
import type { RegionFile } from '../../src/content/map/index';
import { BORDER_WILDS } from '../../src/content/map/border-wilds';
import { fbm, noise, hash, rockyRidge, paintedRockMaterial } from './painted-relief';

// Coastline, boundaries and settlement positions come from the atlas. Elevation is an art study.
const atlas=regionFile as unknown as RegionFile;
type Multi=number[][][][];
const minX=124000,minY=166000,scale=.007,worldW=686,worldD=742;
function local(x:number,y:number){return new T.Vector2((x-minX)*scale-worldW/2,(y-minY)*scale-worldD/2);}
function world(x:number,z:number):[number,number]{return [(x+worldW/2)/scale+minX,(z+worldD/2)/scale+minY];}
function insideRing(x:number,z:number,ring:number[][]){let on=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])on=!on;}return on;}
function inside(x:number,z:number,multi:Multi){return multi.some(p=>insideRing(x,z,p[0])&&!p.slice(1).some(h=>insideRing(x,z,h)));}
const localMulti=(m:Multi)=>m.map(p=>p.map(r=>r.map(v=>{const q=local(v[0],v[1]);return [q.x,q.y];})));
const land=localMulti(atlas.land),region=localMulti(atlas.outline);
const areas=atlas.places.filter(p=>p.outline).map(p=>({...p,shape:localMulti(p.outline!)}));
const settlements=atlas.places.filter(p=>p.x!==null&&p.y!==null&&['city','power'].includes(p.kind)).map(p=>({...p,at:local(p.x!,p.y!)}));
function habitat(x:number,z:number){return areas.find(a=>inside(x,z,a.shape))?.terrain??'karst';}
// Rasterize masks once: repeated elevation samples do not repeat polygon searches.
const maskN=300,landMask=new Uint8Array(maskN*maskN),regionMask=new Uint8Array(maskN*maskN),biomeMask=new Uint8Array(maskN*maskN);
const biomeNames=['karst','hills','plains','forest','marsh','coast'];
for(let j=0;j<maskN;j++)for(let i=0;i<maskN;i++){const x=i/(maskN-1)*worldW-worldW/2,z=j/(maskN-1)*worldD-worldD/2,k=j*maskN+i;landMask[k]=+inside(x,z,land);regionMask[k]=+inside(x,z,region);biomeMask[k]=Math.max(0,biomeNames.indexOf(habitat(x,z)));}
function index(x:number,z:number){return T.MathUtils.clamp(Math.round((z/worldD+.5)*(maskN-1)),0,maskN-1)*maskN+T.MathUtils.clamp(Math.round((x/worldW+.5)*(maskN-1)),0,maskN-1);}
function onLand(x:number,z:number){return !!landMask[index(x,z)];}
const ranges=[[-8,-236,200,18,59,.57],[58,-170,165,22,81,.61],[95,-82,190,22,105,.57],[55,12,175,20,74,.6],[-5,95,180,18,62,.6],[0,185,160,17,79,.65],[85,270,130,20,91,.5],[-111,12,91,17,65,.3],[-100,-110,82,16,39,.8]];
function rawHeight(x:number,z:number){
 if(!onLand(x,z))return -3;
 const b=biomeNames[biomeMask[index(x,z)]];
 let h=0;for(const [cx,cz,len,w,a,angle]of ranges)h=Math.max(h,rockyRidge(x,z,cx,cz,len,w,a,angle));
 const pillars=Math.pow(Math.max(0,noise(x*.13,z*.13)-.42)*2,2)*20;
 h+=pillars+2+fbm(x*.025,z*.025)*8;
 if(b==='hills')h=h*.25+3;
 if(b==='plains')h=h*.07+3;
 if(b==='forest')h=h*.65;
 // Lower the coast into salt flats, reed beds and river mouths.
 const coast=!onLand(x-8,z)||!onLand(x+8,z)||!onLand(x,z-8)||!onLand(x,z+8);
 if(coast)h=Math.min(h,3+fbm(x*.03,z*.03)*5);
 for(const s of settlements){const d=Math.hypot(x-s.at.x,z-s.at.y);if(d<10)h=T.MathUtils.lerp(4,h,T.MathUtils.smoothstep(d,3,10));}
 return h;
}
// Cache the sculpted surface, with bilinear samples for all props and overlays.
const nx=340,nz=368,grid=new Float32Array((nx+1)*(nz+1));
for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)grid[j*(nx+1)+i]=rawHeight(i/nx*worldW-worldW/2,j/nz*worldD-worldD/2);
function height(x:number,z:number){const fx=T.MathUtils.clamp((x/worldW+.5)*nx,0,nx-.0001),fz=T.MathUtils.clamp((z/worldD+.5)*nz,0,nz-.0001),i=Math.floor(fx),j=Math.floor(fz),k=j*(nx+1)+i;return T.MathUtils.lerp(T.MathUtils.lerp(grid[k],grid[k+1],fx-i),T.MathUtils.lerp(grid[k+nx+1],grid[k+nx+2],fx-i),fz-j);}

const renderer=new T.WebGLRenderer({canvas:document.querySelector<HTMLCanvasElement>('#valley')!,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
const scene=new T.Scene();scene.background=new T.Color('#78979f');scene.fog=new T.FogExp2('#78979f',.00043);
scene.add(new T.HemisphereLight('#c0d9e3','#4e5544',1.7));const sun=new T.DirectionalLight('#ffdda2',3.1);sun.position.set(-280,360,160);scene.add(sun);
const camera=new T.PerspectiveCamera(37,1,1,2800),controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=85;controls.maxDistance=1450;controls.minPolarAngle=.12;controls.maxPolarAngle=1.12;
const geo=new T.PlaneGeometry(worldW,worldD,nx,nz);geo.rotateX(-Math.PI/2);const pos=geo.attributes.position,colors:number[]=[];
const grass=new T.Color('#84906e'),stone=new T.Color('#7c8b95'),ochre=new T.Color('#bea37a'),low=new T.Color('#a2a17a'),dark=new T.Color('#536d58');
for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),h=height(x,z),k=index(x,z),b=biomeNames[biomeMask[k]];pos.setY(i,h);const c=grass.clone(),slope=Math.hypot(height(x+1,z)-height(x-1,z),height(x,z+1)-height(x,z-1));c.lerp(stone,T.MathUtils.smoothstep(slope,1,5));c.lerp(ochre,T.MathUtils.smoothstep(h,24,100)*.48);if(b==='plains')c.lerp(low,.65);if(b==='forest')c.lerp(dark,.55);if(!regionMask[k])c.multiplyScalar(.42);c.multiplyScalar(.86+fbm(x*.08,z*.08)*.25);colors.push(c.r,c.g,c.b);}
geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();scene.add(new T.Mesh(geo,paintedRockMaterial()));
const sea=new T.Mesh(new T.PlaneGeometry(2400,2400),new T.MeshStandardMaterial({color:'#4f7c89',roughness:.75,metalness:.04}));sea.rotation.x=-Math.PI/2;sea.position.y=.05;scene.add(sea);

function path(points:T.Vector3[],color:string,dashed=false,width=1){const g=new T.BufferGeometry().setFromPoints(points);const m=dashed?new T.LineDashedMaterial({color,dashSize:4,gapSize:2,transparent:true,opacity:.9}):new T.LineBasicMaterial({color,transparent:true,opacity:.7,linewidth:width});const line=new T.Line(g,m);line.computeLineDistances();scene.add(line);return line;}
function drape(points:T.Vector2[],closed=false){const out:T.Vector3[]=[];const list=closed?[...points,points[0]]:points;for(let i=1;i<list.length;i++){const a=list[i-1],b=list[i],n=Math.max(2,Math.ceil(a.distanceTo(b)/1.5));for(let j=0;j<n;j++){const q=a.clone().lerp(b,j/n);out.push(new T.Vector3(q.x,Math.max(.3,height(q.x,q.y)+.6),q.y));}}const end=list[list.length-1];out.push(new T.Vector3(end.x,Math.max(.3,height(end.x,end.y)+.6),end.y));return out;}
const boundaries=new T.Group();scene.add(boundaries);
for(const poly of region)for(const ring of poly){const line=path(drape(ring.map(p=>new T.Vector2(...p as [number,number])),true),'#dfc58e',true);line.material.depthTest=false;line.renderOrder=20;boundaries.add(line);}
// Atlas outlines show the settled islands within the much larger wilderness.
for(const a of areas.filter(p=>p.kind==='kingdom'))for(const poly of a.shape){path(drape(poly[0].map(p=>new T.Vector2(...p as [number,number])),true),'#cab985',true);}
const settlementById=new Map(settlements.map(p=>[p.id,p]));
const townPositions=new Map(BORDER_WILDS.towns.map(t=>[t.id,local(t.x,t.y)]));
for(const [a,b]of BORDER_WILDS.roads){const aa=settlementById.get(a)?.at??townPositions.get(a),bb=settlementById.get(b)?.at??townPositions.get(b);if(aa&&bb)path(drape([aa,bb]),'#c5af7e');}
// The wall's atlas record is a point; its local course below is illustrative.
const wallAt=local(176000,196000),wallPoints:T.Vector2[]=[];
for(let i=0;i<=70;i++){const x=wallAt.x-77+i*2.2,z=wallAt.y+Math.sin(i*.09)*12;wallPoints.push(new T.Vector2(x,z));}
const wallMat=new T.MeshStandardMaterial({color:'#d6cab0',roughness:1});
for(let i=1;i<wallPoints.length;i++){const a=wallPoints[i-1],b=wallPoints[i],q=a.clone().add(b).multiplyScalar(.5),h=height(q.x,q.y);const wall=new T.Mesh(new T.BoxGeometry(a.distanceTo(b)+.2,1.8,.85),wallMat);wall.position.set(q.x,h+1,q.y);wall.rotation.y=-Math.atan2(b.y-a.y,b.x-a.x);scene.add(wall);}

const roofs=new T.Group();scene.add(roofs);
const pinCanvas=document.createElement('canvas');pinCanvas.width=pinCanvas.height=64;const pinCtx=pinCanvas.getContext('2d')!;pinCtx.strokeStyle='#e9cc8f';pinCtx.lineWidth=5;pinCtx.beginPath();pinCtx.arc(32,32,23,0,Math.PI*2);pinCtx.stroke();pinCtx.fillStyle='#e9cc8f';pinCtx.beginPath();pinCtx.arc(32,32,8,0,Math.PI*2);pinCtx.fill();const pinTexture=new T.CanvasTexture(pinCanvas);
for(const p of settlements.filter(p=>p.kind==='city')){const marker=new T.Sprite(new T.SpriteMaterial({map:pinTexture,transparent:true,depthTest:false}));marker.position.set(p.at.x,height(p.at.x,p.at.y)+4,p.at.y);marker.scale.set(5,5,1);marker.renderOrder=21;scene.add(marker);}
const cityMat=new T.MeshStandardMaterial({color:'#4e5955',roughness:1}),bodyMat=new T.MeshStandardMaterial({color:'#baac8a',roughness:1});
const roofGeo=new T.ConeGeometry(1, .65,4);roofGeo.rotateY(Math.PI/4);
const dummy=new T.Object3D();
for(const s of settlements){
 const population=s.population?.mortals??20000,importance=s.kind==='city'?Math.max(2,Math.min(6,Math.log10(population)-.3)):1.5;
 const count=s.kind==='city'?120:16;
 const roof=new T.InstancedMesh(roofGeo,cityMat,count),bodies=new T.InstancedMesh(new T.BoxGeometry(1,.45,1),bodyMat,count);
 for(let i=0;i<count;i++){const r=Math.sqrt(hash(i,s.at.x))*importance,angle=hash(i+7,s.at.y)*Math.PI*2,x=s.at.x+Math.cos(angle)*r,z=s.at.y+Math.sin(angle)*r,h=height(x,z);dummy.position.set(x,h+.55,z);dummy.scale.set(.55,.7,.7);dummy.updateMatrix();roof.setMatrixAt(i,dummy.matrix);dummy.position.y=h+.25;dummy.updateMatrix();bodies.setMatrixAt(i,dummy.matrix);}roofs.add(roof,bodies);
}

// Connected canopy patches dominate valleys; sparse crowns break up their edges.
const forestPoints:{x:number;z:number;h:number;s:number}[]=[];
for(let z=-worldD/2;z<worldD/2;z+=2.5)for(let x=-worldW/2;x<worldW/2;x+=2.5){const xx=x+(hash(x,z)-.5)*2,zz=z+(hash(z,x)-.5)*2,k=index(xx,zz),h=height(xx,zz),b=biomeNames[biomeMask[k]];if(!landMask[k]||h<4||h>76||b==='plains'||b==='hills')continue;if(fbm(xx*.035,zz*.035)<.43)continue;if(settlements.some(s=>Math.hypot(xx-s.at.x,zz-s.at.y)<9))continue;forestPoints.push({x:xx,z:zz,h,s:1.4+hash(xx,zz)*1.4});}
const canopy=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({color:'#ffffff',roughness:1}),forestPoints.length);
forestPoints.forEach((p,i)=>{dummy.position.set(p.x,p.h+p.s*.32,p.z);dummy.scale.set(p.s,p.s*.48,p.s*.86);dummy.rotation.y=hash(p.x,p.z)*6;dummy.updateMatrix();canopy.setMatrixAt(i,dummy.matrix);canopy.setColorAt(i,new T.Color(hash(i,7)>.82?'#506044':'#294b40').multiplyScalar(.72+hash(i,13)*.55));});scene.add(canopy);

// Cultivation remains concentrated inside the three settled territories.
const fields:number[]=[],fieldColors:number[]=[];
for(let i=0;i<2100;i++){const x=-worldW/2+hash(i,12)*worldW,z=-worldD/2+hash(i,42)*worldD,k=index(x,z),b=biomeNames[biomeMask[k]];if(!landMask[k]||!regionMask[k]||!['plains','hills'].includes(b)||height(x,z)>24)continue;const w=2+hash(i,33)*4,d=2+hash(i,66)*3;const corners=[[x,z],[x+w,z],[x+w,z+d],[x,z+d]];const col=new T.Color().setHSL(.15+hash(i,2)*.07,.19,.35+hash(i,7)*.14);for(const j of [0,1,2,0,2,3]){const q=corners[j];fields.push(q[0],height(q[0],q[1])+.15,q[1]);fieldColors.push(col.r,col.g,col.b);}}
const fieldGeo=new T.BufferGeometry();fieldGeo.setAttribute('position',new T.Float32BufferAttribute(fields,3));fieldGeo.setAttribute('color',new T.Float32BufferAttribute(fieldColors,3));fieldGeo.computeVertexNormals();scene.add(new T.Mesh(fieldGeo,new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide})));

// Fog pools in channels between the ridges, leaving the upper ledges exposed.
const mistCanvas=document.createElement('canvas');mistCanvas.width=256;mistCanvas.height=128;const c=mistCanvas.getContext('2d')!,g=c.createRadialGradient(128,64,0,128,64,120);g.addColorStop(0,'rgba(188,211,213,.48)');g.addColorStop(.45,'rgba(188,211,213,.15)');g.addColorStop(1,'rgba(188,211,213,0)');c.fillStyle=g;c.fillRect(0,0,256,128);const tex=new T.CanvasTexture(mistCanvas);
for(let i=0;i<45;i++){const x=-170+hash(i,18)*370,z=-300+hash(i,23)*610;if(!onLand(x,z)||height(x,z)<10)continue;const sprite=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:.44}));sprite.position.set(x,height(x,z)*.45+7,z);sprite.scale.set(85,17,1);scene.add(sprite);}

const labelsRoot=document.querySelector<HTMLDivElement>('#labels')!;
const labelSpecs=[
 {id:'qm-anbian-fu',style:'area',sub:'HILL FARMS & BEACON ROADS'},
 {id:'qm-shiyan-guo',style:'area',sub:'SETTLEMENTS AMONG THE KARST'},
 {id:'qm-muling-guo',style:'area',sub:'THE HERDING PLAINS'},
 {id:'qm-mihun-shilin',style:'area',sub:'DEEP WILDERNESS'},
 {id:'qm-yuanti-feng',style:'area',sub:''},
 {id:'qm-hewan-cheng',style:'major',sub:'ENTER THE VALLEY ↗'},
 {id:'qm-shoukou-cheng',style:'major',sub:'THE STRAIT FORTRESS'},
 {id:'qm-tuichao-gang',style:'',sub:''},
 {id:'qm-wuming-ji',style:'',sub:''},
 {id:'qm-duigu-qiang',style:'',sub:'THE COASTAL DEFENCE'},
];
const labels=labelSpecs.map(spec=>{const p=atlas.places.find(p=>p.id===spec.id)!,at=local(p.x!,p.y!),el=document.createElement('div');el.className='map-label '+spec.style;const title=document.createElement(spec.id==='qm-hewan-cheng'?'button':'span');title.textContent=({'qm-anbian-fu':'Pacified Borders','qm-shiyan-guo':'Stone Eyes','qm-muling-guo':'Spirit Herders'} as Record<string,string>)[spec.id]??p.name;if(title instanceof HTMLButtonElement)title.onclick=()=>location.href='./riverbend-hybrid.html';el.append(title);if(spec.sub){const sm=document.createElement('small');sm.textContent=spec.sub;el.append(sm);}labelsRoot.append(el);return{el,at:new T.Vector3(at.x,height(at.x,at.y)+9,at.y),id:spec.id};});
const strait=document.createElement('div');strait.className='map-label sea';strait.textContent='Jade Strait';labelsRoot.append(strait);const straitPt=local(136000,224000);labels.push({el:strait,at:new T.Vector3(straitPt.x,1,straitPt.y),id:'sea'});
const march=local(183000,218000),stoneEyes=local(192000,212000),coast=local(151047,212587);
const views:Record<string,{target:T.Vector3;offset:T.Vector3;title:string;description:string;caption:string;note:string}>={
 region:{target:new T.Vector3(0,12,0),offset:new T.Vector3(155,740,950),title:'A sea<br />of stone.',description:'Three settled territories.<br />A wilderness between them.',caption:'THE BORDER WILDS',note:'Sixty thousand li of karst, forested ravines, coastal marshes, and crossings toward beast country.'},
 march:{target:new T.Vector3(march.x,8,march.y),offset:new T.Vector3(50,275,190),title:'The settled<br />frontier.',description:'The March of Pacified Borders.<br />River-Bend and the beacon roads.',caption:'FARMS AMONG THE HILLS',note:'The Gongsuns’ hill country holds forty-four million mortals. River-Bend’s three million live within this much larger settled territory.'},
 stone:{target:new T.Vector3(stoneEyes.x,12,stoneEyes.y),offset:new T.Vector3(90,220,270),title:'Eyes in<br />the stone.',description:'The Kingdom of Stone Eyes.<br />Sinkhole towns and cave country.',caption:'THE KARST INTERIOR',note:'Settlements occupy small clearings and terraced hollows. Beyond them, ridges and forest close over the routes.'},
 coast:{target:new T.Vector3(coast.x,5,coast.y),offset:new T.Vector3(-45,310,370),title:'Where the<br />wilds cross.',description:'The Jade Strait and the coast.<br />Fortresses, salt flats, and marshes.',caption:'THE COASTAL FRONT',note:'The City of the Guarded Mouth holds the approach from beast country. The Wall of Piled Bones guards the coastal hills.'},
};
let active='region',transition:{from:T.Vector3;to:T.Vector3;start:number;targetFrom:T.Vector3;targetTo:T.Vector3}|null=null;
function view(name:string,immediate=false){active=name;const v=views[name],factor=name==='region'?Math.max(1,1.05/(innerWidth/innerHeight)):1,to=v.target.clone().addScaledVector(v.offset,factor);if(immediate){camera.position.copy(to);controls.target.copy(v.target);controls.update();}else transition={from:camera.position.clone(),to,start:performance.now(),targetFrom:controls.target.clone(),targetTo:v.target.clone()};document.querySelector('#title')!.innerHTML=v.title;document.querySelector('#description')!.innerHTML=v.description;document.querySelector('#card-caption')!.textContent=v.caption;document.querySelector('#card-note')!.textContent=v.note;document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view!));document.querySelector<HTMLButtonElement>('#reset')!.onclick=()=>view('region');controls.addEventListener('start',()=>transition=null);
document.querySelector<HTMLButtonElement>('#names')!.onclick=e=>{const b=e.currentTarget as HTMLButtonElement,on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(on));b.textContent=on?'Names on':'Names off';labelsRoot.hidden=!on;};
document.querySelector<HTMLButtonElement>('#boundaries')!.onclick=e=>{const b=e.currentTarget as HTMLButtonElement,on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(on));b.textContent=on?'Region edge on':'Region edge off';boundaries.visible=on;};
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}addEventListener('resize',()=>{resize();view(active,true);});resize();view('region',true);
document.querySelector('#status')!.textContent='ATLAS POSITIONS · INTERPRETIVE RELIEF';
renderer.setAnimationLoop(()=>{
 if(transition){const t=Math.min(1,(performance.now()-transition.start)/1300),s=t*t*(3-2*t);camera.position.lerpVectors(transition.from,transition.to,s);controls.target.lerpVectors(transition.targetFrom,transition.targetTo,s);if(t===1)transition=null;}
 controls.update();renderer.render(scene,camera);
 const distance=camera.position.distanceTo(controls.target),occupied:{x:number;y:number;w:number;h:number}[]=[];
 // Keep names readable at regional scale without moving their underlying atlas positions.
 const priority=(id:string)=>id==='qm-hewan-cheng'?0:id==='qm-shoukou-cheng'?1:2;
 for(const l of [...labels].sort((a,b)=>priority(a.id)-priority(b.id))){
  const v=l.at.clone().project(camera),sx=(v.x*.5+.5)*innerWidth,sy=(-v.y*.5+.5)*innerHeight;
  if(v.z>1||v.z< -1||sx<20||sx>innerWidth-20||sy<90||sy>innerHeight-80||(distance>700&&['qm-tuichao-gang','qm-yuanti-feng','qm-wuming-ji'].includes(l.id))){l.el.style.display='none';continue;}
  const w=l.id==='sea'?180:l.el.classList.contains('area')?200:205,h=47;
  let placed=false;
  const preferred:Record<string,number[]>={'qm-anbian-fu':[-115,-55],'qm-shiyan-guo':[100,-25],'qm-muling-guo':[-80,-40],'qm-shoukou-cheng':[-85,20],'qm-duigu-qiang':[60,-70]};
  const candidates=[preferred[l.id]??[0,0],[0,0],[0,-55],[0,60],[-110,0],[110,0],[0,-105],[0,105],[-160,-55],[160,-55]];
  for(const [dx,dy]of candidates){
   const x=sx+dx-w/2,y=sy+dy-h;
   if(x<15||x+w>innerWidth-15||y<85||y+h>innerHeight-85)continue;
   if(x<320&&y+h>innerHeight-500)continue;
   if(occupied.some(r=>x<r.x+r.w+8&&x+w+8>r.x&&y<r.y+r.h+8&&y+h+8>r.y))continue;
   l.el.style.left=`${sx+dx}px`;l.el.style.top=`${sy+dy}px`;l.el.style.display='';occupied.push({x,y,w,h});placed=true;break;
  }
  if(!placed)l.el.style.display='none';
 }
});


