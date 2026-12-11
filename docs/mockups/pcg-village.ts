import { generateVillage, randomFrom, riverX, roadAccess, WIDTH, HEIGHT, type Building, type Point, type Prop } from '../../src/dev/village-preview/generate';
import groundUrl from '../../output/imagegen/pcg-village/valley-ground.png';
import atlasUrl from '../../output/imagegen/pcg-village/village-atlas.png';

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const canvas=$<HTMLCanvasElement>('village'),ctx=canvas.getContext('2d')!;
const painting=document.createElement('canvas');painting.width=WIDTH;painting.height=HEIGHT;const g=painting.getContext('2d')!;
const load=(url:string)=>new Promise<HTMLImageElement>((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=url;});
const [ground,atlas]=await Promise.all([load(groundUrl),load(atlasUrl)]);
const atlasCanvas=document.createElement('canvas');atlasCanvas.width=atlas.naturalWidth;atlasCanvas.height=atlas.naturalHeight;const ag=atlasCanvas.getContext('2d',{willReadFrequently:true})!;ag.drawImage(atlas,0,0);
const pixels=ag.getImageData(0,0,atlasCanvas.width,atlasCanvas.height).data;
// Tight alpha bounds normalize the cutouts' feet despite different amounts of transparent padding.
const frames=Array.from({length:16},(_,i)=>{
 const cellW=atlas.naturalWidth/4,cellH=atlas.naturalHeight/4,sx=Math.ceil(i%4*cellW)+2,sy=Math.ceil(Math.floor(i/4)*cellH)+2,ex=Math.floor((i%4+1)*cellW)-2,ey=Math.floor((Math.floor(i/4)+1)*cellH)-2;
 let left=ex,right=sx,top=ey,bottom=sy;
 for(let y=sy;y<ey;y++)for(let x=sx;x<ex;x++)if(pixels[(y*atlasCanvas.width+x)*4+3]!>100){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 return {x:left,y:top,w:Math.max(1,right-left+1),h:Math.max(1,bottom-top+1)};
});
const input=$<HTMLInputElement>('seed'),url=new URL(location.href),history:string[]=[];
let village=generateVillage(url.searchParams.get('seed')??'reedwater'),selected:Building|null=null,showPlan=false;
let camera={x:WIDTH/2,y:HEIGHT/2,zoom:1},fitScale=1,dpr=1;

function poly(points:Point[]){const path=new Path2D();path.moveTo(points[0]!.x,points[0]!.y);for(const p of points.slice(1))path.lineTo(p.x,p.y);return path;}
function drawSprite(p:Prop|Building){const frame=frames[p.sprite]!,w=p.width,h=w*frame.h/frame.w;g.save();g.translate(p.x,p.y);g.rotate((p.variant-.5)*.035);g.drawImage(atlas,frame.x,frame.y,frame.w,frame.h,-w/2,-h+5,w,h);g.restore();}
function groundWash(x:number,y:number,r:number,color:string,alpha:number){g.save();g.translate(x,y);g.scale(1,.48);const grad=g.createRadialGradient(0,0,0,0,0,r);grad.addColorStop(0,color);grad.addColorStop(1,'transparent');g.globalAlpha=alpha;g.fillStyle=grad;g.fillRect(-r,-r,r*2,r*2);g.restore();}
function bake(){
 const random=randomFrom(`${village.seed}:paint`);
 g.clearRect(0,0,WIDTH,HEIGHT);g.drawImage(ground,0,0,WIDTH,HEIGHT);
 // Stable ground stippling gives the generated fields and clearings shared pigment with the backdrop.
 for(let i=0;i<6500;i++){const x=180+random()*1180,y=280+random()*710;g.fillStyle=random()>.5?'#e1c796':'#435c45';g.globalAlpha=.035+random()*.045;g.fillRect(x,y,1+random()*6,.4+random()*1.4);}g.globalAlpha=1;
 for(const f of village.fields){
  g.save();g.translate(f.x,f.y);g.rotate(f.angle);const palette=['#89945a','#8d9b60','#ab995a','#748b59','#798e73'];
  groundWash(0,0,f.width*.8,'#b6ad78',.3);
  g.beginPath();g.moveTo(-f.width/2,-f.height/2);g.lineTo(f.width*.47,-f.height*.47);g.lineTo(f.width*.52,f.height/2);g.lineTo(-f.width*.49,f.height*.43);g.closePath();g.fillStyle=palette[f.color]!;g.globalAlpha=.52;g.fill();
  g.strokeStyle='#837c50';g.lineWidth=1.4;g.globalAlpha=.48;g.stroke();g.clip();
  for(let x=-f.width/2;x<f.width/2;x+=3){g.strokeStyle=random()>.5?'#c0b675':'#536c43';g.lineWidth=.8+random();g.globalAlpha=.35;g.beginPath();g.moveTo(x,-f.height/2);g.lineTo(x+3,f.height/2);g.stroke();}
  g.globalAlpha=.24;for(let i=0;i<140;i++){g.fillStyle=random()>.5?'#d3bd75':'#476347';g.fillRect((random()-.5)*f.width,(random()-.5)*f.height,.8+random(),1+random()*2);}g.restore();
 }
 const riverPoints=Array.from({length:119},(_,i)=>{const y=180+i*7.3;return{x:riverX(village,y),y};}),riverPath=poly(riverPoints);
 g.save();g.lineCap='round';g.lineJoin='round';
 const fade=g.createLinearGradient(0,180,0,320);fade.addColorStop(0,'#b2aa7900');fade.addColorStop(1,'#b2aa79');g.strokeStyle=fade;g.lineWidth=village.river.width+19;g.globalAlpha=.7;g.stroke(riverPath);
 g.strokeStyle='#284e4f';g.lineWidth=village.river.width+5;g.globalAlpha=.6;g.stroke(riverPath);
 const water=g.createLinearGradient(0,180,0,300);water.addColorStop(0,'#456f7300');water.addColorStop(1,'#456f73');g.strokeStyle=water;g.lineWidth=village.river.width;g.globalAlpha=.93;g.stroke(riverPath);
 g.strokeStyle='#729c95';g.lineWidth=village.river.width*.42;g.globalAlpha=.17;g.stroke(riverPath);
 g.save();g.beginPath();riverPoints.forEach((p,i)=>i===0?g.moveTo(p.x-village.river.width*.46,p.y):g.lineTo(p.x-village.river.width*.46,p.y));[...riverPoints].reverse().forEach(p=>g.lineTo(p.x+village.river.width*.46,p.y));g.closePath();g.clip();
 for(let i=0;i<2100;i++){const y=270+random()*760,x=riverX(village,y)+(random()-.5)*village.river.width;g.globalAlpha=.025+random()*.04;g.fillStyle=random()>.5?'#bbd1ae':'#1e4f57';g.beginPath();g.ellipse(x,y,1+random()*3,3+random()*12,(random()-.5)*.5,0,Math.PI*2);g.fill();}g.restore();
 for(let i=0;i<600;i++){const y=275+random()*750,x=riverX(village,y)+(random()-.5)*(village.river.width-6),len=2+random()*8;g.strokeStyle=random()>.5?'#d0d8b5':'#346c73';g.lineWidth=.4+random();g.globalAlpha=.12+random()*.13;g.beginPath();g.moveTo(x,y);g.lineTo(x+.5,y+len);g.stroke();}
 g.restore();
 // Road edge wash, compacted earth, and broken brush marks share the same seeded geometry.
 for(const road of village.roads){const path=poly(road.points);g.save();g.lineCap='round';g.lineJoin='round';for(const [width,color,alpha]of [[road.width+13,'#898d5a',.2],[road.width+6,'#b4a777',.44],[road.width,'#c8b38a',.67],[road.width*.47,'#d8c197',.25]] as const){g.lineWidth=width;g.strokeStyle=color;g.globalAlpha=alpha;g.stroke(path);}g.restore();
  for(let j=1;j<road.points.length;j++){const a=road.points[j-1]!,b=road.points[j]!,n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y));for(let i=0;i<n;i+=2){const t=i/n,x=a.x+(b.x-a.x)*t+(random()-.5)*road.width,y=a.y+(b.y-a.y)*t+(random()-.5)*road.width;g.fillStyle=random()>.5?'#e1cda3':'#766e50';g.globalAlpha=.09+random()*.1;g.fillRect(x,y,random()*3+1,.8);}}g.globalAlpha=1;
 }
 groundWash(village.hub.x,village.hub.y,63,'#cbbb8e',.75);
 for(const b of village.buildings){if(b.kind==='well'||b.kind==='market')continue;const access=roadAccess(b,village.roads);g.save();g.strokeStyle='#bbac83';g.lineCap='round';g.lineWidth=5;g.globalAlpha=.48;g.beginPath();g.moveTo(b.x,b.y);g.lineTo(access.point.x,access.point.y);g.stroke();g.restore();groundWash(b.x,b.y+3,b.width*.6,'#a99c71',.42);}
 // A bridge is a single crossing tied to the river curve, rather than an independent random prop.
 const bridge=village.bridge,dx=(riverX(village,bridge.y+1)-riverX(village,bridge.y-1))/2;
 g.save();g.translate(bridge.x,bridge.y);g.rotate(-Math.atan(dx));const length=village.river.width+25;
 g.fillStyle='#243f3d';g.globalAlpha=.4;g.fillRect(-length/2,2,length,17);g.globalAlpha=1;g.fillStyle='#7b6b4f';g.fillRect(-length/2,-8,length,15);g.fillStyle='#bfa477';g.fillRect(-length/2,-9,length,11);
 for(let x=-length/2;x<length/2;x+=4){g.strokeStyle='#665b44';g.lineWidth=.8;g.beginPath();g.moveTo(x,-9);g.lineTo(x+1,3);g.stroke();}
 for(const y of [-10,7]){g.strokeStyle='#5b523e';g.lineWidth=2;g.beginPath();g.moveTo(-length/2,y);g.lineTo(length/2,y);g.stroke();for(let x=-length/2;x<length/2;x+=10){g.strokeStyle='#d1b98a';g.lineWidth=2;g.beginPath();g.moveTo(x,y);g.lineTo(x,y-8);g.stroke();}}g.restore();
 const reeds:Prop[]=[];for(let i=0;i<26;i++){const y=290+random()*670,side=random()>.5?1:-1;reeds.push({x:riverX(village,y)+side*(village.river.width/2+15),y,sprite:15,width:23+random()*21,variant:random()});}
 const objects=[...village.props,...reeds,...village.buildings].sort((a,b)=>a.y-b.y);
 for(const p of objects)drawSprite(p);
 draw();
}
function screen(p:Point){return{x:(p.x-camera.x)*fitScale*camera.zoom+innerWidth/2,y:(p.y-camera.y)*fitScale*camera.zoom+innerHeight/2};}
function toWorld(x:number,y:number){return{x:(x-innerWidth/2)/(fitScale*camera.zoom)+camera.x,y:(y-innerHeight/2)/(fitScale*camera.zoom)+camera.y};}
function draw(){ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#172b30';ctx.fillRect(0,0,innerWidth,innerHeight);ctx.save();ctx.translate(innerWidth/2,innerHeight/2);ctx.scale(fitScale*camera.zoom,fitScale*camera.zoom);ctx.translate(-camera.x,-camera.y);ctx.drawImage(painting,0,0);
 if(showPlan){ctx.save();ctx.strokeStyle='#efcf83';ctx.lineWidth=1;ctx.globalAlpha=.85;for(const road of village.roads)ctx.stroke(poly(road.points));for(const b of village.buildings){ctx.beginPath();ctx.ellipse(b.x,b.y,b.radius,b.radius/1.1,0,0,Math.PI*2);ctx.stroke();}ctx.restore();}
 if(selected){ctx.strokeStyle='#f7df9c';ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.beginPath();ctx.ellipse(selected.x,selected.y,selected.width*.53,selected.width*.25,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}ctx.restore();}
const kindNames:Record<Building['kind'],string>={home:'Family home',inn:'The village inn',shrine:'Ancestral shrine',granary:'Communal granary',well:'The village well',market:'Market stalls'};
const descriptions:Record<Building['kind'],string>={home:'A household beside the village lanes. Its lot stays clear of the river and neighboring homes.',inn:'Travellers stop here before crossing the water. The inn is placed near the village center.',shrine:'A small gathering place for the village’s offerings and seasonal rites.',granary:'Raised stores serving the surrounding fields and households.',well:'The shared well anchors the open village square.',market:'Farmers and passing merchants meet beside the well.'};
function select(b:Building|null){selected=b;$('selection').hidden=!b;if(b){$('selection-kind').textContent=kindNames[b.kind];$('selection-description').textContent=descriptions[b.kind];}draw();}
function fit(){camera={x:WIDTH/2+65,y:HEIGHT/2+15,zoom:1};draw();}
function generate(seed:string,remember=true){const old=village.seed;village=generateVillage(seed);if(remember&&old!==village.seed)history.push(old);input.value=village.seed;selected=null;$('selection').hidden=true;$('village-name').textContent=village.name;$('layout').textContent=village.layout;$('home-count').textContent=String(village.buildings.filter(b=>b.kind==='home').length);$('population').textContent=String(village.population);$('village-description').textContent=({Crossroads:'Lanes meet at a shared well, with farmsteads along the branching roads.','Riverside lane':'A long village follows the water, with fields beyond the riverside lane.','Three hamlets':'Small clusters share a central market and a road to the crossing.'})[village.layout];$<HTMLButtonElement>('previous').disabled=!history.length;const u=new URL(location.href);u.searchParams.set('seed',village.seed);window.history.replaceState(null,'',u);bake();fit();$('status').textContent=`Seed ${village.seed} · ${village.buildings.length} buildings · ${village.fields.length} fields`;}
$<HTMLFormElement>('seed-form').onsubmit=e=>{e.preventDefault();generate(input.value);};
$<HTMLButtonElement>('reroll').onclick=()=>generate(`wilds-${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}`);
$<HTMLButtonElement>('previous').onclick=()=>{const seed=history.pop();if(seed)generate(seed,false);};
document.querySelectorAll<HTMLButtonElement>('[data-seed]').forEach(b=>b.onclick=()=>generate(b.dataset.seed!));
$<HTMLButtonElement>('copy').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);$('status').textContent='Seed link copied.';}catch{$('status').textContent='Copy the address bar to share this seed.';}};
$<HTMLInputElement>('show-plan').onchange=e=>{showPlan=(e.target as HTMLInputElement).checked;draw();};
function zoom(factor:number,x=innerWidth/2,y=innerHeight/2){const before=toWorld(x,y);camera.zoom=Math.max(.65,Math.min(3.5,camera.zoom*factor));const after=toWorld(x,y);camera.x+=before.x-after.x;camera.y+=before.y-after.y;draw();}
$<HTMLButtonElement>('zoom-in').onclick=()=>zoom(1.2);$<HTMLButtonElement>('zoom-out').onclick=()=>zoom(1/1.2);$<HTMLButtonElement>('fit').onclick=fit;
let drag:{x:number;y:number;cx:number;cy:number;moved:boolean}|null=null;
canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y,moved:false};canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>4)drag.moved=true;camera.x=drag.cx-dx/(fitScale*camera.zoom);camera.y=drag.cy-dy/(fitScale*camera.zoom);draw();}else{const p=toWorld(e.clientX,e.clientY);canvas.style.cursor=village.buildings.some(b=>Math.abs(b.x-p.x)<b.width*.5&&p.y>b.y-b.width*.8&&p.y<b.y+8)?'pointer':'grab';}});
canvas.addEventListener('pointerup',e=>{if(drag&&!drag.moved){const p=toWorld(e.clientX,e.clientY);select([...village.buildings].sort((a,b)=>b.y-a.y).find(b=>Math.abs(b.x-p.x)<b.width*.5&&p.y>b.y-b.width*.8&&p.y<b.y+8)??null);}drag=null;});canvas.addEventListener('pointercancel',()=>drag=null);
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.001),e.clientX,e.clientY);},{passive:false});
function resize(){dpr=Math.min(devicePixelRatio,2);canvas.width=innerWidth*dpr;canvas.height=innerHeight*dpr;fitScale=Math.max(innerWidth/WIDTH,innerHeight/HEIGHT)*1.015;draw();}addEventListener('resize',resize);resize();generate(village.seed,false);
