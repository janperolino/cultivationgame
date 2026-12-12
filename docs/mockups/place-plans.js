import { atlas } from './place-atlas.js';

export const profiles = {
  village: ['village','valley'], town: ['town','river'], city: ['city','plain'],
  bend: ['city','river'], eye: ['city','karst'], harbor: ['town','coast'], garden: ['city','valley'],
  ridge: ['city','highland','Cloudstep Citadel','云阶城',95],
  small: ['small','highland'], grand: ['grand','highland'], reins: ['small','steppe'], clear: ['grand','snow'],
  shrine: ['small','forest','Fallen Wayside Shrine','荒祠',3],
  starfall: ['grand','forest','Starfall Sect Ruins','陨星宗遗址',150],
  empire: ['grand','ash','Ashen Dynasty Ruins','烬都',3000],
  tomb: ['small','crypt','Tomb of the Glass Sovereign','琉璃陵',42],
  realm: ['grand','aether','Sea of Inverted Stars','倒星海',8000],
};
export const sites = {
  shrine: ['Moss Gate','Broken Altar','Offering Cellar'],
  starfall: ['Blackpine Verge','Broken Halls','Overgrown Stairs','Starfall Crater','Starfall Remnant'],
  empire: ['Buried Avenue','Kiln Quarter','Sunken Archives','Hall of Petitions','Nine Bridges','Fallen Observatory','Imperial Vault','Last Throne'],
  tomb: ['Spirit Road','Hall of Witnesses','Jade Causeway','Mirror Formation','Inner Sarcophagus'],
  realm: ['Moonlit Shoal','Drifting Orchard','Tide of Stars','Sky Bridge','Inverted Mountain','Astral Formation','Heart of the Sea'],
};
export const family = id => profiles[id][0];
export const biome = id => profiles[id][1];
export const urban = id => family(id)==='city';
export function register(byId,PN,PWALL) {
  for(const [id,[base,,name,hz,li]] of Object.entries(profiles)) {
    if(id===base) continue;
    const a=atlas[id];
    byId[id]={...byId[base],id,en:a?.name||name,hz:a?.hanzi||hz,li:a?.size||li};
    PN[id]=PN[base];
    if(PWALL[base]) PWALL[id]=PWALL[base];
  }
}

