// Deterministic cutting/packaging of the imagegen-extracted approved painting.
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const {zipSync,strToU8} = require('fflate');
const W=1024,H=1536;
const out=path.resolve(__dirname,'../art/rig-kits/cultivator-front-v1');
const rightArm=[[330,280],[381,340],[382,420],[366,520],[357,610],[351,680],[336,737],[340,813],[337,860],[280,860],[270,804],[274,741],[255,661],[259,568],[271,480],[289,390]];
const leftArm=[[681,280],[643,340],[642,420],[655,520],[666,610],[674,680],[682,737],[678,813],[682,860],[741,860],[751,804],[747,741],[767,661],[763,568],[752,480],[735,390]];
const polygon=points=>`<polygon points="${points.map(p=>p.join(',')).join(' ')}" fill="white"/>`;
const rect=(x,y,w,h)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="white"/>`;
const svg=body=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`);
const parts=[];
async function cut(source,shape,exclude=[]){
  return sharp(source).ensureAlpha().composite([...exclude.map(poly=>({input:svg(polygon(poly)),blend:'dest-out'})),{input:svg(shape),blend:'dest-in'}]).png().toBuffer();
}
async function savePart(group,name,data,pivot){
  const {data:raw,info}=await sharp(data).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  let x0=W,y0=H,x1=-1,y1=-1,count=0;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(raw[(y*W+x)*4+3]>12){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);count++;}
  if(x1<0)throw new Error(`Empty layer ${name}`);
  if(info.width!==W||info.height!==H)throw new Error('Canvas mismatch');
  const bounds={left:x0,top:y0,width:x1-x0+1,height:y1-y0+1};
  const aligned=`${group}/aligned/${name}.png`,trimmed=`${group}/trimmed/${name}.png`;
  for(const file of [aligned,trimmed])await fs.mkdir(path.dirname(path.join(out,file)),{recursive:true});
  await fs.writeFile(path.join(out,aligned),data);
  await sharp(data).extract(bounds).png().toFile(path.join(out,trimmed));
  parts.push({group,name,aligned,trimmed,bounds,pivot,visiblePixels:count,data});
  return data;
}
const xmlEscape=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
async function ora(group,order,source){
  const layers=order.map(name=>parts.find(p=>p.group===group&&p.name===name));
  if(layers.some(p=>!p))throw new Error('Missing ORA layer');
  const merged=await sharp({create:{width:W,height:H,channels:4,background:'#00000000'}}).composite(layers.map(p=>({input:p.data}))).png().toBuffer();
  const files={mimetype:[strToU8('image/openraster'),{level:0}], 'mergedimage.png':[merged,{level:0}], 'data/reference.png':[source,{level:0}]};
  let xml=`<image version="0.0.3" w="${W}" h="${H}" name="Cultivator ${group}"><stack>`;
  for(const p of layers.slice().reverse()){
    const file=`data/${p.name}.png`;files[file]=[p.data,{level:0}];
    xml+=`<layer name="${xmlEscape(p.name)}" src="${file}" x="0" y="0" opacity="1.0" visibility="visible" composite-op="svg:src-over"/>`;
  }
  xml+='<layer name="REFERENCE — hidden" src="data/reference.png" x="0" y="0" opacity="1.0" visibility="hidden" composite-op="svg:src-over"/></stack></image>';
  files['stack.xml']=strToU8(xml);
  files['Thumbnails/thumbnail.png']=[await sharp(merged).resize({width:170,height:256,fit:'inside'}).png().toBuffer(),{level:0}];
  await fs.writeFile(path.join(out,`cultivator-${group}.ora`),zipSync(files));
  await fs.writeFile(path.join(out,`assembled-${group}.png`),merged);
}
async function contactSheet(group){
  const list=parts.filter(p=>p.group===group),cols=group==='coarse'?4:5,cw=320,ch=390,rows=Math.ceil(list.length/cols);
  const overlays=[];
  for(let i=0;i<list.length;i++){
    const item=list[i],left=i%cols*cw,top=Math.floor(i/cols)*ch;
    const tile=await sharp(path.join(out,item.trimmed)).resize({width:280,height:330,fit:'inside'}).png().toBuffer({resolveWithObject:true});
    overlays.push({input:tile.data,left:left+Math.round((cw-tile.info.width)/2),top:top+15+Math.round((330-tile.info.height)/2)});
    overlays.push({input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="40"><text x="160" y="25" fill="#e7e1ce" font-family="sans-serif" font-size="16" text-anchor="middle">${item.name}</text></svg>`),left,top:top+345});
  }
  await sharp({create:{width:cols*cw,height:rows*ch,channels:4,background:'#263037'}}).composite(overlays).png().toFile(path.join(out,`parts-${group}.png`));
}
async function godotProject(order){
  const folder=path.join(out,'godot-project');
  await fs.mkdir(path.join(folder,'art'),{recursive:true});
  await fs.writeFile(path.join(folder,'project.godot'),`; Unboned cutout workbench, Godot 4. No plugins or scripts.\nconfig_version=5\n\n[application]\nconfig/name="Cultivator Cutout Workbench"\nrun/main_scene="res://Cultivator.tscn"\nconfig/features=PackedStringArray("4.0", "GL Compatibility")\n\n[display]\nwindow/size/viewport_width=900\nwindow/size/viewport_height=1000\nwindow/stretch/mode="canvas_items"\n\n[rendering]\nrenderer/rendering_method="gl_compatibility"\nrenderer/rendering_method.mobile="gl_compatibility"\nenvironment/defaults/default_clear_color=Color(0.09, 0.12, 0.14, 1)\n`);
  let scene=`[gd_scene load_steps=${order.length+1} format=3]\n\n`;
  for(let i=0;i<order.length;i++){
    const name=order[i];await fs.copyFile(path.join(out,'segmented/aligned',`${name}.png`),path.join(folder,'art',`${name}.png`));
    scene+=`[ext_resource type="Texture2D" path="res://art/${name}.png" id="${i+1}"]\n`;
  }
  scene+='\n[node name="CultivatorCutoutWorkbench" type="Node2D"]\n\n[node name="Character" type="Node2D" parent="."]\nposition = Vector2(450, 940)\nscale = Vector2(0.55, 0.55)\n\n[node name="Skeleton2D" type="Skeleton2D" parent="Character"]\n\n[node name="SourceParts" type="Node2D" parent="Character"]\n';
  for(let i=0;i<order.length;i++){
    const name=order[i],nodeName=name.replaceAll('-', '_');
    scene+=`\n[node name="${nodeName}" type="Sprite2D" parent="Character/SourceParts"]\nposition = Vector2(-512, -1518)\nz_index = ${i}\ntexture = ExtResource("${i+1}")\ncentered = false\n`;
  }
  scene+='\n[node name="AnimationPlayer" type="AnimationPlayer" parent="Character"]\n';
  await fs.writeFile(path.join(folder,'Cultivator.tscn'),scene);
  await fs.writeFile(path.join(folder,'.gitignore'),'.godot/\n');
}
async function main(){
  const [sourceFile,legsFile]=process.argv.slice(2);
  if(!sourceFile||!legsFile)throw new Error('Pass the transparent standing image and full trouser layer.');
  const source=await fs.readFile(sourceFile),legs=await fs.readFile(legsFile);
  for(const buf of [source,legs]){const m=await sharp(buf).metadata();if(m.width!==W||m.height!==H||!m.hasAlpha)throw new Error('Expected 1024×1536 RGBA source');}
  await fs.mkdir(path.join(out,'source'),{recursive:true});
  await fs.writeFile(path.join(out,'source/standing.png'),source);await fs.writeFile(path.join(out,'source/trousers.png'),legs);
  const armMasks=[rightArm,leftArm];
  const head=await savePart('coarse','head',await cut(source,polygon([[340,0],[690,0],[690,230],[650,255],[596,255],[575,285],[450,285],[432,255],[375,255],[340,230]])),[512,258]);
  const torso=await savePart('coarse','torso',await cut(source,rect(0,265,W,300),armMasks),[512,545]);
  const pelvisPants=await cut(legs,rect(0,530,W,250));
  const belt=await cut(source,rect(0,535,W,100),armMasks);
  const pelvis=await savePart('coarse','lower-torso',await sharp(pelvisPants).composite([{input:belt}]).png().toBuffer(),[512,615]);
  const robe=await savePart('coarse','robe',await cut(source,polygon([[250,610],[770,610],[770,1208],[737,1226],[581,1267],[553,1258],[530,1205],[505,1233],[432,1270],[317,1252],[279,1219],[250,1200]]),armMasks),[512,610]);
  const armR=await savePart('coarse','arm-right',await cut(source,polygon(rightArm)),[345,330]);
  const armL=await savePart('coarse','arm-left',await cut(source,polygon(leftArm)),[679,330]);
  const legR=await savePart('coarse','leg-right',await cut(legs,rect(0,650,528,H-650)),[426,760]);
  const legL=await savePart('coarse','leg-left',await cut(legs,rect(496,650,W-496,H-650)),[598,760]);
  for(const [name,data,pivot] of [['head',head,[512,258]],['torso',torso,[512,545]],['lower-torso',pelvis,[512,615]],['robe',robe,[512,610]]])await savePart('segmented',name,data,pivot);
  for(const [side,arm,x] of [['right',armR,310],['left',armL,710]]){
    await savePart('segmented',`upper-arm-${side}`,await cut(arm,rect(0,275,W,305)),[side==='right'?345:679,330]);
    await savePart('segmented',`forearm-${side}`,await cut(arm,rect(0,535,W,240)),[x,550]);
    await savePart('segmented',`hand-${side}`,await cut(arm,rect(0,745,W,150)),[x,755]);
  }
  for(const [side,leg,x] of [['right',legR,420],['left',legL,604]]){
    await savePart('segmented',`thigh-${side}`,await cut(leg,rect(0,650,W,480)),[x,760]);
    await savePart('segmented',`shin-${side}`,await cut(leg,rect(0,1080,W,300)),[x,1100]);
    await savePart('segmented',`boot-${side}`,await cut(leg,rect(0,1325,W,H-1325)),[x,1340]);
  }
  const coarse=['leg-right','leg-left','lower-torso','robe','torso','arm-right','arm-left','head'];
  const fine=['thigh-right','thigh-left','shin-right','shin-left','boot-right','boot-left','lower-torso','robe','torso','upper-arm-right','upper-arm-left','forearm-right','forearm-left','hand-right','hand-left','head'];
  await ora('coarse',coarse,source);await ora('segmented',fine,source);
  await contactSheet('coarse');await contactSheet('segmented');
  await godotProject(fine);
  const metadata={canvas:{width:W,height:H},coordinates:'Origin top-left; x right, y down. Left/right are the CHARACTER’s anatomical sides.',art:'Original standing painting extracted with imagegen; hidden trouser areas completed with imagegen. No bones or weights applied.',drawOrderBottomToTop:{coarse,segmented:fine},parts:parts.map(item=>Object.fromEntries(Object.entries(item).filter(([key])=>key!=='data')))};
  await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify(metadata,null,2)+'\n');
  console.log(`Exported ${parts.length} layers, two OpenRaster documents, aligned/trimmed PNGs and contact sheets to ${out}`);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
