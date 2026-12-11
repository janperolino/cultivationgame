import { mkdir,writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { surfaceHeight, surfaceRiver, SURFACE_W, SURFACE_D } from '../docs/mockups/riverbend-surface';
const dir='output/imagegen/riverbend-painted-surface';await mkdir(dir,{recursive:true});
const w=SURFACE_W,h=SURFACE_D,buffer=Buffer.alloc(w*h*3);
for(let j=0;j<h;j++)for(let i=0;i<w;i++){
 const x=i-w/2,z=j-h/2,y=surfaceHeight(x,z),dx=surfaceHeight(x+1,z)-surfaceHeight(x-1,z),dz=surfaceHeight(x,z+1)-surfaceHeight(x,z-1);
 const light=Math.max(.35,Math.min(1.25,.8+(-dx*.6-dz*.4)/Math.sqrt(dx*dx+dz*dz+4)));
 const rock=Math.min(1,y/50),base=[115+rock*45,137-rock*5,111+rock*28];
 if(Math.abs(z-surfaceRiver(x))<6){base[0]=72;base[1]=132;base[2]=147;}
 const k=(j*w+i)*3;for(let c=0;c<3;c++)buffer[k+c]=Math.min(255,Math.round(base[c]!*light));
}
let city='';
for(let x=-175;x<180;x+=3)for(let z=-65;z<145;z+=3){
 const d=z-surfaceRiver(x),density=Math.max(Math.exp(-Math.pow((x+10)/110,4)-Math.pow((d-65)/50,4)),.65*Math.exp(-Math.pow((x-20)/100,4)-Math.pow((d+24)/16,4)));
 if(density<.3||Math.abs(d)<11||surfaceHeight(x,z)>9)continue;
 city+=`<rect x="${x+325}" y="${z+260}" width="2.1" height="1.8" fill="#596963" opacity="${density}"/>`;
}
const overlay=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="650" height="520">${city}</svg>`);
await sharp(buffer,{raw:{width:w,height:h,channels:3}}).composite([{input:overlay}]).resize(1625,1300).png().toFile(`${dir}/surface-layout-guide.png`);
await writeFile(`${dir}/README.txt`,'Layout guide: overhead terrain surface. Top = northern rocky ranges. Middle = river. Broad southern and opposite-bank roof masses = River-Bend. Generated deterministically from riverbend-surface.ts.');
console.log(`${dir}/surface-layout-guide.png`);
