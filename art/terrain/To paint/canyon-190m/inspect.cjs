const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const dir = __dirname;
async function main() {
  if (process.argv[2] === 'qa') return audit();
  const row = Number(process.argv[2] || 1);
  const suffixes = process.argv[3]==='broken'?['-master-broken']:['-blockout', '-master'];
  const cells = [];
  for (let r = 0; r < suffixes.length; r++) for (let c = 0; c < 4; c++) {
    const input = await sharp(path.join(dir, 'tiles', `r${row}c${c+1}${suffixes[r]}.png`)).resize(480,320).toBuffer();
    cells.push({input,left:c*480,top:r*320});
  }
  const qa = path.join(dir, 'outputs', 'qa');
  await fs.mkdir(qa,{recursive:true});
  await sharp({create:{width:1920,height:suffixes.length*320,channels:3,background:'#222'}}).composite(cells).png().toFile(path.join(qa,`row${row}-guides${process.argv[3]==='broken'?'-broken':''}.png`));
}
async function audit() {
  const qa = path.join(dir,'outputs','qa');
  await fs.mkdir(path.join(qa,'overlays'),{recursive:true});
  const spec = JSON.parse(await fs.readFile(path.join(dir,'tiles','tiles.json'),'utf8'));
  const files = ['canyon-190m.png','canyon-190m-broken.png',...(await fs.readdir(path.join(dir,'outputs','tiles'))).filter(f=>f.endsWith('.png')).map(f=>'tiles/'+f)];
  const metadata = [];
  const sheets = {intact:[],overlay:[],broken:[]};
  for (const file of files) {
    const full = path.join(dir,'outputs',file);
    const m = await sharp(full).metadata();
    metadata.push({file,width:m.width,height:m.height,valid:m.width===1536&&m.height===1024});
    const id=path.basename(file,'.png');
    const isTile=file.startsWith('tiles/');
    const block=isTile?path.join(dir,'tiles',id.replace('-broken','')+'-blockout.png'):path.join(dir,'blockout-canyon-40deg-100-0-1337x1024.png');
    const painted=await sharp(full).removeAlpha().raw().toBuffer();
    const grey=await sharp(block).removeAlpha().raw().toBuffer();
    const blend=Buffer.alloc(painted.length);
    for(let i=0;i<blend.length;i++) blend[i]=Math.round((painted[i]+grey[i])/2);
    const over=await sharp(blend,{raw:{width:m.width,height:m.height,channels:3}}).png().toBuffer();
    await fs.writeFile(path.join(qa,'overlays',id+'.png'),over);
    if(isTile){
      const match=id.match(/r(\d)c(\d)/); const r=Number(match[1])-1,c=Number(match[2])-1;
      const input=await sharp(full).resize(480,320).toBuffer();
      sheets[id.endsWith('-broken')?'broken':'intact'].push({input,left:c*480,top:r*320});
      if(!id.endsWith('-broken')) sheets.overlay.push({input:await sharp(over).resize(480,320).toBuffer(),left:c*480,top:r*320});
    }
  }
  for(const [name,cells] of Object.entries(sheets)) if(cells.length) await sharp({create:{width:1920,height:1600,channels:3,background:'#222'}}).composite(cells).png().toFile(path.join(qa,name+'-contact.png'));
  const mosaic=[];
  for(const tile of spec.tiles) mosaic.push({input:path.join(dir,'outputs','tiles',tile.id+'.png'),left:tile.x,top:tile.y});
  const assembled=await sharp({create:{width:spec.size.w,height:spec.size.h,channels:3,background:'#222'}}).composite(mosaic).png().toBuffer();
  await sharp(assembled).resize(1604,1229).png().toFile(path.join(qa,'assembled-preview.png'));
  const overlaps=[]; const seamCells=[];
  for(let i=0;i<spec.tiles.length;i++) for(let j=i+1;j<spec.tiles.length;j++){
    const a=spec.tiles[i],b=spec.tiles[j];
    if(!((a.y===b.y&&b.x>a.x&&b.x-a.x<a.w)||(a.x===b.x&&b.y>a.y&&b.y-a.y<a.h)))continue;
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),w=Math.min(a.x+a.w,b.x+b.w)-x,h=Math.min(a.y+a.h,b.y+b.h)-y;
    if(w<=0||h<=0)continue;
    const bufs=[];
    for(const t of [a,b])bufs.push(await sharp(path.join(dir,'outputs','tiles',t.id+'.png')).extract({left:x-t.x,top:y-t.y,width:w,height:h}).removeAlpha().raw().toBuffer());
    let diff=0;for(let k=0;k<bufs[0].length;k++)diff+=Math.abs(bufs[0][k]-bufs[1][k]);
    const means=bufs.map(buf=>{const sums=[0,0,0];for(let k=0;k<buf.length;k++)sums[k%3]+=buf[k];return sums.map(v=>Number((v/(buf.length/3)).toFixed(2)))});
    overlaps.push({a:a.id,b:b.id,width:w,height:h,meanAbsoluteChannelDifference:Number((diff/bufs[0].length).toFixed(2)),means});
    const index=overlaps.length-1;
    for(let k=0;k<2;k++)seamCells.push({input:await sharp(bufs[k],{raw:{width:w,height:h,channels:3}}).resize(180,120,{fit:'fill'}).png().toBuffer(),left:(index%4)*360+k*180,top:Math.floor(index/4)*120});
  }
  await sharp({create:{width:1440,height:Math.ceil(overlaps.length/4)*120,channels:3,background:'#222'}}).composite(seamCells).png().toFile(path.join(qa,'overlap-pairs.png'));
  const result={metadata,overlaps};
  await fs.writeFile(path.join(qa,'validation.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({paintings:metadata.length,all1536x1024:metadata.every(m=>m.valid),overlapPairs:overlaps.length,meanOverlapDifference:overlaps.reduce((s,p)=>s+p.meanAbsoluteChannelDifference,0)/overlaps.length}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