const trades = [
  ['Pill Street','丹','market'],['Refiners’ Row','器','street'],['Talisman Lane','符','street'],
  ['Beast Parts Exchange','兽','market'],['Auction Pavilion','拍','academy'],['Free Market','散','market'],
  ['Bounty Office','榜','manor'],['Grain & Cloth Market','粮','market'],['Caravan Court','驿','street'],
  ['Medicine Gardens','药','temple'],['Spirit Bank','钱','academy'],['Night Bazaar','夜','ghost'],
];
const tradeGlyph={stall:'散',alchemy:'丹',refiner:'器',house:'商',mortal:'布',bounty:'榜','black-market':'暗'};
const shelves = {
  丹:['Spirit herb dispensary','Copper Cauldron','Pill appraiser','Furnace rentals'],
  器:['Bronze foundry','Artifact repair','Jade inlay','Ore broker'],
  符:['Paper maker','Cinnabar shop','Seal engraver','Script stall'],
  兽:['Shell merchant','Core exchange','Beast pens','Hide dealer'],
  散:['Loose manuals','Caravan stall','Flying charms','Old maps'],
  粮:['Rice warehouse','Silk dyer','Cotton broker','Grain exchange'],
};
const loot = {
  shrine:['Bronze incense bead','Faded prayer slip','Spirit stone'],
  starfall:['Star-iron','Cracked star chart','Meteor shard','Crater crystal','Starfall manual'],
  empire:['Ash jade','Kiln pearl','Imperial ledger','Old coin','Bridge talisman','Astral lens','Royal jade','Dynastic seal'],
  tomb:['Funerary jade','Glass mirror','Incense pearl','Formation diagram','Glass Sovereign’s legacy'],
  realm:['Moon pearl','Starlit fruit','Star sand','Cloud silk','Sky marrow','Orbit diagram','World seed'],
};
export function plan(id,defaults,random) {
  const base=family(id), data=atlas[id];
  if(sites[id]) {
    const names=sites[id], last=names.length-1;
    return names.map((name,i)=>{
      const f=.07+.86*i/last;
      const keyAt=Math.max(0,last-2);
      return {name,hz:['门','殿','阶','阵','墓','台','宫','座'][i], f, band:1+Math.round(i*(base==='grand'?6:3)/last),
        type:['sectFoot','outerStair','sidePeak','scripture','mainPeak','isles','ancestor','tomb'][i],
        item:loot[id][i], reveal:i===0?null:i-1, ward:i===last?keyAt:null,
        seal:id==='tomb'?'Mirror formation':id==='realm'?'Astral formation':id==='starfall'?'Starfall seal':'Stone ward'};
    });
  }
  const rows=defaults.map(([name,hz,f,band,type,need=0,hidden=false])=>({name,hz,f,band,type,need,hidden}));
  const add=(name,hz,f,band,type,extra={})=>rows.push({name,hz,f,band,type,...extra});
  if(base==='village') {
    add('Rice terraces','田',.1,2,'well'); add('Herb garden','药',.69,2,'shrine');
  } else if(base==='town') {
    add('Caravan inn','驿',.21,3,'manor');add('Medicine lane','丹',.51,2,'street');
    add('County hall','府',.74,3,'academy',{need:1});
  } else if(base==='city') {
    if(id==='bend') {
      for(const [i,name] of [[1,'Tax Wharves on the Bend'],[2,'Grain Market & Trade Strip'],[3,'Travelers’ & Lantern Quarter'],[4,'Muster Yards & Beacon Hill']]) rows[i].name=name;
    }
    if(id==='eye') {rows[7].name='Cave Clan Council'; rows[1].name='Lower cistern';rows[4].name='Clan bridges';}
    if(id==='garden') {rows[5].name='Apricot Grove';rows[8].name='Physicians’ College';}
    if(id==='ridge') {rows[1].name='Cloud ferry';rows[7].name='Summit Hall';}
    const extra=id==='garden'?12:data?.doors.length?3:9;
    const types=trades.filter(([name])=>!data?.doors.some(d=>d.name===name)).slice(0,extra);
    for(let i=0;i<extra;i++){
      const [name,hz,type]=types.splice(Math.floor(random()*types.length),1)[0];
      const band=3+i%4;
      add(name,hz,(i+.38+random()*.24)/extra,band,type,{shops:shelves[hz],reveal:hz==='夜'?2:null});
    }
    add(id==='eye'?'North Rim Observatory':id==='bend'?'Grain Ford':'Skywatch Observatory','星',.19,7,'temple',{need:1});
    add(id==='garden'?'Apricot Sanctuary':'Cloud Terrace','云',.48,7,'palace');
    add(id==='eye'?'Cliff Archives':'Scroll Repository','卷',.85,7,'academy',{reveal:rows.length-1});
    add('Hall of Records','录',.68,6,'academy',{reveal:8,item:'Survey of the inner wards'});
  } else {
    if(id==='reins') {rows[1].name='Riders’ court'; rows[3].name='Beast pastures';rows[4].name='Hall of Hundred Reins';}
    const n=id==='clear'?72:base==='grand'?16:5;
    const types=['sidePeak','pillPeak','swordPeak','smallMain','scripture'];
    const names=['Jade','Thunder','Frost','Falling','Cloud','Hidden','White','Red','Northern'];
    const ends=['Pine','Crane','Star','Spring','Rain','Bell','Lotus','Moon'];
    for(let i=0;i<n;i++){
      const name=names[i%9]+' '+ends[Math.floor(i/9)]+' Peak';
      add(name,'峰',(i+.25+random()*.5)/n,2+i%(base==='grand'?6:3),types[Math.floor(random()*types.length)],{need:i%4,peak:true});
    }
  }
  if(data) data.doors.forEach((door,i)=>{
    const band=base==='city'?3+i%4:base==='town'?1+i%3:1;
    const f=(i+.5)/data.doors.length;
    const type=base==='small'?'sectFoot':door.kind==='black-market'?'ghost':i%2?'street':'market';
    add(door.name,tradeGlyph[door.kind]||'商',f,band,type,{shops:door.shops,count:door.count,reveal:door.kind==='black-market'?1:null});
  });
  // Spread same-depth landmarks apart without aligning neighbouring streets.
  for(let i=defaults.length;i<rows.length;i++){
    const d=rows[i];
    for(let n=0;n<22 && rows.slice(0,i).some(o=>o.band===d.band && Math.abs(o.f-d.f)<(id==='clear' ? .026 : .068));n++) d.f=.05+random()*.9;
  }
  return rows;
}

