// Index transparent parts inside the generated 4x4 atlas without rescaling the paint.
const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');
async function main() {
  const source = process.argv[2];
  if (!source) throw new Error('Pass the generated four-view PNG path.');
  const out = path.resolve(__dirname, '../src/ui/realtime/four-rig');
  const {data,info} = await sharp(source).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const views = ['south','north','west','east'], parts = ['head','torso','sleeve','skirt'];
  const atlas = {};
  for(let row=0;row<4;row++) {
    atlas[views[row]] = {};
    for(let col=0;col<4;col++) {
      const x0=Math.round(col*info.width/4),x1=Math.round((col+1)*info.width/4);
      const y0=Math.round(row*info.height/4),y1=Math.round((row+1)*info.height/4);
      let minX=x1,minY=y1,maxX=x0,maxY=y0;
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(data[(y*info.width+x)*4+3]>40){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
      if(minX>maxX)throw new Error(`Empty ${views[row]} ${parts[col]}`);
      atlas[views[row]][parts[col]]={x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1};
    }
  }
  fs.mkdirSync(out,{recursive:true});
  fs.copyFileSync(source,path.join(out,'parts.png'));
  fs.writeFileSync(path.join(out,'parts.json'),JSON.stringify(atlas,null,2)+'\n');
  console.log(`Indexed sixteen painted parts (${info.width} × ${info.height}).`);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
