// Reproducible raster silhouette comparison. Does not modify source artwork.
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'art/body-concepts/manhua-rework/overlays');
const specs = [
  {name:'black-gold-robe', sex:'female', x:347, top:10, bottom:495},
  {name:'pink-fur-cloak', sex:'female', x:347, top:8, bottom:515},
  {name:'navy-jade-robe', sex:'male', x:200, top:12, bottom:518},
  {name:'teal-grey-open-robe', sex:'male', x:310, top:7, bottom:497},
  {name:'white-split-gown', sex:'female', x:312, top:38, bottom:550},
  {name:'silver-yin-yang-robe', sex:'female', x:367, top:10, bottom:526},
];
async function extract(sex, roi, centerX) {
  const {data, info} = await sharp(path.join(root,'art/body-concepts/manhua-rework/comparison-v3.png')).extract(roi).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const w=info.width, h=info.height, mask=new Uint8Array(w*h);
  for(let i=0;i<mask.length;i++) mask[i]=(data[i*3]+data[i*3+1]+data[i*3+2])/3 < 204 ? 1:0;
  // Keep the largest connected component, excluding isolated labels/artifacts.
  const seen=new Uint8Array(mask.length); let largest=[];
  for(let i=0;i<mask.length;i++) if(mask[i]&&!seen[i]) {
    const q=[i]; seen[i]=1;
    for(let k=0;k<q.length;k++) { const p=q[k], x=p%w, y=Math.floor(p/w);
      for(const n of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1]) if(n>=0&&mask[n]&&!seen[n]) {seen[n]=1;q.push(n);}
    }
    if(q.length>largest.length) largest=q;
  }
  mask.fill(0); for(const p of largest) mask[p]=1;
  // Fill enclosed highlight holes without closing the spaces between limbs.
  const outside=new Uint8Array(mask.length), q=[];
  for(let i=0;i<mask.length;i++) if((i<w||i>=w*(h-1)||i%w===0||i%w===w-1)&&!mask[i]) {outside[i]=1;q.push(i);}
  for(let k=0;k<q.length;k++) {const p=q[k],x=p%w,y=Math.floor(p/w);for(const n of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1]) if(n>=0&&!mask[n]&&!outside[n]){outside[n]=1;q.push(n);}}
  for(let i=0;i<mask.length;i++) if(!outside[i]) mask[i]=1;
  let left=w,right=0,top=h,bottom=0;
  for(let i=0;i<mask.length;i++)if(mask[i]){const x=i%w,y=Math.floor(i/w);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
  const bw=right-left+1,bh=bottom-top+1,rgba=Buffer.alloc(bw*bh*4);
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++) {const p=(y+top)*w+x+left;if(!mask[p])continue;let edge=false;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const nx=x+left+dx,ny=y+top+dy;if(nx<0||nx>=w||ny<0||ny>=h||!mask[ny*w+nx])edge=true;}
    const i=(y*bw+x)*4;rgba[i]=0;rgba[i+1]=edge?175:205;rgba[i+2]=edge?225:240;rgba[i+3]=edge?235:48;
  }
  const png=await sharp(rgba,{raw:{width:bw,height:bh,channels:4}}).png().toBuffer();
  await fs.writeFile(path.join(out,`${sex}-silhouette.png`),png);
  return {png,width:bw,height:bh,axis:centerX-roi.left-left,bounds:{left:roi.left+left,top:roi.top+top,width:bw,height:bh}};
}
async function main(){
  await fs.mkdir(out,{recursive:true});
  const bodies={male:await extract('male',{left:475,top:80,width:375,height:624},663),female:await extract('female',{left:1345,top:95,width:360,height:609},1520)};
  const cards=[];
  for(const s of specs){
    const b=bodies[s.sex],height=s.bottom-s.top+1,scale=height/b.height,width=Math.round(b.width*scale),left=Math.round(s.x-b.axis*scale);
    const silhouette=await sharp(b.png).resize(width,height).toBuffer();
    const legend=Buffer.from(`<svg width="1536" height="1024"><rect x="980" y="2" width="552" height="29" rx="5" fill="white" fill-opacity="0.92"/><text x="990" y="22" font-family="Arial" font-size="17" fill="#007b9b">CYAN: v3 ${s.sex} body · front alignment only</text></svg>`);
    const result=await sharp(path.join(root,`art/source/3d/garments/designs/${s.name}/turnaround.png`)).composite([{input:silhouette,left,top:s.top},{input:legend,left:0,top:0}]).png().toBuffer();
    await fs.writeFile(path.join(out,`${s.name}-overlay.png`),result);
    const cropLeft=Math.max(0,s.x-290);
    const crop=await sharp(result).extract({left:cropLeft,top:0,width:580,height:565}).resize(580,565).toBuffer();
    const title=Buffer.from(`<svg width="580" height="48"><rect width="580" height="48" fill="#eff5f7"/><text x="16" y="30" font-family="Arial" font-size="23" fill="#163b49">${s.name} · ${s.sex}</text></svg>`);
    const card=await sharp({create:{width:580,height:613,channels:3,background:'#eff5f7'}}).composite([{input:title,left:0,top:0},{input:crop,left:0,top:48}]).png().toBuffer();cards.push(card);
    s.alignment={headTop:s.top,footBottom:s.bottom,bodyAxisX:s.x,uniformScale:scale};
  }
  await sharp({create:{width:1740,height:1274,channels:3,background:'#eff5f7'}}).composite([...cards.map((input,i)=>({input,left:(i%3)*580,top:Math.floor(i/3)*613})),{input:Buffer.from('<svg width="1740" height="48"><text x="20" y="30" font-family="Arial" font-size="22" fill="#163b49">Cyan = revised body silhouette. Head/foot alignment; pose and drawing differences remain. Not a mesh fit test.</text></svg>'),left:0,top:1226}]).png().toFile(path.join(out,'all-blueprints-overview.png'));
  await fs.writeFile(path.join(out,'alignment.json'),JSON.stringify({source:'comparison-v3.png',method:'Largest connected dark component, enclosed highlights filled; uniform height scaling, head/foot and torso-axis alignment. Main front views only. Shoes/heels affect foot alignment. No pose warping.',sourceBodies:Object.fromEntries(Object.entries(bodies).map(([k,v])=>[k,v.bounds])),blueprints:specs},null,2));
  console.log(`Created ${specs.length} full-sheet overlays, 2 transparent silhouettes and contact sheet in ${out}`);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
