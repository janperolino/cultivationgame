// Atlas-driven authoring guides. No existing painting, atlas coordinate or live save is changed.
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { generateRegion, regionMap } from '../src/core/map/region.ts';
import guide from '../art/map/qm-bianhuang/guide.json' with { type: 'json' };
import registration from '../docs/mockups/stylized-map-registration.json' with { type: 'json' };
import { type Multi } from '../src/core/map/geometry.ts';

const folder = 'output/map-geography-2026-12-10';
mkdirSync(folder, { recursive: true });
const map = regionMap(generateRegion('qm-bianhuang', 'stylized-art-preview'));
const frame = { W: 1024, H: 1536, k: guide.k, x0: guide.x0, y0: guide.y0 };
const color: Record<string, string> = { mountains:'#8a8f99', karst:'#5d7790', hills:'#a88a5c', plains:'#b9b07a', forest:'#2f5e46', jungle:'#2d6b3a', sea:'#0d1b2e' };
const path = (multi: Multi) => multi.map(p => p.map(r => r.map(([x,y],i) => `${i?'L':'M'}${((x-frame.x0)*frame.k).toFixed(3)},${((y-frame.y0)*frame.k).toFixed(3)}`).join('')+'Z').join('')).join('');
const fill = (shape: Multi, paint: string) => `<path d="${path(shape)}" fill="${paint}" fill-rule="evenodd"/>`;
const body = fill(map.land, '#91ab72') + fill(map.outline, color.hills!)
  + [...map.areas].sort((a,b)=>Number(b.kind==='tract')-Number(a.kind==='tract')).map(a=>fill(a.outline,color[a.terrain]??'#91ab72')).join('');
const ridges = registration.paths.filter(p=>p.style==='ridge').map(p=>`<polyline points="${p.points.map(([x,y])=>`${(x!-frame.x0)*frame.k},${(y!-frame.y0)*frame.k}`).join(' ')}" fill="none" stroke="#8a8f99" stroke-width="70" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><defs><clipPath id="land">${fill(map.land,'white')}</clipPath></defs><rect width="1024" height="1536" fill="#0d1b2e"/><g clip-path="url(#land)">${body}${ridges}</g></svg>`;
writeFileSync(`${folder}/geography-guide.svg`,svg);
await sharp(Buffer.from(svg)).png().toFile(`${folder}/geography-guide.png`);
const layers = [
  {id:'overview', file:'overview.png', world:{x0:frame.x0,y0:frame.y0,width:frame.W/frame.k,height:frame.H/frame.k}, targetPixels:[2048,3072], status:'geometry draft; HQ pending'},
  {id:'regional', file:'regional.png', world:{x0:frame.x0,y0:frame.y0,width:frame.W/frame.k,height:frame.H/frame.k}, targetPixels:[3072,4608], status:'geometry draft; HQ tiled production pending'},
  {id:'march',file:'march.png',world:{x0:166300,y0:208300,width:32000,height:24000},targetPixels:[3072,2304],status:'geometry draft; HQ pending'},
  {id:'close',file:'close.png',world:{x0:176300,y0:215800,width:12000,height:9000},targetPixels:[3072,2304],status:'geometry draft; HQ pending'},
].map(l=>({...l,sourceFrame:{x:(l.world.x0-frame.x0)*frame.k,y:(l.world.y0-frame.y0)*frame.k,width:l.world.width*frame.k,height:l.world.height*frame.k}}));
const anchors = map.places.map(p=>({id:p.id,name:p.name,kind:p.kind,world:[p.x,p.y],guide:[(p.x-frame.x0)*frame.k,(p.y-frame.y0)*frame.k]}));
const manifest={version:2,region:map.id,frame,space:'canonical atlas guide pixels; NO legacy painting fit',layers,anchors,land:map.land,outline:map.outline,notes:['One shared world coordinate frame for every layer and every POI.','Local River-Bend river is not in atlas: do not invent a canonical river.','Generated geography draft is clipped to canonical land; HQ detail coverage still pending.']};
writeFileSync(`${folder}/manifest.json`,JSON.stringify(manifest,null,2)+'\n');
for(const l of layers.slice(2)) {
  const rect=l.sourceFrame;
  await sharp(Buffer.from(svg)).extract({left:Math.floor(rect.x),top:Math.floor(rect.y),width:Math.ceil(rect.width),height:Math.ceil(rect.height)}).resize(1536,1152).png().toFile(`${folder}/${l.id}-guide.png`);
}
console.log(JSON.stringify({folder,anchors:anchors.length,layers:layers.map(l=>({id:l.id,world:l.world}))}));
